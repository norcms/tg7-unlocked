# E145, main build 1103. All pointers are run-time addresses.
# Shared words occupy the last 128 bytes of section 1's copied padding.
# Use the uncached alias, as for the existing UI_IN flags.
.am33
.equ S,        0xa0217f80
.equ ENABLE,   0
.equ HOLD,     4
.equ ARM,      8
.equ PHASE,    12
.equ SERIAL,   16
.equ RECENT,   20
.equ MISSED,   24
.equ STREAK,   28
.equ REF1,     32
.equ REF2,     36
.equ REF3,     40
.equ LIGHT,    44
.equ LASTVD,   48
.equ TICKS,    52
.equ ELIGIBLE, 56
.equ SHOT,     60
.equ LAST1,    64
.equ LAST2,    68
.equ LAST3,    72
.equ ACTIVE,   76
.equ LASTB,    80
.equ BOUND_FOCUS, 100
.equ REASON,   104
.equ PREARM,   108
.equ AREA,     112
.equ FIRST_TICK, 116
.equ USE_LV,   120
.equ LV_CROP,  124
.equ REF_LIMIT, 12  # GUI polls, not frames or seconds

.section .keys,"ax"
.global key_entry
key_entry:
    mov d0,d2
    mov S,a0
    mov (ENABLE,a0),d1
    cmp 1,d1
    bne keys_done
    cmp 0x02000100,d2
    beq half_down
    # A real full press, zoom, release, or another input cancels the wait.
    clr d1
    mov d1,(HOLD,a0)
    mov d1,(ARM,a0)
    mov d1,(PHASE,a0)
    mov d1,(SHOT,a0)
    cmp 0x02010100,d2
    beq keys_done
    mov d1,(ELIGIBLE,a0)
    cmp 0x02021901,d2
    bne keys_done
    mov d1,(ENABLE,a0)
    bra keys_done
half_down:
    mov (HOLD,a0),d1
    cmp 0,d1
    bne keys_done
    mov (ELIGIBLE,a0),d1
    cmp 1,d1
    bne keys_done
    mov d1,(HOLD,a0)
    clr d1
    mov d1,(SHOT,a0)
    mov d1,(TICKS,a0)
    mov d1,(PHASE,a0)
    mov d1,(STREAK,a0)
    mov d1,(MISSED,a0)
    mov d1,(LAST1,a0)
    mov d1,(USE_LV,a0)
    # Distinguish a silent FCS path from callbacks seen only before S1.
    # PREARM never provides an optical sample for the new press.
    mov (PREARM,a0),d1
    mov d1,(REASON,a0)
    clr d1
    mov d1,(PREARM,a0)
    mov -1,d1
    mov d1,(LASTVD,a0)
    mov (SERIAL,a0),d1
    mov d1,(RECENT,a0)
    mov 1,d1
    mov d1,(ARM,a0)
keys_done:
    movbu (0xa21c2754),d1
    jmp key_return

.section .sensor,"ax"
.global sensor_entry
# This callback is a producer only. No stack growth, waiting, motor commands,
# hardware writes or UI calls. Preserve the original counter update and post.
sensor_entry:
    mov S,a0
    mov (ARM,a0),d0
    cmp 1,d0
    beq armed_sample
    mov (ENABLE,a0),d0
    cmp 1,d0
    bne sensor_done
    mov (HOLD,a0),d1
    cmp 0,d1
    bne sensor_done
    mov d0,(PREARM,a0)
    bra sensor_done
armed_sample:
    mov (USE_LV,a0),d0
    cmp 0,d0
    bne sensor_done
    mov (20,sp),a1
    movhu (36,sp),d0
    mov (LASTVD,a0),d1
    cmp d0,d1
    beq sensor_done
    mov d0,(LASTVD,a0)
    mov (USE_LV,a0),d1
    cmp 0,d1
    bne sensor_done
    # OEM 5af5c8 copies three words per band. 5af690 selects a word
    # by workspace+22104. The callback base is workspace+18648. Never
    # index the inline block as a grid or mix different areas in one hold.
    movbu (3452,a1),d0
    btst 32,d0
    bne wrong_area
    movbu (3456,a1),d0
    cmp 3,d0
    bcc wrong_area
    mov (PHASE,a0),d1
    cmp 0,d1
    beq set_area
    mov (AREA,a0),d1
    cmp d0,d1
    bne wrong_area
