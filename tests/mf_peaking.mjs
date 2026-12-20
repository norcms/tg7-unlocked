// E145 1103, OM-Emu 8783d53. Observe requests, never assume S-TRAACK
// rendered an image. Select AF/MF through the normal Live Control UI.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, file] = process.argv.slice(2);
assert(repo && file, 'node tests/mf_peaking.mjs OM_EMU_DIR EXTRACTED_BIN');
const sha = data => createHash('sha256').update(data).digest('hex');
const bin = readFileSync(file);
assert([
  '179a88ac42b97f3c107cb58f95b160c3d3219b3fe5201dc07ebbd5ab3226476a',
  '5536389e52cb2a9624ab4216434cd2ca86e3c8f67d6c81c5d638a97d52744ab3',
  'd7f25a07bfe984f64ef0dcf2576610b7b2a47d9d6be25d2ff35feab7e3c99da0',
  'd9abdc75acd16101fac45bed5bf9f0bc8c3c1c60b91f47779ddb74ed1e289c37',
  'b701beae74811b4c434d5d2d12db391ee4688e8ea3fed1981e4bb01883572986',
  '5672e1c9f76f2b3d0ad5716962627a7e1f2d935ad27cca867ab614fa05b79709',
  '691111e4a2a0d65f27faaee20e9eabae130a64183b6267dc3bd51e887c4d0c92',
  '3a2e6449b45936c933d9b861f3dffc701b9f8a82ec70fefa2e33ac0a79663cad',
].includes(sha(bin.subarray(0, 0x5760020))));
process.env.OM_EMU_MODEL = 'E145';
const load = path => import(pathToFileURL(resolve(repo, 'emu', path)).href);
const { MODELS } = await load('src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9;
const { openSession } = await load('host/session.mjs');
const session = await openSession({ model: 'E145', main: resolve(file), lang: 'zh-TW',
  out: mkdtempSync(join(tmpdir(), 'tg7-peak-')), nvram: 'off', settle: 200, osdErrors: 'fail' });
const lab = session.player.session.lab;
const state = () => lab.sim.u32(0x61dbce8c);
const packets = [], checks = [];
for (const [pc, id] of [[0x506ae40b, 965], [0x506af93d, 1084]]) {
  lab.observe(pc, (_, r) => {
    const data = Buffer.from(lab.sim.read(r.a0, id === 965 ? 44 : 40));
    assert.equal(data.readUInt16LE(4), id);
    packets.push([id, data.readUInt16LE(32), ...id === 965 ? [data.readUInt32LE(36)] : [],
      data.readUInt32LE(data.length - 4)]);
  }, 'obs-mf-' + id);
}
function step(token) {
  const r = session.step(token);
  assert(r.ok, token + ' ' + r.error);
  return r;
}
function run(sequence) { sequence.split(' ').forEach(step); }
const get = id => step('setting:' + id).setting.value;
function check(name, sequence, expectedState, expectedPackets = []) {
  packets.length = 0;
  run(sequence);
  assert.equal(state(), expectedState, name);
  assert.deepEqual(packets, expectedPackets, name);
  checks.push({ name, focus: get(25), state: state(), packets: [...packets] });
}
// Exercise the native timed start and update used on real lens callbacks
// separately. OM-Emu does not provide physical focus position changes.
function assist(name, timer, zoom, color) {
  const end = 'call:0x50c00a78:frame=0/4';
  check(name, end + ' call:0x50c00985:d0=1,frame=0xf0/24 call:0x50c00a96:frame=0xc0/12',
    1, [[965, timer, zoom, color], [1084, timer, color]]);
  step(end);
}
const red = [[965, 0, 0, 3]], yellow = [[965, 0, 0, 4]];
run('wait:1500 menu s1 wait:900 switch:mode_dial=3 wait:3400');
assert.deepEqual([43, 25, 44, 284, 568].map(get), [6, 0, 0, 0, 0]);
run('SET:567=3 SET:568=1');
assist('AF retains default timeout', 2000, 0, 3);
check('MF entry', 'ok wait:600 down right ok wait:600', 2, red);
assert.equal(get(25), 2);
check('idle 10 seconds', 'wait:10000', 2);
check('half press', 's1:down wait:350', 0);
check('release', 's1:up wait:550', 2, red);
check('menu suspends', 'menu wait:400', 0);
check('menu return', 'menu wait:700', 2, red);
assist('MF focus change', 0, 0, 3);
check('peaking disabled', 'menu wait:400 SET:568=0 menu wait:700', 0);
assist('off retains default timeout', 2000, 0, 0);
check('magnify enabled', 'menu wait:400 SET:568=1 SET:284=1 menu wait:700', 0);
assist('magnification timer retained', 2000, 1, 3);
check('Super Macro AF', 'SET:284=0 ok wait:600 right ok wait:750', 0);
assert.equal(get(25), 11);
assist('Super Macro AF retains default timeout', 2000, 0, 3);
check('Super Macro MF', 'SET:567=4 ok wait:600 right ok wait:750', 2, yellow);
assert.equal(get(25), 12);
check('capture while held', 's1:down wait:350 s2:down wait:900 s2:up wait:800', 0);
check('capture release', 's1:up wait:1000', 2, yellow);
assist('Super Macro MF focus change', 0, 0, 4);
check('white', 'SET:567=1 menu wait:400 menu wait:700', 2, [[965, 0, 0, 2]]);
check('black', 'SET:567=2 menu wait:400 menu wait:700', 2, [[965, 0, 0, 1]]);
check('movie dial', 'switch:mode_dial=0 wait:3400', 0);
assert.equal(get(44), 1);
assert.equal(Number(step('call:0x50c00b1b:d0=1,frame=0/0').d0), 2000);
assert(session.close().ok);
console.log(JSON.stringify({ sha256: sha(bin), scope: 'E145 simulated requests only', checks }, null, 2));
