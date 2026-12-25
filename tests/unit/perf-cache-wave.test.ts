import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const read = (p: string) => readFileSync(p, 'utf8');

// CWV/SEO audit guards (2026-12-25). Each assertion pins a measured
// regression: async CSS cost CLS 0.07-1.30, the CF beacon was CSP-blocked
// (Best Practices 92 everywhere), unversioned images capped cache TTL at
// 7 days, and the hero preload had no fetchpriority.
describe('perf/cache wave (CWV audit)', () => {
  it('worker cache+smart placement+redacted observability', () => {
    const w = read('wrangler.jsonc');
    expect(w).toContain('"placement": { "mode": "smart" }');
    expect(w).toContain('"cross_version_cache": false');
    expect(w).toContain('"redact_query_string": true');
  });

  it('CSS stays render-blocking; no async-CSS rewrite, no HTML buffering', () => {
    const m = read('src/middleware.ts');
    expect(m).not.toContain('rel="preload" as="style"');
    expect(m).not.toContain('response.text()');
    expect(m).toContain('stale-if-error=86400');
    expect(m).toContain('private, no-store');
    // Cache write off the response path.
    expect(m).toContain('waitUntil(writeEdgeCache');
  });

  it('CSP allows the Cloudflare Web Analytics beacon the zone injects', () => {
    const m = read('src/middleware.ts');
    expect(m).toContain('https://static.cloudflareinsights.com');
    expect(m).toContain('https://cloudflareinsights.com');
  });

  it('legacy indexed URLs 301 to their real successors', () => {
    const m = read('src/middleware.ts');
    expect(m).toContain("'/blog/skin-preparation-before-laser'");
    expect(m).toContain("'/services/back-neck': '/services/under-chin-back-neck'");
    expect(m).toContain("'/about': '/clinic'");
  });

  it('Arabic font subset is preloaded from a stable versioned URL', () => {
    const l = read('src/layouts/PublicLayout.astro');
    expect(l).toContain('href="/fonts/vazirmatn-arabic-v1.woff2"');
    expect(l).toContain('as="font"');
    expect(read('src/styles/fonts.css')).toContain('font-weight: 400 900');
  });

  it('hero LCP preload carries fetchpriority and matches the picture ladder', () => {
    const index = read('src/pages/index.astro');
    expect(index).toContain("fetchpriority: 'high'");
    expect(index).toContain('/images/hero-laser-700-v1.avif');
    expect(index).not.toContain('/images/hero-laser-700.avif');
  });

  it('versioned assets are immutable for a year', () => {
    const headers = read('public/_headers');
    expect(headers).toContain('/images/*\n  Cache-Control: public, max-age=31536000, immutable');
    expect(headers).toContain('/icons/*\n  Cache-Control: public, max-age=31536000, immutable');
  });

  it('service worker never precaches HTML', () => {
    const sw = read('public/sw.js');
    expect(sw).not.toContain("'/services'");
    expect(sw).not.toContain("'/clinic'");
    expect(sw).toContain('tehran-laser-assets-v4');
  });

  it('booking wizard hydrates on intent, not on load', () => {
    const booking = read('src/pages/booking.astro');
    expect(booking).not.toContain('client:load');
    expect(booking).toContain("import('../components/booking/hydrate')");
  });

  it('manifest keeps both devices equal and a clean start_url', () => {
    const manifest = read('public/manifest.webmanifest');
    expect(manifest).not.toContain('سه طول موج');
    expect(manifest).toContain('رادو پلاس');
    expect(manifest).toContain('دکا');
    expect(manifest).toContain('"start_url": "/"');
  });
});
