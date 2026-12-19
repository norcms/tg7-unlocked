"""Build the TG-7 Norris Ver. Manta logo experiment locally. No camera I/O."""

import argparse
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
V1_ARROWS_SHA = "67222f9f8635ecd1663e91425eeda82db5cb8b01e565c163ede92915c6f2b1a8"
BOOT_TEST_SHA = "df1b3ce75b5856208799ef34c32f1a8e14cc25099bd78320c7409009cbe87f87"
SLOT22_SHA = "0933954edc97713caf790589f232e9e1fbe7d28a53943dde547dc8cbe6b8b70c"
START = 0x5760000
PAYLOAD_ADDRESS = 0x467a0020
PAYLOAD_SHA = "d07b0e0b07a623ed42738219990636f718b78dbbd382289536d17f774425c5ea"
ART_SHA = {
    640: "16142b9102f1045a8ab96c51e899246e36185ff60709e6e9a783e4406e998d19",
    720: "2282a606c82cec78458e10cc0f684ac2ebe48514024992c663324019a30f79c1",
}
# The first ID in each group identifies the stock JPEG encoding and length.
# V2 kept all three confirmed shutdown slots on the original Manta artwork.
SHUTDOWN = {22, 23, 24}
PROFILE_SHA = {
    20: "ffe08f2e822ed981f880eca033cc637d09816f1e572dfa4eeed498b780c83d49",
    21: "9b48bbc20616da156b94e60c3dabf6580045b17cdfd55f3fe153bda3978d4d75",
    22: "0b265ce37b9916c5ff0a8ff6c6d7933658f3a7a017a35c62a0e9c3b61c64c1ff",
}

# IDs, width, SHA-256 of the complete original slot including zero padding.
# Shutdown selects 22/23/24. The exact power-on selector is unconfirmed.
LOGOS = (
    ((20, 23, 666, 686), 640, "b2a11a8f0631e08596834dd3d30d1c87cc1a3b29f2fcb1146bda5b2e1e6dd9d2"),
    ((22, 667, 687), 640, "edd40e96a3f790a69d6331c2fd509830ade6d25ed573d015e75d41c6d086df5d"),
    ((21, 24, 668, 688), 720, "354f7e33706b59fee1996f5ce716b3e81d80c4a25d357e2f2e422793e602d6dd"),
)


def variant(boot_test, slot22_only, arrows=False):
    oe.require(sum((boot_test, slot22_only, arrows)) <= 1, "Choose only one diagnostic or V1 arrows")
    if arrows:
        return NAME + "-v1-arrows", V1_ARROWS_SHA
    if slot22_only:
        return NAME + "-slot22-only", SLOT22_SHA
    if boot_test:
        return NAME + "-boot-test", BOOT_TEST_SHA
    return NAME, BIN_SHA


def changes(raw, directory=ART, *, boot_test=False, slot22_only=False):
    """Keep the original index, dimensions, Huffman tables and slot sizes."""
    variant(boot_test, slot22_only)
    edits = []
    for ids, width, digest in LOGOS:
        profile = ids[0]
        if slot22_only and profile != 22:
            continue
        if not slot22_only:
            full = (directory / f"manta-{width}x480.jpg").read_bytes()
            oe.require(oe.sha(full) == ART_SHA[width], f"Unexpected {width}x480 JPEG")
        if boot_test or slot22_only:
            candidate = (directory / "compat" / f"profile-{profile}.jpg").read_bytes()
            oe.require(oe.sha(candidate) == PROFILE_SHA[profile], f"Unexpected profile {profile}")
        for idx in ids:
            if slot22_only and idx != 22:
                continue
            address, size, r1, r2 = struct.unpack_from("<4I", raw, 16 * idx)
            pos = address - PAYLOAD_ADDRESS
            oe.require(pos >= 0x2fe0 and pos + size <= len(raw) and r1 == r2 == 0,
                       f"Invalid JPEG record {idx}")
            old = bytes(raw[pos:pos+size])
            oe.require(oe.sha(old) == digest, f"Unexpected original logo {idx}")
            if slot22_only or (boot_test and idx not in SHUTDOWN):
                jpeg = candidate
                # Only the entropy-coded scan may change relative to stock.
                oe.require(jpeg[:589] == old[:589] and len(jpeg) == len(old.rstrip(b"\0")),
                           f"Stock JPEG header or length mismatch for {idx}")
            else:
                jpeg = full
            # The first Manta build changes DQT values. All preserve SOF0 through SOS.
            oe.require(jpeg[:7] == old[:7] and jpeg[136:589] == old[136:589]
                       and jpeg.endswith(b"\xff\xd9") and len(jpeg) <= len(old.rstrip(b"\0")),
                       f"Incompatible replacement for {idx}")
            edits.append((pos, old, jpeg.ljust(size, b"\0")))
    return edits


def build(*, boot_test=False, slot22_only=False, arrows=False):
    _, digest = variant(boot_test, slot22_only, arrows)
    # Arrows affect only 0100. Keep the original V1 artwork path for all 11 slots.
    image = base.build(arrows=arrows)
    expected = base.ARROWS_BIN_SHA if arrows else base.TESTED_BIN_SHA
    oe.require(oe.sha(image) == expected, "Unexpected M mode base")
    (meta, raw), = oe.components(image[START:])
    oe.require(meta["kind"] == "0102" and meta["sha256"] == PAYLOAD_SHA
               and int(meta["header_address"], 16) + 32 == PAYLOAD_ADDRESS,
               "Unexpected 0102 payload")
    edits = changes(raw, boot_test=boot_test, slot22_only=slot22_only)
    base.update(image, START, len(image), raw, edits)
    # Independently re-read the entire encoded BIN, including every OE checksum.
    kinds = []
    for meta, decoded in oe.components(image):
        kinds.append(meta["kind"])
        if meta["kind"] == "0102":
            oe.require(decoded == raw, "0102 round-trip failed")
    oe.require(kinds == ["0100", "0101", "0106", "0103", "0102"], "Wrong OE layout")
    oe.require(oe.sha(image) == digest, "Unexpected Manta BIN")
    return image


def package(image, directory=base.DIST, *, boot_test=False, slot22_only=False, arrows=False):
    name, digest = variant(boot_test, slot22_only, arrows)
    oe.require(oe.sha(image) == digest, "Not the verified Manta BIN")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as archive:
        archive.writestr(zipfile.ZipInfo("DCOLYMP/"), b"")
        archive.writestr(zipfile.ZipInfo(oe.MEMBER), image, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(buf) as archive:
        oe.require(archive.read(oe.MEMBER) == image, "ZIP verification failed")
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    return base.save_exact(directory / f"{name}-{digest[:12]}.zip", buf.getvalue())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--arrows", action="store_true",
                       help="Keep Manta V1 artwork and add M-mode adjustment arrows")
    group.add_argument("--boot-test", action="store_true",
                       help="Reproduce V2, which did not restore the power-on logo")
    group.add_argument("--slot22-only", action="store_true",
                       help="Diagnostic only: change the internal shutdown JPEG alone")
    options = vars(parser.parse_args())
    release = package(build(**options), **options)
    print(f"Experimental. Power-on logo unverified.\n{release}")
    print("BIN SHA256", variant(**options)[1])
    print("ZIP SHA256", oe.sha(release.read_bytes()))
