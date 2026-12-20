// Offline E145 lab experiment. No firmware output, lens or live image.
// node tools/probe_focus.mjs OM_EMU_DIR EXTRACTED_BIN
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, file] = process.argv.slice(2);
assert(repo && file, 'node tools/probe_focus.mjs OM_EMU_DIR EXTRACTED_BIN');
const hash = () => createHash('sha256').update(readFileSync(file)).digest('hex');
const sha256 = hash();
const editions = {
  '61cb79cd7f5106484a5eee41c36fb6934ebfe2f3a25d3400aa5e7f37ea212994': 'stock',
  '8d33638e3c5bf44c54e1bc8f2b04cd8b28a549be9898b45b14faa3f25bb2defc': 'om',
  '0be8881e7ae2e55d6ca41fab9b34a7eae29b6ac58731c30a7e741f6d5b8772e7': 'manta',
};
const edition = editions[sha256];
assert(edition, 'Expected TG-7 1.1 or Norris 1.0.2');
process.env.OM_EMU_MODEL = 'E145';
const load = p => import(pathToFileURL(resolve(repo, 'emu', p)).href);
const { MODELS } = await load('src/fw/models.mjs');
assert.equal(MODELS.E145.rom_sha256, 'e52660cc0aad6057831d15f721c5d4bd159fc728cdbf78772a35ec11c33e8c47');
MODELS.E145.animation_end = 0x9ac9; // menu animation completion in OM-Emu
const { openSession } = await load('host/session.mjs');
const out = mkdtempSync(join(tmpdir(), 'tg7-focus-'));
// An unchanged stock image is the emulator's base. --main only accepts a delta.
const session = await openSession({ model: 'E145', main: edition === 'stock' ? undefined : resolve(file), out,
  lang: 'zh-TW', nvram: 'off', camapp: '1', settle: 200, osdErrors: 'fail' });
const lab = session.player.session.lab, sim = lab.sim;
function step(token) {
  const r = session.step(token);
  assert(r.ok, token + ' ' + (r.error ?? 'failed'));
  return r;
}
function run(sequence) { sequence.split(' ').forEach(step); }
function probe(spec) {
  writeFileSync(join(out, 'call.json'), JSON.stringify({ restore: true, ...spec }));
  return step('call:@call.json');
}
const bytes = r => Buffer.from(r.reads[0].hex, 'hex');
const call = (fn, frame, d0 = 0) => probe({ fn, frame, regs: { d0 } });
const setting = id => step('setting:' + id).setting.value;
const state = () => sim.u32(0x61dbce8c);
const focusPtr = 0x61d56130;
const rows = [], peaking = [];