set_area:
    mov d0,(AREA,a0)
    asl2 d0
    add d0,a1
    mov (816,a1),d2
    mov (840,a1),d3
    mov (864,a1),a2
    mov (888,a1),a3
    call assess,[],0
    bra sensor_done
wrong_area:
    mov 9,d1
    call invalid,[],0
sensor_done:
    mov (20,sp),a2
    add 1025,a2
    jmp sensor_return

# FCS and live view share one decision path. Each native caller already
# has an outgoing slot at (sp). Leaf calls require no additional stack.
assess:
    mov 3,d1
    cmp 64,d2
    bcs invalid
    cmp 64,d3
    bcs invalid
    cmp 64,a2
    bcs invalid
    cmp 0,d2
    blt invalid
    cmp 0,d3
    blt invalid
    cmp 0,a2
    blt invalid
    mov 4,d1
    cmp 256,a3
    bcs invalid
    cmp 0,a3
    blt invalid
    # Identical buffers cannot count as consecutive confirmations.
    mov (LAST1,a0),d0
    cmp d2,d0
    bne fresh
    mov (LAST2,a0),d0
    cmp d3,d0
    bne fresh
    mov (LAST3,a0),d0
    cmp a2,d0
    bne fresh
    mov (LASTB,a0),d0
    cmp a3,d0
    beq assessed
fresh:
    mov d2,(LAST1,a0)
    mov d3,(LAST2,a0)
    mov a2,(LAST3,a0)
    mov a3,(LASTB,a0)
    mov (PHASE,a0),d1
    cmp 0,d1
    beq candidate
    cmp 1,d1
    bne compare_sample
    # Never confirm an old candidate just because startup has more time.
    mov (TICKS,a0),d0
    mov (FIRST_TICK,a0),d1
    sub d1,d0
    cmp 5,d0
    bcs compare_sample
candidate:
    mov (TICKS,a0),d0
    mov d0,(FIRST_TICK,a0)
    mov d2,(REF1,a0)
    mov d3,(REF2,a0)
    mov a2,(REF3,a0)
    mov a3,(LIGHT,a0)
    mov 2,d1
    mov d1,(REASON,a0)
    mov 1,d1
    bra publish
compare_sample:
    # Refuse a brightness change greater than 1/8 in either direction.
    mov (LIGHT,a0),d0
    mov d0,d1
    lsr 3,d1
    sub d1,d0
    cmp d0,a3
    bcs light_changed
    add d1,d0
    add d1,d0
    cmp d0,a3
    bhi light_changed
    # Two out of three bands. Low is <= 5/8, high is >= 7/8.
    clr d2
    clr d3
    mov 0,a2
band:
    mov a0,a1
    add a2,a1
    mov (REF1,a1),d0
    mov (LAST1,a1),a3
    mov d0,d1
    lsr 3,d1
    sub d1,d0
    cmp d0,a3
    bcs maybe_low
    # During acquisition require agreement in both directions. Once REF
    # is established an even sharper returning subject still counts.
    mov (PHASE,a0),a1
    cmp 1,a1
    bne high
    add d1,d0
    add d1,d0
    cmp d0,a3
    bhi next_band
high:
    inc d2
    bra next_band
maybe_low:
    sub d1,d0
    sub d1,d0
    cmp d0,a3
    bhi next_band
    inc d3
next_band:
    inc4 a2
    cmp 12,a2
    bne band
    mov (PHASE,a0),d1
    cmp 1,d1
    bne after_reference
    # Confirm the reference before allowing a departure.
    cmp 2,d2
    bcs unstable
    mov 2,d1
    bra reset_streak
after_reference:
    cmp 2,d1
    bne waiting
    cmp 2,d3
    bcs reset_streak
    bra count
waiting:
    cmp 2,d2
    bcc still_high
    mov 3,d1
    bra reset_streak
still_high:
    cmp 4,d1
    beq publish
count:
    mov (STREAK,a0),d0
    inc d0
    mov d0,(STREAK,a0)
    cmp 2,d0
    bcs publish
    inc d1
