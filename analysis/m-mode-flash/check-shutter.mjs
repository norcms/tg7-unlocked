// Offline TG-7 E145 1103 probe. No hardware or firmware writes. OM-Emu
// 8783d53 supplies UI/AE, isolated calls below supply missing task boundaries.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo,file,flash] = process.argv.slice(2);
assert(repo && file && ['off','manual'].includes(flash),
  'node check-shutter.mjs OM_EMU_DIR NORRIS_1_0_11_BIN off|manual');
const hash = () => createHash('sha256').update(readFileSync(file)).digest('hex');
const sha256 = hash();
assert(Object.values(JSON.parse(readFileSync(new URL('results.json',import.meta.url)))
  .release.bin_sha256).includes(sha256));
process.env.OM_EMU_MODEL = 'E145';
const load = p => import(pathToFileURL(resolve(repo,'emu',p)).href);
const { MODELS } = await load('src/fw/models.mjs');
MODELS.E145.animation_end = 0x9ac9;
const { openSession } = await load('host/session.mjs');
const out = mkdtempSync(join(tmpdir(),'tg7-shutter-'));
const session = await openSession({model:'E145', main:resolve(file),out,lang:'zh-TW',
  nvram:'off',settle:200,osdErrors:'fail'});
const { lab } = session.player.session;
function step(token) {
  const r = session.step(token);
  assert(r.ok, token+' '+(r.error ?? 'failed'));
  return r;
}
const run = keys => keys.split(' ').forEach(step);
const setting = id => step('setting:'+id).setting.value;
const at = n => 'scratch+'+n;
const zero = n => '00'.repeat(n);
const half = (buf,...offsets) => offsets.map(i=>buf.readInt16LE(i));
function call(fn,frame,regs={},mem=[],read=[],stop,entry) {
  writeFileSync(join(out,'call.json'),JSON.stringify({
    fn,entry,frame,regs,scratch:4096,mem,read,restore:true,stops:stop?[stop]:[],
  }));
  const r = step('call:@call.json');
  if (stop) assert.equal(Number(r.stop.notation),stop);
  return { d0:Number(r.d0), reads:r.reads?.map(v=>Buffer.from(v.hex,'hex')) };
}

// Only the strobe-on acknowledgement is simulated, as in flash_controls.mjs.
run('wait:1500 menu s1 wait:900 switch:mode_dial=3 wait:3400 up right ok');
run('ok wait:600 up right right right right ok wait:900');
if (flash==='manual') {
  const { OLYQERD, OLYQEWR } = await load('src/lab/display.mjs');
  const { pack, unpack } = await load('src/util/bytes.mjs');
  run('right right');
  const buf = lab.alloc(new Uint8Array(16),4);
  const desc = lab.alloc(pack('<II',buf,16),4);
  assert.equal(lab.call(OLYQERD,{d0:87,d1:0,a0:desc},null,null,200000).d0,0);
  assert.deepEqual(unpack('<IIII',lab.sim.read(buf,16)),[91,0,257,0]);
  const reply = lab.alloc(pack('<II',lab.alloc(new Uint8Array(12),4),12),4);
  assert.equal(lab.call(OLYQEWR,{d0:91,d1:0,a0:reply},null,null,200000).d0,0);
  run('wait:200 right right info wait:500');
  for(let i=0;i<18;i++) step('right');
  run('ok wait:500');
  assert.equal(setting(104),640); // body 1/64
}
const enabled = Number(flash==='manual');
assert.deepEqual([24,3,6,16].map(setting),[6,768,200,enabled?28:10]);

