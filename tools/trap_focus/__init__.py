"""E145 Trap Focus. Link only into the loaded tail padding of OEM sections."""
from itertools import groupby
import json
import struct
from .assemble import HERE, sources

MAIN = '05bad496f402daa8f5d7914d17928b87f9fc0c4b09e133403403e14b7fbf4f40'
RES = '2de9dcded0350d60389945b4dd057602e8530b91395164d7adf0c86118e602e4'
BASE = 0x60021020
# section, padded file offset, original end immediate in 0100, end offset
REGIONS = {
    'keys': (1, 0x1f6e40, 0x22168, 0x1f6fe0),
    'sensor': (4, 0x610440, 0x22178, 0x6107e0),
    'logic': (5, 0xac41c0, 0x22180, 0xac47e0),
    'gui': (6, 0x1168ba0, 0x22188, 0x1168fe0),
}
SITES = {
    'key_entry': (0x109114, 'fca954271ca282'),
    'sensor_entry': (0x5b0835, '5e14fad20104'),
    'drive_entry': (0xdbc106, 'fca0480fa561'),
    'draw_entry': (0xc4aa56, 'fab180031819'),
    'refresh_entry': (0xd93675, '00422480214220'),
}
MENU_SITES = {
    'flags_entry': (0xd29e37, '5c18f060e0'),
    'values_entry': (0xd29e65, '5c1808f0608b54'),
    'items_entry': (0xd28dbb, '00fa729800'),
    'highlight_entry': (0xd437cc, '5954a7c805'),
    'caption_entry': (0xc58157, '5c14fa608200'),
}
STATE = 0x1f6f60
ART = 0x2e8208
FONT = {'T': (7,2,2,2,2), 'F': (7,4,6,4,4),
        '0': (7,5,5,5,7), '1': (2,6,2,2,7), '2': (7,1,7,4,7),
        '3': (7,1,7,1,7), '4': (5,5,7,1,1), '5': (7,4,7,1,7),
        '6': (7,4,7,5,7), '7': (7,1,2,2,2), '8': (7,5,7,5,7), '9': (7,5,7,1,7),
        'A': (2,5,7,5,5), 'L': (4,4,4,4,7),
        'R': (6,5,6,5,5), 'E': (7,4,6,4,7),
        '^': (2,7,2,2,2), '-': (0,0,7,0,0), '?': (7,1,2,0,2),
        '+': (0,2,7,2,0), '.': (0,0,0,0,2), '*': (0,5,2,5,0)}
SWITCH = {'O': (14,17,17,17,17,14), 'N': (17,25,21,21,19,17), 'F': (31,16,30,16,16,16)}


