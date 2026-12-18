// Exercise the stock E145 exposure math and still-ready packet for all nine
// new dial values. The 4s update only changes the dial code, not this math.
import assert from 'node:assert/strict';
import { trial } from '../tools/probe_exposure.mjs';

const stops = [170, 85, 0, -85, -170, -256, -341, -426, -512];
const rows = [];
for (const tv of stops) {
  const times = new Set();
  let trials = 0;
  for (const av of [512, 768, 1536]) {
    for (const sv of [1280, 1536, 1792]) {
      for (const bv of [-768, 0, 512]) {
        const r = trial(6, tv, sv, av, bv);
        assert.deepEqual(r.ready, [tv, sv, r.calibratedAv]);
        const ideal = 1e6 * 2 ** (-tv / 256);
        if (tv % 256 === 0) assert.equal(r.timeValue, ideal);
        else assert(Math.abs(r.timeValue / ideal - 1) < 0.001);
        times.add(r.timeValue);
        trials++;
      }
    }
  }
  assert.equal(times.size, 1);
  rows.push({tv, trials, computedMicroseconds: [...times][0]});
}
console.log(JSON.stringify({scope: 'Simulated TG-7 exposure calculations and still-ready packet. No sensor timing measured.', rows}, null, 2));
