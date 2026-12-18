// Test a virtual replacement of the A position, entirely in the emulator.
// No image output. This does not simulate the GUI, full mode change or camera.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { R, PC, SP, D0, A0, resetCpu, step } from './vendor/om-emu/src/core/cpu.mjs';
import * as mem from './vendor/om-emu/src/core/mem.mjs';
import { trial } from './probe_exposure.mjs';

const fw = readFileSync(new URL('../analysis/decoded/0100.raw', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(fw), 'e52660cc0aad6057831d15f721c5d4bd159fc728cdbf78772a35ec11c33e8c47');
const base = 0x60021020, stack = 0x60018000;
const table = fw.readUInt32LE(0x108e7c);
assert.equal(table, fw.readUInt32LE(0x109010));
const names = new Map();
for (let i = 0; i < 19; i++) {
  const o = 0x1334b8e + i * 8;
  const start = fw.readUInt32LE(o + 4) - base;
  names.set(fw.toString('ascii', start, fw.indexOf(0, start)), fw.readUInt32LE(o));
}
const A = names.get('MODEDIAL_A'), M = names.get('MODEDIAL_M');
const positions = ['Movie', 'C2', 'C1', 'A', 'P', 'Auto', 'Scene', 'Microscope', 'Underwater'];
const aIndex = positions.indexOf('A');
const D1 = D0 + 1, D2 = D0 + 2, A1 = A0 + 1;
const { st8, st16, st32, ld8, ld32 } = mem;

function begin(remap) {
  mem.initMemory(0x3000000);
  for (const alias of [0x60000000, 0xa0000000]) {
    mem.addRegion({ base: alias, size: 0x3000000, kind: mem.K_RAM, off: mem.DRAM_OFF });
  }
  mem.addRegion({ base: 0, size: 0x10000, kind: mem.K_RAM, off: mem.LOW_OFF });
  mem.dbgWrite(base, fw);
  // Restore the two initialized data records used by these routines.
  mem.dbgWrite(0x61a2bae8, fw.subarray(0x223d88, 0x223d90));
  mem.dbgWrite(0x61a2fb28, fw.subarray(0x227dc8, 0x227dc8 + 24*6));
  assert.equal(ld32(0x61a2bae8), base + 0x1977e0);
  assert.equal(ld32(table + aIndex * 4), A);
  if (remap) st32(table + aIndex * 4, M);
}

function run(start, stop, setup, mocks = new Map()) {
  resetCpu(100000);
  R[SP] = stack;
  R[PC] = base + start;
  setup();
  for (let n = 0; n < 100000; n++) {
    const pc = R[PC] - base;
    if (pc === stop) return R[D0];
    assert(pc >= 0 && pc < fw.length, 'Unexpected PC ' + pc.toString(16));
    const op = fw[pc];
    if (op === 0xcd || op === 0xdd) {
      const target = pc + (op === 0xcd ? fw.readInt16LE(pc + 1) : fw.readInt32LE(pc + 1));
      if (mocks.has(target)) {
        R[D0] = mocks.get(target)();
        R[PC] += op === 0xcd ? 5 : 7;
        continue;
      }
    }
    step();
  }
  throw new Error('Instruction budget exceeded');
}

function readPosition(index) {
  st8(0xa21c27a0, index);
  const dial = run(0x108e41, 0x108e8e, () => {});
  // Reverse lookup of the same code must resolve to the original detent.
  const status = run(0x108fe9, 0x109085, () => {
    R[D0] = 3;
    R[D1] = 0x1901;
    R[A0] = stack + 64;
    R[A1] = stack + 65;
    st16(stack + 36, dial);
    st32(stack + 40, stack + 66);
    st8(stack + 64, 255);
  });
  assert.equal(status, 0);
  assert.equal(ld8(stack + 64), index);
  return dial;
}

function simulate(remap) {
  begin(remap);
  const codes = positions.map((_, i) => readPosition(i));
  const physical = codes[aIndex];
  const api = run(0x6a815a, 0x6a8160, () => { R[D0] = physical; });
  assert.equal(api, remap ? 12 : 10);
  const logical = run(0x75c972, 0x75c97b, () => { R[D0 + 3] = api; });
  assert.equal(physical, logical);
  // A synthetic idle state, currently in P. Exercise the native mapping,
  // recall loop and defaults. Stop before validation and persistence.
  const recall = new Map(), staged = new Map();
  const current = new Map([[41, 0], [26, 3], [109, 0], [459, 0]]);
  const mocks = new Map([
    [0x2ad2b3, () => { assert(current.has(R[D0])); return current.get(R[D0]); }],
    // No custom settings, lock operations or backup of the old mode.
    ...[0x294e4b, 0x294e7c, 0x292e1e, 0x292e5a, 0x292ed3, 0x2973bc].map(p => [p, () => 0]),
    [0x2ad750, () => {
      recall.set(R[D0], R[D1]);
      return new Map([[3, 768], [4, 2048], [6, 1536]]).get(R[D0]) ?? 0;
    }],
    [0x3de84, () => {
      assert.equal(R[D0], 35668);
      staged.set(R[D1], R[A1]);
      return 0;
    }],
  ]);
  run(0x28e634, 0x291e0f, () => { R[D2] = logical; }, mocks);
  assert.equal(recall.size, 1231);
  const mode = staged.get(24);
  assert.equal(mode, remap ? 6 : 4);
  assert.equal(staged.get(26), mode);
  assert.equal(staged.get(43), mode);
  assert.equal(recall.get(3), 1);
  assert.equal(recall.get(4), remap ? 1 : 0);
  const reverse = run(0x28e9f4, 0x28ea57, () => { R[D0] = staged.get(26); });
  assert.equal(reverse, physical);
  // Separate conversion slice. The intervening rules and commit are untested.
  run(0x2ad31d, 0x2ad35e, () => { R[D0] = 24; R[D1] = mode; });
  assert.equal(R[D0], 0xc011);
  assert.equal(R[A1], mode);
  const inputs = [R[A1], staged.get(4), staged.get(6), staged.get(3)];
  const exposure = [768, 1280, 1792].map(bv => trial(...inputs, bv));
  return { codes, physical, api, logical, mode, reverse, avSlot: recall.get(3), tvSlot: recall.get(4),
    settings: Object.fromEntries([3, 4, 6, 24, 26, 43].map(k => [k, staged.get(k)])), exposure };
}

const stock = simulate(false), virtual = simulate(true);
assert.deepEqual(stock.codes, [10, 54, 53, 2, 1, 49, 42, 29, 60]);
assert.deepEqual(virtual.codes, stock.codes.map(v => v === A ? M : v));
assert(virtual.exposure.every(x => x.manual));
assert(stock.exposure.every(x => !x.manual));
assert.equal(sha(fw), sha(readFileSync(new URL('../analysis/decoded/0100.raw', import.meta.url))));
console.log(JSON.stringify({
  scope: 'Emulator-only A to M remap. Separate input, API, settings staging and AE tests. No GUI or hardware.',
  positions, stock, virtual,
}, null, 2));