reset_streak:
    clr d0
    mov d0,(STREAK,a0)
publish:
    mov d1,(PHASE,a0)
    mov (SERIAL,a0),d0
    inc d0
    mov d0,(SERIAL,a0)
    bra assessed
light_changed:
    mov (PHASE,a0),d1
    cmp 2,d1
    bcs unstable
    mov 7,d1
    bra invalid
unstable:
    mov 5,d1
invalid:
    # Retry only during acquisition. A rejected pair cannot contribute
    # either member to a reference. An established reference never moves.
    mov d1,(REASON,a0)
    mov (PHASE,a0),d0
    cmp 2,d0
    bcc abort_sensor
    clr d0
    mov d0,(PHASE,a0)
    bra assessed
abort_sensor:
    clr d0
    mov d0,(ARM,a0)
    mov 5,d0
    mov d0,(PHASE,a0)
assessed:
    retf [],0

.section .gui,"ax"
.global drive_entry,draw_entry,refresh_entry
.global flags_entry,values_entry,items_entry,highlight_entry,caption_entry
# Extra RAM words are part of the same 128-byte transient record.
.equ ALLOC,    84
.equ LIST,     88
.equ CURSOR,   92
.equ TF_X,     96

# Reserve one extra entry in both native arrays BEFORE either is used.
# Leave the OEM enumeration count unchanged until the list is populated.
flags_entry:
    mov (24,sp),a0
    movhu (a0),d0
    mov (44,sp),a1
    movhu (a1),d1
    cmp 2081,d1
    bne flags_native
    clr d1
    mov d1,(S+ALLOC)
    mov d1,(S+LIST)
    cmp 7,d0
    bne flags_native
    movhu (0x61a50f54),d1
    cmp 2081,d1
    bne flags_native
    mov (S+ACTIVE),d1
    cmp 1,d1
    bne flags_native
    mov (28,sp),d1
    mov d1,(S+ALLOC)
    inc d0
flags_native:
    add d0,d0
    jmp flags_return

values_entry:
    mov (24,sp),a0
    clr d2
    movhu (a0),d0
    mov d2,d3
    mov (28,sp),d1
    mov (S+ALLOC),a1
    cmp d1,a1
    bne values_native
    cmp 7,d0
    bne values_native
    inc d0
values_native:
    asl2 d0
    jmp values_return

# Retain the seven OEM choices and insert a distinct cursor position at 1.
# Both 0 and 1 use the OEM single-exposure value; never pass an unknown
# setting to capture or storage. The camera still owns and frees both arrays.
items_entry:
    mov (S+ALLOC),d0
    cmp a2,d0
    bne items_done
    clr d0
    mov d0,(S+ALLOC)
    movhu (80,a2),d0
    cmp 2081,d0
    bne items_done
    movhu (96,a2),d0
    cmp 7,d0
    bne items_done
    mov (104,a2),a0
    mov (108,a2),a1
    cmp 0,a0
    beq items_done
    cmp 0,a1
    beq items_done
    mov (a1),d0
    cmp 0,d0
    bne items_done
    mov (4,a1),d0
    cmp 1,d0
    bne items_done
    mov (24,a1),d0
    cmp 38,d0
    bne items_done
    movhu (98,a2),d2
    cmp 7,d2
    bcc items_done
    add 12,a0
    add 24,a1
    mov 7,d1
copy_item:
    movhu (a0),d0
    movhu d0,(2,a0)
    mov (a1),d0
    mov d0,(4,a1)
    add -2,a0
    add -4,a1
    add -1,d1
    bne copy_item
    mov 8,d0
    movhu d0,(96,a2)
    cmp 0,d2
    bne advance_cursor
    mov (S+ENABLE),d0
    cmp 1,d0
    bne remember_cursor
advance_cursor:
    inc d2
remember_cursor:
    movhu d2,(98,a2)
    mov a2,(S+LIST)
    mov d2,(S+CURSOR)
items_done:
    clr d0
    movhu d0,(152,a2)
    jmp items_return

