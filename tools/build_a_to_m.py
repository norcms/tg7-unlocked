"""Build a local, experimental TG-7 E145 A-to-M update. No camera I/O."""

import argparse
import io
import struct
import zipfile
from pathlib import Path

if __package__:
    from . import analyze as oe, mode_icon
else:
    import analyze as oe
    import mode_icon


SIZE = 102105088
MAIN_END = 0x1380000
RES_END = 0x2840000
MAIN_SHA = "e52660cc0aad6057831d15f721c5d4bd159fc728cdbf78772a35ec11c33e8c47"
RESOURCE_SHA = "0efdcef8fe20560400f8506b2f77da042896288969197a2691a4a3fda6a00103"
TESTED_BIN_SHA = "17b695d542dbebd30e989e9135815ef54f268e518533c628c078acd2dc190b06"
ARROWS_BIN_SHA = "0683d2cccea3d6587aa513537fc5fe316333e7b01f3c48364290b5ca18514597"
REMAP = (0x197834, struct.pack("<I", 2), struct.pack("<I", 4))
DIAL_UP = 0x292563
DIAL_DOWN = 0x292587
HANDLER_END = 0x2925ab
HANDLER_SHA = "3a622ccd53ccd8f20ed87d5e01093566c37ddb2c3e7e7bf4680c0d9d77f97126"
DIST = oe.ROOT / "dist"
NAME = "TG7-E145-1.1-A-to-M-4s-experimental-flash-menu"


def exposure_arrows(main):
    """Pass the camera's edit flags to its existing shutter and aperture widgets.

    GUI record 39 contains Tv at +0 and Av at +12. Each subrecord has a
    pair of direction flags at +9/+10. The E145 display code forces those
    controls off even when SETVAL has set the flags. Keep the native hide
    paths and the other hints (including P/A compensation) unchanged.
    """
    oe.require(oe.sha(main[0xce0dad:0xce14d5]) ==
               "8450ba575b9213b11b20daefb05a3d306b36511cee92466c4d44baa29b1421de",
               "Unexpected shutter/aperture display code")
    # Inline AM33, same 40-byte span. a3 points at Tv. Values above 1
    # skip the control, just as in the original. The native upper limit
    # already works. Our lower limit is 4 s (number 400, unit 2).
    # A reciprocal 1/4 s has the same number but unit 0.
    tv = bytes.fromhex(
        "f8 43 09 a0 01 c5 0b "     # read up flag, skip to ce109c if >1
        "5c 24 dd 33 a7 0e 00 e0 10 "  # (36,sp) -> a0, call dcb7c8
        "f8 43 0a a0 01 c5 5c "     # read down flag, skip to ce10fd if >1
        "f8 07 00 fa c9 90 01 c9 0a "  # number != 400 -> ce10b4 (normal draw)
        "f8 47 07 a5 02 c8 42 cb"   # seconds -> ce10f3 (hide), else fall through
    )
    return [
        (0xce108c, bytes(main[0xce108c:0xce10b4]), tv),
        (0xce146c, b"\x00", b"\xcb"),  # Av left: nop instead of clearing d0
        # Av right: load the existing widget, branch past the forced clear
        # to dcb7c8. The separate panel-hide path still clears d0 at ce14c6.
        (0xce147b, bytes.fromhex("c8 49 ca 47"), bytes.fromhex("5c 28 ca 4a")),
    ]


def flash_selectors(main):
    """Route the M UI to the same flash choices that the E145 capture rules read.

    Exposure mode 6 has key 2 in each of these four lookup tables. The
    original UI routes it to settings 1458/1466, but the rules for M read
    1457/1465 (as in P/A). Reuse each table's existing default destination.
    Never change a shared handler or a different mode's dispatch slot.
    """
    edits = []
    for row, old, target in (
        (0x10b4088, 0xd2c053, 0xd2c08c),  # flash mode, display
        (0x10b4108, 0xd2c32e, 0xd2c396),  # flash mode, edit
        (0x10b4188, 0xd2c43d, 0xd2c464),  # manual flash power, display
        (0x10b4208, 0xd2c713, 0xd2c756),  # manual flash power, edit
    ):
        oe.require(struct.unpack_from("<II", main, row) == (2, oe.BASE + old),
                   f"Unexpected M flash selector at {row:#x}")
        fallback = struct.unpack_from("<II", main, row + 0x28)
        oe.require(fallback == (0, oe.BASE + target), f"Unexpected fallback at {row:#x}")
        edits.append((row + 4, struct.pack("<I", oe.BASE + old), struct.pack("<I", fallback[1])))
    return edits


