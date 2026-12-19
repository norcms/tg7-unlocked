"""Regression tests for the separate E145 Manta archive."""

import struct
import tempfile
import unittest
import zipfile
from pathlib import Path

from tools import analyze as oe
from tools import build_a_to_m as base
from tools import build_manta as manta


class TestManta(unittest.TestCase):
    def test_v1_arrows(self):
        for diagnostic in ("boot_test", "slot22_only"):
            with self.assertRaisesRegex(ValueError, "one diagnostic"):
                manta.build(arrows=True, **{diagnostic: True})
        image = manta.build(arrows=True)
        self.assertEqual(oe.sha(image), manta.V1_ARROWS_SHA)
        # The entire main component must match the tested arrow build.
        # Everything else, including all 11 logo slots, must match archived V1.
        with zipfile.ZipFile(base.DIST / f"{manta.NAME}-{manta.BIN_SHA[:12]}.zip") as z:
            v1 = z.read(oe.MEMBER)
        self.assertEqual(oe.sha(v1), manta.BIN_SHA)
        self.assertTrue(image[base.MAIN_END:] == v1[base.MAIN_END:])
        with zipfile.ZipFile(oe.ZIP) as z:
            stock = z.read(oe.MEMBER)
        self.assertEqual(oe.sha(stock), oe.BIN_SHA)
        # Recover the non-Manta arrow build by swapping only the JPEG section.
        self.assertEqual(oe.sha(image[:manta.START] + stock[manta.START:]), base.ARROWS_BIN_SHA)
        with tempfile.TemporaryDirectory() as temp:
            for other, arrows in ((v1, True), (image, False)):
                with self.assertRaisesRegex(ValueError, "Manta BIN"):
                    manta.package(other, temp, arrows=arrows)
            path = manta.package(image, temp, arrows=True)
            self.assertTrue(path.name.endswith("-manta-v1-arrows-67222f9f8635.zip"))
            with zipfile.ZipFile(path) as z:
                self.assertEqual(z.namelist(), ["DCOLYMP/", oe.MEMBER])
                self.assertTrue(z.read(oe.MEMBER) == image)

    def test_slot22_only_against_pre_manta_build(self):
        with self.assertRaisesRegex(ValueError, "one diagnostic"):
            manta.build(boot_test=True, slot22_only=True)
        image = manta.build(slot22_only=True)
        with tempfile.TemporaryDirectory() as temp:
            for test in (False, True):
                with self.assertRaisesRegex(ValueError, "Manta BIN"):
                    manta.package(image, temp, boot_test=test)
            path = manta.package(image, temp, slot22_only=True)
            self.assertTrue(path.name.endswith("-slot22-only-0933954edc97.zip"))
            with zipfile.ZipFile(path) as z:
                self.assertEqual(z.namelist(), ["DCOLYMP/", oe.MEMBER])
                self.assertTrue(z.read(oe.MEMBER) == image)
        with zipfile.ZipFile(base.DIST / f"{base.NAME}-{base.TESTED_BIN_SHA[:12]}.zip") as z:
            prior = z.read(oe.MEMBER)
        self.assertEqual(oe.sha(prior), base.TESTED_BIN_SHA)
        (_, original), = oe.components(prior[0x5760000:])
        (_, raw), = oe.components(image[0x5760000:])
        # This ID shares its factory contents with 667 and 687, not its location.
        pos, size = 0x6c7e0, 13312
        self.assertEqual(struct.unpack_from("<4I", raw, 22 * 16),
                         (0x467a0020 + pos, size, 0, 0))
        jpeg = (manta.ART / "compat" / "profile-22.jpg").read_bytes()
        self.assertEqual(len(jpeg), 12943)
        self.assertTrue(raw[pos:pos+size] == jpeg.ljust(size, b"\0"))
        self.assertTrue(raw[:pos+589] == original[:pos+589])
        self.assertTrue(raw[pos+len(jpeg)-2:] == original[pos+len(jpeg)-2:])
        start = 0x5760020 + pos
        self.assertTrue(image[:start] == prior[:start])
        self.assertTrue(image[start+size:-4] == prior[start+size:-4])

    def test_boot_test_preserves_shutdown_and_stock_profiles(self):
        image = manta.build(boot_test=True)
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaisesRegex(ValueError, "Manta BIN"):
                manta.package(image, temp)
            path = manta.package(image, temp, boot_test=True)
            self.assertTrue(path.name.endswith("-boot-test-df1b3ce75b58.zip"))
            with zipfile.ZipFile(path) as archive:
                self.assertEqual(archive.namelist(), ["DCOLYMP/", oe.MEMBER])
                self.assertTrue(archive.read(oe.MEMBER) == image)

        with zipfile.ZipFile(base.DIST / f"{manta.NAME}-{manta.BIN_SHA[:12]}.zip") as z:
            prior = z.read(oe.MEMBER)
        self.assertEqual(oe.sha(prior), manta.BIN_SHA)
        with zipfile.ZipFile(oe.ZIP) as z:
            stock = z.read(oe.MEMBER)
        self.assertEqual(oe.sha(stock), oe.BIN_SHA)
        (_, orig), = oe.components(stock[0x5760000:])
        (_, raw), = oe.components(image[0x5760000:])
        self.assertTrue(raw[:0x2fe0] == orig[:0x2fe0])
        # Restoring the eight candidate slots and the checksum must recover
        # the exact tested Manta build, including its working shutdown artwork.
        for idx in (20, 21, 666, 667, 668, 686, 687, 688):
            addr, size = struct.unpack_from("<II", orig, idx * 16)
            pos = addr - 0x467a0020
            old = orig[pos:pos+size]
            new = raw[pos:pos+size]
            eoi = old.index(b"\xff\xd9", 589)
            self.assertEqual(old[:589], new[:589])
            self.assertEqual(new.index(b"\xff\xd9", 589), eoi)
            self.assertEqual(old[eoi:], new[eoi:])
            self.assertNotEqual(old[589:eoi], new[589:eoi])
            start = 0x5760020 + pos
            slot = slice(start, start + size)
            self.assertNotEqual(image[slot], prior[slot])
            image[slot] = prior[slot]
        image[-4:] = prior[-4:]
        self.assertTrue(image == prior)

    def test_release(self):
        image = manta.build()
        with tempfile.TemporaryDirectory() as temp:
            path = manta.package(image, temp)
            with zipfile.ZipFile(path) as archive:
                self.assertEqual(archive.namelist(), ["DCOLYMP/", oe.MEMBER])
                self.assertTrue(archive.read(oe.MEMBER) == image)
        prior = base.DIST / f"{base.NAME}-{base.TESTED_BIN_SHA[:12]}.zip"
        with zipfile.ZipFile(prior) as archive:
            original = archive.read(oe.MEMBER)
        self.assertEqual(oe.sha(original), base.TESTED_BIN_SHA)
        self.assertEqual(len(image), len(original))
        self.assertEqual(oe.sha(image), manta.BIN_SHA)

        # Use fixed positions independent of the builder's resource directory.
        # Restore only the 11 allowed ranges and the checksum in the encoded BIN.
        (_, raw), = oe.components(image[0x5760000:])
        for width, length, offsets in (
            (640, 13312, (0x65de0, 0x6c7e0, 0x6fbe0, 0x57c3e0, 0x57f7e0, 0x647be0, 0x64afe0)),
            (720, 13824, (0x691e0, 0x72fe0, 0x582be0, 0x64e3e0)),
        ):
            jpeg = (manta.ART / f"manta-{width}x480.jpg").read_bytes()
            self.assertEqual(jpeg[:6], bytes.fromhex("ffd8 ffdb 0084"))
            self.assertEqual(jpeg[136:155], bytes.fromhex("ffc0 0011 08")
                             + struct.pack(">HH", 480, width)
                             + bytes.fromhex("03 012100 021101 031101"))
            self.assertEqual(jpeg[-2:], b"\xff\xd9")
            for pos in offsets:
                self.assertTrue(raw[pos:pos+length] == jpeg.ljust(length, b"\0"))
                start = 0x5760020 + pos
                slot = slice(start, start + length)
                self.assertNotEqual(image[slot], original[slot])
                image[slot] = original[slot]
        image[-4:] = original[-4:]
        self.assertTrue(image == original)

    def test_reject_unverified_input(self):
        with tempfile.TemporaryDirectory() as temp:
            wrong = Path(temp) / "manta-640x480.jpg"
            wrong.write_bytes((manta.ART / "manta-720x480.jpg").read_bytes())
            with self.assertRaisesRegex(ValueError, "640x480"):
                manta.changes(b"", Path(temp))
            with self.assertRaisesRegex(ValueError, "Manta BIN"):
                manta.package(b"truncated", temp)
            self.assertEqual(list(Path(temp).iterdir()), [wrong])


if __name__ == "__main__":
    unittest.main()