// The lab has no running TAKE_FOCUS task. Model LV_START in an isolated
// state-1 context. Keep the firmware's reads of the actual menu settings.
// The optional host policy changes ONLY scratch +10 after the native write.
let extend = false;
lab.observe(0x505c892d, () => {
  if (!extend) return;
  const p = sim.u32(focusPtr);
  const c = sim.read(p, 24);
  if (c[12] === 6 && [6, 7, 8, 9, 13, 14, 15, 19, 20, 23].every(i => c[i] === 0))
    sim.write(p + 10, Uint8Array.of(1));
}, 'obs-focus-policy');
function focus(mode, mf, macro, optIn) {
  assert.equal(sim.u32(focusPtr), 0);
  const saved = sim.u32(0x61d56128);
  const init = probe({ fn: 0x505c2728, frame: [0xe0, 16], scratch: 512,
    regs: { a0: 'scratch' }, mem: [[focusPtr, '=scratch'], [0x61d56128, '00']],
    read: [['scratch', 48]] });
  assert.equal(sim.u32(0x61d56128), saved);
  const initial = bytes(init);
  assert.deepEqual([initial[18], initial[43], initial[44]], [1, 0, macro ? 2 : 0]);
  const lvStart = () => probe({ fn: 0x505c29c4, frame: [0x30, 12], scratch: 512,
    regs: { a0: 'scratch', a1: 'scratch+256' },
    mem: [[focusPtr, '=scratch'], ['scratch', initial.toString('hex')]], read: [['scratch', 48]],
    stops: [0x505c8c2b, 0x505c1cc3, 0x505c2d6d, 0x505c0fbc] });
  if (macro) {
    assert.equal(lvStart().stop.notation, '0x505c0fbc'); // FCS_COM_SINGLE_START Fixed
    initial[43] = 1; // model fixed positioning already requested, never drive it
  }
  extend = optIn;
  const start = lvStart();
  extend = false;
  const c = bytes(start);
  const enabled = !mf && (macro || (optIn && mode === 6));
  assert.deepEqual([c[7], c[8], c[12], c[13], c[22]], [+mf, 0, mode, macro ? 3 : 0, 1]);
  assert.deepEqual([c[10], c[23]], [+enabled, enabled ? 1 : 2]);
  let fcs = Number(start.regs.d0);
  if (enabled) {
    assert.equal(start.stop.notation, '0x505c8c2b');
    assert.equal(Number(start.regs.d1), 0x0d00);
    // Test the continuation separately, without sending to TAKE_EXPOSE.
    const tail = probe({ fn: 0x505c8b98, frame: [0xc0, 12], entry: 0x505c8c49,
      regs: { d3: Number(start.regs.d3) }, stops: [0x505c1cc3] });
    assert.equal(tail.stop.notation, '0x505c1cc3');
    fcs = Number(tail.regs.d0);
  } else assert.equal(start.stop.notation, '0x505c1cc3');
  assert.equal(fcs, enabled ? 5 : 13);
  // A change to just the derived flag does not look like a new OEM mode.
  const changed = Buffer.from(c);
  changed[10] ^= 1;
  const same = probe({ fn: 0x505c27cb, frame: [0x20, 8], scratch: 512,
    regs: { a0: 'scratch' }, mem: [['scratch', changed.toString('hex')]] });
  assert.equal(Number(same.d0), 1);
  // Replay the start result through LV_END. Stop before the FCS operation.
  const end = probe({ fn: 0x505c2d84, frame: [0xb0, 16], scratch: 512,
    regs: { a0: 'scratch' }, mem: [[focusPtr, '=scratch'], ['scratch', c.toString('hex')]],
    read: [['scratch', 32]], stops: [0x505c1bf7] });
  assert.equal(end.stop.notation, '0x505c1bf7');
  assert.equal(Number(end.regs.d0), fcs);
  assert.deepEqual([...bytes(end).subarray(22, 24)], [0, 0]);
  assert.equal(sim.u32(focusPtr), 0);
  rows.push({ mode, mf, macro, optIn, fixedFirst: c[43], fullTime: c[10], command: c[23], fcs,
    endFcs: Number(end.regs.d0), endCommand: bytes(end)[23] });
}

// Capture the request produced by the original application before S-TRAACK.
let packet;
lab.observe(0x506ae40b, (_, r) => {
  assert.equal(sim.u32(r.a0 + 4) & 0xffff, 965);
  packet = Buffer.from(sim.read(r.a0 + 32, 12));
}, 'obs-focus-packet');
function assist(timed) {
  packet = undefined;
  assert.equal(state(), 0);
  const allowed = Number(call(0x50bff4da, [0xf0, 92], 30).d0);
  const r = timed ? call(0x50c00985, [0xf0, 24], 1)
    : probe({ fn: 0x50c1e5dd, frame: [0x30, 28], scratch: 2048,
        regs: { a0: 'scratch', a1: 'scratch+1024' } });
  assert(r.stubs.some(([k]) => k === 'S-TRAACK'));
  const timeout = packet.readUInt16LE(0), zoom = packet.readUInt32LE(4), color = packet.readUInt32LE(8);
  assert.deepEqual([timeout, zoom, color], [timed ? 2000 : 0, 0, 3]);
  assert.equal(state(), timed ? 1 : 2);
  step('wait:3000');
  const app = state();
  const reportedColorPresent = Number(call(0x50c1e678, [0xa0, 20]).d0);
  const reportedActive = Number(call(0x50c1e6a2, [0xa0, 20]).d0);
  assert.deepEqual([reportedColorPresent, reportedActive], [0, 0]); // simulator limitation
  return { allowed, timeout, zoom, color, app, reportedColorPresent, reportedActive };
}

