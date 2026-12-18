// Regenerate committed PWA assets from the editable vector mark.
// Sharp is provided by the existing Next.js installation; no network access needed.
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const root = path.resolve(__dirname, '..');
async function main() {
  const source = await fs.readFile(path.join(root, 'public/icons/tome-app-icon.svg'));
  const smallMark = await fs.readFile(path.join(root, 'public/icons/tome-mark.svg'));
  for (const size of [192, 512]) {
    const png = await sharp(source).resize(size, size).png().toBuffer();
    await fs.writeFile(path.join(root, `public/icons/tome-icon-v2-${size}.png`), png);
    // Keep old bookmarked icon URLs visually consistent, too.
    await fs.writeFile(path.join(root, `public/icons/icon-${size}.png`), png);
  }
  // Preserve the full-size book in regular icons; inset the whole composition only for OS masks.
  const { data, info } = await sharp(source).resize(512, 512).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let outermostPixel = 0;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const pixel = (y * info.width + x) * 4;
    if (data[pixel] !== 49 || data[pixel + 1] !== 93 || data[pixel + 2] !== 73) {
      outermostPixel = Math.max(outermostPixel, Math.hypot(x - 256, y - 256));
    }
  }
  const safeSize = Math.min(512, Math.floor(512 * 202 / outermostPixel));
  const before = Math.floor((512 - safeSize) / 2), after = 512 - safeSize - before;
  await sharp(source).resize(safeSize, safeSize).extend({ top: before, bottom: after, left: before, right: after, background: '#315d49' }).png().toFile(path.join(root, 'public/icons/tome-maskable-v2-512.png'));
  await sharp(source).resize(180, 180).png().toFile(path.join(root, 'public/icons/tome-apple-v2-180.png'));
  // ICO directory containing PNG entries, supported by modern browsers and Windows.
  const sizes = [16, 32, 48];
  const frames = await Promise.all(sizes.map(size => sharp(smallMark).resize(size, size).png().toBuffer()));
  const directory = Buffer.alloc(6 + sizes.length * 16);
  directory.writeUInt16LE(1, 2); directory.writeUInt16LE(sizes.length, 4);
  let offset = directory.length;
  frames.forEach((frame, index) => {
    const entry = 6 + index * 16;
    directory[entry] = sizes[index]; directory[entry + 1] = sizes[index];
    directory.writeUInt16LE(1, entry + 4); directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(frame.length, entry + 8); directory.writeUInt32LE(offset, entry + 12);
    offset += frame.length;
  });
  await fs.writeFile(path.join(root, 'app/favicon.ico'), Buffer.concat([directory, ...frames]));
  console.log('Generated lettered PWA icons and unlettered small favicon assets.');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