def shutter_callbacks(main):
    """Replace only the two existing AM33 Tv adjustment callbacks, in place.

    The stock handlers call 0x2dda41, which forwards to 0x1f447b (identity).
    Keep both entry points, original read/write APIs and the zero return.
    No code relocation, change to general property limits, or extra ROM space.
    Tv is trunc(k*256/3), with k from -6 (4 s) to 33 (1/2000 nominal).
    Since 3*Tv - 256*k is within [-2,2], (3*Tv + 3) >> 8 recovers k
    for either sign. The low byte of each direction constant is also
    the divisor 3, saving one instruction byte for sign-extending Tv.
    """
    original = bytes(main[DIAL_UP:HANDLER_END])
    oe.require(oe.sha(original) == HANDLER_SHA, "Unexpected shutter callbacks")
    code = bytearray()

    def call(target, mask=0, frame=4):
        code.extend(struct.pack("<BhBB", 0xcd, target - DIAL_UP - len(code), mask, frame))

    # Both entries allocate two stack words, one for a return address and
    # one for the signed direction. No callee-saved register is used here.
    code.extend(bytes.fromhex("2d 03 01  f8 fe f8  46 04  80 18"))  # +259, save, id 24
    call(0x28f1a5)                                                 # read mode
    code.extend(bytes.fromhex("a0 06 c9 32  80 04"))               # mode != M -> done
    call(0x28f1a5)                                                 # read Tv
    code.extend(bytes.fromhex("18 81 e0 e4  59 04  e4  15 ca 07")) # sign extend, 3*Tv + direction, divisor
    oe.require(DIAL_UP + len(code) == DIAL_DOWN, "Moved decrement entry")
    code.extend(bytes.fromhex("2d 03 ff ca dc"))                   # -253, share prologue
    code.extend(bytes.fromhex("f8 c8 08"))                         # arithmetic shift by 8
    code.extend(bytes.fromhex("a0 fa c0 15  a0 21 c1 11"))         # only k'=-6..33
    code.extend(bytes.fromhex("f8 c0 08 f2 d0 f2 64 81 80 04"))    # d1=k'*256/3, id 4
    call(0x28faab, 0xf0, 20)                                       # native setter
    code.extend(bytes.fromhex("00 df 00 08"))                      # return 0, restore sp
    oe.require(len(code) == len(original) - 1, "Wrong handler size")
    return DIAL_UP, original[:-1], bytes(code)


def apply_changes(payload, edits):
    """Validate all expected bytes in the stock payload before editing any."""
    ordered = sorted(edits, key=lambda item: item[0])
    end = 0
    for offset, before, after in ordered:
        oe.require(type(offset) is int and offset >= end, "Invalid or overlapping offset")
        oe.require(isinstance(before, bytes) and isinstance(after, bytes)
                   and len(before) == len(after) and before != after,
                   "Expected distinct, equal-length byte strings")
        end = offset + len(before)
        oe.require(end <= len(payload) and payload[offset:end] == before,
                   f"Unexpected payload data at {offset:#x}")
    for offset, _, after in ordered:
        payload[offset:offset + len(after)] = after


def update(image, start, end, decoded, edits):
    apply_changes(decoded, edits)
    for offset, _, after in edits:
        for i, value in enumerate(after, offset):
            block, lane = divmod(i, 16)
            image[start + 32 + 16 * block + oe.ORDER[lane]] = value ^ 0xff
    subtotal = oe.sum32(image[start:start+32]) + oe.sum32(decoded) + oe.sum32(image[end-32:end-4])
    struct.pack_into("<I", image, end - 4, (-subtotal) & 0xffffffff)


def build(source=oe.ZIP, *, arrows=False):
    """Accept exactly the E145 1103 firmware supplied for this project."""
    with zipfile.ZipFile(source) as archive:
        oe.require(archive.namelist().count(oe.MEMBER) == 1, "Expected one E145 member")
        entry = archive.getinfo(oe.MEMBER)
        oe.require(entry.file_size == SIZE, "Unexpected BIN size")
        image = bytearray(archive.read(entry))
    oe.require(oe.sha(image) == oe.BIN_SHA, "Unexpected BIN SHA-256")
    parts = oe.components(image)
    meta, main = next(parts)
    res_meta, resource = next(parts)
    parts.close()
    oe.require(meta["kind"] == "0100" and meta["build"] == "1103" and
               meta["sha256"] == MAIN_SHA and len(main) + 64 == MAIN_END,
               "Unexpected main component")
    oe.require(res_meta["kind"] == "0101" and res_meta["sha256"] == RESOURCE_SHA
               and len(resource) + 64 == RES_END - MAIN_END, "Unexpected resources")
    icons, art = mode_icon.changes(main, resource)
    edits = [REMAP, shutter_callbacks(main), *flash_selectors(main), *icons]
    if arrows:
        edits.extend(exposure_arrows(main))
    update(image, 0, MAIN_END, main, edits)
    update(image, MAIN_END, RES_END, resource, art)

    # Re-read all five components of the encoded output, including OE checks.
    kinds = []
    for record, raw in oe.components(image):
        kinds.append(record["kind"])
        if record["kind"] == "0100":
            oe.require(raw == main, "0100 round-trip failed")
        if record["kind"] == "0101":
            oe.require(raw == resource, "0101 round-trip failed")
    oe.require(kinds == ["0100", "0101", "0106", "0103", "0102"], "Wrong OE layout")
    return image


def save_exact(path, data):
    try:
        with path.open("xb") as output:
            output.write(data)
    except FileExistsError:
        if path.is_symlink() or not path.is_file():
            raise
    oe.require(path.read_bytes() == data, f"Refusing to replace different file at {path}")
    return path


def package(image, directory=DIST, *, arrows=False):
    """Keep the camera's expected filename inside the archive only."""
    digest = ARROWS_BIN_SHA if arrows else TESTED_BIN_SHA
    name = NAME + "-arrows" if arrows else NAME
    oe.require(oe.sha(image) == digest, "Not the emulator-tested build")
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(zipfile.ZipInfo("DCOLYMP/"), b"")
        z.writestr(zipfile.ZipInfo(oe.MEMBER), image, compress_type=zipfile.ZIP_DEFLATED)
    with zipfile.ZipFile(buf) as z:
        oe.require(z.read(oe.MEMBER) == image, "ZIP verification failed")
    path = save_exact(directory / f"{name}-{digest[:12]}.zip", buf.getvalue())
    return path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--arrows", action="store_true", help="Show M-mode adjustment directions")
    args = parser.parse_args()
    result = build(arrows=args.arrows)
    release = package(result, arrows=args.arrows)
    print(f"Experimental. No physical camera validation.\n{release}")
    print("BIN SHA256", oe.sha(result))
    print("ZIP SHA256", oe.sha(release.read_bytes()))