# The stock renderer matches by value. Distinguish the two single-frame
# entries by index, while allowing the native seven-cell window to scroll.
highlight_entry:
    mov (84,sp),d1
    mov (52,sp),a0
    mov (S+LIST),d0
    cmp a0,d0
    bne native_highlight
    movhu (80,a0),d0
    cmp 2081,d0
    bne native_highlight
    movhu (96,a0),d0
    cmp 8,d0
    bne native_highlight
    movhu (98,a0),d0
    mov d0,(S+CURSOR)
    mov (24,sp),d1
    cmp 1,d1
    bne index_test
    movhu (68,sp),d1
    cmp 0,d1
    beq at_left
    mov 194,d1
    bra save_x
at_left:
    mov 127,d1
save_x:
    mov d1,(S+TF_X)
    mov 1,d1
index_test:
    cmp d1,d0
    beq selected
    jmp unselected
native_highlight:
    cmp d1,d3
    beq selected
    jmp unselected
selected:
    jmp selection

# Switch the title only for the native single-frame label of this panel.
# The existing widget sizes and centers the UTF-16 text using the UI font.
caption_entry:
    mov (20,sp),a0
    movhu (130,a0),d0
    cmp 112,d0
    bne normal_caption
    mov (4,a0),d1
    cmp 0x0a318010,d1
    bne normal_caption
    mov (S+LIST),d1
    cmp 0,d1
    beq normal_caption
    mov (S+CURSOR),d1
    cmp 1,d1
    bne normal_caption
    mov trap_title,a0
    jmp caption_ready
normal_caption:
    jmp caption_lookup
.balign 2
trap_title:
    .short 84,114,97,112,32,70,111,99,117,115,0

# Commit the independent choice on OK. Arrow and dial movements preview
# the option and use the normal camera cursor, repeat and wrap handlers.
drive_entry:
    mov d0,a3
    cmp 0x900c,d0
    bne drive_done
    movhu (0x61a50f54),d0
    cmp 2081,d0
    bne drive_done
    mov (S+LIST),d0
    cmp 0,d0
    beq drive_done
    clr d1
    mov d1,(S+ARM)
    mov d1,(S+HOLD)
    mov d1,(S+PHASE)
    mov d1,(S+ELIGIBLE)
    mov d1,(S+PREARM)
    mov (S+CURSOR),d0
    cmp 1,d0
    bne save_choice
    mov 1,d1
save_choice:
    mov d1,(S+ENABLE)
drive_done:
    mov a3,d0
    mov (0x61a50f48),a0
    jmp drive_return

draw_entry:
    mov (896,sp),a1
    mov (S+LIST),d2
    cmp 0,d2
    beq live_icon
    mov (S+TF_X),d2
    cmp 422,d1
    bne plain_item
    cmp 0xa34e138c,a1
    bne live_icon
    cmp d2,d0
    bne draw_done
    mov 0xa3378a28,a1
    bra draw_done
plain_item:
    cmp 427,d1
    bne live_icon
    cmp 0xa30cc4c8,a1
    bne live_icon
    add 7,d2
    cmp d2,d0
    bne draw_done
    mov 0xa3379a28,a1
    bra draw_done
live_icon:
    # The normal drive icon is hidden after a long half press. Show the
    # status below M for the duration of the hold, including a lost signal.
    cmp 0xa3377a40,a1
    bne drive_icon
    cmp 8,d0
    bne draw_done
    cmp 422,d1
    bne draw_done
    mov (S+ENABLE),d2
    cmp 1,d2
    bne draw_done
    mov (S+HOLD),d2
    cmp 1,d2
    beq show_hold
    # AF lock can hide the side panel. Mark the second-press state on M.
    mov (S+ELIGIBLE),d2
    cmp 1,d2
    bne draw_done
    mov (S+BOUND_FOCUS),d2
    cmp 0,d2
    beq show_afl
    cmp 11,d2
    bne draw_done
show_afl:
    mov 0xa3381a28,a1
    bra draw_done
show_hold:
    mov 0xa337ca28,a1
    mov (S+SHOT),d2
    cmp 1,d2
    beq shot_icon
    mov (S+PHASE),d2
    cmp 5,d2
    beq failed_icon
    cmp 2,d2
    bcs draw_done
    mov 0xa337da28,a1
    cmp 3,d2
    bcs draw_done
    mov 0xa337ea28,a1
    bra draw_done
