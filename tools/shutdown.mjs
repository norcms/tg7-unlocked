// Build-time captions for the TG-7's five known 4:2:2 JPEG profiles.
// Read and write the original Huffman-coded blocks. Manta's quantization
// and all coefficients outside its version field stay untouched.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const assets = new URL('../artwork/tg7-norris/shutdown/', import.meta.url);
const glyphs = JSON.parse(readFileSync(new URL('glyphs.json', assets)));
const SCAN = 589;
const zigzag = [
   0, 1, 8,16, 9, 2, 3,10,17,24,32,25,18,11, 4, 5,
  12,19,26,33,40,48,41,34,27,20,13, 6, 7,14,21,28,
  35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,
  58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63,
];

// Compile the text masks into Y/Cb/Cr blocks. The version
// field never depends on the machine's installed fonts or local settings.
function caption(width, manta, version) {
  const layers = [new Map(), new Map(), new Map()];
  function add(c, x, y, v) {
    const blocks = layers[c];
    const key = (y & ~7) * width + (x & ~7);
    if (!blocks.has(key)) blocks.set(key, new Float64Array(64));
    blocks.get(key)[(y % 8) * 8 + x % 8] += v;
  }
  function color(x, y, r, g, b) {
    add(0, x, y, 0.299 * r + 0.587 * g + 0.114 * b);
    // Each horizontal pair shares one sample in the firmware's 4:2:2 scan.
    add(1, x >> 1, y, (-0.168736 * r - 0.331264 * g + 0.5 * b) / 2);
    add(2, x >> 1, y, (0.5 * r - 0.418688 * g - 0.081312 * b) / 2);
  }
  function draw(text, left, bottom, delta) {
    for (const { w, h, alpha } of text) {
      const mask = Buffer.from(alpha, 'base64');
      assert.equal(mask.length, w * h);
      for (let i = 0; i < mask.length; i++) {
        if (!mask[i]) continue;
        const x = left + i % w, y = bottom - h + Math.floor(i / w);
        if (Array.isArray(delta)) color(x, y, ...delta.map(v => v * mask[i] / 255));
        else add(0, x, y, mask[i] * delta / 255);
      }
      left += w + 4;
    }
  }
  const digits = [...'v' + version].map(c => glyphs[c]);
  const versionWidth = digits.reduce((w, g) => w + g.w + 4, -4);
  assert(versionWidth <= 210, 'Caption too wide');
  if (manta) {
    draw(digits, Math.floor((width - versionWidth) / 2), width === 640 ? 456 : 472, -201);
  } else {
    // Keep the OEM wordmark on line one. Center the whole second line
    // as one group, including when the release gains another digit.
    const signature = glyphs.wordmark;
    const gap = 30;
    const left = Math.floor((width - signature.w - gap - versionWidth) / 2);
    draw([signature], left, 318, [179, 208, 229]);
    draw(digits, left + signature.w + gap, 310, 182);
  }
  // Orthonormal 8x8 DCT in JPEG scan order. Only caption blocks need a DCT.
  const basis = Array.from({ length: 8 }, (_, k) => Array.from({ length: 8 }, (_, i) =>
    k ? Math.cos((2 * i + 1) * k * Math.PI / 16) / 2 : Math.SQRT1_2 / 2));
  for (const blocks of layers) for (const [key, pixels] of blocks) {
    blocks.set(key, zigzag.map(k => {
      let sum = 0;
      for (let i = 0; i < 64; i++) sum += pixels[i] * basis[k >> 3][i >> 3] * basis[k % 8][i % 8];
      return Math.round(sum * 1024) / 1024;
    }));
  }
  return layers;
}

// The baseline DHT contains the two DC and two AC tables.
function tables(jpg) {
  const result = {};
  let p = 159;
  while (p < 575) {
    const id = jpg[p++], counts = jpg.subarray(p, p + 16);
    p += 16;
    const read = new Map(), write = new Map();
    let code = 0;
    for (let n = 1; n <= 16; n++) {
      for (let i = 0; i < counts[n - 1]; i++) {
        const symbol = jpg[p++];
        read.set((1 << n) + code, symbol);
        write.set(symbol, [code++, n]);
      }
      code *= 2;
    }
    result[id] = { read, write };
  }
  assert.equal(p, 575);
  return result;
}

