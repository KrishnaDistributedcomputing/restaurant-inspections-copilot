// Generates simple PNG icons (no dependencies): 192x192 colour, 32x32 white outline, and the demo favicon.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); }
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; for (let x = 0; x < size; x++) { const [r, g, b, a] = pixel(x / size, y / size); raw.set([r, g, b, a], y * (size * 4 + 1) + 1 + x * 4); } }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
// Glyph: a plate (ring) with a check mark.
function glyph(u, v) {
  const dx = u - 0.5, dy = v - 0.5, d = Math.hypot(dx, dy);
  const ring = d > 0.3 && d < 0.38;
  const dist = (px, py, ax, ay, bx, by) => { const l = (bx - ax) ** 2 + (by - ay) ** 2; let t = ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - ax - t * (bx - ax), py - ay - t * (by - ay)); };
  const check = dist(u, v, 0.36, 0.5, 0.46, 0.61) < 0.045 || dist(u, v, 0.46, 0.61, 0.66, 0.39) < 0.045;
  return ring || check;
}
const color = png(192, (u, v) => glyph(u, v) ? [255, 255, 255, 255] : [180, 55, 43, 255]);
const outline = png(32, (u, v) => glyph(u, v) ? [255, 255, 255, 255] : [0, 0, 0, 0]);
for (const [dir, files] of [["copilot-agent/appPackage", { "color.png": color, "outline.png": outline }], ["gallery-submission/logos", { "color-192.png": color, "outline-32.png": outline }], ["server/public", { "icon.png": color }]]) {
  mkdirSync(join(root, dir), { recursive: true });
  for (const [n, b] of Object.entries(files)) writeFileSync(join(root, dir, n), b);
}
console.log("Icons written");
