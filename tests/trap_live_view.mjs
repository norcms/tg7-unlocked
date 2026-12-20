// Synthetic E145 display requests, before VSC hardware programming. Only the
// source pixels and descriptor are supplied. The BIN computes all TF metrics.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { testVideoPool } from './trap_video_pool.mjs';

const pool = 0xac869340, block = 0x8f2c00;
const pitch = 3840;
const whole = [240,0,1440,1080];
const offset = [192,100,1280,840];

// A printed sine pattern blurred with a Gaussian PSF. Each frequency is
// attenuated by the Fourier response of the Gaussian. Chroma is independent.
function target(sigma, shift, exposure) {
  const wave = (frequency, x) => Math.exp(-0.5*(sigma*frequency)**2) * Math.sin(frequency*x);
  return (x,y) => Math.round(exposure + 46*wave(0.78,x+shift) +
    28*wave(0.99,y-shift) + 20*wave(0.23,x+y));
}

// Run the OEM still-image request builder. Stop at the display API before
// the panel and VSC services. Use only the validated image fields below.
function buildRequest(out, step, geometry, address) {
  const [x,y,w,h] = geometry;
  const input = Buffer.alloc(128);
  input.writeUInt32LE(address,0);
  for (const [i,value] of [1920,1080,x+w/2,y+h/2,w,h].entries())
    input.writeUInt16LE(value,20+i*2);
  input.writeUInt32LE(1,56);
  input.writeUInt8(1,60);
  writeFileSync(join(out,'make-through.json'), JSON.stringify({
    fn:0x50311313, frame:[0xf0,204], regs:{a0:'scratch'}, scratch:8192,
    sp:'scratch+8000', mem:[['scratch',input.toString('hex')]], restore:true,
    read:[['scratch+'+(8000-204+60),108]], stops:[0x501634a9],
  }));
  const r=step('call:@make-through.json');
  assert.equal(r.stop.notation,'0x501634a9');
  const result = Buffer.from(r.reads[0].hex,'hex');
  assert.deepEqual([0,4,8,12].map(i=>result.readUInt32LE(i)),[1,address,0,1]);
  assert.deepEqual([40,42,44,46,48,50].map(i=>result.readUInt16LE(i)),[x,y,1920,1080,w,h]);
  result.fill(0,80); // discard the builder's temporary pointers
  return result;
}

export function liveFrames({ out, step, state, focus }, video = null) {
  let bank = 0;
  const defaultCrop = focus === 0 ? whole : offset;
  const native = buildRequest(out, step, defaultCrop, video ? video.slots[0] : pool);
  return function frame(blur=0, shift=0, options={}) {
    const geometry = options.crop ?? defaultCrop;
    const [x,y,w,h] = geometry;
    const base = options.base ?? (video ? video.slots[bank++ % 5] : pool + block*((bank++) % 4));
    const request = Buffer.from(native);
    request.writeUInt32LE(base,4);
    if (options.format !== undefined) request.writeUInt32LE(options.format,12);
    if (options.crop) {
      for (const [i,value] of [x,y,1920,1080,w,h].entries())
        request.writeUInt16LE(value,40+i*2);
    }
    const mem = [['scratch',request.toString('hex')]];
    const expected = [0,0,0,0];
    if (!options.skip) {
      const centre = base + (y + Math.ceil(h/2))*pitch + 2*(x + Math.ceil(w/2));
      const luma = target(blur, shift, options.light ?? 120);
      for (let row = 0; row < 12; row++) {
        const j = -33 + 6*row;
        for (let dy=-1; dy<=1; dy++) {
          const line = Buffer.alloc(200, options.chroma ?? 128);
          for (let i=-50; i<50; i++) line[2*(i+50)] = luma(i,j+dy);
          const at = centre + (j+dy)*pitch - 100;
          if (video) video.write(at,line);
          else mem.push([at,line.toString('hex')]);
        }
        for (let i=-46; i<=46; i+=4) {
          expected[row%3] += Math.abs(luma(i-1,j)-luma(i+1,j)) +
            Math.abs(luma(i,j-1)-luma(i,j+1));
          expected[3] += luma(i,j);
        }
      }
    }
    const before = state(16);
    writeFileSync(join(out,'through.json'), JSON.stringify({
      fn:0x501eeace, frame:[0xf0,64], regs:{a0:'scratch',d0:1},
      scratch:512, mem, restore:true, stops:[0x501eeaea],
      read:[['scratch',108]],
    }));
    const result = step('call:@through.json');
    assert.equal(result.stop.notation,'0x501eeaea');
    assert.equal(Number(result.d0),1);
    assert.equal(result.reads[0].hex,request.toString('hex'));
    if (state(16) !== before) {
      assert.equal(state(16),before + 1);
      assert.deepEqual([64,68,72,80].map(state),expected,'central luma gradients');
    }
    return expected;
  };
}

