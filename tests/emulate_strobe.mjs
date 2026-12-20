import assert from 'node:assert/strict';

// E145 0100:0x159531 posts to queue 87. 0x159580 waits on queue 91.
// Accept only the observed 16-byte enable/disable requests. The native caller
// ignores the 12-byte reply. No settings are written by this stand-in.
export async function strobeSimulator(lab, load, step) {
  const { OLYQERD, OLYQEWR } = await load('src/lab/display.mjs');
  const { pack, unpack } = await load('src/util/bytes.mjs');
  return function acknowledge(command) {
    const rx = lab.alloc(new Uint8Array(16), 4);
    const desc = lab.alloc(pack('<II', rx, 16), 4);
    assert.equal(lab.call(OLYQERD, { d0: 87, d1: 0, a0: desc }, null, null, 200000).d0, 0);
    const words = unpack('<IIII', lab.sim.read(rx, 16));
    assert.deepEqual(words, [91, 0, command, 0]);
    const ack = lab.alloc(new Uint8Array(12), 4);
    const reply = lab.alloc(pack('<II', ack, 12), 4);
    assert.equal(lab.call(OLYQEWR, { d0: 91, d1: 0, a0: reply }, null, null, 200000).d0, 0);
    step('wait:200');
  };
}
