# OM-Emu CPU and memory

These four original source files and the MIT license are from
[flatpanda/om-emu, commit 8783d53](https://github.com/flatpanda/om-emu/tree/8783d53cc9b152bc587db4c8caedc8da89a35c22).
The upstream paths start with `emu/src/`. This copy starts with `src/`.
The upstream code and license text are unchanged.

- `src/core/cpu.mjs`
- `src/core/mem.mjs`
- `src/core/cpufaults.mjs`
- `src/util/hex.mjs`

The local test driver uses the single-instruction interpreter and memory helpers.
No complete camera model, boot environment or upstream firmware images are included.
