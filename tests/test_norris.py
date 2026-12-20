"""Norris release contract: one version, two editions, OEM metadata intact."""

import json
import struct
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from tools import analyze as oe
from tools import build_a_to_m as base
from tools import build_manta as manta
from tools import build_norris as norris
from tools import mf_peaking, trap_focus


def read_bin(path):
    with zipfile.ZipFile(path) as z:
        return z.read(oe.MEMBER)


class TestNorris(unittest.TestCase):
    def test_paired_images(self):
        release = json.loads(norris.MANIFEST.read_text())
        pair = norris.build_pair(release["version"])
        self.assertEqual(norris.manifest(release["version"], pair), release)
        self.assertTrue(pair["om"][0][:0x5760000] == pair["manta"][0][:0x5760000])
        oem = read_bin(oe.ZIP)
        self.assertEqual(oe.sha(oem), oe.BIN_SHA)
        for key, sha in (("om", base.ARROWS_BIN_SHA), ("manta", manta.V1_ARROWS_SHA)):
            with self.subTest(key=key):
                prior, = base.DIST.glob(f"*-{sha[:12]}.zip")
                before = read_bin(prior)
                self.assertEqual(oe.sha(before), sha)
                image, pictures = pair[key]
                self.assertEqual(len(image), len(oem))
                self.assertEqual(set(pictures), {22, 23, 24})
                # Reverse the exact TF edits first. The resulting executable
                # must match 1.0.3 and the GUI must match the arrow build.
                (_, old_code), = oe.components(before[:base.MAIN_END])
                (_, old_gui), = oe.components(before[base.MAIN_END:base.RES_END])
                (_, code), (_, gui) = oe.components(image[:base.RES_END])
                self.assertEqual(oe.sha(old_code), mf_peaking.BASE_MAIN)
                self.assertEqual(oe.sha(code), "cb3cf84be8bb3ea20e8b6278c4e6325c055e6acf5caf2ee8265891e5d94e2044")
                self.assertEqual(oe.sha(gui), "3d69a5fce10d85081aedb81da897834298b5e8c54a1148988c62c1a6247ee0be")
                peaking = old_code.copy()
                base.apply_changes(peaking, mf_peaking.changes(peaking))
                code_edits, art_edits = trap_focus.changes(peaking, old_gui, oe.sha)
                for data, edits in [(code, code_edits), (gui, art_edits)]:
                    base.apply_changes(data, [(offset, new, old) for offset, old, new in edits])
                self.assertTrue(code == peaking and gui == old_gui)
                self.assertEqual(oe.sha(code), trap_focus.MAIN)
                for start, end in mf_peaking.SPANS.items():
                    self.assertNotEqual(code[start:end], old_code[start:end])
                    code[start:end] = old_code[start:end]
                self.assertTrue(code == old_code)
                self.assertTrue(before[base.RES_END:0x57cc800] == image[base.RES_END:0x57cc800])
                self.assertTrue(before[0x57d6600:-4] == image[0x57d6600:-4])
                for start, end in zip((0, 0x1380000, 0x2840000, 0x5140000, 0x5760000),
                                      (0x1380000, 0x2840000, 0x5140000, 0x5760000, len(oem))):
                    self.assertEqual(image[start:start+32], oem[start:start+32])
                    self.assertEqual(image[end-32:end-4], oem[end-32:end-4])
                (_, raw), = oe.components(image[0x5760000:])
                (_, old), = oe.components(before[0x5760000:])
                for idx in pictures:
                    addr, size = struct.unpack_from("<II", raw, idx * 16)
                    start = addr - 0x467a0020
                    jpeg = pictures[idx]
                    self.assertLessEqual(len(jpeg), size)
                    self.assertEqual(jpeg[-2:], b"\xff\xd9")
                    self.assertEqual(jpeg[136:589], old[start+136:start+589])
                    self.assertTrue(raw[start:start+size] == jpeg.ljust(size, b"\0"))
                    self.assertNotEqual(jpeg, old[start:start+size].rstrip(b"\0"))
                    self.assertTrue(jpeg[589:-2].replace(b"\xff\0", b"").count(255) == 0)
                with tempfile.TemporaryDirectory() as tmp:
                    path = norris.package(image, key, release, Path(tmp))
                    self.assertTrue(read_bin(path) == image)
                    with self.assertRaises(ValueError):
                        norris.package(before, key, release, Path(tmp))

    def test_next_release_and_rebuild(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            lock = root / "norris.json"
            lock.write_bytes(norris.MANIFEST.read_bytes())
            previous = json.loads(lock.read_text())
            args = dict(lock=lock, directory=root / "dist", previews=root / "preview")
            paths = norris.publish(advance=True, **args)
            current = json.loads(lock.read_text())
            self.assertEqual(current["version"], norris.next_version(previous["version"]))
            self.assertEqual(set(paths), {"om", "manta"})
            for key, path in paths.items():
                data = read_bin(path)
                self.assertEqual(oe.sha(data), current["bin_sha256"][key])
                self.assertNotEqual(oe.sha(data), previous["bin_sha256"][key])
            self.assertEqual(norris.publish(**args), paths)
            self.assertEqual(json.loads(lock.read_text()), current)
            with patch.object(norris, "package", side_effect=OSError("no output")):
                with self.assertRaises(OSError):
                    norris.publish(advance=True, **args)
            self.assertEqual(json.loads(lock.read_text()), current)

    def test_reject_bad_counter(self):
        self.assertEqual(norris.next_version("1.0.9"), "1.0.10")
        for bad in ("1.1", "v1.0.0", "1.0.01", "-1.0.1", "1.2.3x"):
            with self.assertRaises(ValueError):
                norris.next_version(bad)


if __name__ == "__main__":
    unittest.main()
