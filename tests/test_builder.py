"""Local regression checks for the exact E145 1103 build and source archive."""

import hashlib
import struct
import tempfile
import unittest
import zipfile
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from tools import analyze as oe
from tools import build_a_to_m as builder


def decode(data):
    # Physical lane -> logical index. Independent of the builder's permutation.
    buf = bytearray(len(data))
    inverse = (2, 0, 3, 1, 5, 7, 4, 6, 11, 10, 9, 8, 14, 12, 13, 15)
    for lane, logical in enumerate(inverse):
        buf[logical::16] = data[lane::16].translate(bytes(range(255, -1, -1)))
    return buf


class TestBuilder(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source_sha = oe.sha(oe.ZIP.read_bytes())
        cls.image = builder.build()

    def test_exact_edits(self):
        with zipfile.ZipFile(oe.ZIP) as archive:
            stock = archive.read(oe.MEMBER)
        self.assertEqual(oe.sha(stock), oe.BIN_SHA)
        self.assertEqual(oe.sha(self.image), builder.TESTED_BIN_SHA)
        self.assertEqual(len(stock), len(self.image))
        self.assertTrue(self.image[0x2840000:] == stock[0x2840000:])
        # Header, trailer metadata and every byte outside the declared edits
        # must match. Restore the changed ranges and verify against stock hashes.
        for start, end, edits, original_sha in (
            (0, 0x1380000, [(0x197834, 4), (0x292563, 71), (0x10ee910, 8),
                            (0x10b408c, 1), (0x10b410c, 1), (0x10b418c, 1), (0x10b420c, 1)],
             builder.MAIN_SHA),
            (0x1380000, 0x2840000, [(0x2e7208, 1020), (0x2f3338, 4), (0x2f454c, 4)],
             builder.RESOURCE_SHA),
        ):
            self.assertEqual(self.image[start:start+32], stock[start:start+32])
            self.assertEqual(self.image[end-32:end-4], stock[end-32:end-4])
            raw = decode(self.image[start+32:end-32])
            total = sum(word for part in (stock[start:start+32], raw, self.image[end-32:end])
                        for word, in struct.iter_unpack("<I", part))
            self.assertEqual(total % (2**32), 0)
            if start == 0:
                self.assertEqual(struct.unpack_from("<10I", raw, 0x197828),
                                 (10, 54, 53, 4, 1, 49, 42, 29, 60, 0))
                self.assertEqual(struct.unpack_from("<II", raw, 0x10ee910), (6, 0x47e))
                self.assertEqual(struct.unpack_from("<II", raw, 0x10ee7f0), (36, 0x496))
            else:
                self.assertEqual(struct.unpack_from("<I", raw, 0x2f3338)[0], 0xa30a0994)
                self.assertEqual(struct.unpack_from("<I", raw, 0x2f454c)[0], 0xa3377a28)
                self.assertEqual(struct.unpack_from("<4H", raw, 0x2e7208), (14, 54, 54, 8))
            old = decode(stock[start+32:end-32])
            for offset, length in edits:
                region = slice(offset, offset + length)
                self.assertTrue(raw[region] != old[region])
                raw[region] = old[region]
            self.assertEqual(hashlib.sha256(raw).hexdigest(), original_sha)

    def test_m_flash_tables(self):
        main = decode(self.image[32:builder.MAIN_END-32])
        for row, pointer in ((0x10b4088, 0x60d4d0ac), (0x10b4108, 0x60d4d3b6),
                             (0x10b4188, 0x60d4d484), (0x10b4208, 0x60d4d776)):
            self.assertEqual(struct.unpack_from("<II", main, row), (2, pointer))
            self.assertEqual(struct.unpack_from("<II", main, row + 0x28), (0, pointer))
            self.assertNotEqual(struct.unpack_from("<I", main, row - 4)[0], pointer)
        # Byte-for-byte reproducibility of the previous 4s BIN after reversing
        # just four table bytes and its additive checksum.
        prior = bytearray(self.image)
        for pos, value in ((0x10b408c, 0x73), (0x10b410c, 0x4e),
                           (0x10b418c, 0x5d), (0x10b420c, 0x33)):
            prior[pos + 33] = value ^ 0xff  # decoded lane 12 maps to lane 13
        prior[0x137fffc:0x1380000] = bytes.fromhex("28 f0 37 5a")
        self.assertEqual(oe.sha(prior), "f2517bc12afc5d2e6dfb4fea0e2a96b7547597d1898794dfae7500ce498b3fcb")
        for pos in (0x10b4088, 0x10b4108, 0x10b4188, 0x10b4208):
            for field in (0, 4, 0x2c):
                main[pos+field] ^= 1
                with self.assertRaises(ValueError):
                    builder.flash_selectors(main)
                main[pos+field] ^= 1

    def test_adjustment_arrows(self):
        image = builder.build(arrows=True)
        self.assertEqual(oe.sha(image), builder.ARROWS_BIN_SHA)
        end = builder.MAIN_END
        self.assertTrue(image[:32] == self.image[:32])
        self.assertTrue(image[end-32:end-4] == self.image[end-32:end-4])
        self.assertTrue(image[end:] == self.image[end:])  # all resources, including both logos
        orig = decode(self.image[32:end-32])
        raw = decode(image[32:end-32])
        self.assertEqual(oe.sha(raw), "8be6a5327890264cbdbf00d1e33022204b940527842883770d5bf2e052770a0e")
        # The Tv code is shorter than the original, leaving room to check
        # the seconds unit in place. Its relocated call must still reach
        # the same native visibility setter with the same register mask.
        self.assertEqual(raw[0xce1095], 0xdd)
        self.assertEqual(0xce1095 + struct.unpack_from("<i", raw, 0xce1096)[0], 0xdcb7c8)
        self.assertEqual(raw[0xce109a:0xce109c], orig[0xce10a6:0xce10a8])
        for pos, length in ((0xce108c, 40), (0xce146c, 1), (0xce147b, 4)):
            region = slice(pos, pos + length)
            self.assertNotEqual(raw[region], orig[region])
            raw[region] = orig[region]
        self.assertTrue(raw == orig)
        orig[0xce10f5] ^= 1  # reject a changed hide path outside the edits
        with self.assertRaisesRegex(ValueError, "display code"):
            builder.exposure_arrows(orig)
        with tempfile.TemporaryDirectory() as directory:
            for other, arrows in ((self.image, True), (image, False)):
                with self.assertRaisesRegex(ValueError, "tested"):
                    builder.package(other, directory, arrows=arrows)
            path = builder.package(image, directory, arrows=True)
            self.assertTrue(path.name.endswith("-arrows-0683d2cccea3.zip"))
            with zipfile.ZipFile(path) as z:
                self.assertEqual(z.namelist(), ["DCOLYMP/", oe.MEMBER])
                self.assertTrue(z.read(oe.MEMBER) == image)

    def test_release(self):
        with tempfile.TemporaryDirectory() as directory:
            path = builder.package(self.image, directory)
            self.assertEqual(path.parent, Path(directory))
            with zipfile.ZipFile(path) as z:
                self.assertEqual(z.namelist(), ["DCOLYMP/", oe.MEMBER])
                self.assertTrue(z.read(oe.MEMBER) == self.image)
            self.assertEqual(builder.package(self.image, directory), path)
            path.write_bytes(b"existing file")
            with self.assertRaises(ValueError):
                builder.package(self.image, directory)
            self.assertEqual(path.read_bytes(), b"existing file")
            with self.assertRaisesRegex(ValueError, "tested"):
                builder.package(b"incorrect", directory)
        self.assertEqual(oe.sha(oe.ZIP.read_bytes()), self.source_sha)

    def test_wrong_source_fails(self):
        with patch.object(oe, "BIN_SHA", "0" * 64):
            with self.assertRaisesRegex(ValueError, "SHA-256"):
                builder.build()
        bad = BytesIO()
        with zipfile.ZipFile(bad, "w") as archive:
            archive.writestr(oe.MEMBER, b"truncated")
        with self.assertRaisesRegex(ValueError, "size"):
            builder.build(bad)

    def test_edit_guards(self):
        for edit in [(-1, b"a", b"A"), (3, b"d", b"D"), (5, b"fg", b"FG"),
                     (4, b"x", b"X"), (4, b"e", b"EF"), (4, b"e", b"e")]:
            buf = bytearray(b"abcdef")
            with self.subTest(edit=edit), self.assertRaises(ValueError):
                builder.apply_changes(buf, [(2, b"cd", b"CD"), edit])
            self.assertEqual(buf, b"abcdef")


if __name__ == "__main__":
    unittest.main()
