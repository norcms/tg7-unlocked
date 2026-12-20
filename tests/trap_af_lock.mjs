// Called from trap_focus.mjs. E145 has no S-AFLOCK service in this emulator.
// Run the OEM OK handler on a half press with a scratch event record.
// Supply only the missing shooting-service state, lock type and sensor flag.
// Never inject the accepted-request latch, TF state or incoming shutter keys.
import { testLiveView } from './trap_live_view.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function testAfLock({ lab, out, run, step, state, check, get, arm, release,
  samples, crossing, sample, diagnostic, liveView, videoPool, flash, flashSettings, expected, down, up }) {
  const accepted = 0x61a3d068, type = 0x61a33c94, live = 0x61cd4f64;
  const initial = lab.sim.u32(live);
  const mask = 0x20002000;
  const write = (address, value) => {
    const data = Buffer.alloc(4);
    data.writeUInt32LE(value >>> 0);
    lab.sim.write(address, data);
  };
  const status = bits => write(live, (initial & ~mask) | bits);
  const isLocked = () => Number(step('call:0x50c00032:frame=0x80/8').d0);
  const request = (ready) => {
    // 0x0100001a dispatches to the native pressOKforAFLockState handler.
    // Enter after its movm/add. Let the firmware determine S1 and success.
    writeFileSync(join(out,'ok-lock.json'), JSON.stringify({
      fn: 0x50c2d75a, frame: [0x20,12], regs: { a1:'scratch' }, scratch:512,
      mem: [['scratch','=0x0100001a'],[0x61a33d8c,ready ? '=4' : '=0']],
      restore:true, read:[['scratch+56',4]],
    }));
    const r = step('call:@ok-lock.json');
    assert.equal(r.reads[0].hex, ready ? 'ae000000' : '00000000');
    assert.equal(lab.sim.u32(accepted),Number(ready));
  };
  let dropAtCheck = false;
  // Final physical S2 query in poll. Simulate losing the lock between
  // eligibility and release to verify the second check in the compiled BIN.
  const image = videoPool ? 'code.json' : liveView ? 'code-1.0.9.json' : 'code-1.0.8.json';
  const finalS2 = diagnostic
    ? JSON.parse(readFileSync(new URL('../tools/trap_focus/' + image, import.meta.url)))
        .symbols.final_s2_entry - 0x60021020 + 0x50000000
    : 0x50ac42d1;
  lab.observe(finalS2, () => {
    if (!dropAtCheck) return;
    dropAtCheck = false;
    status(0);
  }, 'obs-tf-af-lock-race');
  run('down right ok wait:800');
  const blocked = [1,0,0,0,0,0], ready = [1,0,0,0,1,0];
  for (const focus of [0,11]) {
    if (focus === 11) run('ok wait:600 down right right ok wait:900');
    assert.equal(get(25),focus);
    assert.equal(state(0),1);
    assert.deepEqual(flashSettings(),expected);
    const name = flash + (focus ? '-super-af-' : '-af-');
    const capture = (label, values, pic=false) => {
      const item = check(name+label, values, pic);
      assert.deepEqual(item.s2, ['requested','recovered-request','lv-requested','video-requested'].includes(label) ? [down,up] : [], label);
      item.lock = [lab.sim.u32(accepted),lab.sim.u32(type),lab.sim.u32(live) & mask,isLocked()];
      assert.deepEqual(flashSettings(),expected);
      assert.equal(get(25),focus);
      return item;
    };
    const bit = focus === 0 ? 0x2000 : 0x20000000;
    run('s1:down wait:300');
    crossing();
    step('wait:350');
    capture('plain-half',blocked);
    request(false);
    step('wait:350');
    capture('rejected',blocked);
    request(true);
    step('wait:350');
    capture('pending',blocked);
    write(type,1);
    status(bit);
    assert.equal(isLocked(),1);
    crossing();
    step('wait:400');
    capture('still-first-press',blocked);
    release();
    capture('locked',ready,true);
    if (diagnostic && flash === 'manual') {
      const failure = (label, code, delay = 3100) => {
        step('wait:' + delay);
        const result = capture(label, [1,1,0,5,1,0], true);
        result.reason = state(104);
        result.ticks = state(52);
        assert.equal(result.reason, code, label);
        assert.equal(state(8), 0);
        release();
      };
      // First AF scan supplied callbacks. The second press gets none.
      arm();
      failure('prearm-only', 1);
      arm();
      failure('silent', 0);
      arm();
      samples(0, 1000, 700);
      assert.equal(state(12), 0);
      assert.equal(state(104), 5);
      assert.equal(state(8), 1);
      step('wait:1100');
      assert(state(52) >= 5 && state(52) < 12);
      assert.equal(state(8), 1);
      // Supply only the selected slot. A blank slot zero cannot authorize S2.
      const area = focus === 0 ? 1 : 2;
      const feed = (...values) => values.forEach(v => sample(v,4096,undefined,area));
      feed(1000);
      assert.equal(state(12), 1);
      feed(1010);
      step('wait:350');
      capture('recovered-ref',[1,1,1,2,1,0],true);
      assert.equal(state(112), area);
      feed(300, 330, 980, 990);
      step('wait:400');
      capture('recovered-request',[1,1,0,4,1,1]);
      release();
      arm();
      samples(1000,1010,300,330);
      sample(990,4096,undefined,area);
      samples(990,995);
      failure('changed-area',9,400);
      arm();
      sample(1000,2048);
      sample(1002,4096);
      assert.equal(state(12), 0);
      assert.equal(state(104), 5);
      samples(1000,1010);
      step('wait:350');
      capture('settled-light',[1,1,1,2,1,0]);
      release();
    }
    if (liveView) testLiveView({arm,step,state,capture,release,sample,flash,focus,status,bit,out,lab,videoPool});
    // The original getter can report either bit, but needs the right type.
    write(type,2);
    step('wait:400');
    assert.equal(isLocked(),0);
    capture('wrong-type',blocked);
    write(type,1);
    status(0);
    step('wait:400');
    capture('lost',blocked);
    status(bit);
    step('wait:400');
    arm();
    samples(1000,1010,320,350);
    step('wait:350');
    capture('waiting',[1,1,1,3,1,0],true);
    samples(980,1000);
    step('wait:400');
    capture('requested',[1,1,0,4,1,1],true).flashSettings = flashSettings();
    crossing();
    step('wait:400');
    capture('no-repeat',[1,1,0,4,1,1]);
    release();
    arm();
    crossing();
    release();
    capture('release-cancel',ready);
    arm();
    crossing();
    dropAtCheck = true;
    step('wait:400');
    assert.equal(dropAtCheck,false);
    capture('late-loss',blocked);
    status(bit);
    step('wait:350');
    capture('no-rearm-while-held',blocked);
    release();
    // OK is a real emulator key here. Deliberately delay the hardware
    // clear so a stale status and lock type cannot authorize a new shot.
    run('ok wait:450');
    assert.equal(lab.sim.u32(accepted),0);
    assert.equal(isLocked(),1);
    capture('unlock-pending',blocked);
    status(0);
    write(type,0);
    run('s1:down wait:300');
    crossing();
    step('wait:400');
    capture('unlocked-half',blocked);
    release();
  }
  assert.equal(lab.sim.u32(live),initial);
}
