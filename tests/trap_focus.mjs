// E145, OM-Emu 8783d53. Synthetic FCS statistics and strobe acknowledgements.
// The BIN executes the UI, threshold logic and event posts itself.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strobeSimulator } from './emulate_strobe.mjs';

const [repo, file, images, flash = 'off', variant = 'standard'] = process.argv.slice(2);
assert(repo && file && ['standard','af-lock'].includes(variant) && ['off','fill','auto','manual'].includes(flash),
  'node tests/trap_focus.mjs OM_EMU_DIR EXTRACTED_BIN [SCREENSHOTS] [off|fill|auto|manual] [af-lock]');
const hash = b => createHash('sha256').update(b).digest('hex');
const bin = readFileSync(file);
const prefix = hash(bin.subarray(0, 0x5760020));
const videoPool = prefix === '691111e4a2a0d65f27faaee20e9eabae130a64183b6267dc3bd51e887c4d0c92';
const liveView = videoPool || prefix === '5672e1c9f76f2b3d0ad5716962627a7e1f2d935ad27cca867ab614fa05b79709';
const diagnostic = liveView || prefix === 'b701beae74811b4c434d5d2d12db391ee4688e8ea3fed1981e4bb01883572986';
const hasAfLock = diagnostic || prefix === 'd9abdc75acd16101fac45bed5bf9f0bc8c3c1c60b91f47779ddb74ed1e289c37';
assert(variant !== 'af-lock' || hasAfLock, 'AF lock requires Norris 1.0.7 or later');
const separate = hasAfLock || prefix === 'd7f25a07bfe984f64ef0dcf2576610b7b2a47d9d6be25d2ff35feab7e3c99da0';
assert(separate || prefix === '3a2e6449b45936c933d9b861f3dffc701b9f8a82ec70fefa2e33ac0a79663cad' ||
  (flash === 'off' && prefix === '5536389e52cb2a9624ab4216434cd2ca86e3c8f67d6c81c5d638a97d52744ab3'));
