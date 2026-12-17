import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
describe('installed PWA branding assets', () => {
  it('provides real PNGs at every size advertised by the manifest', async () => {
    const manifest = JSON.parse(await readFile(path.join(root, 'public/manifest.json'), 'utf8'));
    expect(manifest.icons.some((icon: { purpose: string }) => icon.purpose === 'any')).toBe(true);
    expect(manifest.icons.some((icon: { purpose: string }) => icon.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      const metadata = await sharp(path.join(root, 'public', icon.src)).metadata();
      expect(`${metadata.width}x${metadata.height}`).toBe(icon.sizes);
      expect(metadata.format).toBe('png');
    }
    const apple = await sharp(path.join(root, 'public/icons/tome-apple-v2-180.png')).metadata();
    expect([apple.width, apple.height]).toEqual([180, 180]);
  });
  it('keeps the complete mark inside the Android maskable safe circle on an opaque background', async () => {
    const { data, info } = await sharp(path.join(root, 'public/icons/tome-maskable-v2-512.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let foreground = 0;
    for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
      const pixel = (y * info.width + x) * 4;
      if (data[pixel + 3] !== 255) throw new Error('Maskable icons must be fully opaque');
      const isBackground = data[pixel] === 49 && data[pixel + 1] === 93 && data[pixel + 2] === 73;
      if (!isBackground) {
        foreground++;
        if (Math.hypot(x - 256, y - 256) > 204.8) throw new Error('Book mark would be cropped by an Android icon mask');
      }
    }
    expect(foreground).toBeGreaterThan(10000);
  });
  it('contains small favicon frames rather than reusing a large PNG as an ICO', async () => {
    const icon = await readFile(path.join(root, 'app/favicon.ico'));
    expect(icon.readUInt16LE(2)).toBe(1);
    expect(icon.readUInt16LE(4)).toBe(3);
    for (const [index, size] of [16, 32, 48].entries()) {
      const entry = 6 + index * 16;
      const offset = icon.readUInt32LE(entry + 12), bytes = icon.readUInt32LE(entry + 8);
      const frame = await sharp(icon.subarray(offset, offset + bytes)).metadata();
      expect([frame.width, frame.height]).toEqual([size, size]);
    }
  });
});
