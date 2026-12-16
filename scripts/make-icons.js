// Builds the app/taskbar icons (static PNGs) from the first frame of public/icon.gif.
// Windows and browsers can't animate an installed app's icon; the GIF animates inside the app.
import sharp from 'sharp';
import fs from 'node:fs';
const src = 'public/icon.gif';
if (!fs.existsSync(src)) { console.log('No public/icon.gif; using the built-in Radiant mark.'); process.exit(0); }
for (const size of [192, 512]) {
  const pad = Math.round(size * 0.06);
  const inner = await sharp(src, { animated: false }).resize(size - pad * 2, size - pad * 2, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const mask = Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.22}" fill="#fff"/></svg>`);
  await sharp({ create: { width: size, height: size, channels: 4, background: '#0b0c12' } })
    .composite([{ input: inner, gravity: 'center' }, { input: mask, blend: 'dest-in' }])
    .png().toFile(`public/icon-${size}.png`);
  console.log(`public/icon-${size}.png`);
}
