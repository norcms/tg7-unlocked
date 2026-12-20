// E145 bank 0x0a00. All allocation, mapping, semaphore and release calls
// execute the BIN. OM-Emu models another body's bus selector, so supply
// the E145 selector encoding and backing for five synthetic video frames.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const first = 0xdec39800, size = 1920*1080*2, count = 5;
const mode = 0xa21b6570, handles = 0x61d3150c, pool = 0xa21348c8;

function mount({ lab, step, out }) {
  const sim = lab.sim, bus = sim.m.devices.bus;
  const selectors = new Map([[0x58,0x7614],[0x4c,0x7614]]);
  const oldRead = bus.winregRead, oldWrite = bus.winregWrite;
  const oldWindow = bus.windowRead, oldStore = bus.windowWrite;
  const cache = 0x60021020 + 0x466f3;
  const oldCache = lab.hooks.get(cache);
  const counts = { maps:0, releases:0, reads:0 };
  const idle = () => {
    assert.equal(sim.u32(mode),0);
    assert.equal(sim.u32(pool+4),31);
    assert.deepEqual([...sim.read(handles,16)],Array(16).fill(0));
    assert.deepEqual([...selectors.values()],[0x7614,0x7614]);
    assert.equal(bus.winreg,0x17161514);
    assert.equal(counts.maps,counts.releases);
  };
  function call(fn, bytes, regs, read=[]) {
    writeFileSync(join(out,'video.json'), JSON.stringify({fn,frame:[0xf0,bytes],
      regs,scratch:64,read,restore:true}));
    return step('call:@video.json');
  }
  assert.equal(sim.u32(0x8050),0);
  assert.equal(sim.u32(pool+4),0);
  const slots = [], ids = [];
  for (let i=0;i<count;i++) {
    const r = call(0x503c62da,44,{d0:0xa00,a0:'scratch'},[['scratch',2]]);
    assert.equal(Number(r.d0),0);
    const id = Buffer.from(r.reads[0].hex,'hex').readUInt16LE();
    const address = Number(call(0x503c65a9,44,{d0:id}).d0);
    assert.equal(address,first+i*size);
    ids.push(id);
    slots.push(address);
  }
  idle();
  bus.base.push(first);
  bus.size.push(count*size);
  // E145's two local selectors use 0x76 for default, 0xba for the
  // 0xd0..0xdf pair. Only the upper 128 MiB is required by this bank.
  bus.winregRead = (off,width,debug) => {
    assert(selectors.has(off) && width===4 && !debug);
    return selectors.get(off);
  };
  bus.winregWrite = (off,value,width,debug) => {
    assert(selectors.has(off) && width===4 && !debug);
    assert(value===0x7614 || value===0xba14);
    selectors.set(off,value);
    if (off===0x58) {
      const mapped = value===0xba14;
      counts[mapped?'maps':'releases']++;
      oldWrite.call(bus,off,mapped?0x1b161514:0x17161514,width,debug);
    }
  };
  bus.windowRead = (addr,width,debug) => {
    assert.equal(sim.u32(mode),4);
    assert.equal(width,1);
    assert.equal(debug,false);
    assert.equal(sim.u32(handles),current - 0x20000000);
    assert(bus.busOf(addr)>=current && bus.busOf(addr)<current+size);
    counts.reads++;
    return oldWindow.call(bus,addr,width,debug);
  };
  bus.windowWrite = () => assert.fail('TF must never write to a video frame');
  // Match the lab's no-cache model at the two E145 window calls only.
  lab.wrap(0x500466f3, prior => (h,r) => {
    if ([0x600678d4,0x60067a63].includes(r.mdr)) h.finish(r,{d0:0});
    else prior(h,r);
  },'E145 video cache simulation');
  let current;
  return {
    slots, counts, idle, call,
    write(at,line) {
      assert(at>=first && at+line.length<=first+count*size);
      current=slots[Math.floor((at-first)/size)];
      bus.write(at,line);
    },
    close() {
      idle();
      lab.hooks.set(cache,oldCache);
      bus.winregRead=oldRead;
      bus.winregWrite=oldWrite;
      bus.windowRead=oldWindow;
      bus.windowWrite=oldStore;
      bus.base.pop();
      bus.size.pop();
      for (const id of ids)
        assert.equal(Number(call(0x503c63d1,40,{d0:id,a0:'scratch'}).d0),0);
      assert.equal(sim.u32(pool+4),0);
    },
  };
}

export function testVideoPool(ctx,liveFrames,start,fail) {
  const { step, state, capture, release, flash, focus, lab } = ctx;
  const video = mount(ctx);
  const { counts, slots, idle, call } = video;
  const frame = liveFrames(ctx,video);
  if (!ctx.videoPool) {
    start();
    for (const base of slots) {
      frame(0,0,{base});
      assert.equal(state(104),11);
      assert.equal(state(12),0);
      assert.equal(counts.maps,0);
      idle();
    }
    fail('video-pool-109',11,3000);
    video.close();
    return;
  }
  const check = (label,phase) => {
    step('wait:300');
    const item=capture('video-'+label,[1,1,phase===4?0:1,phase,1,phase===4?1:0],flash==='manual');
    item.window = {...counts};
    return item;
  };
  const feed = (blur,shift) => {
    const before={...counts};
    frame(blur,shift);
    idle();
    assert.equal(counts.maps,before.maps+1);
    assert.equal(counts.reads,before.reads+12*24*5);
  };
  frame(0,0,{base:slots[0]});
  assert.equal(counts.maps,0);
  start();
  feed(0,0);
  frame(0,0.05,{base:slots[0]});
  assert.equal(counts.maps,1);
  assert.equal(state(12),1);
  feed(0,0.04);
  check('reference',2);
  feed(2,0.1);
  feed(2,0.15);
  check('waiting',3);
  feed(0,0.19);
  check('one-high',3);
  feed(0,0.23);
  check('requested',4);
  frame();
  assert.equal(counts.maps,6);
  check('no-repeat',4);
  release();
  if (flash==='manual' && focus===0) {
    start();
    for (const base of [first-4,first+4,first+size-4,0xe0000000]){
      frame(0,0,{base,skip:true});
      assert.equal(state(104),11);
      assert.equal(counts.maps,6);
    }
    // A native client already holds the window. Never steal or release it.
    const held=Number(call(0x503c54d6,48,{d0:first,d1:1}).d0);
    assert.equal(held,first-0x20000000);
    frame();
    assert.equal(state(104),14);
    assert.equal(lab.sim.u32(handles),held);
    assert.equal(Number(call(0x503c5605,52,{d0:held}).d0),first);
    idle();
    fail('busy',14,3000);
    start();
    feed(0,0);
    feed(0,0.03);
    feed(0,0.06);
    liveFrames(ctx)();
    fail('switch-source',12);
    start();
    // Fault injection only: the inverse translation service reports the
    // wrong original address. The native release must still run to completion.
    const reverse=0x50046b24;
    const addr=0x60021020+reverse-0x50000000;
    assert(!lab.hooks.has(addr));
    lab.hook(reverse,(h,r)=>h.finish(r,{a0:first+4}),'simulated wrong reverse translation');
    try { feed(0,0); } finally { lab.hooks.delete(addr); }
    fail('window-error',15);
  }
  video.close();
  if (flash==='manual' && focus===0) {
    start();
    frame(0,0,{base:first,skip:true});
    fail('inactive',16,3000);
  }
}
