// node tests/arrow_controls.mjs OM_EMU_DIR EXTRACTED_BIN OUTPUT_DIR [stock|baseline]
// Default: verify the M hints on factory artwork or Manta V1. Controls: A or pre-hints M.
// OM-Emu 8783d53cc9b152bc587db4c8caedc8da89a35c22 with E145 v1.1 unpacked.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, binary, output, variant = 'candidate'] = process.argv.slice(2);
assert(repo && binary && output && ['candidate', 'stock', 'baseline'].includes(variant));
const binSha256 = createHash('sha256').update(readFileSync(binary)).digest('hex');
const stock = variant === 'stock';
const releases = JSON.parse(readFileSync(new URL('../norris.json', import.meta.url))).bin_sha256;
const builds = {
  stock: ['61cb79cd7f5106484a5eee41c36fb6934ebfe2f3a25d3400aa5e7f37ea212994'],
  baseline: [
    '17b695d542dbebd30e989e9135815ef54f268e518533c628c078acd2dc190b06',
    '7080aa5b4a621131b8e9debbabca2b8565261097e3f0a1df8cb542c07f736ad7',
  ],
  candidate: [
    releases.om, releases.manta,
    '0683d2cccea3d6587aa513537fc5fe316333e7b01f3c48364290b5ca18514597',
    '67222f9f8635ecd1663e91425eeda82db5cb8b01e565c163ede92915c6f2b1a8',
  ],
};
assert(builds[variant].includes(binSha256), 'Unexpected ' + variant + ' BIN');
const load = p => import(pathToFileURL(resolve(repo, 'emu', p)).href);
const { openSession } = await load('host/session.mjs');
const out = mkdtempSync(join(tmpdir(), 'tg7-arrows-'));
const session = await openSession({ model: 'E145', main: stock ? undefined : resolve(binary),
  out, lang: 'zh-TW', nvram: 'off', settle: 200, osdErrors: 'fail' });
const { png_rgb } = await load('checks/lib/playhttp.mjs');
mkdirSync(output, { recursive: true });
const frames = [];
function step(token) {
  const r = session.step(token);
  assert(r.ok, token + ' ' + (r.error ?? 'failed'));
  assert(!r.osd_errors, JSON.stringify(r.osd_errors));
  return r;
}

// The stock A arrows have 84 bright yellow pixels each, with these counts
// per column (TFT captures double each column). Distinguish ▲ from ▼ by their
// first row. Scan the whole hint strip so misplaced/extra hints fail too.
function hints(file) {
  const [width, height, rgb] = png_rgb(readFileSync(file));
  assert.deepEqual([width, height], [1440, 480]);
  const fields = { tv: '', av: '', ev: '' };
  let cols = [], top = height, first = 0;
  for (let x = 220; x < 870; x++) {
    let n = 0;
    for (let y = 408; y < 432; y++) {
      const i = (y * width + x) * 3;
      if (rgb[i] < 200 || rgb[i + 1] < 225 || rgb[i + 2] > 32) continue;
      n++;
      if (y < top) { top = y; first = 0; }
      if (y === top) first++;
    }
    if (n) { cols.push(n); continue; }
    if (!cols.length) continue;
    const center = x - cols.length / 2;
    const field = center < 465 ? 'tv' : center < 635 ? 'av' : 'ev';
    const shape = cols.join(',');
    if (shape === '2,2,4,4,6,6,8,8,10,10,12,12') fields[field] += '◀';
    else if (shape === '12,12,10,10,8,8,6,6,4,4,2,2') fields[field] += '▶';
    else {
      assert.equal(shape, '1,1,2,2,3,3,4,4,5,5,6,6,6,6,5,5,4,4,3,3,2,2,1,1', file);
      assert([4, 24].includes(first), file);
      fields[field] += first === 4 ? '▲' : '▼';
    }
    cols = []; top = height;
  }
  assert(!cols.length, file);
  return fields;
}

// Third-stop shutter index k, from -6 at 4 s to 33 at 1/2000 s.
function check(name, token, k, av, editing = true, mode = stock ? 4 : 6) {
  if (token) step(token);
  if (token === 'ok') step('wait:500'); // wait for the cleared frame
  const file = variant + '-' + name + '.png';
  const shot = step('shot:' + file);
  assert.equal(shot.gui, editing ? 'SS_REC/ID_ST_SETVAL' : 'SS_COMMON/ID_ST_CA_REQ_DISP', name);
  const settings = [24, 4, 3, 2].map(id => step('setting:' + id).setting.value);
  assert.deepEqual(settings, [mode, Math.trunc(k * 256 / 3), av, 0], name);
  copyFileSync(join(out, file), join(output, file));
  const arrows = hints(join(output, file));
  const expected = { tv: '', av: '', ev: '' };
  if (editing && mode === 3) {
    expected.ev = '◀▶';
  } else if (editing && stock) {
    expected.av = av === 512 ? '▲' : av === 1536 ? '▼' : '▲▼';
    expected.ev = '◀▶';
  } else if (editing && variant === 'candidate') {
    expected.tv = k === -6 ? '▲' : k === 33 ? '▼' : '▲▼';
    expected.av = av === 512 ? '▶' : av === 1536 ? '◀' : '◀▶';
  }
  assert.deepEqual(arrows, expected, file);
  frames.push({ file, settings, arrows, frame: shot.frame });
}

for (const t of ['wait:1500', 'menu', 's1', 'wait:900']) step(t);
check('program', 'up', 24, 512, true, 3);
check('program-ok', 'ok', 24, 512, false, 3);
step('switch:mode_dial=3');
step('wait:3400');
check('ready', null, 24, 512, false);
check('f2', 'up', 24, 512);
check('f2-8', stock ? 'up' : 'right', 24, 768);
check('f8', stock ? 'up' : 'right', 24, 1536);
check('f8-limit', stock ? 'up' : 'right', 24, 1536);
check('back', stock ? 'down' : 'left', 24, 768);
check('ok', 'ok', 24, 768, false);
if (!stock) {
  check('dial-tv', 'main_dial:+8', 32, 768, false);
  check('fast-entry', 'up', 32, 768);
  check('1-2000', 'up', 33, 768);
  check('fast-limit', 'up', 33, 768);
  check('fast-back', 'down', 32, 768);
  check('fast-ok', 'ok', 32, 768, false);
  // Check every intermediate Tv value. The numeral 4 appears twice:
  // 1/4 s is a normal stop, whereas 4 s is the lower limit.
  check('fast-reopen', 'up', 32, 768);
  for (let k = 31; k > 6; k--) check('tv-' + k, 'down', k, 768);
  check('1-4', 'down', 6, 768);
  check('quarter-ok', 'ok', 6, 768, false);
  check('quarter-reopen', 'up', 6, 768);
  for (let k = 5; k >= -5; k--) check('tv-' + k, 'down', k, 768);
  check('4s', 'down', -6, 768);
  check('slow-limit', 'down', -6, 768);
  check('dial-av', 'main_dial:-1', -6, 512);
  check('f2-limit', 'left', -6, 512);
  check('slow-back', 'up', -5, 512);
  check('slow-ok', 'ok', -5, 512, false);
  check('slow-reopen', 'up', -5, 512);
  check('half-press', 's1', -5, 512, false);
}
const result = session.close();
assert(result.ok);
assert.equal(result.pokes.length + result.harness_inputs.length + result.calls.length, 0);
writeFileSync(join(output, variant + '-arrows.json'),
  JSON.stringify({ variant, binSha256, physicalCamera: false, frames }, null, 2) + '\n');
console.log(variant, frames.length, 'frames and settings passed');
