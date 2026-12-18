// Regression probe for the TG-7 E145 4s build. Only emulator RAM is touched.
// node tests/flash_off.mjs OM_EMU_DIR EXTRACTED_BIN released|candidate|p-first|power
// Synthetic initial flash state, then normal controls. No strobe hardware here.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const [repo, binary, variant] = process.argv.slice(2);
assert(repo && binary && ['released', 'candidate', 'p-first', 'power'].includes(variant));
const aligned = variant === 'candidate' || variant === 'power';
const sha = () => createHash('sha256').update(readFileSync(binary)).digest('hex');
const binSha256 = sha();
assert.equal(binSha256, aligned ? '17b695d542dbebd30e989e9135815ef54f268e518533c628c078acd2dc190b06' :
  'f2517bc12afc5d2e6dfb4fea0e2a96b7547597d1898794dfae7500ce498b3fcb');
const load = p => import(pathToFileURL(resolve(repo, p)).href);
const { MODELS } = await load('emu/src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9; // E145 Live Control ISO menu only
const { openSession } = await load('emu/host/session.mjs');
const s = await openSession({ model: 'E145', main: resolve(binary), lang: 'zh-TW',
  nvram: 'off', out: mkdtempSync(join(tmpdir(), 'tg7-flash-probe-')), osdErrors: 'fail' });
const step = token => {
  const r = s.step(token);
  assert(r.ok, token + ' ' + (r.error ?? 'failed'));
  return r;
};
const run = tokens => tokens.split(' ').forEach(step);
const value = id => step('setting:' + id).setting.value;
const state = () => ({ mode: value(24), iso: value(6), shared: value(1457),
  alternate: value(1458), effective: value(16), enabled: value(1515), request: value(1581) });
const observations = {};
run('wait:1500 menu s1 wait:900');
// Check the loaded file itself. No overlay or runtime selector rewrite.
for (const [offset, before, after] of [
  [0x10b4088, '73d0d460', 'acd0d460'], [0x10b4108, '4ed3d460', 'b6d3d460'],
  [0x10b4188, '5dd4d460', '84d4d460'], [0x10b4208, '33d7d460', '76d7d460'],
]) {
  const entry = '0x' + (0x60021020 + offset).toString(16);
  step('expect:mem:' + entry + '=02000000' + (aligned ? after : before));
}
run('switch:mode_dial=3 wait:3400 ok wait:600 up right right right right ok wait:900');
assert.equal(value(24), 6);
assert.equal(value(6), 200);
function seed(items) {
  for (const [id, v] of items) {
    step('call:0x502ad31d:d0=' + id + ',d1=' + v + ',frame=0xe0/20');
  }
}
if (variant === 'power') {
  // Start in Manual flash at full power. Only use key presses to adjust it.
  seed([[1457, 28], [1458, 28], [1581, 1], [16, 1], [1522, 0], [1540, 1], [1515, 1]]);
  assert.equal(value(16), 28);
  run('right wait:500 info wait:500');
  for (const [name, key, expected] of [['initial', '', 10], ['reduced', 'right', 13], ['restored', 'left', 10]]) {
    if (key) step(key);
    const levels = { shared: value(1465), alternate: value(1466), effective: value(104) };
    assert.deepEqual(levels, { shared: expected, alternate: 10, effective: expected });
    observations[name] = levels;
  }
} else {
  // Populate a previous flash-on state with the native low-level scalar setter.
  // The lab does not emulate charging. Start one menu step away from Off in
  // each selector: red-eye (6) in 1457 and fill (5) in 1458. Neither is Off.
  seed([[1457, 6], [1458, 5], [1581, 1], [16, 1], [1522, 1], [1515, 1]]);
  observations.prior = state();
  assert.equal(observations.prior.effective, 6);
  assert.equal(observations.prior.enabled, 1);
  // Use only button input for the transition under test. Read back the selected
  // value, then trace the firmware AE read of property 0x8171 on both presses.
  step('right');
  const selected = step('right');
  assert.equal(value(aligned ? 1457 : 1458), 10);
  step('ok');
  observations.afterOff = state();
  const expected = aligned ? 0 : 1;
  assert.equal(observations.afterOff.enabled, expected);
  assert.equal(observations.afterOff.request, expected);
  assert.equal(observations.afterOff.effective, aligned ? 10 : 6);
  if (variant === 'p-first') {
    // P's stored profile starts at Off. This cannot model every saved profile.
    run('switch:mode_dial=4 wait:3400 right');
    assert.equal(value(1457), 10);
    run('ok switch:mode_dial=3 wait:3400');
    observations.afterP = state();
  }
  step('trace:0x50403b58,0x50403b41,0x504045e9');
  for (const key of ['s1', 's2']) {
    const r = step(key);
    const flags = r.hits.filter(h => h.pc === '0x50403b58').map(h => Number(h.regs.d0));
    assert(flags.length > 0);
    const gate = variant === 'released' ? 1 : 0;
    assert(flags.every(v => v === gate));
    const snap = state();
    assert.equal(snap.enabled, gate);
    assert.equal(snap.request, gate);
    assert.equal(snap.effective, gate ? 6 : 10);
    assert.equal(snap.mode, 6);
    assert.equal(snap.iso, 200);
    const option = r.hits.filter(h => h.pc === '0x50403b41').map(h => Number(h.regs.d0));
    const decision = r.hits.filter(h => h.pc === '0x504045e9').map(h => Number(h.regs.a1));
    if (aligned) {
      assert(option.length && option.every(v => v === 0));
      assert(decision.length && decision.every(v => v === 0));
    }
    observations[key] = { ...snap, aeFlashReads: flags, option, decision };
  }
  run('trace:off wait:950');
  const again = step('right');
  assert.equal(again.gui, 'SS_REC/ID_ST_SETVAL');
  assert.equal(value(aligned ? 1457 : 1458), 10);
  observations.menu = { selected: selected.frame, reopened: again.frame };
  assert.equal(again.frame, selected.frame);
  if (aligned) {
    run('ok switch:mode_dial=4 wait:3400');
    observations.p = state();
    assert.equal(observations.p.mode, 3);
    assert.equal(observations.p.enabled, 0);
    run('switch:mode_dial=3 wait:3400');
    observations.returnToM = state();
    assert.equal(observations.returnToM.mode, 6);
    assert.equal(observations.returnToM.effective, 10);
    assert.equal(observations.returnToM.enabled, 0);
    assert.equal(observations.returnToM.request, 0);
  }
}
const summary = s.close();
assert(summary.ok);
assert.equal(summary.pokes.length, 0);
assert.equal(sha(), binSha256);
console.log(JSON.stringify({ variant, binSha256, syntheticInitialFlash: true,
  physicalEmissionTested: false, observations }, null, 2));
