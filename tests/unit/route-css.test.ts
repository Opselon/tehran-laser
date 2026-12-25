import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/generated/route-css.json';
import { routeCssHref, routeCssKey } from '../../src/lib/route-css';

/**
 * Wave 2 unused CSS: every public route ships one purged sheet derived by
 * scripts/build-route-css.mjs. These guards pin the failure modes that
 * actually bit during the wave: a missing sheet, the Vazirmatn @font-face
 * being purged away, and a sheet creeping back toward the old 192 KB
 * (37 KiB transfer, 82 % unused) global bundle.
 */
describe('per-route CSS', () => {
  it('maps every public pathname to a sheet', () => {
    expect(routeCssKey('/')).toBe('home');
    expect(routeCssKey('/services')).toBe('services');
    expect(routeCssKey('/services/face')).toBe('service-slug');
    expect(routeCssKey('/blog')).toBe('blog');
    expect(routeCssKey('/blog/some-post')).toBe('blog-slug');
    expect(routeCssKey('/booking')).toBe('booking');
    expect(routeCssKey('/clinic')).toBe('clinic');
    expect(routeCssKey('/contact')).toBe('contact');
    expect(routeCssKey('/faq')).toBe('faq');
    expect(routeCssKey('/privacy')).toBe('legal');
    expect(routeCssKey('/terms')).toBe('legal');
    expect(routeCssKey('/nope')).toBe('not-found');
    expect(routeCssHref('/')).toMatch(/^\/css\/home\.[a-f0-9]+\.css$/);
  });

  it('every manifest sheet exists, keeps the font faces, and stays lean', () => {
    for (const [route, href] of Object.entries(manifest)) {
      const file = `public${href}`;
      expect(existsSync(file), `${route}: ${file}`).toBe(true);
      const css = readFileSync(file);
      expect(css.toString().match(/@font-face/g)?.length, route).toBeGreaterThanOrEqual(2);
      /* Old global bundle: ~33 KiB gzip for the layout alone, before the
         utilities + page sheets. A route sheet carries all three layers. */
      expect(gzipSync(css).length, route).toBeLessThan(30 * 1024);
    }
  });

  it('PublicLayout links the route sheet instead of importing the system', () => {
    const layout = readFileSync('src/layouts/PublicLayout.astro', 'utf8');
    expect(layout).toContain('routeCssHref(currentPath)');
    expect(layout).not.toMatch(/import '\.\.\/styles\/(public|site-v2|ux-v3)\.css'/);
  });
});
