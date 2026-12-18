"""Read-only OE analysis for the supplied OM SYSTEM TG-7 E145 1103 release.

Container reference: github.com/fishcu/oly_fw_analysis/blob/main/docs/format/CONTAINERS.md
Structure reference: github.com/flatpanda/om-emu/blob/main/docs/om1-settings-spec.md
Only the exact verified BIN layout is accepted. Never writes to the archive.
"""

import hashlib
import json
import struct
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ZIP = ROOT / "TG7-firmware-1.1-SD.zip"
MEMBER = "DCOLYMP/E1459999.BIN"
BIN_SHA = "61cb79cd7f5106484a5eee41c36fb6934ebfe2f3a25d3400aa5e7f37ea212994"
BASE = 0x60021020
ORDER = (1, 3, 0, 2, 6, 4, 7, 5, 11, 10, 9, 8, 13, 14, 12, 15)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sum32(data):
    if sys.byteorder == "little" and struct.calcsize("I") == 4:
        return sum(memoryview(data).cast("I")) & 0xffffffff
    return sum(x for x, in struct.iter_unpack("<I", data)) & 0xffffffff


def components(data):
    pos = 0
    while pos < len(data):
        head = data[pos:pos+32]
        addr, size, build, kind = struct.unpack_from("<IIHxxH", head, 8)
        end = pos + 64 + size
        require(head[:4] == b"OE\x14\x50" and size % 16 == 0 and end <= len(data),
                f"Invalid OE header at {pos:#x}")
        tail = data[end-32:end]
        require(head[:28] == tail[:28], f"Inconsistent OE trailer at {pos:#x}")
        src = data[pos+32:end-32].translate(bytes(range(255, -1, -1)))
        decoded = bytearray(size)
        for out, inp in enumerate(ORDER):
            decoded[out::16] = src[inp::16]
        check = (sum32(head) + sum32(decoded) + sum32(tail)) & 0xffffffff
        require(check == 0, f"OE checksum failed at {pos:#x}")
        record = dict(kind=f"{kind:04x}", bin_offset=hex(pos), header_address=hex(addr),
                      build=f"{build:04x}", payload_bytes=size, sum32=check, sha256=sha(decoded))
        if kind == 0x106:
            nested = []
            for idx in range(8):
                start, length = struct.unpack_from("<II", decoded, idx * 16)
                sub = start - addr - 32
                header = decoded[sub:sub+32]
                require(header[:4] == head[:4] and header == decoded[sub+length-32:sub+length],
                        "Unexpected nested resource")
                nested.append(dict(offset=hex(sub), length=length))
            record["nested_oe_headers"] = nested
        yield record, decoded
        pos = end


def table(d, at):
    setting, step, ptr, conv, n, width, flags = struct.unpack_from("<HHIIHHI", d, at)
    key, sub = struct.unpack_from("<HH", d, 0x47c91c + 4 * setting)
    fmt = {1: "B", 2: "h"}[width]
    values = struct.unpack_from(f"<{n//width}{fmt}", d, ptr - BASE)
    row = dict(descriptor=hex(at), id=setting, property=hex(key), sub=sub, selector=step,
               flags=hex(flags), offset=hex(ptr-BASE), values=values)
    if conv:
        row["conversion"] = struct.unpack_from(f"<{n//width}I", d, conv - BASE)
    return row


def mode_info(d, index):
    mode, sub, ptr, count, _ = struct.unpack_from("<HHIHH", d, 0x429d7c + 12 * index)
    settings = dict(struct.iter_unpack("<HxxI", d[ptr-BASE:ptr-BASE+8*count]))
    m, s, p, n, _ = struct.unpack_from("<HHIHH", d, 0x44f40c + 12 * index)
    require((m, s) == (mode, sub) and settings[24] == mode, "Mode table mismatch")
    slots = {key: slot for key, slot, _ in struct.iter_unpack("<HBB", d[p-BASE:p-BASE+4*n])}
    return dict(mode=mode, sub=sub, defaults=hex(ptr-BASE), recall=hex(p-BASE),
                default_values={i: settings[i] for i in (24, 26, 43)},
                recall_slots={i: slots[i] for i in (3, 4, 6, 33, 34)})


def main_evidence(d):
    names = {}
    for i in range(19):
        code, p = struct.unpack_from("<II", d, 0x1334b8e + 8*i)
        names[code] = d[p-BASE:d.index(0, p-BASE)].decode("ascii")
    dial = struct.unpack_from("<I", d, 0x108e7c)[0] - BASE
    codes = struct.unpack_from("<10I", d, dial)
    require(codes[-1] == 0, "Dial list missing terminator")
    xml_sets = []
    pos = 0
    while True:
        pos = d.find(b'<?xml version="1.0"?><oishare>', pos)
        if pos < 0:
            break
        end = d.index(b"</oishare>", pos) + len(b"</oishare>")
        tree = ET.fromstring(d[pos:end])
        items = tree.findall("./cgi[@name='set_camprop']//cmd2[@name='propname']/param2")
        xml_sets.append(dict(offset=hex(pos), set_camprop=[x.get("name") for x in items]))
        pos = end
    return dict(base=hex(BASE), dial_offset=hex(dial), dial_codes=codes[:-1],
                dial_names=[names[i] for i in codes[:-1]], all_dial_labels=names,
                modes=[mode_info(d, i) for i in range(4)],
                settings=[table(d, at) for at in (0x473528, 0x47353c, 0x473550, 0x473564,
                                                 0x4735b4, 0x473604, 0x473f28, 0x473f3c)],
                lens_av_offsets=struct.unpack_from("<6h", d, 0x191664),
                zoom_base_av=struct.unpack_from("<101h", d, 0x66bc4),
                remote=xml_sets)


def analyze():
    with zipfile.ZipFile(ZIP) as z:
        info = z.getinfo(MEMBER)
        require(info.file_size == 102105088, "Unexpected BIN size")
        data = z.read(info)
    require(sha(data) == BIN_SHA, "Different build. Do not reuse these offsets.")
    result = dict(zip_sha256=sha(ZIP.read_bytes()), member=MEMBER, bin_sha256=sha(data),
                  bin_crc32=f"{info.CRC:08x}", bin_bytes=len(data), components=[])
    out = ROOT / "analysis"
    raw = out / "decoded"
    raw.mkdir(parents=True, exist_ok=True)
    for entry, content in components(data):
        result["components"].append(entry)
        kind = entry["kind"]
        (raw / f"{kind}.raw").write_bytes(content)
        if kind == "0100":
            result["main"] = main_evidence(content)
        if kind == "0101":
            labels = ["光圈先決", "快門先決", "手動拍攝", "手動設定光圈值及快門速度",
                      "Manual Shooting", "Set the Aperture and\r\nShutter Speed Manually"]
            result["ui_utf16le_offsets"] = {s: hex(content.index(s.encode("utf-16le"))) for s in labels}
        print(f"{kind}  {len(content):>9} bytes  OE sum OK  {entry['sha256']}")
    (out / "manifest.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n",
                                       encoding="utf-8")


if __name__ == "__main__":
    analyze()
