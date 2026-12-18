"""TG-7 E145/1103 recording status icon. Offsets refer to decoded OE payloads."""

from itertools import groupby
import struct


def _bitmap():
    """Encode a 54-pixel M badge in OSD format 0x0b, matching the P/A palette."""
    # Transparent, white, two antialiasing levels, black.
    clear, white, light, dark, black = 0, 4, 5, 6, 16
    tokens = []
    for y in range(54):
        edge = min(y, 53 - y)
        half = [white] * 27
        if edge == 0:
            half = [clear] * 27
        elif edge == 1:
            half = [clear] * 3 + [black] * 24
        else:
            border = {2: [clear, clear, black, light], 3: [clear, black, light]}
            left = border.get(edge, [clear, black])
            half[:len(left)] = left
        if 10 <= y < 44:
            half[9:15] = [black] * 6
            # A 6.5-pixel diagonal on a quarter-pixel grid.
            start = 4 * 13 + y - 10
            for x in range(15, 27):
                coverage = min(4 * x + 4, start + 26) - max(4 * x, start)
                if coverage > 0:
                    half[x] = (light, dark, dark, black)[coverage - 1]
        for color, run in groupby(half + half[::-1]):
            length = len(list(run))
            while length:
                n = min(16, length)
                tokens.append((color << 4) | (n - 1))
                length -= n
    # Each little-endian word contains five 12-bit (palette, length-1) tokens.
    out = bytearray.fromhex("35 50 03 0b")
    for i in range(0, len(tokens), 5):
        group = tokens[i:i + 5]
        word = sum(t << (12 * k) for k, t in enumerate(group))
        out.extend(word.to_bytes((len(group) * 12 + 7) // 8, "little"))
    return bytes(out)


def changes(main, resource):
    """Return (0100 edits, 0101 edits) for the builder's verified stock payloads."""
    # The first match wins in the 52-row lookup at 0100:0xd3a0e7. Reuse the
    # shadowed row for M, retaining 0x24's identical mapping at the first row.
    table = 0x10ee7f0
    row = 0x10ee910
    old = struct.pack("<II", 0x24, 0x496)
    if main[table:table + 8] != old or main[row:row + 8] != old:
        raise ValueError("Unexpected recording icon map")
    main_edits = [(row, old, struct.pack("<II", 6, 0x47e))]

    # Two stock 814x558 bitmaps are byte-for-byte duplicates in image record
    # zero. Keep both descriptors and point the second at the first bitmap.
    # This frees room for M without growing any resource or changing code.
    first, second, length = 0x10174, 0x2e7208, 0xc120
    base = 0xa3091000 - 0x7e0  # record zero's DRAM address minus its 0101 offset
    for pos in (first, second):
        # 0xc11e bytes of bitmap data followed by two bytes of padding.
        expected = struct.pack("<4H4I", 14, 814, 558, 8, 0, 0xc11e, base + pos, 0)
        if resource[pos + length:pos + length + 24] != expected:
            raise ValueError("Unexpected bitmap descriptor")
    if resource[first:first + length] != resource[second:second + length]:
        raise ValueError("Expected duplicate bitmap data")
    icon = _bitmap()
    descriptor = struct.pack("<4H4I", 14, 54, 54, 8, 0, len(icon), base + second + 24, 0)
    badge = descriptor + icon
    # The capture lookup above and the secondary tables at 0100:0x10c7dc0
    # and 0x10c8390 use the same icon ID. It originally points to a blank.
    resource_edits = [
        (second, bytes(resource[first:first + len(badge)]), badge),
        (second + length + 16, struct.pack("<I", base + second), struct.pack("<I", base + first)),
        (0x2f3354 + 4 * 0x47e, struct.pack("<I", 0xa3383b60), struct.pack("<I", base + second)),
    ]
    return main_edits, resource_edits
