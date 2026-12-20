// node tests/flash_controls.mjs OM_EMU_DIR CANDIDATE_BIN M|P auto|fill
// All settings use normal camera inputs. The missing strobe module's on/off
// acknowledgement is simulated, so this test cannot measure actual emission.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, binary, mode, start] = process.argv.slice(2);
assert(repo && binary && ['M', 'P'].includes(mode) && ['auto', 'fill'].includes(start));
const sha = () => createHash('sha256').update(readFileSync(binary)).digest('hex');
const binSha256 = sha();
const releases = JSON.parse(readFileSync(new URL('../norris.json', import.meta.url))).bin_sha256;
assert([
  releases.om, releases.manta,
  '17b695d542dbebd30e989e9135815ef54f268e518533c628c078acd2dc190b06',
  '0683d2cccea3d6587aa513537fc5fe316333e7b01f3c48364290b5ca18514597',
  '67222f9f8635ecd1663e91425eeda82db5cb8b01e565c163ede92915c6f2b1a8',
].includes(binSha256), 'Unexpected M-mode build');
const load = path => import(pathToFileURL(resolve(repo, path)).href);
const { MODELS } = await load('emu/src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9; // Live Control completion for ISO selection
const { openSession } = await load('emu/host/session.mjs');
const s = await openSession({ model: 'E145', main: resolve(binary), lang: 'zh-TW',
  nvram: 'off', out: mkdtempSync(join(tmpdir(), 'tg7-flash-keys-')), osdErrors: 'fail' });
const { OLYQERD, OLYQEWR } = await load('emu/src/lab/display.mjs');
const { pack, unpack } = await load('emu/src/util/bytes.mjs');
const step = token => {
  const r = s.step(token);
  assert(r.ok, token + ' ' + (r.error ?? 'failed'));
  return r;
};
const run = tokens => tokens.split(' ').forEach(step);
const value = id => step('setting:' + id).setting.value;
const M = 6, P = 3, target = mode === 'M' ? M : P;
function swap(next) {
  run('switch:mode_dial=' + (next === M ? 3 : 4) + ' wait:3400');
  assert.equal(value(24), next);
}
const state = () => ({ mode: value(24), iso: value(6), shared: value(1457),
  effective: value(16), enabled: value(1515), request: value(1581) });
function checkOff(expectedMode) {
  const snap = state();
  assert.deepEqual(snap, { mode: expectedMode, iso: 200, shared: 10, effective: 10, enabled: 0, request: 0 });
  return snap;
}

// E145 0100:0x159531 posts to queue 87. 0x159580 waits on queue 91.
// Accept only the observed 16-byte enable/disable requests. The native caller
// ignores the 12-byte reply. No settings are written by this stand-in.
const commands = [];
function acknowledge(command) {
  const lab = s.player.session.lab;
  const rx = lab.alloc(new Uint8Array(16), 4);
  const desc = lab.alloc(pack('<II', rx, 16), 4);
  assert.equal(lab.call(OLYQERD, { d0: 87, d1: 0, a0: desc }, null, null, 200000).d0, 0);
  const words = unpack('<IIII', lab.sim.read(rx, 16));
  assert.deepEqual(words, [91, 0, command, 0]);
  const ack = lab.alloc(new Uint8Array(12), 4);
  const reply = lab.alloc(pack('<II', ack, 12), 4);
  assert.equal(lab.call(OLYQEWR, { d0: 91, d1: 0, a0: reply }, null, null, 200000).d0, 0);
  commands.push(command);
  step('wait:200');
}

run('wait:1500 menu s1 wait:900');
if (target === M) swap(M);
run('ok wait:600 up right right right right ok wait:900');
const initial = checkOff(target);
run('right left'); // open at Off, move to red-eye
acknowledge(257);
step('left'); // Fill
if (start === 'auto') step('left');
step('ok');
const prior = state();
const choice = start === 'auto' ? 0 : 5;
assert.deepEqual(prior, { mode: target, iso: 200, shared: choice, effective: choice, enabled: 1, request: 1 });
step('right');
if (start === 'auto') step('right');
run('right right'); // via red-eye to Off
acknowledge(256);
const selected = step('wait:100');
assert.equal(selected.gui, 'SS_REC/ID_ST_SETVAL');
assert.equal(step('ok').gui, 'SS_COMMON/ID_ST_CA_REQ_DISP');
const afterOff = checkOff(target);
const aeFlashReads = {};
step('trace:0x50403b58'); // native read of the flash property 0x8171
for (const key of ['s1', 's2']) {
  const hits = step(key).hits.filter(h => h.pc === '0x50403b58');
  const flags = hits.map(h => Number(h.regs.d0));
  assert(flags.length > 0 && flags.every(v => v === 0));
  aeFlashReads[key] = flags;
  checkOff(target);
}
run('trace:off wait:950');
const other = target === M ? P : M;
swap(other);
checkOff(other);
swap(target);
const returned = checkOff(target);
const reopened = step('right');
assert.equal(reopened.gui, selected.gui);
assert.equal(reopened.frame, selected.frame);
const summary = s.close();
assert(summary.ok);
assert.equal(summary.pokes.length + summary.harness_inputs.length + summary.calls.length, 0);
assert.equal(sha(), binSha256);
console.log(JSON.stringify({ mode, start, binSha256, physicalEmissionTested: false,
  simulatedStrobeAcknowledgements: commands, initial, prior, afterOff, aeFlashReads,
  returned, offMenuFrame: reopened.frame }, null, 2));
