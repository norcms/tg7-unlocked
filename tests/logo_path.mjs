// E145 only. Observe GUI entry and run the isolated shutdown image selector.
// OM-Emu 8783d53cc9b152bc587db4c8caedc8da89a35c22 does not display the boot logo.
// Run once per extracted BIN. The clock is set only in the emulator's RAM.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, binary] = process.argv.slice(2);
assert(repo && binary, 'node tests/logo_path.mjs OM_EMU_DIR EXTRACTED_BIN');
const bytes = readFileSync(binary);
const sha = b => createHash('sha256').update(b).digest('hex');
// All verified code variants have the same shutdown selector.
assert([
  'c9520f26aa8bfebf621aed58241a8551bea6697fddfaf179a34490fc396817c4',
  '86fe356597d8cf937467342eeca234294f0e59194de81132909871d07b9a8d3d',
  '179a88ac42b97f3c107cb58f95b160c3d3219b3fe5201dc07ebbd5ab3226476a',
  '5536389e52cb2a9624ab4216434cd2ca86e3c8f67d6c81c5d638a97d52744ab3',
  'd7f25a07bfe984f64ef0dcf2576610b7b2a47d9d6be25d2ff35feab7e3c99da0',
  'd9abdc75acd16101fac45bed5bf9f0bc8c3c1c60b91f47779ddb74ed1e289c37',
  'b701beae74811b4c434d5d2d12db391ee4688e8ea3fed1981e4bb01883572986',
  '5672e1c9f76f2b3d0ad5716962627a7e1f2d935ad27cca867ab614fa05b79709',
  '691111e4a2a0d65f27faaee20e9eabae130a64183b6267dc3bd51e887c4d0c92',
  '3a2e6449b45936c933d9b861f3dffc701b9f8a82ec70fefa2e33ac0a79663cad',
].includes(sha(bytes.subarray(0, 0x5760020))), 'Unexpected E145 code or GUI resources');
process.env.OM_EMU_MODEL = 'E145';
const load = p => import(pathToFileURL(resolve(repo, 'emu', p)).href);
const { openSession } = await load('host/session.mjs');
const { PlayLab } = await load('src/lab/play.mjs');
const { SCPU_CLOCK } = await load('src/lab/menu.mjs');
const observed = [];
const points = {
  powerOn: 0xd9347a, connect: 0xd92dad, startRequest: 0xd9244b, startEntry: 0xd9243c,
  draw: 0x6e6a16, drawApi: 0x728ff7, drawComponent: 0x90cf64, indexedJPEG: 0x151178,
  registeredImage: 0x15127c, live: 0xd9352e, panelChange: 0xdebe70,
};
// Attach before session creation. A normal trace token arrives after GUI startup.
const install = PlayLab.prototype.install_observers;
PlayLab.prototype.install_observers = function (...args) {
  const result = install.apply(this, args);
  for (const [name, offset] of Object.entries(points)) {
    assert(!this.hooks.has(0x60021020 + offset), 'Existing hook at ' + name);
    this.observe(0x50000000 + offset, (lab, r) => {
      observed.push({ name, ns: lab.lab_time(), panel: name === 'panelChange' ? r.d3 : undefined });
    }, 'obs-start-' + name);
  }
  return result;
};
const init = PlayLab.prototype.store_init;
PlayLab.prototype.store_init = function (...args) {
  const result = init.apply(this, args);
  this.cpu_store(SCPU_CLOCK, 1770000000); // skip the unset-clock prompt
  return result;
};
const s = await openSession({ model: 'E145', main: resolve(binary), nvram: 'off',
  out: mkdtempSync(join(tmpdir(), 'tg7-logo-')), osdErrors: 'fail' });
const first = s.step('wait:350');
assert(first.ok, first.error);
assert.equal(first.gui, 'SS_COMMON/ID_ST_CA_REQ_DISP');
const startup = observed.slice();
assert(startup.some(r => r.name === 'powerOn') && startup.some(r => r.name === 'live'));
// Stop before drawing. This tests the ID selection alone, not a power cycle.
const selector = s.step('call:0x506e4e1f:stop=0x506e4e46,frame=0xf0/16');
assert(selector.ok, selector.error);
assert.equal(selector.end, 'stop');
assert.equal(Number(selector.d0), 22);
assert(s.close().ok);
console.log(JSON.stringify({ binSha256: sha(bytes), startup, firstFrame: first.frame,
  shutdownSelection: Number(selector.d0), logoDisplayTested: false }, null, 2));
