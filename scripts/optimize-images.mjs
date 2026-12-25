#!/usr/bin/env node
/**
 * Regenerate the responsive image ladder for the self-hosted public imagery.
 *
 * Filenames carry a `-v1` version suffix so /images/* can be cached
 * `immutable` for a year (public/_headers): replacing a photo means bumping
 * the version in the filename + templates, never overwriting bytes at a URL
 * browsers have pinned. Lighthouse cache-insight flagged the old 7-day TTL
 * on unversioned names (2026-12-25 audit).
 *
 * Masters (JPEG, the only files a human edits):
 *   public/images/<name>-1600-v1.jpg        gallery/clinic 1600w
 *   public/images/hero-laser-1400-v1.jpg    hero 1400w
 *   public/images/blog/<name>-1200-v1.jpg   blog covers 1200w
 *   public/images/og-share-v1.jpg           social card 1200x630 (recompress only)
 * Derived: AVIF/WebP/JPEG at every rung the templates reference.
 *
 * Usage: npm run images:optimize  (idempotent)
 */
import { readdir, rename } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(import.meta.dirname, '..');
const IMAGES = path.join(ROOT, 'public', 'images');

const AVIF = { quality: 55, effort: 6 };
const WEBP = { quality: 76, effort: 5 };
const JPEG = { quality: 78, mozjpeg: true, progressive: true };

async function encode(dir, source, width, name) {
  const resized = await sharp(source).resize({ width, withoutEnlargement: true }).toBuffer();
  await Promise.all([
    sharp(resized)
      .avif(AVIF)
      .toFile(path.join(dir, `${name}.avif`)),
    sharp(resized)
      .webp(WEBP)
      .toFile(path.join(dir, `${name}.webp`)),
    // The master rung's JPEG is the source file itself; write via temp so
    // sharp never reads a file it is truncating.
    sharp(resized)
      .jpeg(JPEG)
      .toFile(path.join(dir, `${name}.jpg.tmp`))
      .then(() => rename(path.join(dir, `${name}.jpg.tmp`), path.join(dir, `${name}.jpg`))),
  ]);
  return name;
}

async function ladder(dir, masterFile, base, widths) {
  const written = [];
  for (const width of widths) {
    written.push(await encode(dir, path.join(dir, masterFile), width, `${base}-${width}-v1`));
  }
  return written;
}

async function main() {
  const written = [];
  const entries = await readdir(IMAGES);
  for (const file of entries.sort()) {
    const gallery = file.match(/^(.+)-1600-v1\.jpg$/);
    if (gallery) written.push(...(await ladder(IMAGES, file, gallery[1], [560, 800, 1600])));
  }
  written.push(...(await ladder(IMAGES, 'hero-laser-1400-v1.jpg', 'hero-laser', [700, 1400])));

  const blogDir = path.join(IMAGES, 'blog');
  for (const file of (await readdir(blogDir)).sort()) {
    const cover = file.match(/^(.+)-1200-v1\.jpg$/);
    if (cover) written.push(...(await ladder(blogDir, file, cover[1], [560, 800, 1200])));
  }

  // Social card: fixed 1200x630, recompress in place only.
  const og = path.join(IMAGES, 'og-share-v1.jpg');
  await sharp(og)
    .jpeg({ quality: 82, mozjpeg: true, progressive: true })
    .toFile(`${og}.tmp`)
    .then(() => rename(`${og}.tmp`, og));
  written.push('og-share-v1');

  console.log(`optimized ${written.length} variants`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
