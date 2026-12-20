"""Build paired TG-7 releases with a shared shutdown-only counter."""

import argparse
import io
import json
import re
import struct
import subprocess
import tempfile
import zipfile
from pathlib import Path

if __package__:
    from . import analyze as oe, build_a_to_m as base, build_manta as manta, mf_peaking, trap_focus
else:
    import analyze as oe
    import build_a_to_m as base
    import build_manta as manta
    import mf_peaking
    import trap_focus


MANIFEST = oe.ROOT / "norris.json"
PREVIEWS = oe.ROOT / "analysis" / "shutdown"
EDITIONS = {"om": "OM", "manta": "Manta-V1"}
# Offsets relative to decoded 0102. IDs from startShutDown on E145 1103.
SLOTS = {22: (0x6c7e0, 13312), 23: (0x6fbe0, 13312), 24: (0x72fe0, 13824)}
LABEL_TOOL = Path(__file__).with_name("shutdown.mjs")


def version_parts(version):
    oe.require(re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", version),
               "Expected a dotted Norris version")
    return tuple(map(int, version.split(".")))


def next_version(version):
    major, minor, patch = version_parts(version)
    return f"{major}.{minor}.{patch + 1}"


def labels(edition, version, raw):
    """Give only the three extracted JPEGs to the caption encoder."""
    version_parts(version)
    oe.require(edition in EDITIONS, "Unknown edition")
    with tempfile.TemporaryDirectory() as directory:
        files = {}
        for idx, (pos, size) in SLOTS.items():
            row = struct.unpack_from("<4I", raw, idx * 16)
            oe.require(row == (manta.PAYLOAD_ADDRESS + pos, size, 0, 0),
                       f"Bad shutdown record {idx}")
            files[idx] = Path(directory) / f"{idx}.jpg"
            files[idx].write_bytes(raw[pos:pos+size].rstrip(b"\0"))
        subprocess.run(["node", LABEL_TOOL, version, edition, *files.values()], check=True)
        return {idx: Path(str(file) + ".out.jpg").read_bytes() for idx, file in files.items()}


def stamp(image, edition, version):
    """Retain each baseline byte outside the shutdown slots and OE additive sum."""
    expected = {"om": base.ARROWS_BIN_SHA, "manta": manta.V1_ARROWS_SHA}
    oe.require(edition in expected and oe.sha(image) == expected[edition], "Unexpected arrow base")
    (meta, raw), = oe.components(image[manta.START:])
    oe.require(meta["kind"] == "0102" and meta["build"] == "1100", "Unexpected image region")
    captions = labels(edition, version, raw)
    edits = []
    for idx, (pos, size) in SLOTS.items():
        before = bytes(raw[pos:pos+size])
        jpeg = captions[idx]
        oe.require(589 < len(jpeg) <= size and jpeg[:7] == before[:7]
                   and jpeg[136:589] == before[136:589] and jpeg.endswith(b"\xff\xd9"),
                   f"Invalid JPEG for slot {idx}")
        edits.append((pos, before, jpeg.ljust(size, b"\0")))

    result = bytearray(image)
    base.update(result, manta.START, len(result), raw, edits)
    # OE swaps bytes inside 16-byte words. The three slots are adjacent
    # and word-aligned. Check the encoded prefix and suffix, including
    # every header, version field, directory and the last trailer metadata.
    first = manta.START + 32 + SLOTS[22][0]
    end = manta.START + 32 + sum(SLOTS[24])
    oe.require(result[:first] == image[:first] and result[end:-4] == image[end:-4],
               "Changes outside the shutdown artwork")
    kinds = []
    for part, decoded in oe.components(result):
        kinds.append(part["kind"])
        if part["kind"] == "0102":
            oe.require(decoded == raw, "Shutdown resource round-trip failed")
    oe.require(kinds == ["0100", "0101", "0106", "0103", "0102"], "Wrong OE layout")
    return result, captions