drive_icon:
    cmp 0xa30cc4c8,a1
    bne draw_done
    cmp 19,d0
    bne draw_done
    # The side of the editor previews its cursor, not the last committed
    # choice. Returning to Single shows a plain frame even before OK.
    mov (S+LIST),d2
    cmp 0,d2
    beq committed_icon
    mov (S+CURSOR),d2
    cmp 1,d2
    bne draw_done
    mov 0xa3379a28,a1
    bra draw_done
committed_icon:
    mov (S+ENABLE),d2
    cmp 1,d2
    bne draw_done
    mov 0xa337aa28,a1
    mov (S+ELIGIBLE),d2
    cmp 1,d2
    bne draw_done
    mov 0xa337ba28,a1
    bra draw_done
failed_icon:
    mov 0xa337fa28,a1
    mov (S+REASON),d2
    cmp 9,d2
    bls fcs_icon
    cmp 13,d2
    bls live_icon_1
    cmp 16,d2
    bhi draw_done
    add -14,d2
    asl 12,d2
    mov 0xa3378e28,a1
    add d2,a1
    bra draw_done
live_icon_1:
    add -10,d2
    asl 10,d2
    mov 0xa3382a28,a1
    add d2,a1
    bra draw_done
fcs_icon:
    asl 12,d2
    mov 0xa3379228,a1
    add d2,a1
    bra draw_done
shot_icon:
    mov 0xa3380a28,a1
draw_done:
    exth d0
    exth d1
    jmp draw_return

refresh_entry:
    cmp 0xf000,d2
    bne refresh_done
    clr d0
    mov d0,(S+LIST)
    mov d0,(S+ALLOC)
    call poll,[d2,d3,a2,a3],24
refresh_done:
    mov sp,a0
    add 52,a0
    mov 10,d1
    clr d0
    mov d0,(36,sp)
    mov 33,d0
    mov d0,(32,sp)
    jmp refresh_return

.section .logic,"ax"
.global poll
poll:
    mov S,a2
    mov 43,d0
    call get_setting,[],4
    cmp 6,d0
    bne leave_mode
    mov 1,d0
    mov d0,(ACTIVE,a2)
    mov (ENABLE,a2),d0
    cmp 1,d0
    bne disarm
    mov 2081,d0
    call get_setting,[],4
    cmp 0,d0
    bne disable
    mov 1526,d0
    call get_setting,[],4
    cmp 0,d0
    bne disable
    mov 44,d0
    call get_setting,[],4
    cmp 0,d0
    bne disable
    mov 25,d0
    call get_setting,[],4
    mov d0,d2
    cmp 2,d0
    beq focus_valid
    cmp 12,d0
    beq focus_valid
    # AF and Super Macro AF need an explicit, still-active half-press
    # lock. Never use an ordinary AF completion as the lock or the trigger.
    cmp 0,d0
    beq check_af
    cmp 11,d0
    bne disarm
check_af:
    call af_locked,[],0
    cmp 1,d0
    bne disarm
    # Do not arm on the first half press used to acquire AF lock.
    mov (HOLD,a2),d0
    cmp 1,d0
    beq focus_valid
    mov 256,d0
    call raw_key,[d2,d3,a2,a3],24
    cmp 1,d0
    bne disarm
focus_valid:
    mov (HOLD,a2),d0
    cmp 0,d0
    beq remember_focus
    mov (BOUND_FOCUS,a2),d0
    cmp d2,d0
    bne disarm
remember_focus:
    mov d2,(BOUND_FOCUS,a2)
    # Trap Focus requests a normal release. Leave flash selection, power
    # and readiness to the same camera logic used for manual releases.
    mov 1,d0
    mov d0,(ELIGIBLE,a2)
    mov (HOLD,a2),d0
    cmp 1,d0
    bne finished
    mov (ARM,a2),d0
    cmp 1,d0
    bne finished
    mov (TICKS,a2),d0
    inc d0
    mov d0,(TICKS,a2)
    # Only AF lock can switch. An FCS callback, even an invalid one,
    # claims the press. Never mix the two scales or reuse an AF scan.
    cmp 3,d0
    bne deadline
    cmp 0,d2
    beq try_live
    cmp 11,d2
    bne deadline
