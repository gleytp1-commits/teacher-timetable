import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

// Pure Node.js PNG + ICO generator (256x256) for Teacher Timetable Windows Desktop App
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function createPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.18;

  function insideRoundedRect(x, y, rx, ry, rw, rh, r) {
    if (x < rx || x >= rx + rw || y < ry || y >= ry + rh) return false;
    const dx = Math.max(rx + r - x, 0, x - (rx + rw - r));
    const dy = Math.max(ry + r - y, 0, y - (ry + rh - r));
    return dx * dx + dy * dy <= r * r;
  }

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const inBg = insideRoundedRect(x, y, 8, 8, size - 16, size - 16, radius);
      if (!inBg) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
        continue;
      }

      // Gradient blue-indigo background
      const t = (x + y) / (2 * size);
      let r = Math.round(29 + t * 40);
      let g = Math.round(78 + t * 20);
      let b = Math.round(216 - t * 10);
      let a = 255;

      // White calendar card inside
      const inCard = insideRoundedRect(x, y, 40, 56, size - 80, size - 96, 18);
      if (inCard) {
        if (y < 96) {
          // Top calendar header bar (bright cyan-blue)
          r = 37;
          g = 99;
          b = 235;
        } else {
          // White card body
          r = 255;
          g = 255;
          b = 255;

          // Timetable colored grid blocks
          const cells = [
            { x: 56, y: 112, w: 42, h: 28, c: [37, 99, 235] },
            { x: 107, y: 112, w: 42, h: 28, c: [5, 150, 105] },
            { x: 158, y: 112, w: 42, h: 28, c: [124, 58, 237] },
            { x: 56, y: 150, w: 42, h: 28, c: [234, 88, 12] },
            { x: 107, y: 150, w: 42, h: 28, c: [37, 99, 235] },
            { x: 158, y: 150, w: 42, h: 28, c: [219, 39, 119] },
            { x: 56, y: 188, w: 93, h: 18, c: [226, 232, 240] },
            { x: 158, y: 188, w: 42, h: 18, c: [16, 185, 129] },
          ];
          for (const cell of cells) {
            if (insideRoundedRect(x, y, cell.x, cell.y, cell.w, cell.h, 6)) {
              r = cell.c[0];
              g = cell.c[1];
              b = cell.c[2];
              break;
            }
          }
        }
      }

      // Calendar rings at top
      const leftRing = insideRoundedRect(x, y, 76, 38, 18, 30, 8);
      const rightRing = insideRoundedRect(x, y, size - 94, 38, 18, 30, 8);
      if (leftRing || rightRing) {
        r = 248;
        g = 250;
        b = 252;
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function wrapPngAsIco(pngBuf) {
  // Windows Vista/7/10/11 standard ICO containing 256x256 PNG
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = ICO
  header.writeUInt16LE(1, 4); // count = 1 image

  const entry = Buffer.alloc(16);
  entry[0] = 0; // 0 means 256px width
  entry[1] = 0; // 0 means 256px height
  entry[2] = 0; // color palette
  entry[3] = 0; // reserved
  entry.writeUInt16LE(1, 4); // color planes
  entry.writeUInt16LE(32, 6); // bits per pixel
  entry.writeUInt32LE(pngBuf.length, 8); // image size
  entry.writeUInt32LE(6 + 16, 12); // offset

  return Buffer.concat([header, entry, pngBuf]);
}

const buildDir = path.join(process.cwd(), 'build');
fs.mkdirSync(buildDir, { recursive: true });

const png = createPng(256);
const ico = wrapPngAsIco(png);

fs.writeFileSync(path.join(buildDir, 'icon.png'), png);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
console.log('Generated build/icon.png and build/icon.ico successfully.');
