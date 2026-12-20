// E145, Norris 1.0.6 through 1.0.10. Check native drive-list allocation, rendering,
// selection and transitions with normal key and dial events only.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, file, images, lang = 'zh-TW'] = process.argv.slice(2);
assert(repo && file && images, 'node tests/drive_menu.mjs OM_EMU_DIR EXTRACTED_BIN SHOTS [LANG]');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const bin = readFileSync(file);
assert([
  'd7f25a07bfe984f64ef0dcf2576610b7b2a47d9d6be25d2ff35feab7e3c99da0',
  'd9abdc75acd16101fac45bed5bf9f0bc8c3c1c60b91f47779ddb74ed1e289c37',
  'b701beae74811b4c434d5d2d12db391ee4688e8ea3fed1981e4bb01883572986',
  '5672e1c9f76f2b3d0ad5716962627a7e1f2d935ad27cca867ab614fa05b79709',
  '691111e4a2a0d65f27faaee20e9eabae130a64183b6267dc3bd51e887c4d0c92',
].includes(hash(bin.subarray(0,0x5760020))));
process.env.OM_EMU_MODEL = 'E145';
const load = name => import(pathToFileURL(resolve(repo, 'emu', name)).href);
const { MODELS } = await load('src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9;
const { openSession } = await load('host/session.mjs');
const out = mkdtempSync(join(tmpdir(),'tg7-drive-'));
mkdirSync(images,{recursive:true});
const session = await openSession({ model:'E145', main:resolve(file), out, lang,
  nvram:'off', settle:200, osdErrors:'fail' });
const { lab } = session.player.session;
const { A } = await load('src/fw/model.mjs');
const { GPI_DRAW_BITMAP } = await load('src/lab/osd.mjs');
const read = address => lab.sim.u32(address);
const state = offset => read(0xa0217f80 + offset);
const visible = new Map(), rows = [];
let text = '';
lab.wrap(GPI_DRAW_BITMAP, prev => (hle, r) => {
  if (r.d0 >= 110 && r.d0 < 590 && [422,427].includes(r.d1))
    visible.set(r.d0, r.a1);
  return prev(hle, r);
}, 'obs-drive-row');
lab.wrap(A(0x510bd32f), prev => (hle, r) => {
  // Font IDs vary by language, the character code stays in d1.
  text += String.fromCharCode(r.d1);
  return prev(hle, r);
}, 'obs-drive-caption');
function step(key) {
  const result = session.step(key);
  assert(result.ok, key + ' ' + result.error);
  return result;
}
const run = sequence => sequence.split(' ').forEach(step);
const get = id => step('setting:'+id).setting.value;
const order = [0,0,1,11,5,4,24,38];
function select(key, index, name) {
  visible.clear();
  text = '';
  const r = step(key);
  assert.equal(r.gui, 'SS_REC/ID_ST_SETVAL');
  const menu = state(88);
  assert(menu);
  assert.equal(read(menu+80)&65535,2081);
  assert.equal(read(menu+96)&65535,8);
  assert.equal(read(menu+98)&65535,index);
  assert.equal(state(92),index);
  assert.deepEqual(order.map((_,i)=>read(read(menu+108)+4*i)),order);
  assert.equal(get(2081),order[index]);
  assert.equal(visible.size,7, name + ' native viewport');
  const icons = [...visible.values()];
  assert.equal(icons.includes(0xa3378a28),index===1);
  assert.equal(icons.includes(0xa3379a28),index!==1);
  assert.equal(icons.includes(0xa34e138c),index===0);
  assert.equal(text.includes('Trap Focus'),index===1,name + ' title ' + text);
  if (lang === 'zh-TW' && index===0) assert(text.includes('單張'));
  rows.push({name, key, index, value:get(2081), enabled:state(0), frame:r.frame});
  if (['single','trap','high','pro','reopen'].includes(name)) {
    step('shot:'+name+'.png');
    copyFileSync(join(out,name+'.png'),join(images,name+'.png'));
  }
}
run('wait:1500 menu s1 wait:900 switch:mode_dial=3 wait:3400');
assert.equal(get(43),6);
select('down',0,'single');
run('up wait:250');
assert.equal(state(0),0);
assert.equal(state(92),0);
const names = ['single','trap','high','low','timer12','timer2','custom','pro'];
for (let i=1; i<8; i++) select('right',i,names[i]);
select('right',0,'wrap');
select('left',7,'reverse-wrap');
for (let i=6; i>=0; i--) select('main_dial:-1',i,'reverse-'+i);
select('main_dial:+1',1,'dial-trap');
assert.equal(state(0),0);
run('ok wait:700');
assert.equal(state(0),1);
select('down',1,'reopen');
select('left',0,'back-to-single');
run('ok wait:700');
assert.equal(state(0),0);
select('down',0,'reenter');
select('right',1,'preview-only');
run('menu wait:400 menu wait:700');
assert.equal(state(0),0);
select('down',0,'after-cancel');
select('right',1,'enable');
run('ok wait:600');
assert.equal(state(0),1);
select('down',1,'current');
select('right',2,'choose-high');
run('ok wait:700');
assert.equal(state(0),0);
assert.equal(get(2081),1);
select('down',2,'high-recall');
select('left',1,'from-high');
run('ok wait:600');
assert.equal(state(0),1);
assert.equal(get(2081),0);
run('switch:mode_dial=4 wait:3300');
assert.equal(get(43),3);
assert.equal(state(0),0);
visible.clear();
step('down');
assert.equal(state(88),0);
assert(![...visible.values()].some(p=>p===0xa3378a28||p===0xa3379a28));
step('right');
assert.equal(get(2081),1);
assert(session.close().ok);
console.log(JSON.stringify({sha256:hash(bin),lang,rows},null,2));