process.env.OM_EMU_MODEL = 'E145';
const load = name => import(pathToFileURL(resolve(repo, 'emu', name)).href);
const { MODELS } = await load('src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9;
const { openSession } = await load('host/session.mjs');
const out = mkdtempSync(join(tmpdir(), 'tg7-trap-'));
const s = await openSession({ model: 'E145', main: resolve(file), lang: 'zh-TW', out,
  nvram: 'off', settle: 200, osdErrors: 'fail' });
const { lab, camapp } = s.player.session;
const events = [], checks = [];
const state = off => lab.sim.u32(0xa0217f80 + off);
const phase = () => state(12);
const down = 0x02000101, up = 0x02010101;
lab.observe(0x502a8926, (_, r) => {
  if (r.d0 === down || r.d0 === up) events.push(r.d0);
}, 'obs-tf-release');
function step(token) {
  const r = s.step(token);
  assert(r.ok, token + ' ' + (r.error ?? 'failed'));
  return r;
}
const run = str => str.split(' ').forEach(step);
const get = i => step('setting:' + i).setting.value;
function check(name, expected, screenshot = false) {
  const values = [0, 4, 8, 12, 56, 60].map(state);
  assert.deepEqual(values, expected, name);
  const result = { name, values, s2: events.splice(0) };
  const r = step('shot:' + name + '.png');
  result.frame = r.frame;
  if (images && screenshot) {
    mkdirSync(images, { recursive: true });
    copyFileSync(join(out, name + '.png'), join(images, name + '.png'));
  }
  checks.push(result);
  return result;
}

let vd = 0;
function sample(v, light = 4096, frame = ++vd, area = 0, layout = 0) {
  const p = 18648;
  const bands = Array.isArray(v) ? v : [v, v-10, v+10];
  // Start immediately after the native movm/add prologue. Stop after the
  // original bank toggle, before signaling the absent hardware worker.
  const mem = [['scratch+18804', '=scratch'],
    ['scratch+22100','='+layout], ['scratch+22104','='+area], ...[...bands,light].map((n,i) =>
    ['scratch+' + (p + 816 + 24*i + 4*area), '=' + n])];
  writeFileSync(join(out, 'sample.json'), JSON.stringify({
    fn: 0x505b0608, frame: [0xf0,56], regs: { a0: 'scratch+18648', d0: frame, d1: 2 },
    scratch: 24576, mem, read: [['scratch+19673',1]], restore: true, stops: [0x505b0848],
  }));
  const r = step('call:@sample.json');
  assert.equal(r.stop.notation, '0x505b0848');
  assert.equal(r.reads[0].hex, '01');
}
const samples = (...values) => values.forEach(v => sample(v));
const idle = [1,0,0,0,1,0], off = [0,0,0,0,0,0];
const chooseTrap = separate ? 'right ok' : 'up';
const chooseSingle = separate ? 'left ok' : 'up';
function release() { run('s1:up wait:600'); assert.equal(state(8), 0); }
function arm() { step('s1:down'); assert.equal(state(8), 1); }
function crossing() { samples(1000, 1012, 300, 350, 950, 970); }

run('wait:1500 menu s1 wait:900 switch:mode_dial=3 wait:3400 SET:568=1');
assert.deepEqual([43,25,16,2081,1526].map(get), [6,0,10,0,0]);
const flashSettings = () => [1457,16,1465,104,1515,1581].map(get);
const mode = { fill:5, auto:0, manual:28, off:10 }[flash];
const level = flash === 'manual' ? 13 : 10;
const enabledFlash = Number(flash !== 'off');
const expected = [mode, mode, level, level, enabledFlash, enabledFlash];
if (flash !== 'off') {
  const ack = await strobeSimulator(lab, load, step);
  if (flash === 'manual') {
    run('right right');
    ack(257);
    run('right right info wait:400 right'); // change the power via the menu
  } else {
    run('right left');
    ack(257);
    step('left');
    if (flash === 'auto') step('left');
  }
  run('ok wait:600');
  assert.deepEqual(flashSettings(), expected);
}
if (variant === 'af-lock') {
  const { testAfLock } = await import('./trap_af_lock.mjs');
  testAfLock({ lab, out, run, step, state, check, get, arm, release, samples, crossing, sample, diagnostic, liveView, videoPool,
    flash, flashSettings, expected, down, up });
  assert.equal(camapp.release, 0);
} else if (flash !== 'off') {
  run('down ' + chooseTrap + ' wait:600 ok wait:600 down right right right ok wait:900');
  const readings = [];
  lab.observe(0x50403b58, (_, r) => readings.push(r.d0), 'obs-tf-flash-property');
  for (const focus of [12, 2]) {
    if (focus === 2) run('ok wait:600 left left ok wait:900');
    assert.equal(get(25), focus);
    const before = flashSettings();
    assert.deepEqual(before, expected);
    const name = flash + (focus === 12 ? '-super-mf' : '-mf');
    check(name + '-ready', idle, true);
    readings.length = 0;
    arm();
    // In this E145 scene Auto reads 0 at half press (also in 1.0.4).
    // Only Fill and Manual require 1. Do not force Auto to fire.
    const expectedRead = flash === 'auto' ? 0 : 1;
    assert(readings.length && readings.every(v => v === expectedRead), 'flash property at half press');
    crossing();
    step('wait:450');
    const request = check(name + '-requested', [1,1,0,4,1,1], true);
    assert.deepEqual(request.s2, [down,up]);
    assert.deepEqual(flashSettings(), before);
    request.flashSettings = before;
    request.halfPressFlash = [...readings];
    crossing();
    step('wait:400');
    assert.deepEqual(check(name + '-held',[1,1,0,4,1,1]).s2, []);
    release();
    assert.deepEqual(flashSettings(), before);
    arm();
    samples(1000,1010,330,340);
    release();
    assert.deepEqual(check(name + '-cancel',idle).s2, []);
    assert.deepEqual(flashSettings(), before);
  }
  assert.equal(camapp.release, 0); // virtual S2 queue only, no physical flash
} else {
  run('down wait:400');
  const disabled = check('drive-off', off, true);
  run(chooseTrap + ' wait:650 down wait:400');
  const enabled = check('drive-on', [1,0,0,0,0,0], true);
  assert.notEqual(enabled.frame, disabled.frame);
  run('ok wait:650 s1:down');
  crossing();
  step('wait:400');
  check('af-blocked', [1,0,0,0,0,0]);
  release();
  run('ok wait:600 down right right right ok wait:900');
  assert.equal(get(25), 12);
  check('super-mf', idle, true);
  arm();
  samples(1000, 1012);
  step('wait:250');
  check('reference', [1,1,1,2,1,0], true);
  samples(300, 350);
  step('wait:250');
  check('waiting', [1,1,1,3,1,0], true);
  sample(940);
  step('wait:250');
  check('single-spike', [1,1,1,3,1,0]);
  samples(330, 940, 970);
  step('wait:400');
  const fired = check('requested', [1,1,0,4,1,1], true);
  assert.deepEqual(fired.s2,[down,up]);
  assert.equal(camapp.release, 0); // S-RELSEQ reacts only to host keys
  crossing();
  step('wait:400');
  check('held-no-repeat', [1,1,0,4,1,1]);
  release();
  arm();
  step(diagnostic ? 'wait:3100' : 'wait:1600');
  const missing = check('no-signal', [1,1,0,5,1,0], true);
  if (diagnostic) {
    missing.reason = state(104);
    missing.ticks = state(52);
    assert.equal(missing.reason, 0); // no pre-arm data since the previous hold
    assert.equal(missing.ticks, 12);
  }
  crossing();
  step('wait:400');
  assert.equal(phase(),5);
  release();
  arm();
  samples(1010, 1001, 300, 310);
  sample(930, 8192);
  step('wait:400');
  const light = check('light-change', [1,1,0,5,1,0], diagnostic);
  if (diagnostic) {
    light.reason = state(104);
    assert.equal(light.reason, 7);
  }
  release();
  if (diagnostic) {
    const failed = (name, code, delay = 3100) => {
      step('wait:' + delay);
      const result = check(name, [1,1,0,5,1,0], true);
      result.reason = state(104);
      result.ticks = state(52);
      assert.equal(result.reason, code, name);
      assert.deepEqual(result.s2, []);
      crossing();
      assert.equal(phase(), 5);
      release();
    };
    arm();
    sample(1000);
    sample(1010,4096,vd);
    samples(1000,1000);
    failed('duplicate', 2);
    arm();
    samples(1000,[900,0,950],[0,0,0]);
    failed('weak-detail', 3);
    arm();
    sample(1000,255);
    failed('weak-light', 4);
    arm();
    samples(1000,700,500,1010);
    failed('unstable-pairs', 5);
    arm();
    samples(1000,1010);
    failed('lost-after-ref', 6, 1800);
    arm();
    sample(1000,4096,undefined,0,32);
    assert.equal(state(104), 9);
    sample(1000,4096,undefined,3);
    failed('unsupported-area', 9);
    arm();
    sample(1000);
    step('wait:1400');
    sample(1010);
    assert.equal(phase(), 1); // do not use the old first sample
    sample(1020);
    assert.equal(phase(), 2);
    for (let i=0; i<35 && state(8); i++) {
      sample(1000+i);
      step('wait:550');
    }
    assert.equal(state(52), 60);
    failed('overall-timeout', 8, 400);
  }
  arm();
  sample(1000);
  sample(990,4096,vd);
  assert.equal(phase(),1);
  samples(1000,1000);
  assert.equal(phase(),1);
  samples(1010,350,380,[970,380,330],[960,390,320]);
  step('wait:400');
  check('stale-and-noise', [1,1,1,3,1,0]);
  release();
  arm();
  crossing();
  release();
  check('cancel-before-poll',idle);
  arm();
  samples(950,980,410,400);
  run('s2:down wait:800 s2:up wait:400');
  crossing();
  release();
  assert.deepEqual(check('manual-priority',idle).s2,[down,up]);
  assert.equal(camapp.release,1);
  run('ok wait:600 left left ok wait:900');
  assert.equal(get(25),2);
  arm();
  crossing();
  step('wait:450');
  assert.deepEqual(check('ordinary-mf',[1,1,0,4,1,1]).s2,[down,up]);
  release();
  run('hold:ok:1200 wait:600 down wait:400 ' + chooseSingle + ' wait:500');
  check('switch-off',off);
  run('s1:down');
  crossing();
  step('wait:350');
  check('off-stays-off',off);
  release();
  run(separate ? 'down right right wait:400' : 'down right wait:400');
  assert.notEqual(get(2081),0);
  run('up wait:400');
  assert.equal(state(0),0);
  check('continuous-unchanged',off);
  run(separate ? 'left wait:300 ok wait:700' : 'left wait:300 up wait:700');
  assert.equal(get(2081),0);
  assert.equal(state(0),1);
  run('switch:mode_dial=4 wait:3200');
  check('mode-exit',off);
  for (const x of checks) if (!['manual-priority','ordinary-mf','requested'].includes(x.name))
    assert.deepEqual(x.s2,[],x.name);
}
assert(s.close().ok);
const scope = variant === 'af-lock'
  ? 'E145 OM-Emu. Native OK handler called directly. Simulated lock status, FCS and strobe replies. ' +
    (liveView ? 'Synthetic live-view pixels and OEM request builder. ' : '') +
    (videoPool ? 'Native video buffer allocator and mapping routines. Simulated CPU 0 window and cache. ' : '') +
    'S2 queue only.'
  : 'E145 OM-Emu. Synthetic FCS inputs and native S2 queue. No physical exposure.';
console.log(JSON.stringify({ sha256:hash(bin), scope, checks },null,2));