try_live:
    # State 2 closes the producer gate while checking for an in-flight
    # first FCS notification. A finished FCS sample keeps its source.
    mov 2,d1
    mov d1,(USE_LV,a2)
    mov (LASTVD,a2),d1
    cmp -1,d1
    beq choose_live
    clr d1
    bra set_source
choose_live:
    mov 1,d1
set_source:
    mov d1,(USE_LV,a2)
deadline:
    cmp 60,d0
    bcc expired
    cmp REF_LIMIT,d0
    bcs poll_serial
    mov (PHASE,a2),d0
    cmp 2,d0
    bcs timeout
poll_serial:
    mov (SERIAL,a2),d3
    mov (RECENT,a2),d1
    cmp d3,d1
    bne updated
    mov (MISSED,a2),d0
    inc d0
    mov d0,(MISSED,a2)
    cmp 5,d0
    bcc check_gap
    bra finished
updated:
    mov d3,(RECENT,a2)
    clr d0
    mov d0,(MISSED,a2)
    mov (PHASE,a2),d0
    cmp 4,d0
    bne finished
    mov 256,d0
    call raw_key,[d2,d3,a2,a3],24
    cmp 0,d0
    bne disarm
    .global final_s2_entry
final_s2_entry:
    mov 257,d0
    call raw_key,[d2,d3,a2,a3],24
    cmp 1,d0
    bne disarm
    # A release or an unlock can arrive while the key queries run.
    mov 25,d0
    call get_setting,[],4
    cmp d2,d0
    bne disarm
    cmp 2,d0
    beq final_checks
    cmp 12,d0
    beq final_checks
    call af_locked,[],0
    cmp 1,d0
    bne disarm
final_checks:
    mov (ARM,a2),d0
    cmp 1,d0
    bne finished
    mov (PHASE,a2),d0
    cmp 4,d0
    bne finished
    mov (HOLD,a2),d0
    cmp 1,d0
    bne finished
    clr d0
    mov d0,(ARM,a2)
    mov 1,d0
    mov d0,(SHOT,a2)
    # Same two events forwarded by UI_IN. Do not change physical key state.
    mov 0x02000101,d0
    clr d1
    mov 0,a0
    call post_key,[d2,d3,a2],16
    mov 0x02010101,d0
    clr d1
    mov 0,a0
    call post_key,[d2,d3,a2],16
    bra finished
check_gap:
    mov (PHASE,a2),d0
    cmp 2,d0
    bcs finished
    mov 6,d0
    bra set_reason
expired:
    mov 8,d0
set_reason:
    mov d0,(REASON,a2)
timeout:
    clr d0
    mov d0,(ARM,a2)
    mov 5,d0
    mov d0,(PHASE,a2)
    bra finished
leave_mode:
    clr d0
    mov d0,(ACTIVE,a2)
disable:
    clr d0
    mov d0,(ENABLE,a2)
disarm:
    clr d0
    mov d0,(ELIGIBLE,a2)
    mov d0,(ARM,a2)
    mov d0,(HOLD,a2)
    mov d0,(PHASE,a2)
    mov d0,(STREAK,a2)
    mov d0,(SHOT,a2)
finished:
    ret [d2,d3,a2,a3],24

# Read the same E145 status sources as the camera without invoking its
# application services from the GUI task. The request latch alone can be
# stale. The two live flags implement the stock getAflState OR operation.
af_locked:
    mov (0x61a3d068),d0       # c00121: startAFlockBy1stR accepted
    cmp 1,d0
    bne no_af_lock
    mov (0x61a33c94),d0       # 6a461b: getFuncAfLockType
    cmp 1,d0
    bne no_af_lock
    mov (0x61cd4f64),d0       # 2cffa3: status 16 or 15
    and 0x20002000,d0
    beq no_af_lock
    mov 1,d0
    retf [],0
no_af_lock:
    clr d0
    retf [],0

