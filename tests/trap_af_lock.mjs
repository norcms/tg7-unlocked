// Called from trap_focus.mjs. E145 has no S-AFLOCK service in this emulator.
// Run the OEM OK handler on a half press with a scratch event record.
// Supply only the missing shooting-service state, lock type and sensor flag.
// Never inject the accepted-request latch, TF state or incoming shutter keys.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function testAfLock({ lab, out, run, step, state, check, get, arm, release,
  samples, crossing, flash, flashSettings, expected, down, up }) {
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
  lab.observe(0x50ac42d1, () => {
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
      assert.deepEqual(item.s2, label === 'requested' ? [down,up] : [], label);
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
