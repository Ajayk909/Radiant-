// Builds the app icons and the in-app logo from scripts/logo-source.png (the smile).
// The face is cut out of its background as a circle; installed apps that need a full square get it on pink.
import sharp from 'sharp';
import fs from 'node:fs';
const CX = 422, CY = 432, R = 375; // the sticker's circle in the source picture
const box = { left: CX - R, top: CY - R, width: R * 2, height: R * 2 };
const ring = Buffer.from(`<svg width="${R * 2}" height="${R * 2}"><circle cx="${R}" cy="${R}" r="${R - 2}" fill="#fff"/></svg>`);
const face = await sharp('scripts/logo-source.png').flatten({ background: '#ffffff' }).extract(box).ensureAlpha().composite([{ input: ring, blend: 'dest-in' }]).png().toBuffer();
const png = (n) => sharp(face).resize(n, n).png({ compressionLevel: 9 }).toBuffer();
for (const n of [192, 512]) fs.writeFileSync(`public/icon-${n}.png`, await png(n));
await sharp(face).resize(256, 256).webp({ quality: 90 }).toFile('public/logo.webp');
const bg = Buffer.from('<svg width="512" height="512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe3ea"/><stop offset="1" stop-color="#ffb9ce"/></linearGradient></defs><rect width="512" height="512" fill="url(#g)"/></svg>');
await sharp(bg).composite([{ input: await png(380), gravity: 'center' }]).png().toFile('public/icon-maskable.png');
// A Windows .ico for shortcuts (PNG images inside an icon container)
const sizes = [16, 32, 48, 256], imgs = await Promise.all(sizes.map(png)), head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let at = head.length;
imgs.forEach((b, i) => { const o = 6 + i * 16; head[o] = sizes[i] % 256; head[o + 1] = sizes[i] % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(at, o + 12); at += b.length; });
fs.writeFileSync('public/icon.ico', Buffer.concat([head, ...imgs]));
console.log('public: icon-192, icon-512, icon-maskable, icon.ico, logo.webp');