# E145 display_update_through_image, after the request addresses are
# copied and before any crop adjustment. Only the stock memory manager
# owns the video window. Never write to the image or retain its mapping.
# In this 64-byte frame (sp)..(24,sp) are unused outgoing arguments.
.global live_entry
live_entry:
    mov (S+ARM),d0
    cmp 1,d0
    bne live_return
    mov (S+USE_LV),d0
    cmp 1,d0
    bne live_return
    mov (32,sp),d0
    cmp 0,d0
    bne live_return
    mov d2,(24,sp)
    mov d2,a0
    mov (12,a0),d0
    cmp 1,d0
    bne bad_format
    mov (44,a0),d0
    cmp 0x04380780,d0
    bne bad_format
    # (16,sp) is zero for direct DRAM, otherwise the video slot bit,
    # then the mapped CPU address only during the read.
    clr d1
    mov d1,(16,sp)
    mov (44,sp),d0
    btst 3,d0
    bne bad_buffer
    cmp 0xdec39800,d0
    bcc video_bank
    # Pool 0x0700. Require a whole frame inside one direct DRAM block.
    sub 0xac869340,d0
    cmp 0x023cb000,d0
    bcc bad_buffer
block_offset:
    cmp 0x8f2c00,d0
    bcs in_block
    sub 0x8f2c00,d0
    bra block_offset
in_block:
    cmp 0x4fe400,d0
    bhi bad_buffer
    bra live_geometry
video_bank:
    # 2f4314 selects MM pool 0x0a00. 3c5901 constructs five packed
    # 1920x1080 slots. Admit their exact bus bases, never interior pointers.
    sub 0xdec39800,d0
    cmp 0x13c6800,d0
    bcc bad_buffer
    mov 1,d1
video_index:
    cmp 0,d0
    beq video_slot
    cmp 0x3f4800,d0
    bcs bad_buffer
    sub 0x3f4800,d0
    add d1,d1
    bra video_index
video_slot:
    mov d1,(16,sp)
    mov (0xa21348d0),d0
    cmp 0xdec39800,d0
    bne bad_slot
    mov (0xa21348d4),d0
    cmp 0x3f4800,d0
    bne bad_slot
    # +20 tracks free slots. The pool id and capacity are at +22/+24.
    movhu (0xa21348de),d0
    cmp 0x0a00,d0
    bne bad_slot
    movhu (0xa21348e0),d0
    cmp 5,d0
    bne bad_slot
    movhu (0xa21348e2),d0
    cmp 1920,d0
    bne bad_slot
    movhu (0xa21348e4),d0
    cmp 1080,d0
    bne bad_slot
    mov (0xa21348cc),d0
    and d1,d0
    beq bad_slot
live_geometry:
    # Validate offset and extent before computing the centre of the
    # visible crop. The two-pixel differences fit inside 128 x 96.
    movhu (48,a0),d0
    cmp 128,d0
    bcs bad_crop
    movhu (40,a0),d1
    add d0,d1
    cmp 1920,d1
    bhi bad_crop
    lsr 1,d0
    sub d0,d1
    add d1,d1
    mov d1,a2
    movhu (50,a0),d0
    cmp 96,d0
    bcs bad_crop
    movhu (42,a0),d1
    add d0,d1
    cmp 1080,d1
    bhi bad_crop
    lsr 1,d0
    sub d0,d1
    asl 8,d1
    mov d1,d0
    asl 4,d0
    sub d1,d0
    add d0,a2
    mov (S+PHASE),d0
    cmp 0,d0
    beq live_first
    # Keep the same buffer family for a full reference/crossing.
    mov (S+LASTVD),d0
    mov (44,sp),d1
    xor d1,d0
    btst 0x40000000,d0
    bne bad_crop
    mov (S+AREA),d0
    mov (48,a0),d1
    cmp d0,d1
    bne bad_crop
    mov (S+LV_CROP),d0
    mov (40,a0),d1
    cmp d0,d1
    bne bad_crop
    bra check_bank
live_first:
    mov (48,a0),d0
    mov d0,(S+AREA)
    mov (40,a0),d0
    mov d0,(S+LV_CROP)
