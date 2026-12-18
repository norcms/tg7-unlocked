// E145 imaging timing probe. This is a separate firmware fragment, NOT an
// uninterrupted sensor simulation. It tests whether the calibration and time
// conversion alone collapse nearby speeds. No device or firmware writes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trial } from '../tools/probe_exposure.mjs';
import { R, PC, SP, A0, D0, resetCpu, step, s16 } from '../tools/vendor/om-emu/src/core/cpu.mjs';
import * as mem from '../tools/vendor/om-emu/src/core/mem.mjs';

const fw = readFileSync(new URL('../analysis/decoded/0100.raw', import.meta.url));
const base = 0x60021020;
const ctx = 0x60013000, request = ctx + 256, packet = ctx + 512, cap = ctx + 768;
const { st32, st16, ld32, ld16 } = mem;

function commandField() {
  // Exercise the normal command construction up to (but not including) any
  // dispatch. Provide a blank command buffer instead of allocating a device.
  const job = ctx + 1536, command = job + 128;
  st32(job, ctx);
  st32(job + 4, request);
  resetCpu(128);
  R[SP] = 0x60018000;
  R[PC] = base + 0x55bb81;
  R[A0] = job;
  for (let n = 0; n < 128; n++) {
    const pc = R[PC] - base;
    if (pc === 0x55bb8a) {
      assert.equal(R[D0], 3);
      R[A0] = command;
      R[PC] += 5;
    } else if (pc === 0x55bc4a) {
      assert.equal(R[A0], command);
      assert.equal(ld16(command), 7);
      return ld32(command + 4) >>> 0;
    } else {
      assert(pc >= 0x55bb81 && pc < 0x55bc4a);
      step();
    }
  }
  throw new Error('Did not reach command boundary');
}

function timing(ready, index, flags) {
  // trial() has verified the original main and populated its mapped memory.
  // Connect its three results to a synthetic CAM caller. This deliberately
  // omits any intervening flash adjustments and the actual sensor driver.
  resetCpu(3000);
  R[PC] = base + 0x559bae;
  R[SP] = 0x60018000;
  R[A0] = ctx;
  mem.dbgWrite(ctx, new Uint8Array(2048));
  st32(ctx + 4, request);
  st32(ctx + 112, flags);
  st32(request, packet);
  st32(request + 8, cap);
  st32(cap, index);
  ready.forEach((v, i) => st16(packet + 6 + i * 2, v));
  const blocks = [ctx + 1024, ctx + 1280];
  const substitutes = new Map([
    [0x10e32a, () => { assert(blocks.length > 0); R[A0] = blocks.shift(); }],
    [0xe6fe0112, () => {
      assert.equal(R[D0], 0);
      assert([168, 212].includes(R[D0 + 1]));
      mem.dbgWrite(R[A0], new Uint8Array(R[D0 + 1]));
    }],
    [0x10e58f, () => {}], // release scratch memory
    [0xf4efb, () => { R[D0] = fw.readUInt16LE(0x66bc4); }], // wide-end lens
    [0x10d50e, () => { R[D0] = 0; }], // no mechanical delay model
    [0x3ddd3, () => { assert.equal(R[D0], 6978); R[D0] = 0; }], // no extra timing offset
  ]);
  const visited = new Set();
  for (let i = 0; i < 3000; i++) {
    const pc = R[PC] - base;
    if (pc === 0x559c85) {
      assert(visited.has(0x11ef26) && visited.has(0x11ef33));
      assert(!visited.has(0x559c57)); // did not take the error fallback
      assert.equal(R[SP], 0x60018000);
      const limitRow = base + 0x1c0660 + index * 80;
      const min = s16(ld16(limitRow + 66)), max = s16(ld16(limitRow + 64));
      const clamped = s16(ld16(packet + 48));
      assert.equal(clamped, Math.min(max, Math.max(min, ready[0])));
      const us = ld32(ctx + 128) >>> 0;
      assert.equal(ld32(ctx + 140) >>> 0, us);
      const commandValue = commandField();
      assert.equal(commandValue, ld32(ctx + 136) >>> 0);
      assert.equal(commandValue, us + fw.readUInt32LE(limitRow - base + 76));
      return { clamped, us, commandValue };
    }
    assert(pc >= 0 && pc < fw.length, 'Unexpected PC ' + pc.toString(16));
    visited.add(pc);
    const op = fw[pc];
    if (op === 0xcd || op === 0xdd) {
      const target = (pc + (op === 0xcd ? fw.readInt16LE(pc + 1) : fw.readInt32LE(pc + 1))) >>> 0;
      if (substitutes.has(target)) {
        substitutes.get(target)();
        R[PC] += op === 0xcd ? 5 : 7;
        continue;
      }
    }
    step();
  }
  throw new Error('Timing probe did not return');
}