def build_pair(version):
    parts = version_parts(version)
    original = base.build(arrows=True)
    # Derive V1 from the very same code image, with its eight other
    # image slots still on V1 and no compatibility-test artwork.
    v1 = bytearray(original)
    (_, raw), = oe.components(v1[manta.START:])
    base.update(v1, manta.START, len(v1), raw, manta.changes(raw))
    pair = {"om": stamp(original, "om", version), "manta": stamp(v1, "manta", version)}
    if parts >= (1, 0, 3):
        # Stamp first so both exact historical input hashes remain checked.
        for image, _ in pair.values():
            (meta, main), = oe.components(image[:base.MAIN_END])
            oe.require(meta["kind"] == "0100" and meta["build"] == "1103", "Wrong E145 code")
            base.update(image, 0, base.MAIN_END, main, mf_peaking.changes(main))
            (_, decoded), = oe.components(image[:base.MAIN_END])
            oe.require(decoded == main, "MF code round-trip failed")
            if parts >= (1, 0, 4):
                (_, gui), = oe.components(image[base.MAIN_END:base.RES_END])
                code, art = trap_focus.changes(main, gui, oe.sha, version=parts)
                base.update(image, 0, base.MAIN_END, main, code)
                base.update(image, base.MAIN_END, base.RES_END, gui, art)
                (_, check_main), (_, check_gui) = oe.components(image[:base.RES_END])
                oe.require(check_main == main and check_gui == gui, "TF round-trip failed")
    oe.require(pair["om"][0][:manta.START] == pair["manta"][0][:manta.START],
               "Edition code or settings do not match")
    return pair


def manifest(version, pair):
    return {"version": version,
            "bin_sha256": {key: oe.sha(pair[key][0]) for key in EDITIONS}}


def package(image, edition, release, directory):
    digest = oe.sha(image)
    oe.require(digest == release["bin_sha256"][edition], "Unverified Norris BIN")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr(zipfile.ZipInfo("DCOLYMP/"), b"")
        archive.writestr(zipfile.ZipInfo(oe.MEMBER), image, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(buf) as archive:
        oe.require(archive.read(oe.MEMBER) == image, "ZIP verification failed")
    name = f"TG7-E145-Norris-{EDITIONS[edition]}-experimental-{digest[:12]}.zip"
    return base.save_exact(directory / name, buf.getvalue())


def publish(*, advance=False, lock=MANIFEST, directory=base.DIST, previews=PREVIEWS):
    previous = json.loads(lock.read_text(encoding="utf-8"))
    version = next_version(previous["version"]) if advance else previous["version"]
    pair = build_pair(version)
    release = manifest(version, pair)
    if not advance:
        oe.require(release == previous, "Build changed. Use --next for a new paired release.")
    else:
        oe.require(all(release["bin_sha256"][k] != previous["bin_sha256"][k] for k in EDITIONS),
                   "Both editions must advance")
    directory.mkdir(parents=True, exist_ok=True)
    previews.mkdir(parents=True, exist_ok=True)
    paths = {}
    for key, (image, captions) in pair.items():
        paths[key] = package(image, key, release, directory)
        prefix = release["bin_sha256"][key][:12]
        for idx, jpeg in captions.items():
            base.save_exact(previews / f"{key}-{prefix}-{idx}.jpg", jpeg)
    if advance:
        # A failed build never consumes a number. Rebuilding without
        # --next verifies both hashes without changing the counter.
        with tempfile.NamedTemporaryFile("w", dir=lock.parent, delete=False) as f:
            f.write(json.dumps(release, indent=2) + "\n")
        Path(f.name).replace(lock)
    return paths


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--next", action="store_true", help="Issue the next patch for both editions")
    for edition, path in publish(advance=parser.parse_args().next).items():
        print(edition, path)
        print("ZIP SHA256", oe.sha(path.read_bytes()))