export function testLiveView(ctx) {
  const { arm, step, state, capture, release, sample, flash, focus, status, bit } = ctx;
  const frame = liveFrames(ctx);
  frame();
  assert.equal(state(8),0,'an idle display request cannot arm TF');
  const start = () => {
    arm();
    step('wait:650');
    assert.equal(state(120),1,'no FCS callback, select through image');
    assert.equal(state(12),0);
    assert.equal(state(8),1);
  };
  const hold = (name,phase) => {
    step('wait:270');
    const item = capture('lv-'+name,[1,1,1,phase,1,0],flash==='manual');
    item.metrics = [64,68,72,80].map(state);
    return item;
  };
  const fail = (name,code,wait=400) => {
    step('wait:'+wait);
    const item = capture('lv-'+name,[1,1,0,5,1,0],true);
    item.reason=state(104);
    assert.equal(item.reason,code,name);
    release();
  };
  // Replay the video path on the archived 1.0.9 fill-flash build as a control.
  if (ctx.videoPool || flash === 'fill') testVideoPool(ctx,liveFrames,start,fail);
  start();
  frame();
  frame(0,0.04);
  hold('reference',2);
  sample(1200); // a late FCS report cannot change source or phase
  assert.equal(state(12),2);
  frame(2,0.1);
  frame(2,0.15);
  hold('waiting',3);
  frame(0,0.19);
  hold('one-high',3);
  frame(0,0.23);
  step('wait:400');
  capture('lv-requested',[1,1,0,4,1,1],flash==='manual');
  frame();
  step('wait:300');
  capture('lv-no-repeat',[1,1,0,4,1,1]);
  release();
  if (flash !== 'manual') return;
  start();
  frame();
  frame(0,0.05);
  frame(2);
  frame(2,0.1);
  status(0);
  step('wait:350');
  frame();
  frame(0,0.09);
  capture('lv-lock-lost',[1,0,0,0,0,0]);
  release();
  status(bit);
  step('wait:350');
  if (focus !== 0) return;
  start();
  frame();
  frame(0,0.05);
  frame(1,0.2,{light:150});
  fail('illumination',7);
  start();
  frame(0,0,{format:2,skip:true});
  fail('format',10,3000);
  start();
  for (const base of [0,0x9c000038,pool-4,pool+block-100,pool+4*block,0xfffffffc]){
    frame(0,0,{base,skip:true});
    assert.equal(state(104),11);
    assert.equal(state(12),0);
  }
  fail('range',11,3000);
  start();
  frame(0,0,{crop:[1900,0,128,128],skip:true});
  assert.equal(state(104),12);
  frame();
  frame(0,0.06);
  frame(0,0.1,{crop:offset});
  fail('crop',12);
  start();
  frame(25);
  fail('flat',13,3000);
  start();
  frame(0,0,{base:pool});
  frame(0,0.2,{base:pool}); // same buffer
  frame(0,0,{base:pool+block,chroma:36}); // same luma
  assert.equal(state(12),1);
  fail('stale',2,3000);
  start();
  frame();
  frame(0,0.04);
  frame(2);
  frame(2,0.09);
  release();
  frame();
  frame(0,0.13);
  step('wait:400');
  capture('lv-cancel',[1,0,0,0,1,0]);
}