// A counterfactual, not a reconstruction of the real flash firing. Enter
// the adjustment block AFTER its caller has selected an Sv and a limit.
// Check whether distinct input times can converge if strobe gain changes.
function flashBranch(tv, gainDelta) {
  const { ready: [, sv], unclippedDelta } = trial(6, tv, 1536, 768, 1280);
  const link = 0x60010000, record = 0x60011000;
  const input = 0x60016000, output = 0x60016400;
  resetCpu(64);
  R[SP] = 0x60018000;
  R[PC] = base + 0x15408d;
  st32(R[SP] + 20, link);
  st32(link, record);
  st32(record, input);
  st32(link + 4, output);
  R[A0 + 2] = link + 4;
  st16(input, tv);
  st16(input + 10, sv);
  st16(record + 16036, unclippedDelta);
  st16(output + 8, tv);
  st16(output + 10, sv + gainDelta);
  let wrote = false;
  for (let i = 0; i < 64; i++) {
    const pc = R[PC] - base;
    if (pc === 0x1540e6) return { tv, gainDelta, unclippedDelta, wrote, resultTv: s16(ld16(output + 8)) };
    assert(pc >= 0x15408d && pc < 0x1540e6);
    if (pc === 0x1540e3) wrote = true;
    step();
  }
  throw new Error('Flash branch did not return');
}

const rows = [];
for (const [label, tv] of [['1/50',1450], ['1/200',1962], ['4s',-512]]) {
  const { ready, timeValue } = trial(6, tv, 1536, 768, 800);
  const results = [];
  for (let index = 0; index < 7; index++) {
    // Test the type 2 path. Type 4 also uses a secondary timing field
    // for which the real camera state is not known.
    const times = [0, 128].map(flags => timing(ready, index, flags));
    const result = times[0];
    for (const t of times) assert.deepEqual(t, result);
    if (tv >= 0 || index === 4 || index === 6) {
      assert.equal(result.clamped, tv);
      assert.equal(result.us, timeValue);
    } else {
      assert.equal(result.clamped, 0);
      assert.equal(result.us, 1000000);
    }
    results.push({index, ...result});
  }
  rows.push({label, tv, results});
}
const flashCases = [0, 256].flatMap(gain => [1450, 1962].map(tv => flashBranch(tv, gain)));
assert.deepEqual(flashCases.map(r => r.wrote), [false, false, true, true]);
assert.deepEqual(flashCases.map(r => r.resultTv), [1450, 1962, 2322, 2322]);
console.log(JSON.stringify({
  scope: 'Isolated E145 type 2 CAM and command construction. ISO 200 f/2.8. Synthetic inputs, no flash or sensor simulated.',
  units: 'us is nominal microseconds. commandValue includes the per-row timing offset, not a measurement.',
  rows, flashHypothesis: {
    scope: 'Separate conditional branch only. Bv 1280, synthetic Sv offsets 0 and +256. No evidence that the increased gain was selected in the reported shots.',
    flashCases,
  },
}, null, 2));