function transcode(jpg, overlay, scale) {
  const width = jpg.readUInt16BE(143), huff = tables(jpg);
  const head = Buffer.from(jpg.subarray(0, SCAN));
  // Fit the second line of text by requantizing AC coefficients only.
  // Always start from the original coefficients for every release.
  for (let i = 8; i < 71; i++) head[i] = Math.min(255, Math.round(jpg[i] * scale));
  for (let i = 73; i < 136; i++) head[i] = Math.min(255, Math.round(jpg[i] * scale));
  let pos = SCAN, left = 0, input = 0, output = 0, used = 0;
  const bytes = [], prev = [0, 0, 0], next = [0, 0, 0];
  function read(n) {
    let v = 0;
    while (n--) {
      if (!left) {
        assert(pos < jpg.length - 2, 'Short JPEG scan');
        input = jpg[pos++]; left = 8;
        if (input === 255) assert.equal(jpg[pos++], 0);
      }
      v = (v << 1) | ((input >> --left) & 1);
    }
    return v;
  }
  function put(v, n) {
    output = (output << n) | (v & ((1 << n) - 1));
    used += n;
    while (used >= 8) {
      used -= 8;
      const b = (output >>> used) & 255;
      bytes.push(b);
      if (b === 255) bytes.push(0);
    }
  }
  function symbol(table) {
    let key = 1;
    for (let n = 1; n <= 16; n++) {
      key = 2 * key + read(1);
      if (table.read.has(key)) return table.read.get(key);
    }
    throw Error('Invalid JPEG symbol');
  }
  function amplitude(n) {
    if (n === 0) return 0;
    const v = read(n);
    return v >= (1 << (n - 1)) ? v : v + 1 - (1 << n);
  }
  function emit(t, run, value) {
    const n = 32 - Math.clz32(Math.abs(value));
    const bits = t.write.get((run << 4) | n);
    assert(bits, 'Coefficient outside baseline range');
    put(...bits);
    put(value < 0 ? value - 1 : value, n);
  }
  const block = new Int32Array(64);
  function unit(component, key) {
    const dc = huff[component ? 1 : 0], ac = huff[component ? 17 : 16];
    block.fill(0);
    block[0] = prev[component] += amplitude(symbol(dc));
    for (let k = 1; k < 64; k++) {
      const s = symbol(ac);
      if (s === 0) break;
      k += s >> 4;
      assert(k < 64);
      block[k] = amplitude(s & 15);
    }
    const shift = overlay[component].get(key);
    if (shift || scale !== 1) {
      const q = component === 0 ? 7 : 72;
      for (let k = 0; k < 64; k++) {
        block[k] = Math.round((block[k] * jpg[q + k] + (shift ? shift[k] : 0)) / head[q + k]);
      }
    }
    emit(dc, 0, block[0] - next[component]);
    next[component] = block[0];
    let run = 0;
    for (let k = 1; k < 64; k++) {
      if (!block[k]) { run++; continue; }
      while (run >= 16) { put(...ac.write.get(240)); run -= 16; }
      emit(ac, run, block[k]);
      run = 0;
    }
    if (run) put(...ac.write.get(0));
  }
  for (let i = 0; i < width * 480; i += 8 * width) {
    for (let x = 0; x < width; x += 16) {
      unit(0, i + x); unit(0, i + x + 8);
      unit(1, i + x / 2); unit(2, i + x / 2);
    }
  }
  assert.equal(pos, jpg.length - 2);
  if (used) put(255, 8 - used);
  return Buffer.concat([head, Buffer.from(bytes), Buffer.from([255, 217])]);
}

function compile(jpg, variant, version, limit) {
  const width = jpg.readUInt16BE(143);
  assert([640, 720].includes(width) && jpg.readUInt16BE(141) === 480);
  assert.equal(jpg.subarray(0, 7).toString('hex'), 'ffd8ffdb008400');
  assert.equal(jpg.subarray(145, 159).toString('hex'), '03012100021101031101ffc401a2');
  assert.equal(jpg.subarray(575, SCAN).toString('hex'), 'ffda000c03010002110311003f00');
  assert.equal(jpg.subarray(-2).toString('hex'), 'ffd9');
  assert(['om', 'manta'].includes(variant));
  assert(/^\d+\.\d+\.\d+$/.test(version));
  const manta = variant === 'manta';
  const overlay = caption(width, manta, version);
  for (const scale of (manta ? [1] : [1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8])) {
    const data = transcode(jpg, overlay, scale);
    if (data.length <= limit) return data;
  }
  throw Error('Caption exceeds TG-7 JPEG allocation');
}

const [version, variant, ...files] = process.argv.slice(2);
for (const file of files) {
  const src = readFileSync(file);
  const limit = src.readUInt16BE(143) === 720 ? 13824 : 13312;
  writeFileSync(file + '.out.jpg', compile(src, variant, version, limit));
}
