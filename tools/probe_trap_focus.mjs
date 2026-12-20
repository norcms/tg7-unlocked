// TG-7 E145 1103, OM-Emu 8783d53. Offline experiment only.
// All sharpness samples are synthetic. Only the host sends the simulated S2.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, file] = process.argv.slice(2);
assert(repo && file, 'node tools/probe_trap_focus.mjs OM_EMU_DIR EXTRACTED_BIN');
const hash = () => createHash('sha256').update(readFileSync(file)).digest('hex');
const sha256 = hash();
assert([
  '3a9465b8df20390392fbf7ffd381d81d8cfdd1966abf6c3995395e8cd63d492a',
  '62567818fb5a86dac0005b338897f785ba42c1a1e2630a25a5ac76f1b9ef0b88',
].includes(sha256), 'Use an unmodified Norris 1.0.3 BIN');
process.env.OM_EMU_MODEL = 'E145';
const load = name => import(pathToFileURL(resolve(repo, 'emu', name)).href);
const { MODELS } = await load('src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9;
const { openSession } = await load('host/session.mjs');
const out = mkdtempSync(join(tmpdir(), 'tg7-trap-'));
const session = await openSession({ model: 'E145', main: resolve(file), lang: 'zh-TW',
  out, nvram: 'off', settle: 200, osdErrors: 'fail' });
const { lab, camapp } = session.player.session;
const sim = lab.sim;
function step(token) {
  const r = session.step(token);
  assert(r.ok, token + ' ' + (r.error ?? 'failed'));
  return r;
}
const run = keys => keys.split(' ').forEach(step);
const setting = id => step('setting:' + id).setting.value;
const halfHeld = () => Number(step('call:0x50bfd22a:d0=0x1000002,frame=0xc0/12').d0) === 1;
function probe(spec) {
  writeFileSync(join(out, 'probe.json'), JSON.stringify({ ...spec, restore: true }));
  const r = step('call:@probe.json');
  return { stop: r.stop?.notation, bytes: Buffer.from(r.reads[0].hex, 'hex') };
}

// Enter RELEASE_READY_START with two explicit test packet variants, not
// recordings of a physical press. Stop before either branch runs callbacks.
function ready(mf) {
  const ptr = 0x61d56130, before = sim.u32(ptr);
  const base = { scratch: 512, regs: { a0: 'scratch', a1: 'scratch+256' },
    read: [['scratch', 52]] };
  const { bytes } = probe({ ...base, fn: 0x505c2728, frame: [0xe0, 16],
    mem: [[ptr, '=scratch'], [0x61d56128, '00']] });
  assert.equal(bytes[17], mf ? 2 : 0);
  assert.equal(bytes[18], 1);
  const routes = [1, 3].map(kind => {
    const r = probe({ ...base, fn: 0x505c3259, frame: [0xf0, 40],
      mem: [[ptr, '=scratch'], ['scratch', bytes.toString('hex')], ['scratch+293', '0' + kind]],
      stops: [0x505c311d, 0x505c323a, 0x505c38d8, 0x505c38ea, 0x505c38ee] });
    assert.equal(r.stop, mf ? '0x505c323a' : '0x505c311d');
    return r.stop;
  });
  assert.equal(sim.u32(ptr), before);
  return routes;
}

// Replay the formatter's field-copy block in scratch. Its real log switch
// stays off. Do not call the FCS drive, wait on an interrupt or read hardware.
const at = n => 'scratch+' + n;
// Two independent checks. The AF result getter only maps its cached byte.
// The separate contrast unpacker has no simulated sensor connected to it.
function componentChecks() {
  const cached = [0, 1, 2, 3].map(value => {
    const q = { fn: 0x505c9555, frame: [0x80, 8], scratch: 512, restore: true,
      mem: [[0x61d56130, '=scratch'], [at(48), '=' + value]] };
    writeFileSync(join(out, 'status.json'), JSON.stringify(q));
    return Number(step('call:@status.json').d0);
  });
  assert.deepEqual(cached, [2, 1, 0, 0]);
  const sp = 30000 - 64;
  const input = 18648 + 308;
  const r = probe({ fn: 0x505af3c2, entry: 0x505af409, stops: [0x505af649],
    sp: at(30000), frame: [0xf0, 64], scratch: 32000, read: [[at(19988), 316]],
    mem: [[at(sp + 36), '=scratch'], [at(input + 580), '=4000'],
      ...[1000, 800, 600].map((v, i) => [at(input + 508 + i * 24), '=' + v])] });
  assert.equal(r.stop, '0x505af649');
  const unpacked = [0, 100, 200, 304].map(i => r.bytes.readUInt32LE(i));
  assert.deepEqual(unpacked, [1000, 800, 600, 1000]);
  return { cached, unpacked };
}

function sample(vd, h, brightness = 1000, pos = 137) {
  const sp = 30000 - 44, logCount = 0x61d55ec0;
  const before = sim.u32(logCount);
  const result = probe({ fn: 0x505b3a8c, frame: [0xf0, 44], entry: 0x505b3b38,
    stops: [0x505b3c5b], scratch: 32000, sp: at(30000),
    regs: { a0: at(23000), a2: at(23600), d3: 200 },
    mem: [[at(sp + 16), '=' + at(23000)], [at(sp + 20), '=scratch'], [logCount, '=0'],
      [at(23260), '=' + vd], [at(23384), '=' + pos], [at(20292), '=' + brightness],
      ...h.map((v, i) => [at(21668 + 100 * i), '=' + v])],
    read: [[at(23604), 36]] });
  assert.equal(result.stop, '0x505b3c5b');
  assert.equal(sim.u32(logCount), before);
  const b = result.bytes;
  const record = { vd: b.readUInt16LE(), pos: b.readUInt16LE(2),
    h: [4, 12, 20].map(n => b.readUInt32LE(n)), brightness: b.readUInt32LE(28) };
  assert.deepEqual(record, { vd, pos, h, brightness });
  return record;
}

// Illustrative thresholds on invented inputs. A reference must come from
// the same subject and conditions. This cannot identify what an edge belongs to.
function arm(ref) {
  let prev, low = 0, high = 0, outside = false, done = false;
  return (r, eligible) => {
    if (done) return false;
    if (!eligible || !r || r.pos !== ref.pos || !r.brightness ||
        Math.abs(r.brightness / ref.brightness - 1) > 0.25 ||
        (prev !== undefined && ((r.vd - prev) & 65535) !== 1)) {
      done = true; // dropout, stale sample, zoom/focus change or early release
      return false;
    }
    prev = r.vd;
    const ratios = r.h.map((v, i) => v * ref.brightness / (ref.h[i] * r.brightness));
    const score = ratios.sort((a, b) => a - b)[1];
    if (!outside) {
      low = score < 0.60 ? low + 1 : 0;
      outside = low >= 2;
    } else {
      high = score >= 0.90 ? high + 1 : 0;
      done = high >= 2;
    }
    return done;
  };
}

const reference = sample(0, [1000, 800, 600]);
const examples = [
  ['stays soft', [35, 40, 39, 38], 0],
  ['already sharp', [95, 97, 99, 100], 0],
  ['single spike', [40, 42, 98, 44, 43], 0],
  ['repeated sample', [40, 42, 93, 96, 97], 0, { duplicate: true }],
  ['brightness jump', [40, 42, 95, 97], 0, { light: true }],
  ['changed target position', [40, 42, 95, 97], 0, { moved: true }],
  ['released early', [40, 42, 95, 97], 0, { cancel: true }],
  ['one band spikes', [40, 42, 95, 97], 0, { noise: true }],
  ['no measurement', [40, 42, 95, 97], 0, { missing: true }],
  ['subject crosses twice', [40, 45, 75, 94, 98, 99, 45, 40, 99, 100], 1],
  ['different sharp object, same scores', [40, 45, 75, 94, 98], 1],
];
const trials = examples.map(([name, scores, expected, flags = {}]) => {
  const detect = arm(reference), triggers = [], records = [];
  scores.forEach((v, i) => {
    const h = flags.noise && i >= 2 ? [1000, 240, 180] : reference.h.map(n => n * v / 100);
    const row = flags.missing && i === 2 ? null : sample(flags.duplicate && i === 3 ? i : i + 1, h,
      flags.light && i >= 2 ? 1800 : 1000, flags.moved && i >= 2 ? 138 : 137);
    records.push(row);
    if (detect(row, !(flags.cancel && i >= 3))) triggers.push(i + 1);
  });
  assert.equal(triggers.length, expected, name);
  return { name, triggers, records };
});

const posts = [], snapshots = new Set();
const post = camapp.post_all.bind(camapp);
camapp.post_all = list => { posts.push(...list); return post(list); };
lab.observe(0x506c4dff, (_, r) => snapshots.add(r.d0), 'obs-trap-focus-condition');
const results = [];
run('wait:1500 menu s1 wait:900 switch:mode_dial=3 wait:3400 SET:568=1');
const components = componentChecks();
for (const [index, focus] of [0, 2, 11, 12].entries()) {
  if (index) run('ok wait:600 ' + (index === 1 ? 'down ' : '') + 'right ok wait:900');
  assert.equal(setting(25), focus);
  const mf = focus === 2 || focus === 12;
  const routes = ready(mf);
  const before = camapp.release;
  posts.length = 0;
  snapshots.clear();
  run('s1:down wait:400');
  const callbacks = posts.filter(([name]) => name === 'END_FOCUS');
  const condition = [...snapshots];
  assert.deepEqual(callbacks, [['END_FOCUS', 1]]); // simulator behavior, not optical proof
  assert.deepEqual(condition, [0]);
  assert.equal(camapp.release, before);
  const armed = () => setting(43) === 6 && setting(44) === 0 && [2, 12].includes(setting(25))
    && setting(0) === 0 && setting(16) === 10 && halfHeld();
  const detect = arm(reference);
  const frames = trials.find(x => x.name === 'subject crosses twice').records;
  const fired = [];
  for (const row of frames) {
    if (!detect(row, armed())) continue;
    fired.push(row.vd);
    run('s2:down wait:700 s2:up wait:400');
  }
  run('s1:up wait:600');
  assert(!halfHeld());
  assert.equal(setting(25), focus);
  assert.equal(camapp.release - before, Number(mf));
  assert.deepEqual(fired, mf ? [5] : []);
  const exposures = posts.filter(([name]) => name === 'END_EXPOSE').length;
  assert.equal(exposures, Number(mf));
  results.push({ focus, routes, callbacks, condition, fired, exposures });
}
assert(session.close().ok);
assert.equal(hash(), sha256);
console.log(JSON.stringify({ sha256, model: 'E145', firmware: 'Norris 1.0.3',
  scope: 'OM-Emu 8783d53. Synthetic scores, host decision and virtual shutter. No optical data.',
  components, results, trials: trials.map(({ name, triggers }) => ({ name, triggers })) }, null, 2));