// TAKE_MAIN is incomplete in this model. Replay the native load of 0x83a1
// and its copy to the AE flash latch. Do not set Tv or force flash packet +17.
function latch() {
  const source=call(0x502825a1,[0xf0,24],{a3:0x61cdd950},[],
    [[0x61cddff6,1]],0x50282630,0x5028261c).reads[0][0];
  const state=call(0x5027c934,[0xf0,40],{d1:0},[],[[0x61d3aa80,4]],0x5027c968).reads[0];
  assert.equal(state[0],source);
  return source;
}
function strobe(tv) {
  const prep=call(0x5028a484,[0xf0,32],{a0:'scratch',d0:256},
    [['scratch',zero(80)]],[['scratch',80]]).reads[0];
  assert.deepEqual(half(prep,6,8,10),[tv,1536,750]);
  // Synthetic empty single-frame context and a valid empty image-info slot.
  // Native code builds the flash inputs, checks the mode and copies the result.
  const {reads:[back,result,mode]}=call(0x50282eb8,[0x70,16],{a0:at(512),a1:'scratch'},
    [['scratch',zero(3072)],['scratch','=1'],[at(60),'='+at(128)],[at(128),prep.toString('hex')],
     [0x61cdd520,'=4'],[0x61cdd52c,'=0']],
    [[at(128),80],[at(512+1706),206],[0x61cc86a0+15160,12]]);
  // Offset 0 is the return code. Request fields start at +2.
  assert.equal(result.readUInt16LE(0),0,'unexpected deferred flash path');
  assert.equal(result[19],enabled);
  assert.equal(result.readInt16LE(8),2816);
  assert.deepEqual([0,4,8].map(i=>mode.readUInt32LE(i)),enabled?[1,1,0]:[0,0,0]);
  assert.deepEqual(half(result,2,4,6),[tv,750,1536]);
  assert.deepEqual(half(result,178,176),[tv,1536]);
  assert.deepEqual(half(back,6,8,10),[tv,1536,750]);
  return {back,stb:{enabled:result[19],maxTv:result.readInt16LE(8),minTv:result.readInt16LE(10),
    outputTv:result.readInt16LE(178),packetTv:back.readInt16LE(6),
    sequence:[0,4,8].map(i=>mode.readUInt32LE(i))}};
}

// Camera command 7, subcommand 3, with the two jobs absent. Read the latch,
// then restore the original state. This is a positive control for Abort.
const abortValue=call(0x50558db2,[0xa0,24],{a0:'scratch'},
  [['scratch',zero(128)],['scratch','0700'],[at(4),'='+at(64)],[at(64),'0300'],
   [0x61d4837c,zero(8)],[0x61d48344,'=0']],[[0x61d48344,4]]).reads[0].readUInt32LE();
assert.equal(abortValue,65536);
const propPtr = d0 => call(0x5003dda9,[0,4],{d0}).d0;
// Bind the same two property pointers as 0xf4ccf. No measured lens delay.
const lens=[[0x61c6a648,'='+propPtr(28508)],[0x61c6a64c,'='+propPtr(28178)]];
call(0x5010ee53,[0xf0,16]); // initialise the lens command records
// Follow the normal still dispatcher through the choice of an event table.
// The type-4 case returns before this choice and is only a calculation control.
function verifyEventTable(flags) {
  const alternate = Boolean(flags & 128);
  const {reads:[word]}=call(0x5055929b,[0xf0,24],
    {a2:at(112),a3:'scratch',d2:256},[['scratch',zero(256)],[at(112),'='+flags]],
    [[at(120),4]],alternate?0x5055d0ee:0x5055d04d);
  const table=word.readUInt32LE();
  assert.equal(table,alternate?0x61a31d48:0x61a31938);
  assert.equal(lab.sim.u32(table),0x10000001);
  const list=lab.sim.u32(table+4);
  const address=0x60021020+0x55bb81;
  assert.equal(list,0x60021020+(alternate?0x5d2ae0:0x5d1a34));
  const slot=alternate?12:14;
  assert.equal(lab.sim.u32(list+28*slot),address);
  assert.equal(lab.sim.u32(table+16),0x10000002);
  return slot;
}