// Separate component fragments with synthetic input, not a live renderer.
function timerBranch() {
  // Replay the last packet's fields through the post-display timeout test.
  // sp+8 points at the request. d3 points at the mock through-image pointer.
  const r = probe({ fn: 0x5088adf8, entry: 0x5088b118, frame: [0xf0, 40],
    regs: { d3: 'scratch+64' }, sp: 'scratch+2048', scratch: 2128,
    mem: [['scratch+2016', '=scratch+128'], ['scratch+64', '=scratch+256'],
      ['scratch+160', packet.toString('hex')]],
    read: [['scratch+648', 4]], stops: [0x5088b122, 0x5088b151] });
  if (r.stop.notation === '0x5088b122') return 'timer path';
  assert.equal(r.stop.notation, '0x5088b151');
  assert.equal(bytes(r).readUInt32LE(), 1);
  return 'no timer, operation 1';
}

function display(color, flags) {
  // Stack frame 64 bytes, through pointer at sp+32, output word at sp+38.
  const r = probe({ fn: 0x507ac91a, frame: [0, 64], sp: 'scratch+1024', scratch: 1100,
    mem: [['scratch+992', '=scratch'], ['scratch+388', '=' + color], ['scratch+392', '=' + flags]],
    read: [['scratch+998', 2]], stops: [0x507ac958] });
  assert.equal(r.stop.notation, '0x507ac958');
  return bytes(r).readUInt16LE();
}

run('wait:1500 menu s1 wait:900');
focus(3, false, false, false);
run('switch:mode_dial=3 wait:3400');
const mode = edition === 'stock' ? 4 : 6;
assert.equal(setting(43), mode);
assert.deepEqual([284, 567, 568].map(setting), [0, 1, 0]);
run('SET:567=3 SET:568=1');
const timed = assist(true);
timed.branch = timerBranch();
assert.equal(timed.branch, 'timer path');
call(0x50c00a78, [0, 4]);
step('SET:568=0');
let info;
for (let index = 0; index < 4; index++) {
  if (index) {
    run('ok wait:600');
    if (index === 1) {
      const before = step('down');
      step('trace:0x50c49eca');
      const press = step('info');
      step('trace:off');
      assert.equal(press.gui, 'SS_MENU_LV/ID_ST_MENU_LV_CNTL');
      const seen = press.hits.some(h => Number(h.regs.d0) === 0x9014);
      info = { gui: press.gui, seen, sameFrame: press.frame === before.frame };
    }
    run('right ok wait:1100');
  }
  const mf = !!(index & 1), macro = index >= 2;
  focus(mode, mf, macro, false);
  focus(mode, mf, macro, true);
  const observed = assist(false);
  observed.branch = timerBranch();
  assert.equal(observed.branch, 'no timer, operation 1');
  step('s1:down');
  const halfPress = state();
  run('s1:up wait:500');
  const released = state();
  assert.deepEqual([observed.app, halfPress, released], [2, mf ? 0 : 2, mf ? 0 : 2]);
  // Host stands in for an opt-in controller. Retry once on returning to idle
  // after the MF half press, never while the shutter is held.
  const hostRearm = mf ? assist(false).app : null;
  if (mf) assert.equal(hostRearm, 2);
  if (index === 3) step('menu');
  else call(0x50c00a78, [0, 4]);
  assert.equal(state(), 0);
  peaking.push({ mf, macro, ...observed, halfPress, released, hostRearm,
    exit: index === 3 ? 'MENU' : 'direct end', afterExit: state() });
}
const mask = [display(0, 1), display(3, 1), display(3, 0x11), display(3, 2)];
assert.deepEqual(mask, [0, 0x4000, 0, 0x4000]);
assert(session.close().ok);
assert.equal(hash(), sha256);
console.log(JSON.stringify({ edition, sha256, model: 'E145', emulator: '8783d53',
  scope: 'Scratch LV context, fixed positioning assumed requested. No FCS or exposure dispatch. S-TRAACK, no rendered edges.',
  rows, info, timed, peaking, mask }, null, 2));
