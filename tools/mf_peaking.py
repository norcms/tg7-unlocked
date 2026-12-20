"""E145 1103 still MF peaking. Reuse the OEM no-timeout request and MF entry points."""

import struct

if __package__:
    from . import analyze as oe
else:
    import analyze as oe


# Only these inline spans of the Norris arrow executable may change. In
# particular do not touch the lens, focus drive, LED, GUI key or timer drivers.
BASE_MAIN = "8be6a5327890264cbdbf00d1e33022204b940527842883770d5bf2e052770a0e"
SPANS = {
    0xc00b1b: 0xc00b28, 0xc06480: 0xc064b0, 0xc0670b: 0xc06738,
    0xc21887: 0xc218e2, 0xc21be7: 0xc21c17,
    0xc21ce0: 0xc21d3e,
}


class Inline:
    """Bounded AM33 fragments. Branch and call offsets are relative to the opcode."""

    def __init__(self, start):
        self.start = start
        self.data = bytearray()

    @property
    def pc(self):
        return self.start + len(self.data)

    def emit(self, hex_bytes):
        self.data.extend(bytes.fromhex(hex_bytes))

    def branch(self, opcode, target):
        self.data.extend(struct.pack('<Bb', opcode, target - self.pc))

    def jump(self, target):
        self.data.extend(struct.pack('<Bh', 0xcc, target - self.pc))

    def call(self, target, mask=0, frame=4):
        delta = target - self.pc
        if -32768 <= delta < 32768:
            self.data.extend(struct.pack('<BhBB', 0xcd, delta, mask, frame))
        else:
            self.data.extend(struct.pack('<BiBB', 0xdd, delta, mask, frame))

    def at(self, expected):
        oe.require(self.pc == expected, f"MF entry moved: {self.pc:#x} != {expected:#x}")

    def edit(self, main):
        end = SPANS[self.start]
        oe.require(self.pc <= end, f"MF fragment overflow at {self.start:#x}")
        return self.start, bytes(main[self.start:end]), bytes(self.data).ljust(end-self.start, b'\xcb')


def changes(main):
    oe.require(oe.sha(main) == BASE_MAIN, "Unexpected pre-peaking 0100")
    read_setting = 0xc00e58
    timeout, check_mf, check_assist = 0xc00b1b, 0xc06489, 0xc06714
    enter, setup, monitor = 0xc21d05, 0xc21d0d, 0xc21d23
    activate, start = 0xc21bf0, 0xc218c1
    beq, bne, bra = 0xc8, 0xc9, 0xca

    # Both startMFAssist and updateMFAssist use this leaf (frame 0).
    # Preserve the native zero for all types other than timed assist.
    timer = Inline(timeout)
    timer.emit('a0 01 c8 06 00 de 00 00')
    timer.jump(check_mf)

    # The same takeOperateMFStateTransition(0), ctrlMonitoringState(1,1)
    # pair was inlined at four sites. Share it so no padding outside these
    # functions or extra RAM is needed. The two return-to-LV sites skip
    # over the new predicate, which has a separate entry and return.
    live = Inline(0xc06480)
    live.call(enter)
    live.branch(bra, 0xc064c1)
    live.at(check_mf)
    live.emit('f8 fe fc 80 19')       # reserve nested call word, setting 25
    live.call(read_setting, 0xa0, 24)
    live.emit('a0 02 c8 06 a0 0c')    # MF (2) or Super Macro MF (12)
    live.branch(bne, 0xc064a9)
    live.emit('80 2c')                # setting 44, stills only
    live.call(read_setting, 0xa0, 24)
    live.emit('a0 00')
    live.branch(bne, 0xc064a9)
    live.jump(check_assist)
    live.at(0xc064a9)
    live.emit('2c d0 07 df 00 04')    # original 2000 ms

    resume = Inline(0xc0670b)
    resume.call(enter)
    resume.branch(bra, 0xc06738)
    resume.at(check_assist)
    for load_id, expected in [('2c 38 02', 'a0 01'), ('2c 1c 01', 'a0 00')]:
        resume.emit(load_id)          # 568 peaking on, 284 magnification off
        resume.call(read_setting, 0xa0, 24)
        resume.emit(expected)
        resume.branch(bne, 0xc06730)
    resume.emit('00 df 00 04')        # no timeout
    resume.at(0xc06730)
    resume.emit('2c d0 07 df 00 04')

    # The monitor update always ends assist before handling S1 down/up.
    # Keep the two controls, reclaiming the debug log for the shutter guard.
    release = Inline(0xc21887)
    release.call(0xc00a78)
    release.emit('72 fc c4 02 00 00 01')  # event - 0x01000002
    release.branch(beq, 0xc218a7)
    release.emit('a0 01')
    release.branch(bne, 0xc218be)
    release.call(monitor)
    release.call(activate)
    release.branch(bra, 0xc218be)
    release.at(0xc218a7)
    release.data.extend(main[0xc218b7:0xc218bd])
    release.call(0xc37f26, 0x20, 12)
    release.emit('00')
    release.data.extend(main[0xc218d6:0xc218df])
    release.at(0xc218be)
    release.emit('df 20 0c')
    # A return to live view can also happen with S1 still held after S2.
    release.at(start)
    release.emit('a0 01')             # OEM eligibility result
    release.branch(bne, 0xc218df)
    release.emit('fc cc 02 00 00 01')
    release.call(0xbfd22a, 0xc0, 12)  # getKeyState(S1)
    release.emit('a0 00')
    release.branch(bne, 0xc218df)
    release.emit('80 02')
    release.call(0xc00985, 0xf0, 24)   # independent peaking, no zoom
    release.at(0xc218df)
    release.emit('df 00 04')

    # The child-state cleanup uses the same two OEM calls without rearming.
    clear = Inline(0xc21be7)
    clear.emit('8a 1b')               # d2 = 27 for subsequent diagnostic
    clear.call(setup)
    clear.branch(bra, 0xc21c17)
    clear.at(activate)
    clear.emit('fc a4 8c ce db 61 a0 00')  # existing assist owns the display
    clear.branch(bne, 0xc21c13)
    clear.emit('80 01')
    clear.call(timeout, 0, 0)
    clear.emit('a0 00')
    clear.branch(bne, 0xc21c13)
    clear.emit('80 1e')               # OEM action 30 eligibility check
    clear.call(0xbff4da, 0xf0, 92)
    clear.jump(start)
    clear.at(0xc21c13)
    clear.emit('df 00 04')

    # Move the original entry sequence ahead of the shared methods. Drop
    # just the setStateFocusDrive log. Leave the event dispatch tail intact.
    drive = Inline(0xc21ce0)
    drive.call(0xc22461, 0, 0)
    drive.emit('a0 00 c8 08 00')
    drive.call(0xc22458, 0, 0)
    drive.data.extend(main[0xc21d01:0xc21d10])
    drive.call(enter)
    drive.branch(bra, 0xc21d3e)
    drive.at(enter)
    drive.call(setup)
    drive.jump(activate)
    drive.at(setup)
    drive.data.extend(main[0xc21d10:0xc21d16])
    drive.call(0xc37f26, 0x20, 12)
    drive.data.extend(main[0xc21d1d:0xc21d26])
    drive.at(monitor)
    drive.data.extend(main[0xc21d26:0xc21d2c])
    drive.call(0xc37f26, 0x20, 12)
    drive.data.extend(main[0xc21d33:0xc21d3e])
    drive.emit('df 00 04')
    drive.at(0xc21d3e)
    return [block.edit(main) for block in (timer, live, resume, release, clear, drive)]
