import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..", "public", "bot-assets");

/** Minimal valid 200x120 RGB PNG (solid color). */
function solidPng(r, g, b, label) {
  const w = 200;
  const h = 120;
  const raw = Buffer.alloc((w * h + h) * 3);
  let o = 0;
  for (let y = 0; y < h; y++) {
    raw[o++] = 0;
    for (let x = 0; x < w; x++) {
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
    }
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type);
    const crc = Buffer.alloc(4);
    const crcVal = crc32(Buffer.concat([t, data]));
    crc.writeUInt32BE(crcVal >>> 0, 0);
    return Buffer.concat([len, t, data, crc]);
  }

  const png = Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  void label;
  return png;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

const assets = [
  ["onboarding/welcome-menu.png", [30, 64, 120]],
  ["interest/cold.png", [120, 140, 160]],
  ["interest/curious.png", [80, 140, 200]],
  ["interest/warm.png", [230, 160, 60]],
  ["interest/hot.png", [220, 80, 60]],
  ["interest/ready_to_buy.png", [40, 160, 90]],
];

for (const [rel, rgb] of assets) {
  const dir = path.join(root, path.dirname(rel));
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(root, rel);
  fs.writeFileSync(out, solidPng(rgb[0], rgb[1], rgb[2], rel));
  console.log("wrote", out);
}
