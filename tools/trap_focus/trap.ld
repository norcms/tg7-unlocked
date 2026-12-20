/* E145 1103. Existing copied sections, unchanged load boundaries. */
key_return = 0x60021020 + 0x10911b;
sensor_return = 0x60021020 + 0x5b083b;
live_resume = 0x60021020 + 0x1eeaea;
in_interrupt = 0x60021020 + 0x177e8;
window_mode = 0x60021020 + 0x46a21;
video_acquire = 0x60021020 + 0x3c54d6;
video_release = 0x60021020 + 0x3c5605;
drive_return = 0x60021020 + 0xdbc10c;
draw_return = 0x60021020 + 0xc4aa5c;
refresh_return = 0x60021020 + 0xd9367c;
get_setting = 0x60021020 + 0x28e273;
post_key = 0x60021020 + 0x223db;
raw_key = 0x60021020 + 0x108d78;
SECTIONS {
  .keys 0x60217e60 : { *(.keys) }
  .sensor 0x60631460 : { *(.sensor) }
  .logic 0x60ae51e0 : { *(.logic) }
  .gui 0x61189bc0 : { *(.gui) }
}
ASSERT(SIZEOF(.keys) <= 0x120, "UI_IN code overlaps state")
ASSERT(SIZEOF(.sensor) <= 0x3a0, "sensor overflow")
ASSERT(SIZEOF(.logic) <= 0x620, "controller overflow")
ASSERT(SIZEOF(.gui) <= 0x440, "GUI overflow")
flags_return = 0x60021020 + 0xd29e3c;
values_return = 0x60021020 + 0xd29e6c;
items_return = 0x60021020 + 0xd28dc0;
selection = 0x60021020 + 0xd437d4;
unselected = 0x60021020 + 0xd437d1;
caption_ready = 0x60021020 + 0xc58164;
caption_lookup = 0x60021020 + 0xc5815d;
