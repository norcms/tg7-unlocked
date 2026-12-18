// Read-only TG-7 1.1 exposure experiment. Execute selected MN10300 instructions
// with a synthetic property store, metering input and wide-end zoom position.
// No installable image, filesystem writes, hardware model or camera connection.
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { R, PC, SP, D0, A0, resetCpu, step, s16 } from './vendor/om-emu/src/core/cpu.mjs';
import * as mem from './vendor/om-emu/src/core/mem.mjs';

const fw = readFileSync(new URL('../analysis/decoded/0100.raw', import.meta.url));
assert.equal(createHash('sha256').update(fw).digest('hex'),
  'e52660cc0aad6057831d15f721c5d4bd159fc728cdbf78772a35ec11c33e8c47');
const base = 0x60021020;
const stack = 0x60018000, ctx = 0x60010000, opts = ctx + 256;
const params = opts + 256, result = params + 256, state = result + 256, packet = state + 256;
const wide = fw.readUInt16LE(0x66bc4);
const { ld8, ld16, st8, st32 } = mem;
const hex = n => '0x' + n.toString(16);

export function trial(mode, tv, sv, av, bv) {
  mem.initMemory(0x2000000);
  mem.addRegion({ base: 0x60000000, size: 0x2000000, kind: mem.K_RAM, off: mem.DRAM_OFF });
  mem.dbgWrite(base, fw);
  resetCpu(6000);
  R[SP] = stack;
  st32(ctx, opts);
  st32(ctx + 4, params);
  st32(ctx + 32, result);
  st8(opts + 19, 1); // Single-frame assumption, no multi-frame ISO adjustment.
  const props = new Map([
    [0xc011, mode], [0x80da, tv], [0x810a, sv], [0x80ca, av],
    [0x4c6a, wide], [0x4501, 0], [0xc222, 0], [0xb664, 0],
    [0xc202, 0], [0x1eca, 0],
  ]);
  const published = new Map();
  const reads = new Set();
  // Intercept calls at the caller, leaving the original instructions intact.
  // All other calls, comparisons, arithmetic and branches use the original ROM.
  const substitutes = new Map([
    [0x3ddd3, () => {
      const key = R[D0];
      if (published.has(key)) return published.get(key);
      assert(props.has(key), 'Unmodelled property ' + hex(key));
      if (key === 0x4c6a) assert.equal(R[D0 + 1], 0);
      reads.add(key);
      return props.get(key);
    }],
    [0x3de84, () => {
      published.set(R[D0], s16(R[A0 + 1]));
      return 0;
    }],
    [0xf48ad, () => 0], [0xf48b8, () => 0], [0xf4e4c, () => 0], // fixed zoom index
    [0x3e56b6, () => bv],                    // metered Bv
    [0x3e5706, () => R[D0]],                 // no Bv correction
    [0x3f7150, () => 0], [0x3f6f77, () => 0],
    [0x3e7e67, () => 0],                     // ancillary state
    [0x3e8e9d, () => 1280],                  // auxiliary sensitivity
    [0xe6fe0112, () => {                     // local memset
      assert.equal(R[A0], R[SP] + 16);
      assert.equal(R[D0 + 1], 8);
      assert.equal(R[D0], 0);
      st32(R[A0], 0);
      st32(R[A0] + 4, 0);
      return R[A0];
    }],
  ]);
  let budget = 6000;
  let timeValue;
  const visited = new Set();
  function run(start, ...stops) {
    R[PC] = base + start;
    while (--budget > 0) {
      const pc = R[PC] - base;
      if (pc === 0x28a593) timeValue = R[D0] >>> 0;
      if (stops.includes(pc)) {
        // Two early stops are within callees whose stack frames still exist.
        const frame = pc === 0x3e53cf ? 44 : pc === 0x4044bf ? 40 : 0;
        assert.equal(R[SP], stack - frame);
        return pc;
      }
      assert(pc >= 0 && pc < fw.length, 'Unexpected PC ' + hex(pc));
      visited.add(pc);
      const op = fw[pc];
      if (op === 0xcd || op === 0xdd) {
        const target = (pc + (op === 0xcd ? fw.readInt16LE(pc + 1) : fw.readInt32LE(pc + 1))) >>> 0;
        if (substitutes.has(target)) {
          R[D0] = substitutes.get(target)();
          R[PC] += op === 0xcd ? 5 : 7;
          continue;
        }
      }
      step();
    }
    throw new Error('Instruction budget exceeded');
  }
  // Two slices of the input builder. Skip unrelated options.
  R[A0 + 3] = opts;
  st32(stack + 12, params);
  run(0x403ae7, 0x403af6);
  run(0x403d92, 0x403e0e);
  for (const key of [0xc011, 0x80da, 0x810a, 0x80ca]) assert(reads.has(key));
  assert.equal(ld8(opts + 2), mode);
  assert.equal(s16(ld16(params)), tv);
  assert.equal(ld16(params + 2), sv);

  // The original caller invokes AE and then the publisher. For controls stop
  // on the non-M path. For M stop after publishing the three properties.
  R[A0 + 3] = ctx;
  R[A0 + 2] = result;
  st32(stack + 24, opts);
  st32(stack + 20, params);
  const stop = run(0x40393c, 0x3e53cf, 0x4044bf);
  assert(visited.has(0x3e53cb));
  assert.equal(ld8(result + 53), mode);
  const manual = visited.has(0x3e5443);
  assert.equal(manual, mode === 6);
  if (!manual) return { mode, manual, stop: hex(stop) };
  assert.equal(stop, 0x4044bf);
  assert(visited.has(0x3e56b3) && visited.has(0x4043c9));
  assert.equal(s16(ld16(ctx + 24)), bv);
  const output = [0xa02a, 0xa04a, 0xa03a].map(key => published.get(key));
  const calibratedAv = ld16(params + 4);
  assert.equal(output[0], tv);
  assert.equal(output[2], calibratedAv);
  if (sv !== 0) assert.equal(output[1], sv);
  // Start at the StlRdy1 call site with a synthetic state record and buffer.
  // This reads published values rather than injecting Tv/Sv/Av into the packet.
  resetCpu(6000);
  R[SP] = stack;
  st32(0x61cdd948, state);
  R[A0] = packet;
  run(0x27c594, 0x27c5b0);
  assert(visited.has(0x28a4f5));
  const ready = [6, 8, 10].map(offset => s16(ld16(packet + offset)));
  assert.deepEqual(ready, output);
  assert(Number.isInteger(timeValue));
  return { mode, manual, input: { tv, sv, av, bv }, calibratedAv,
    output: { tv: output[0], sv: output[1], av: output[2] },
    ready, timeValue, lensFlag: ld8(result + 60),
    delta: s16(ld16(result + 24)), unclippedDelta: s16(ld16(result + 26)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const controls = [3, 4, 5].map(mode => trial(mode, 2048, 1536, 768, 1280));
  const brightness = [768, 1280, 1792];
  const autoISO = brightness.map(bv => trial(6, 2048, 0, 768, bv));
  assert.deepEqual(autoISO.map(t => t.output.sv), [2030, 1518, 1280]);
  const grid = [];
  for (const tv of [1792, 2048, 2304]) {
    for (const sv of [1280, 1536, 1792]) {
      for (const [av, calibrated, flag] of [[512, 530, 0], [768, 750, 0], [1536, 1518, 1]]) {
        const row = brightness.map(bv => trial(6, tv, sv, av, bv));
        for (const t of row) {
          assert.deepEqual(t.ready, [tv, sv, calibrated]);
          assert.equal(t.lensFlag, flag);
          assert.equal(t.timeValue, Math.floor(1e6 * 2 ** (-tv / 256)));
          assert.equal(t.unclippedDelta, t.input.bv + sv - calibrated - tv);
          assert.equal(t.delta, Math.max(-512, Math.min(512, t.unclippedDelta)));
        }
        grid.push({ tv, sv, av, readyTvSvAv: row[0].ready, timeValue: row[0].timeValue,
          lensFlag: row[0].lensFlag, deltaByBv: row.map(t => t.delta) });
      }
    }
  }
  console.log(JSON.stringify({
    scope: 'Selected E145 1103 MN10300 code paths with synthetic inputs. No camera or complete boot.',
    units: 'APEX x 256. Sv=0 requests Auto ISO. timeValue matches microseconds. No EXIF measured.',
    fixedTrials: grid.length * brightness.length, brightness, grid, autoISO, controls,
  }, null, 2));
}
