"""Build the TG-7 Norris Ver. Manta logo experiment locally. No camera I/O."""

import io
import struct
import zipfile
from pathlib import Path

if __package__:
    from . import analyze as oe, build_a_to_m as base
else:
    import analyze as oe
    import build_a_to_m as base


ART = oe.ROOT / "artwork" / "tg7-norris" / "boot"
NAME = base.NAME + "-manta"
BIN_SHA = "7080aa5b4a621131b8e9debbabca2b8565261097e3f0a1df8cb542c07f736ad7"
START = 0x5760000
PAYLOAD_ADDRESS = 0x467a0020
PAYLOAD_SHA = "d07b0e0b07a623ed42738219990636f718b78dbbd382289536d17f774425c5ea"
ART_SHA = {
    640: "16142b9102f1045a8ab96c51e899246e36185ff60709e6e9a783e4406e998d19",
    720: "2282a606c82cec78458e10cc0f684ac2ebe48514024992c663324019a30f79c1",
}

# IDs, width, SHA-256 of the complete original slot including zero padding.
# Shutdown selects 22/23/24. The exact power-on selector is unconfirmed.
LOGOS = (
    ((20, 23, 666, 686), 640, "b2a11a8f0631e08596834dd3d30d1c87cc1a3b29f2fcb1146bda5b2e1e6dd9d2"),
    ((22, 667, 687), 640, "edd40e96a3f790a69d6331c2fd509830ade6d25ed573d015e75d41c6d086df5d"),
    ((21, 24, 668, 688), 720, "354f7e33706b59fee1996f5ce716b3e81d80c4a25d357e2f2e422793e602d6dd"),
)


def changes(raw, directory=ART):
    """Keep the original index, dimensions, Huffman tables and slot sizes."""
    artwork = {}
    for width, digest in ART_SHA.items():
        jpeg = (directory / f"manta-{width}x480.jpg").read_bytes()
        oe.require(oe.sha(jpeg) == digest, f"Unexpected {width}x480 JPEG")
        artwork[width] = jpeg

    edits = []
    for ids, width, digest in LOGOS:
        jpeg = artwork[width]
        for idx in ids:
            address, size, r1, r2 = struct.unpack_from("<4I", raw, 16 * idx)
            pos = address - PAYLOAD_ADDRESS
            oe.require(pos >= 0x2fe0 and pos + size <= len(raw) and r1 == r2 == 0,
                       f"Invalid JPEG record {idx}")
            old = bytes(raw[pos:pos+size])
            oe.require(oe.sha(old) == digest, f"Unexpected original logo {idx}")
            # DQT values and scan data differ. SOF0 through SOS must be identical.
            oe.require(jpeg[:7] == old[:7] and jpeg[136:589] == old[136:589]
                       and jpeg.endswith(b"\xff\xd9") and len(jpeg) <= len(old.rstrip(b"\0")),
                       f"Incompatible replacement for {idx}")
            edits.append((pos, old, jpeg.ljust(size, b"\0")))
    return edits


def build():
    image = base.build()
    oe.require(oe.sha(image) == base.TESTED_BIN_SHA, "Unexpected M mode base")
    (meta, raw), = oe.components(image[START:])
    oe.require(meta["kind"] == "0102" and meta["sha256"] == PAYLOAD_SHA
               and int(meta["header_address"], 16) + 32 == PAYLOAD_ADDRESS,
               "Unexpected 0102 payload")
    base.update(image, START, len(image), raw, changes(raw))
    # Independently re-read the entire encoded BIN, including every OE checksum.
    kinds = []
    for meta, decoded in oe.components(image):
        kinds.append(meta["kind"])
        if meta["kind"] == "0102":
            oe.require(decoded == raw, "0102 round-trip failed")
    oe.require(kinds == ["0100", "0101", "0106", "0103", "0102"], "Wrong OE layout")
    oe.require(oe.sha(image) == BIN_SHA, "Unexpected Manta BIN")
    return image


def package(image, directory=base.DIST):
    oe.require(oe.sha(image) == BIN_SHA, "Not the verified Manta BIN")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr(zipfile.ZipInfo("DCOLYMP/"), b"")
        archive.writestr(zipfile.ZipInfo(oe.MEMBER), image, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(buf) as archive:
        oe.require(archive.read(oe.MEMBER) == image, "ZIP verification failed")
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    return base.save_exact(directory / f"{NAME}-{BIN_SHA[:12]}.zip", buf.getvalue())


if __name__ == "__main__":
    release = package(build())
    print(f"Experimental logo replacement. No physical camera validation.\n{release}")
    print("BIN SHA256", BIN_SHA)
    print("ZIP SHA256", oe.sha(release.read_bytes()))
