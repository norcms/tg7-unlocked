// TG-7 E145, Norris 1.0.11, OM-Emu 8783d53. Host RAM experiment only.
// node probe.mjs OM_EMU_DIR BIN OUTPUT_DIR
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, bin, dest] = process.argv.slice(2);
assert(repo && bin && dest, 'node probe.mjs OM_EMU_DIR BIN OUTPUT_DIR');
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const sha256 = hash(bin);
const edition = {
  f0903d6615bfac8ce743cd81fe629e332c44f848c10e84155af0be56921eff3c: 'om',
  '93074041271eb1dcbe37b763235c24bffe68aa9192e13fd64e41e2c553da2833': 'manta',
}[sha256];
assert(edition, 'Expected a Norris 1.0.11 BIN');
process.env.OM_EMU_MODEL = 'E145';
const load = p => import(pathToFileURL(resolve(repo, 'emu', p)).href);
const { MODELS } = await load('src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9;
const { openSession } = await load('host/session.mjs');
const { pack, unpack } = await load('src/util/bytes.mjs');
const { OLYQERD, OLYQEWR } = await load('src/lab/display.mjs');
const out = mkdtempSync(join(tmpdir(), 'macro-e145-'));
mkdirSync(dest, { recursive: true });
const session = await openSession({ model: 'E145', main: resolve(bin), out, nvram: 'off',
  lang: 'zh-TW', settle: 200, osdErrors: 'fail' });
const { lab } = session.player.session;
const { sim } = lab;
const base = 0x60021020;
const buf = (addr, len) => Buffer.from(sim.read(addr, len));
const hex = (...values) => Buffer.from(pack('<' + 'H'.repeat(values.length), ...values)).toString('hex');
const step = token => {
  const r = session.step(token);
  assert(r.ok, token + ' ' + (r.error ?? 'failed'));
  return r;
};
const run = keys => keys.trim().split(/ +/).forEach(step);
const get = id => step('setting:' + id).setting.value;
const screens = {};
function shot(name) {
  step('shot:' + name + '.png');
  const file = join(out, name + '.png');
  screens[name] = hash(file);
  copyFileSync(file, join(dest, name + '.png'));
}
function call(fn, frame, opts = {}) {
  writeFileSync(join(out, 'call.json'), JSON.stringify({ fn, frame, restore: true, ...opts }));
  return step('call:@call.json');
}
const field = r => Buffer.from(r.reads[0].hex, 'hex');
const stopped = r => Number(r.stop.notation);

// The only menu changes are in this emulator session. Keep the original
// three choices, lengths in bytes for settings and in entries for labels.
const undo = [];
function replace(address, bytes) {
  undo.push([address, buf(address, bytes.length)]);
  sim.write(address, bytes);
  assert.deepEqual(buf(address, bytes.length), Buffer.from(bytes));
}
function addShortChoices() {
  const desc = base + 0x47876c;
  assert.equal(buf(desc, 2).readUInt16LE(), 869);
  assert.equal(sim.u32(desc + 4), base + 0x4726e2);
  assert.equal(sim.u32(desc + 8), 0);
  assert.equal(buf(desc + 12, 2).readUInt16LE(), 6);
  assert.equal(buf(base + 0x4726e2, 6).toString('hex'), hex(10, 20, 30));

  // Each 144-byte block starts with four 36-byte lists: count, span,
  // span, count. Let both views share the first span and the last count.
  // Prepend 3 / 5 to the last count. Reuse the first slot for the
  // 16-bit choices. No dependency on emulator-allocated label addresses.
  const blocks = [[0x1119e20, 0x1115790, 0x110f908], [0x1127ecc, 0x11237d0, 0x111d918]];
  for (const [group, slot, strings] of blocks) {
    const ref = base + group;
    const p = base + slot;
    assert.equal(sim.u32(ref), 869);
    assert.equal(sim.u32(ref + 36), 872);
    assert.deepEqual(buf(p, 36), buf(p + 108, 36));
    assert.deepEqual(buf(p + 36, 36), buf(p + 72, 36));
    for (const [i, off] of [12, 48, 64, 28].entries()) {
      assert.equal(sim.u32(ref + off), p + 36 * i);
      assert.equal(sim.u32(ref + off + 4), 3);
    }
    replace(ref + 64, pack('<I', p + 36));
    replace(p + 84, pack('<IIIIII', 3, 5, base + strings + 946, 5, 5, base + strings + 23));
    for (const offset of [12, 28]) replace(ref + offset, pack('<II', p + 84, 5));
    for (const [i, n] of [3, 5, 10, 20, 30].entries()) {
      const [value, type, label] = unpack('<III', buf(p + 84 + i * 12, 12));
      assert.deepEqual([value, type], [n, 5]);
      const text = String(n) + '\0';
      assert.equal(buf(label, text.length).toString(), text);
    }
  }
  const choices = base + blocks[0][1];
  replace(choices, pack('<HHHHH', 3, 5, 10, 20, 30));
  replace(desc + 4, pack('<IIH', choices, 0, 10));
}
// As in tests/flash_controls.mjs only acknowledge the missing strobe's
// enable request. Power, focus and exposure are selected with UI keys.
function enableFlash() {
  run('right right');
  const rx = lab.alloc(new Uint8Array(16), 4);
  const desc = lab.alloc(pack('<II', rx, 16), 4);
  assert.equal(lab.call(OLYQERD, { d0: 87, d1: 0, a0: desc }, null, null, 200000).d0, 0);
  assert.deepEqual(unpack('<IIII', sim.read(rx, 16)), [91, 0, 257, 0]);
  const reply = lab.alloc(pack('<II', lab.alloc(new Uint8Array(12), 4), 12), 4);
  assert.equal(lab.call(OLYQEWR, { d0: 91, d1: 0, a0: reply }, null, null, 200000).d0, 0);
  run('wait:200 info wait:500 ' + 'right '.repeat(18) + 'ok wait:700');
  assert.deepEqual([16, 104, 1515, 1581].map(get), [28, 640, 1, 1]);
}

// Separate firmware calls with synthetic job storage. Use the actual
// sequence flags, computed frame limit and TAKE_FOCUS mode fields.
function sequence() {
  const attrs = Number(call(0x5086d21d, [0xe0, 20], {
    scratch: 2048, regs: { a0: 'scratch' },
  }).d0);
  const limit = field(call(0x50888c2b, [0xe0, 24], {
    scratch: 1024, regs: { a0: 'scratch' },
    mem: [[0x61a391b8, '=' + attrs], [0x61a39130, '0000']], read: [[0x61a39130, 2]],
  })).readUInt16LE();
  const checks = [];
  if (attrs & 0x8000) {
    assert([3, 5, 10, 20, 30].includes(limit));
    for (let i = 0; i < limit; i++) {
      const r = call(0x5087ca0d, [0xb0, 40], {
        entry: 0x5087ca26, regs: { d2: 'scratch' }, scratch: 768,
        mem: [[0x61a391b8, '=' + attrs], [0x61a39130, hex(limit)], ['scratch+550', hex(i)]],
        stops: [0x5087ca4f, 0x5087ca56], read: [['scratch+550', 2]],
      });
      assert.equal(field(r).readUInt16LE(), i + 1);
      if (stopped(r) === 0x5087ca4f) checks.push(i + 1);
      else assert.equal(stopped(r), 0x5087ca56);
    }
    assert.deepEqual(checks, [limit]);
  }
  return { attrs, limit, limitBranchAt: checks };
}

function focusMode() {
  const ptr = 0x61d56130;
  assert.equal(sim.u32(ptr), 0);
  return field(call(0x505c2728, [0xe0, 16], {
    scratch: 512, regs: { a0: 'scratch' }, mem: [[ptr, '=scratch'], [0x61d56128, '00']],
    read: [['scratch', 48]],
  }));
}
function focusRequest() {
  const kind = Number(call(0x5003ddd3, [0xc0, 12], { regs: { d0: 0xc222, d1: 0, a0: 0 } }).d0);
  const flag = field(call(0x502825a1, [0xf0, 24], {
    entry: 0x5028287c, regs: { a3: 'scratch' }, scratch: 1800, mem: [['scratch+1654', hex(kind)]],
    read: [['scratch+1679', 2]], stops: [0x50282897],
  }));
  assert.equal(flag[1], 0); // no stacking
  const post = call(0x5028055b, [0x20, 8], { entry: 0x5028060d,
    mem: [[0x61cddfdf, flag.subarray(0, 1).toString('hex')]], stops: [0x50280623, 0x5028062a] });
  if (stopped(post) === 0x5028062a) return null;
  assert.equal(stopped(post), 0x50280623);
  return Number(post.regs.d1);
}

// Model ready state and the previous move count. Stop before any motor request.
function drive(c, request, index, release = false) {
  const data = Buffer.alloc(128);
  c.copy(data);
  data[18] = 5;
  data[25] = index;
  if (release) data[45] = 1;
  const opts = { scratch: 256, mem: [['scratch', data.toString('hex')]], stops: [0x505c1085] };
  const r = release
    ? call(0x505c6450, [0xf0, 20], { ...opts, regs: { a0: 'scratch', a1: 'scratch+128' } })
    : call(0x505c1f44, [0xf0, 80], { ...opts, entry: 0x505c2011,
      regs: { a3: 'scratch', d1: request, d3: base + 0x5f0d54 } });
  assert.equal(stopped(r), 0x505c1085);
  return Number(r.regs.d1);
}

// Artificial lens units. Start at 100, base step 10, lower and upper
// limits 20/200. No assumption about the timing of the first exposure.
function lens() {
  const inc = field(call(0x505ab793, [0xf0, 72], { entry: 0x505ab8d0,
    mem: [[0x61d52ac2, hex(10)]], read: [[0x61d52ac2, 2]], stops: [0x505ab97d],
  })).readUInt16LE();
  const saved = [0x61d52ac0, hex(100, inc)];
  const initial = upper => Number(call(0x505aba55, [0xf0, 36], { entry: 0x505aba5a,
    scratch: 256, regs: { a2: 'scratch' }, mem: [saved, ['scratch+6', hex(upper)]],
  }).d0);
  const move = (now, restore) => field(call(0x505a4d80, [0xf0, 52], {
    entry: restore ? 0x505a4ebe : 0x505a4e90, regs: { d2: now }, sp: 'scratch+768', scratch: 1024,
    mem: [saved, ['scratch+736', '=scratch'], ['scratch+4', hex(20)]],
    stops: [0x505a4ece], read: [['scratch+20', 2]],
  })).readUInt16LE();
  const first = initial(200);
  const next = move(first, false);
  assert.equal(move(22, false), 20);
  assert.equal(initial(102), 100);
  assert.equal(move(70, true), 100);
  return { inc, first, next, reset: move(next, true) };
}

function shutter(manual) {
  step('trace:0x5086d276,0x50888ccb,0x5087ca26,0x505c7fdd,0x505c1085,0x50404448,0x50403b58');
  const hits = {};
  for (const key of ['s1', 's2']) {
    const r = step(key);
    const tv = r.hits.filter(h => h.pc === '0x50404448').map(h => Number(h.regs.a1));
    const flash = r.hits.filter(h => h.pc === '0x50403b58').map(h => Number(h.regs.d0));
    assert(tv.length && tv.every(v => v === 2048));
    assert(flash.length && flash.every(v => v === Number(manual)));
    const downstream = r.hits.filter(h => !['0x50404448', '0x50403b58'].includes(h.pc));
    assert.equal(downstream.length, 0);
    hits[key] = { tv, flash, downstream: downstream.length };
  }
  run('trace:off wait:950');
  return hits;
}

const cases = [];
function check(label, count, span, manual, macro) {
  const enabled = count > 0;
  assert.deepEqual([24, 3, 4, 6, 25, 16, 1515, 1581, 867, 872, 1340, 1575, 1668].map(get),
    [6, 768, 2048, 200, macro ? 11 : 0, manual ? 28 : 10, +manual, +manual, +enabled, span, 0, count, 0]);
  if (manual) assert.equal(get(104), 640);
  if (enabled) assert.equal(get(869), count);
  const seq = sequence();
  assert.equal(seq.limit, count || 1);
  assert.equal(Boolean(seq.attrs & 0x8000), enabled);
  const c = focusMode();
  assert.deepEqual([...c.subarray(11, 16)], [+enabled, 6, macro ? 3 : 0, 0, count]);
  const request = focusRequest();
  assert.equal(request, enabled ? 0x603 : null);
  const row = { label, count, selected: get(869), span, power: manual ? '1/64' : 'off',
    focus: get(25), sequence: seq, focusFields: [...c.subarray(11, 16)], request };
  if (enabled) {
    row.commands = [drive(c, request, 0), drive(c, request, 1), drive(c, request, 1, true)];
    assert.deepEqual(row.commands, [23, 24, 25]);
    row.lens = lens();
    const { inc, first, next, reset } = row.lens;
    assert.equal(inc, ({ 1: 5, 5: 10, 10: 15 })[span]);
    assert.equal(first, 100 + Math.min(Math.floor((count - 2) / 2), Math.floor(100 / inc)) * inc);
    assert.equal(next, first - inc);
    assert.equal(reset, 100);
  }
  row.keys = shutter(manual);
  assert.equal(get(1575), count);
  cases.push(row);
}

run('wait:1500 menu s1 wait:900 switch:mode_dial=3 wait:3400 up right ok');
run('ok wait:600 up right right right right ok wait:900');
check('initial', 0, 5, false, false);
run('menu wait:700 down right down ok down right down right');
shot('original');
run('up up ok ok ok s1 wait:1000');
check('original', 10, 5, false, false);
run('ok wait:600 down down right right ok wait:1200');
enableFlash();
check('original-macro', 10, 5, true, true);
addShortChoices();
run('menu wait:600 ok right down right up');
shot('choices');
run('ok');
shot('summary');
run('ok ok s1 wait:1000');
shot('live');
check('five', 5, 5, true, true);
run('menu wait:600 ok right down right up ok ok ok s1 wait:1000');
check('three-standard', 3, 5, true, true);
run('menu wait:600 ok right down down right down ok ok ok s1 wait:1000');
check('three-narrow', 3, 1, true, true);
run('menu wait:600 ok right down right down ok ok ok s1 wait:1000');
check('five-narrow', 5, 1, true, true);
run('menu wait:600 ok right down down right up up ok ok ok s1 wait:1000');
check('five-wide', 5, 10, true, true);
run('menu wait:600 ok right down down right down ok ok ok s1 wait:1000');
check('five-standard', 5, 5, true, true);
for (const n of [10, 20, 30]) {
  run('menu wait:600 ok right down right down ok ok ok s1 wait:1000');
  check('retained-' + n, n, 5, true, true);
}
run('menu wait:600 ok up ok s1 wait:1000');
check('disabled', 0, 5, true, true);
for (const [address, data] of undo.reverse()) {
  sim.write(address, data);
  assert.deepEqual(buf(address, data.length), data);
}
assert(session.close().ok);
assert.equal(hash(bin), sha256);
console.log(JSON.stringify({ edition, sha256, model: 'E145', release: '1.0.11', emulator: '8783d53',
  scope: 'RAM-only menu prototype. Button trace and isolated firmware calls. No physical exposure, lens movement, flash or recorded frame count measured.',
  camera: { mode: 'M', iso: 200, fNumber: 2.8, shutter: '1/250' }, cases, screens }, null, 2));