function camera(packet,type4,skipDelay,abort,index) {
  const flags=call(0x50559c88,[0x30,12],{a0:'scratch'},
    [['scratch',zero(1024)],['scratch','='+at(256)],[at(4),'='+at(320)],
     [at(260),type4?'=32':'=0'],[at(270),skipDelay?'0100':'0000'],
     [at(320),'='+at(448)],[at(448),packet.toString('hex')],[0x61d48344,'='+abort]],
    [[at(112),4]]).reads[0].readUInt32LE();
  assert.equal(flags & 0x10081,abort+128*skipDelay+type4);
  const eventSlot=type4?null:verifyEventTable(flags);
  // The lab has no initialised CAM 256-byte pool. Provide two independent
  // free blocks in scratch for the firmware's 212 and 168 byte allocations.
  const {reads:[fields,adjusted]}=call(0x50559bae,[0xf0,44],{a0:'scratch'},
    [...lens,[0x61c9a074,'='+at(1536)],[0x61c892ac,'=0'],[0x61c89684,'00000100000002000000ffff'],
     ['scratch',zero(1024)],[at(4),'='+at(320)],[at(112),'='+flags],
     [at(320),'='+at(448)],[at(328),'='+at(576)],[at(576),'='+index],
     [at(448),packet.toString('hex')]],[[at(128),28],[at(448),80]]);
  assert.equal(adjusted.readInt16LE(48),packet.readInt16LE(6));
  // Enter after the command allocation. Stop before the optional callback.
  const cmd=call(0x5055bb86,[0xf0,40],{a0:at(1200),d3:at(960)},
    [['scratch',zero(1440)],[at(128),fields.toString('hex')],[at(112),'='+flags],
     [at(960),'=scratch'],[at(964),'='+at(320)]],[[at(1200),80]],0x5055bc3c,0x5055bb8f).reads[0];
  assert.equal(cmd.readUInt16LE(),7);
  const command=cmd.readInt32LE(4);
  const expected=abort ? (flags&0x4000 ? 100000 : 5000) : fields.readInt32LE(8);
  assert.equal(command,expected);
  // Dispatch in isolation. Stop before entering the mechanical service.
  const driver=call(0x5010eb37,[0,4],{a0:'scratch'},[['scratch',cmd.toString('hex')]],
    [[0x61c6a548,44]],0x500f4230).reads[0];
  assert.equal(driver.readUInt16LE(28),0);
  assert.equal(driver.readInt32LE(32),command);
  // Short-duration arithmetic only. No actuator scheduling or MMIO.
  const count=call(0x500df44f,[0xf0,28],{a3:'scratch'},[['scratch',driver.toString('hex')]],
    [[0x61c62690,4]],0x500df52c,0x500df472).reads[0].readUInt32LE();
  assert.equal(count,Math.abs(command)-1); // All tested commands have magnitude > 1.
  const ticks=call(0x500dc77d,[0xc0,32],{d0:count,d1:1048575}).d0;
  assert.equal(ticks,count*4);
  return {flags,eventSlot,field128:fields.readInt32LE(),field136:fields.readInt32LE(8),command,count,ticks};
}

const cases=[];
let dial=24;
for(const [speed,k] of [[125,21],[160,22],[200,23],[250,24],[320,25],[400,26],[500,27],[640,28],[800,29],[1000,30],[1250,31],[1600,32],[2000,33]]) {
  step('main_dial:'+(k>dial?'+':'')+(k-dial));
  dial=k;
  step('wait:300');
  const tv=Math.trunc(256*k/3);
  assert.deepEqual([24,4,3,6,16].map(setting),[6,tv,768,200,enabled?28:10]);
  assert.equal(latch(),enabled);
  step('trace:0x50404448,0x504045e9,0x50282eb8,0x50559bae');
  for(const key of ['s1','s2']) {
    const {hits}=step(key);
    for(const [pc,v] of [['0x50404448',tv],['0x504045e9',enabled]]) {
      const writes=hits.filter(h=>h.pc===pc);
      assert(writes.length && writes.every(h=>Number(h.regs.a1)===v),key+' '+pc);
    }
    assert(!hits.some(h=>['0x50282eb8','0x50559bae'].includes(h.pc)));
  }
  run('trace:off wait:950');
  if(enabled) assert.equal(setting(104),640);
  const {back,stb}=strobe(tv);
  const delay=call(0x5010d50e,[0,4],{},lens).d0|0;
  const regular=camera(back,0,0,0,0);
  const noDelay=camera(back,0,1,0,0);
  assert.equal(regular.field128, noDelay.field128);
  assert.equal(regular.command,regular.field128-delay);
  assert.equal(noDelay.command,noDelay.field128);
  assert.equal(delay,2000);
  assert(Math.abs(regular.field128 - 1e6*2**(-tv/256)) < 3);
  const row={speed,tv,stb,delay,regular,noDelay};
  if (speed===200 || speed===2000) {
    row.abort=camera(back,0,0,abortValue,0);
    assert.equal(row.abort.command,5000);
    row.type4=camera(back,1,0,0,0);
    row.profiles=Array.from({length:7},(_,index)=>camera(back,0,0,0,index).command);
    assert.deepEqual(row.profiles,[...Array(6).fill(regular.command),regular.command+10000]);
  }
  cases.push(row);
}
assert(session.close().ok);
assert.equal(hash(),sha256);
console.log(JSON.stringify({sha256,flash,iso:200,fNumber:2.8,bodyPower:enabled?'1/64':null,
  scope:'OM-Emu E145. Isolated replay of capture, flash and shutter driver fragments. No physical sync, timing or exposure measurement.',
  cases},null,2));