check_bank:
    mov (44,sp),d0
    mov (S+LASTVD),d1
    cmp d1,d0
    beq live_restore
    mov (16,sp),d1
    cmp 0,d1
    beq direct_frame
    # Use the native nonblocking acquire (d1 bit 0 => timeout 0).
    # No nested mappings, blocking waits, or direct peripheral writes.
    mov (0x8050),d0
    cmp 2,d0
    bhi window_busy
    call in_interrupt,[],0
    cmp 0,d0
    bne window_busy
    call window_mode,[],0
    cmp 0,d0
    bne window_busy
    mov (44,sp),d0
    mov 1,d1
    call video_acquire,[d2,d3,a2,a3],48
    cmp 0,d0
    beq window_busy
    mov d0,(16,sp)
    mov (44,sp),d1
    sub 0x20000000,d1
    cmp d0,d1
    bne return_invalid
    call window_mode,[],0
    cmp 4,d0
    bne return_invalid
    mov (16,sp),d0
direct_frame:
    add d0,a2
    mov (44,sp),d0
    mov d0,(S+LASTVD)
    mov (S+SERIAL),d0
    mov d0,(20,sp)
    # Twelve rows, 24 points per row. Sum absolute luma differences
    # across two pixels on both axes. Interleave rows into three groups.
    # a2 starts one row above (-46,-33). Row stride is 3840 bytes.
    add -130652,a2
    clr d3
    mov d3,(4,sp)
    mov d3,(8,sp)
    mov d3,(12,sp)
    mov 12,a0
live_row:
    mov 24,a3
    mov (4,sp),d2
live_point:
    movbu (3838,a2),d0
    movbu (3842,a2),d1
    sub d1,d0
    bge live_dx
    not d0
    inc d0
live_dx:
    add d0,d2
    movbu (a2),d0
    movbu (7680,a2),d1
    sub d1,d0
    bge live_dy
    not d0
    inc d0
live_dy:
    add d0,d2
    movbu (3840,a2),d0
    add d0,d3
    add 8,a2
    add -1,a3
    cmp 0,a3
    bne live_point
    mov (8,sp),d0
    mov d0,(4,sp)
    mov (12,sp),d0
    mov d0,(8,sp)
    mov d2,(12,sp)
    add 22848,a2
    add -1,a0
    cmp 0,a0
    bne live_row
    # No early exits between acquiring a valid window and releasing it.
    # Return the lease even on a key release, timeout or invalid sample.
    mov (16,sp),d0
    cmp 0,d0
    beq live_ready
    call video_release,[d2,d3,a2,a3],52
    mov (44,sp),d1
    cmp d1,d0
    bne window_error
    call window_mode,[],0
    cmp 0,d0
    bne window_error
live_ready:
    mov S,a0
    mov (ARM,a0),d0
    cmp 1,d0
    bne live_restore
    mov (USE_LV,a0),d0
    cmp 1,d0
    bne live_restore
    mov (20,sp),d0
    mov (SERIAL,a0),d1
    cmp d0,d1
    bne live_restore
    cmp 4608,d3
    bcs bad_light
    cmp 69984,d3
    bhi bad_light
    mov d3,a3
    mov (4,sp),d2
    mov (8,sp),d3
    mov (12,sp),a2
    mov (PHASE,a0),d0
    cmp 2,d0
    bcc live_compare
    # Reference needs texture in all three groups. A returning subject
    # must still pass the existing two-low and two-high checks.
    cmp 768,d2
    bcs bad_texture
    cmp 768,d3
    bcs bad_texture
    cmp 768,a2
    bcs bad_texture
live_compare:
    call assess,[],0
    bra live_restore
return_invalid:
    mov (16,sp),d0
    call video_release,[d2,d3,a2,a3],52
window_error:
    # An unexpected result invalidates the hold even before REF.
    mov S,a0
    mov 15,d1
    mov d1,(REASON,a0)
    call abort_sensor,[],0
    bra live_restore
window_busy:
    mov 14,d1
    bra reject_live
bad_slot:
    mov 16,d1
    bra reject_live
bad_format:
    mov 10,d1
    bra reject_live
bad_buffer:
    mov 11,d1
    bra reject_live
bad_crop:
    mov 12,d1
    bra reject_live
bad_texture:
    mov 13,d1
    bra reject_live
bad_light:
    mov 4,d1
reject_live:
    mov S,a0
    call invalid,[],0
live_restore:
    mov (24,sp),d2
live_return:
    mov d2,a0
    clr d0
    mov d0,(36,sp)
    mov (28,sp),d0
    jmp live_resume
