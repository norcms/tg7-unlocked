"""Reassemble trap.s with GNU binutils 2.44 built for mn10300-elf."""
from pathlib import Path
import hashlib
import json
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent


def sources():
    return {p: hashlib.sha256((HERE / p).read_bytes()).hexdigest() for p in ('trap.s', 'trap.ld')}


def assemble(build):
    with tempfile.TemporaryDirectory() as work:
        def run(tool, *args):
            return subprocess.check_output([build / tool, *args], cwd=work)
        run('gas/as-new', '-o', 'trap.o', HERE / 'trap.s')
        run('ld/ld-new', '--no-relax', '-T', HERE / 'trap.ld', 'trap.o', '-o', 'trap.elf')
        symbols = {}
        for line in run('binutils/nm-new', '-n', 'trap.elf').decode().splitlines():
            address, kind, name = line.split()
            if kind == 'T' and name.endswith('_entry'):
                symbols[name] = int(address, 16)
        code = {}
        for section in ('keys', 'sensor', 'logic', 'gui'):
            run('binutils/objcopy', '-O', 'binary', '-j', '.' + section, 'trap.elf', section)
            code[section] = (Path(work) / section).read_bytes().hex()
    return dict(sources=sources(), symbols=symbols, code=code)


if __name__ == '__main__':
    image = assemble(Path(sys.argv[1]).resolve())
    (HERE / 'code.json').write_text(json.dumps(image, indent=2) + '\n')
