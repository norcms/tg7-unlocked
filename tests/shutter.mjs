// Execute the exact compiled wheel callbacks from a rebuilt, decoded 0100.
// Host replacements cover only ordinary settings reads and the final write.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { R, PC, SP, D0, A0, resetCpu, step } from '../tools/vendor/om-emu/src/core/cpu.mjs';
import * as mem from '../tools/vendor/om-emu/src/core/mem.mjs';

const main = readFileSync(0);
assert([
  '3906b609f17fc20a088517e587f64d3543a9a2169b2c1be7749df95d79588904', // flash menu
  '8be6a5327890264cbdbf00d1e33022204b940527842883770d5bf2e052770a0e', // arrows
].includes(createHash('sha256').update(main).digest('hex')), 'Unexpected 0100 block');
const base = 0x60021020;
const stack = 0x60018000;
mem.initMemory(0x2000000);
mem.addRegion({ base: 0x60000000, size: 0x2000000, kind: mem.K_RAM, off: mem.DRAM_OFF });
mem.dbgWrite(base, main);
const ret = base + 0x10000;
// Use the firmware's own Tv table as an independent reference for rounding.
const tv = k => Math.trunc(k * 256 / 3);
const values = Array.from({length: 69}, (_, i) => main.readInt16LE(0x4709ea + 2 * i));
const stops = Array.from({length: 40}, (_, i) => tv(i - 6));
assert.deepEqual(values.filter(x => x >= -512 && x <= 2816 && ![1173, 1429].includes(x)), stops);

function simulate(mode, current, dir) {
  resetCpu(64);
  R[SP] = stack;
  R[PC] = base + (dir > 0 ? 0x292563 : 0x292587);
  mem.st32(stack, ret);
  const preserved = [D0 + 2, D0 + 3, A0 + 2, A0 + 3];
  for (const i of preserved) R[i] = 0x123400 + i;
  const writes = [];
  for (let left = 64; left > 0 && R[PC] !== ret; left--) {
    const pc = R[PC] - base;
    assert(pc >= 0x292563 && pc < 0x2925ab);
    if (main[pc] === 0xcd) {
      const target = pc + main.readInt16LE(pc + 1);
      if (target === 0x28f1a5) {
        assert([4, 24].includes(R[D0]));
        R[D0] = R[D0] === 24 ? mode : current;
      } else {
        assert.equal(target, 0x28faab);
        assert.equal(R[D0], 4);
        writes.push(R[D0 + 1]);
        R[D0] = 0;
      }
      R[D0 + 1] = 0x1749; // scratch register may be clobbered
      R[PC] += 5;
    } else step();
  }
  assert.equal(R[PC], ret);
  assert.equal(R[SP], stack);
  assert.equal(R[D0], 0);
  for (const i of preserved) assert.equal(R[i], 0x123400 + i);
  return writes;
}

let cases = 0;
for (const mode of [3, 4, 5, 6, 7, 24, 50, 76]) {
  for (let k = -6; k <= 33; k++) {
    for (const dir of [-1, 1]) {
      const expect = mode === 6 && k + dir >= -6 && k + dir <= 33 ? [tv(k + dir)] : [];
      // An unsigned halfword load of a slow setting must behave identically.
      for (const current of new Set([tv(k), tv(k) & 0xffff])) {
        assert.deepEqual(simulate(mode, current, dir), expect);
        cases++;
      }
    }
  }
}
for (const sentinel of [-32768, -32767, 32767]) {
  for (const dir of [-1, 1]) {
    assert.deepEqual(simulate(6, sentinel, dir), []);
    cases++;
  }
}
console.log(cases, 'wheel callback cases passed');
