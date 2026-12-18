// Test a rebuilt BIN using flatpanda/om-emu 8783d53cc9b152bc587db4c8caedc8da89a35c22.
// Usage: node tools/check_ui.mjs OM_EMU_DIR BIN_FILE stock|dial|iso|pair OUTPUT_DIR
// The pinned emulator needs its own local, unpacked copy of the STOCK E145 firmware.
import { pathToFileURL } from 'node:url';
import { resolve, join } from 'node:path';
import { readFileSync, mkdirSync, mkdtempSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const [repo, binary, test, output] = process.argv.slice(2);
assert(repo && binary && output && ['stock', 'dial', 'iso', 'pair'].includes(test));
const load = p => import(pathToFileURL(resolve(repo, p)).href);
const digest = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const binSha256 = digest(binary);
const stock = test === 'stock';
assert.equal(binSha256, stock ? '61cb79cd7f5106484a5eee41c36fb6934ebfe2f3a25d3400aa5e7f37ea212994'
  : '17b695d542dbebd30e989e9135815ef54f268e518533c628c078acd2dc190b06');
const out = mkdtempSync(join(tmpdir(), 'tg7-check-'));
const dest = resolve(output);
mkdirSync(dest, { recursive: true });
const liveControl = test === 'iso' || test === 'pair';
if (liveControl) {
  // Both stock and modified E145 stall on the Live Control animation without
  // this simulated display completion. Do not modify firmware or set ISO here.
  const { MODELS } = await load('emu/src/fw/models.mjs');
  MODELS.E145.animation_end = 0x9ac9;
}
const { openSession } = await load('emu/host/session.mjs');
const s = await openSession({ model: 'E145', main: stock ? undefined : resolve(binary),
  out, lang: 'zh-TW', osdErrors: 'fail', nvram: 'off' });
const events = [];
const shots = {};
const exposureTrace = [];
function step(token) {
  const r = s.step(token);
  assert(r.ok, token + ': ' + (r.error ?? 'failed'));
  assert(!r.osd_errors, JSON.stringify(r.osd_errors));
  events.push({ token, gui: r.gui, frame: r.frame, value: r.setting?.value });
  return r;
}
function shot(file) {
  step('shot:' + file);
  shots[file] = digest(join(out, file));
}
function check(id, value) {
  assert.equal(step('setting:' + id).setting.value, value, 'setting ' + id);
}
function exposure(tv, av, iso) {
  check(24, 6);
  check(4, tv);
  check(3, av);
  if (iso !== undefined) check(6, iso);
}
function switchMode(pos) {
  step('switch:mode_dial=' + pos);
  step('wait:3400');
}
function dial(n) {
  step('main_dial:' + (n > 0 ? '+' : '') + n);
}
for (const t of ['wait:1500', 'menu', 's1', 'wait:900']) step(t);
check(24, 3);
step('switch:mode_dial=3');
if (test === 'iso') shot('manual-help.png');
step('wait:3400');
if (stock) {
  check(24, 4);
  check(3, 512);
  shot('original-A.png');
  dial(1);
  check(3, 768);
  check(4, 2048);
  switchMode(4);
  check(24, 3);
  shot('original-P.png');
} else {
  check(26, 6);
  check(64, 85);
  exposure(2048, 512, 0);
  if (test === 'dial') {
    // Cover every one-third stop in both directions. Attempt to pass each limit.
    for (const dir of [1, -1, 1]) {
      let k = step('setting:4').setting.value * 3 / 256;
      assert(Number.isInteger(k));
      const last = dir === 1 ? 33 : -6;
      while (k !== last) {
        dial(dir);
        k += dir;
        check(4, Math.trunc(k * 256 / 3));
        if (dir < 0 && [0, -3, -6].includes(k)) shot('shutter-' + 2 ** (-k / 3) + 's.png');
      }
      dial(dir);
      check(4, Math.trunc(last * 256 / 3));
    }
    dial(-8);
    dial(-1);
    exposure(2048, 512, 0);
    step('up');
    step('right');
    exposure(2048, 768);
    step('up');
    exposure(2133, 768);
    step('down');
    exposure(2048, 768);
    step('right');
    exposure(2048, 1536);
    shot('nd.png');
    step('left');
    step('ok');
    dial(3);
    exposure(2304, 768);
    shot('dial-M.png');
    switchMode(4);
    check(24, 3);
    check(4, 2048);
    shot('return-P.png');
    dial(1);
    check(2, 85);
    dial(-1);
    check(2, 0);
    switchMode(3);
    exposure(2304, 768);
    shot('recall-M.png');
    assert.equal(shots['recall-M.png'], shots['dial-M.png']);
  } else if (test === 'pair') {
    // Check the reported short speeds with ordinary inputs and the blank
    // emulated camera's existing Off setting. Never inject exposure values.
    step('right');
    check(1457, 10);
    shot('flash-off.png');
    step('ok');
    for (const t of ['up','right','ok','ok','wait:600','up','right','right','right','right','ok','wait:900']) step(t);
    for (const [n, tv, speed] of [[-7, 1450, 50], [6, 1962, 200]]) {
      dial(n);
      exposure(tv, 768, 200);
      check(16, 10);
      check(1515, 0);
      check(1581, 0);
      shot('manual-1-' + speed + '.png');
      step('trace:0x50404448,0x504045e9');
      for (const key of ['s1','s2']) {
        const r = step(key);
        const args = pc => r.hits.filter(h => h.pc === pc).map(h => Number(h.regs.a1));
        const tvWrites = args('0x50404448'), flashWrites = args('0x504045e9');
        assert(tvWrites.length && tvWrites.every(v => v === tv));
        assert(flashWrites.length && flashWrites.every(v => v === 0));
        exposureTrace.push({ speed, key, tvWrites, flashWrites });
      }
      step('trace:off');
      step('wait:950');
      exposure(tv, 768, 200);
    }
  } else {
    dial(3);
    for (const t of ['up', 'right', 'ok']) step(t);
    exposure(2304, 768, 0);
    for (const t of ['ok', 'wait:600', 'up', 'right', 'right', 'right', 'right']) step(t);
    shot('select-iso.png');
    step('ok');
    step('wait:900');
    exposure(2304, 768, 200);
    shot('manual.png');
    dial(-3);
    exposure(2048, 768, 200);
    dial(3);
    step('s1');
    exposure(2304, 768, 200);
    step('s2');
    step('wait:950');
    exposure(2304, 768, 200);
    switchMode(4);
    check(24, 3);
    switchMode(3);
    exposure(2304, 768, 200);
    // Cross one second, select four seconds and test a short/long/short
    // round trip with a fixed sensitivity, without injecting any settings.
    for (const n of [-8, -8, -8, -3]) dial(n);
    exposure(0, 768, 200);
    dial(-3);
    exposure(-256, 768, 200);
    dial(-3);
    exposure(-512, 768, 200);
    dial(-1);
    exposure(-512, 768, 200);
    shot('manual-4s.png');
    step('s1');
    exposure(-512, 768, 200);
    step('s2');
    step('wait:5200');
    exposure(-512, 768, 200);
    switchMode(4);
    check(24, 3);
    switchMode(3);
    exposure(-512, 768, 200);
    shot('recall-4s.png');
    dial(6);
    exposure(0, 768, 200);
    dial(3);
    exposure(256, 768, 200);
  }
}
const summary = s.close();
assert(summary.ok);
assert.equal(summary.pokes.length, 0);
assert.equal(summary.harness_inputs.length, 0);
assert.equal(summary.calls.length, 0);
for (const name of Object.keys(shots)) copyFileSync(join(out, name), join(dest, name));
const report = { test, binSha256, lab: 'OM-Emu 8783d53 / TG-7 E145', language: 'zh-TW',
  physicalCamera: false, displayCompletion: liveControl ? 'S-ANIMATION 0x9ac9' : null,
  ...(exposureTrace.length ? { exposureTrace } : {}),
  ok: summary.ok, standIns: summary.stand_ins, shots, steps: events.length, events };
writeFileSync(join(dest, test + '.json'), JSON.stringify(report, null, 2) + '\n');
console.log(test, events.length, 'steps passed. No debug writes or setting injections.');
