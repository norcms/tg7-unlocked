// Read the actual 1440 x 480 OM-Emu E145 screenshots after both TF runs.
// Check the white glyphs underneath M independently of the RAM reason word.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, mf, af, variant] = process.argv.slice(2);
assert(repo && mf && af, 'node tests/trap_badges.mjs OM_EMU_DIR OFF_STANDARD_DIR MANUAL_AF_LOCK_DIR [live|video]');
const live = variant === 'live' || variant === 'video';
const { png_rgb } = await import(pathToFileURL(resolve(repo, 'emu/checks/lib/playhttp.mjs')));
const glyphs = {
  E:'74647', R:'65655', F:'74644', L:'44447', T:'72222', '+':'02720', '*':'05250',
  0:'75557', 1:'26227', 2:'71747', 3:'71717', 4:'55711',
  5:'74717', 6:'74757', 7:'71222', 8:'75757', 9:'75717',
};
function check(dir, name, label) {
  const [w,h,rgb] = png_rgb(readFileSync(join(dir, name + '.png')));
  assert.deepEqual([w,h], [1440,480]);
  const left = label.length === 2 ? 48 : 36;
  for (const [n, letter] of [...label].entries()) {
    let rows = '';
    for (let y = 458; y < 473; y += 3) {
      let row = 0;
      for (let col = 0; col < 3; col++) {
        const x = left + n*24 + col*6 + 2;
        const i = (y*w+x)*3;
        row = 2*row + Number(rgb[i] > 200 && rgb[i+1] > 200 && rgb[i+2] > 200);
      }
      rows += row;
    }
    assert.equal(rows, glyphs[letter], name + ' ' + label);
  }
  console.log(name, label);
}
for (const [code, name] of ['no-signal', null, 'duplicate', 'weak-detail', 'weak-light',
  'unstable-pairs', 'lost-after-ref', 'light-change', 'overall-timeout', 'unsupported-area'].entries()) {
  if (name) check(mf, name, 'E' + code);
}
for (const focus of ['manual-af-', 'manual-super-af-']) {
  check(af, focus + 'silent', 'E0');
  check(af, focus + 'prearm-only', 'E1');
  check(af, focus + 'recovered-ref', 'REF');
  check(af, focus + 'changed-area', 'E9');
  const sources = variant === 'video' ? ['lv-', 'video-'] : live ? ['lv-'] : [];
  for (const source of sources) {
    check(af, focus + source + 'reference', 'REF');
    check(af, focus + source + 'waiting', 'TF+');
    check(af, focus + source + 'requested', 'TF*');
  }
}
if (live) {
  const codes = ['format','range','crop','flat'];
  if (variant === 'video') codes.push('busy','window-error','inactive');
  for (const [i,name] of codes.entries())
    check(af, 'manual-af-lv-' + name, 'L' + (i+1));
}