def bitmap(resource, label, slot):
    # Keep the original outer border, including the selected yellow gradient.
    selected = slot == 0 or (slot == 1 and label == 'ON')
    start, size, w, h = (0x810d6c, 1089, 64, 48) if selected else (0x3bca8, 588, 50, 38)
    if slot >= 4:
        start, size, w, h = (0x2e7220, 996, 54, 54)
    raw = resource[start:start+size]
    pixels = []
    for pos in range(4, size, 8):
        word = int.from_bytes(raw[pos:pos+8], 'little')
        for i in range(5):
            token = (word >> (12*i)) & 4095
            pixels.extend([token >> 4] * (1 + (token & 15)))
    pixels = pixels[:w*h]
    if len(pixels) != w*h or raw[3] != 11:
        raise ValueError('Unexpected single frame bitmap')
    def text(s, top, scale, color, font=FONT, width=3):
        left = (w - ((width+1)*len(s)-1)*scale)//2
        for c in s:
            for row, bits in enumerate(font[c]):
                for col in range(width):
                    if bits & (1 << (width-col-1)):
                        for y in range(top + row*scale, top + (row+1)*scale):
                            x = left + col*scale
                            pixels[y*w+x:y*w+x+scale] = [color]*scale
            left += (width+1)*scale
    if slot >= 4:
        # Preserve the M letter and frame at the top. Use a separate black
        # strip for the live state, visible when half-press hides other icons.
        old = pixels.copy()
        for y in range(1, h-1):
            pixels[y*w:(y+1)*w] = (old[(y*53//33)*w:(y*53//33+1)*w]
                                    if y < 33 else [0]+[16]*52+[0])
        text(label, 35, 3, 4)
    elif label == "TF" and slot < 2:
        scale = 4 if selected else 3
        for y in range(10, h-10):
            border = 12 if selected else 9
            pixels[y*w+border:(y+1)*w-border] = [16]*(w-2*border)
        text(label, (h-5*scale)//2, scale, 4)
    elif selected:
        text('^TF', 12, 2, 4)
        text(label, 24, 2, 4, SWITCH, 5)
    else:
        for y in range(9, h-9):
            pixels[y*w+9:(y+1)*w-9] = [16]*(w-18)
        scale = 3 if len(label) == 2 else 2
        text(label, (h-5*scale)//2, scale, 4)
    tokens = []
    for y in range(h):
        for color, run in groupby(pixels[y*w:(y+1)*w]):
            length = len(list(run))
            while length:
                n = min(16, length)
                tokens.append((color << 4) | (n-1))
                length -= n
    out = bytearray(raw[:4])
    for i in range(0, len(tokens), 5):
        group = tokens[i:i+5]
        out.extend(sum(t << (12*j) for j,t in enumerate(group)).to_bytes((12*len(group)+7)//8, 'little'))
    return bytes(out)


def changes(main, resource, digest, *, version=(1, 0, 10)):
    if digest(main) != MAIN or digest(resource) != RES:
        raise ValueError('Expected a Norris 1.0.3 executable and resources')
    live = version >= (1, 0, 9)
    video = version >= (1, 0, 10)
    archived = max(version, (1, 0, 7))
    code_file = 'code.json' if video else 'code-{}.json'.format('.'.join(map(str, archived)))
    image = json.loads((HERE / code_file).read_text())
    if video and image['sources'] != sources():
        raise ValueError('Reassemble the Trap Focus code first')
    # Earlier releases have fixed section addresses and archived controller
    # bytes. 1.0.5 and 1.0.6 shared a controller but had different drive UIs.
    if version < (1, 0, 7):
        revision = '1.0.4' if version == (1, 0, 4) else '1.0.6'
        image['code']['logic'] = (HERE / f'logic-{revision}.hex').read_text().strip()
        ui_revision = '1.0.5' if version < (1, 0, 6) else '1.0.6'
        previous = json.loads((HERE / f'gui-{ui_revision}.json').read_text())
        image['code']['gui'] = previous['gui']
        image['symbols'] = previous['symbols']
    sites = SITES.copy()
    if live:
        # display_update_through_image after the two address copies.
        sites['live_entry'] = (0x1eeae5, '004224581c')
        # Check the through-image pool count, base and block size.
        if (main[0x3c5886:0x3c588a] != bytes.fromhex('80044204')
                or main[0x3c5899:0x3c58ae] != bytes.fromhex('fcdccc01f08ffccc409386acfccd002c8f00250007')):
            raise ValueError('Unexpected E145 live view buffer pool')
    if video:
        # The display queue requests 0x0a00. Confirm the constructor, MM
        # table and acquire/release entries before linking the new path.
        for pos, expected in (
            (0x2f4314, '2c000af89328'),
            (0x3c5901, '800542040042082c8007420c2c3804421080024214'
                       'fcdcc84813a2fccc0098c3defccd00483f0025000acd5522a00c'),
            (0x4d2348, '000a0000c84813a2'),
            (0x3c54d6, '421800421cfaa25080'),
            (0x3c5605, '4220004218305080'),
        ):
            if not main.startswith(bytes.fromhex(expected), pos):
                raise ValueError('Unexpected E145 video memory manager')
    if version < (1, 0, 6):
        menu_labels = ('OFF', 'ON')
    else:
        sites.update(MENU_SITES)
        menu_labels = ('TF', 'TF')
    edits, art = [], []
    for name, (n, offset, end_word, end) in REGIONS.items():
        start, src, dest = struct.unpack_from('<III', main, 0x7278 + (n-1)*12)
        data = bytes.fromhex(image['code'][name])
        if not (start == dest == BASE + src - 0x41100020 and start <= offset+BASE
                and struct.unpack_from('<I', main, end_word)[0] == BASE + end
                and offset + len(data) <= (STATE if n == 1 else end)
                and main[offset:end] == b'\xff' * (end-offset)):
            raise ValueError('Unexpected E145 section boundaries or padding')
        edits.append((offset, b'\xff'*len(data), data))
    edits.append((STATE, b'\xff'*128, bytes(128)))
    for symbol, (site, old) in sites.items():
        expected = bytes.fromhex(old)
        jump = struct.pack('<Bi', 0xdc, image['symbols'][symbol]-BASE-site)
        edits.append((site, expected, jump.ljust(len(expected), b'\xcb')))
    # Freed by mode_icon.changes. The duplicated image descriptor still
    # points at its other copy. Do not touch the M badge or the image table.
    labels = (*menu_labels, 'TF-', 'TF', '...', 'REF', 'TF+', 'TF?', 'TF*')
    if version >= (1, 0, 7):
        labels += ('AFL',)
    def add_badge(offset, label, slot, capacity=2048):
        badge = bitmap(resource, label, slot)
        if len(badge) > capacity or offset + len(badge) > 0x2e7208 + 0xc120:
            raise ValueError('TF badge too big')
        art.append((offset, bytes(resource[offset:offset+len(badge)]), badge))
    for i, label in enumerate(labels):
        offset = ART + 4096*i
        add_badge(offset, label, i, 1024 if video else 2048)
        if video and i < 3:
            add_badge(offset + 1024, f'L{i+5}', 7, 1024)
        if version >= (1, 0, 8):
            # Second half of each slot, M badge format for all ten reasons.
            add_badge(offset + 2048, f'E{i}', 7)
    if live:
        for i in range(4):
            add_badge(ART + 0xa000 + i*1024, f'L{i+1}', 7, 1024)
    return edits, art
