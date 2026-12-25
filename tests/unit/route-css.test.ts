import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/generated/route-css.json';
import { deferredCssHref, moduleCssHref, routeCssHref, routeCssKey } from '../../src/lib/route-css';

/**
 * Wave 2 unused CSS: every public route ships one purged sheet derived by
 * scripts/build-route-css.mjs. Wave 3: default-off module CSS is partitioned
 * into its own sheets, overridden base declarations and never-rendered
 * component rules are dropped from the output, and error-page rules only
 * ship on routes that can render them. These guards pin the failure modes
 * that actually bit: a missing sheet, the Vazirmatn @font-face being purged
 * away, a sheet creeping back toward the old 192 KB global bundle, module
 * CSS leaking back into route sheets, markup/link predicate drift, and
 * hover/panel rules creeping back into the render-blocking sheet.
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

  it('every route sheet exists, keeps the font faces, and stays lean', () => {
    for (const [route, href] of Object.entries(manifest.routes)) {
      const file = `public${href}`;
      expect(existsSync(file), `${route}: ${file}`).toBe(true);
      const css = readFileSync(file);
      expect(css.toString().match(/@font-face/g)?.length, route).toBeGreaterThanOrEqual(2);
      /* Wave 2 home sheet was 25.4 KiB gzip; wave 3 brought every route
         under 20 KiB. The old global bundle was ~33 KiB gzip for the
         layout alone, before utilities + page sheets. */
      expect(gzipSync(css).length, route).toBeLessThan(20 * 1024);
    }
  });

  it('PublicLayout links the route sheet instead of importing the system', () => {
    const layout = readFileSync('src/layouts/PublicLayout.astro', 'utf8');
    expect(layout).toContain('routeCssHref(currentPath)');
    expect(layout).not.toMatch(/import '\.\.\/styles\/(public|site-v2|ux-v3)\.css'/);
  });

  it('error-page rules only ship on routes that can render them', () => {
    for (const route of ['home', 'services', 'blog', 'booking', 'clinic', 'contact', 'faq']) {
      const css = readFileSync(
        `public${manifest.routes[route as keyof typeof manifest.routes]}`,
        'utf8',
      );
      expect(css, route).not.toContain('.error-page-wrapper');
    }
    for (const route of ['not-found', 'server-error', 'blog-slug', 'service-slug']) {
      const css = readFileSync(
        `public${manifest.routes[route as keyof typeof manifest.routes]}`,
        'utf8',
      );
      expect(css, route).toContain('.error-page-wrapper');
    }
  });
});

describe('module CSS partition (wave 3)', () => {
  it('every module sheet exists, is hashed, small, and has no font-face', () => {
    for (const [key, href] of Object.entries(manifest.modules)) {
      expect(href, key).toMatch(new RegExp(`^/css/module-${key}\\.[a-f0-9]+\\.css$`));
      expect(moduleCssHref(key as keyof typeof manifest.modules)).toBe(href);
      const file = `public${href}`;
      expect(existsSync(file), `${key}: ${file}`).toBe(true);
      const css = readFileSync(file);
      /* Module sheets rely on the route sheet for fonts and custom
         properties; they are never linked alone. */
      expect(css.toString(), key).not.toContain('@font-face');
      expect(gzipSync(css).length, key).toBeLessThan(2 * 1024);
    }
  });

  it('module rules live in their sheet, not in route sheets', () => {
    const announcement = readFileSync(`public${manifest.modules['announcement-bar']}`, 'utf8');
    const whatsapp = readFileSync(`public${manifest.modules['whatsapp-float']}`, 'utf8');
    const stat = readFileSync(`public${manifest.modules['stat-band']}`, 'utf8');
    expect(announcement).toContain('.announcement-strip');
    expect(whatsapp).toContain('.wa-float');
    expect(stat).toContain('.stat-band');
    /* Dead class with no markup anywhere: purged, not partitioned. */
    expect(announcement).not.toContain('.announcement-icon');

    for (const [route, href] of Object.entries(manifest.routes)) {
      const css = readFileSync(`public${href}`, 'utf8');
      /* Page-level residuals pinned by the wave-3 research: the blog
         sheets' announcement wrap rule and mixed tap-target selector
         lists in page sheets. Everything else must be partitioned. */
      const withoutResiduals = css
        .replace(/\.announcement-strip \.announcement-inner[^{]*\{[^}]*\}/g, '')
        .replace(/\.announcement-(?:link|strip)(?=[,{:])/g, '');
      expect(withoutResiduals, `${route}: announcement leak`).not.toMatch(/\.announcement-/);
      expect(css, `${route}: whatsapp leak`).not.toMatch(/\.wa-float/);
      expect(css, `${route}: stat-band leak`).not.toMatch(/\.stat-band/);
    }
  });

  it('layout links module sheets with the same predicate as the markup', () => {
    const layout = readFileSync('src/layouts/PublicLayout.astro', 'utf8');
    /* One const drives both the announcement markup and its sheet link. */
    expect(layout).toContain(
      "const announcementShow = isOn('announcement-bar') && !!announcementMessage",
    );
    expect(layout).toContain('{announcementShow && (');
    expect(layout).toContain("announcementShow ? (['announcement-bar']");
    expect(layout).toContain("whatsappShow ? (['whatsapp-float']");
    /* Render-blocking, after the route sheet; never async/preload-swap
       (async CSS caused CLS 0.07–1.30 in wave 1). */
    const routeLink = layout.indexOf('routeCssHref(currentPath)');
    const moduleLink = layout.indexOf('moduleCssHref(key)');
    expect(routeLink).toBeGreaterThan(-1);
    expect(moduleLink).toBeGreaterThan(routeLink);
    expect(layout).not.toMatch(/moduleCssHref\(key\)[^>]*\bmedia=/);
    /* Stat-band markup lives in index.astro, so the page passes the sheet
       decision from the same module state that renders it. */
    const index = readFileSync('src/pages/index.astro', 'utf8');
    expect(index).toContain("extraModuleCss={isOn('stat-band') ? ['stat-band' as const] : []}");
  });

  it('build script partitions before purge and dedupes dark-overridden bases', () => {
    const build = readFileSync('scripts/build-route-css.mjs', 'utf8');
    expect(build).toContain('partitionModule(globalRouteCss, def.pattern)');
    expect(build).toContain('ALWAYS_ANCESTORS');
    expect(build).toContain('filterByInventory');
  });
});

describe('deferred CSS partition (wave 3)', () => {
  it('every route has a hashed deferred sheet and critical stays lean', () => {
    expect(Object.keys(manifest.deferred).sort()).toEqual(Object.keys(manifest.routes).sort());
    expect(deferredCssHref('/')).toMatch(/^\/css\/home-deferred\.[a-f0-9]+\.css$/);
    for (const [route, href] of Object.entries(manifest.deferred)) {
      expect(href, route).toMatch(new RegExp(`^/css/${route}-deferred\\.[a-f0-9]+\\.css$`));
      expect(existsSync(`public${href}`), `${route}: ${href}`).toBe(true);
      const deferred = readFileSync(`public${href}`);
      expect(gzipSync(deferred).length, route).toBeLessThan(4 * 1024);
      const critical = readFileSync(
        `public${manifest.routes[route as keyof typeof manifest.routes]}`,
      );
      /* Wave-2 home critical sheet was 25.4 KiB gzip; wave 3 critical is
         under 16 KiB on every route. */
      expect(gzipSync(critical).length, route).toBeLessThan(16 * 1024);
    }
  });

  it('hover and panel rules are deferred; focus/print/reduced-motion stay critical', () => {
    for (const route of Object.keys(manifest.routes)) {
      const critical = readFileSync(
        `public${manifest.routes[route as keyof typeof manifest.routes]}`,
        'utf8',
      );
      const deferred = readFileSync(
        `public${manifest.deferred[route as keyof typeof manifest.deferred]}`,
        'utf8',
      );
      expect(deferred, `${route}: footer`).toContain('.site-footer');
      expect(deferred, `${route}: drawer panel`).toContain('.mobile-drawer');
      expect(deferred, `${route}: basket panel`).toContain('.basket-drawer');
      expect(deferred, `${route}: hover`).toContain(':hover');
      /* No hover-only selector may remain render-blocking. Mixed
         hover+focus lists are split, so any :hover left in critical must
         share its selector with :focus (print/reduced-motion contexts
         are exempt and stay critical by design). */
      const criticalNoPrint = critical
        .replace(/@media print\{[\s\S]*?\}\}/g, '')
        .replace(/@media \(prefers-reduced-motion:reduce\)\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '');
      for (const match of criticalNoPrint.matchAll(/([^{}]+)\{/g)) {
        const selectorList = match[1] ?? '';
        if (!selectorList.includes(':hover')) continue;
        for (const selector of selectorList.split(',')) {
          if (selector.includes(':hover')) {
            expect(selector, `${route}: ${selector}`).toContain(':focus');
          }
        }
      }
      expect(critical, `${route}: focus-visible critical`).toContain(':focus-visible');
      expect(critical, `${route}: reduced-motion critical`).toContain('prefers-reduced-motion');
    }
  });

  it('layout loads deferred on intent, noscript covers no-JS, panels await it', () => {
    const layout = readFileSync('src/layouts/PublicLayout.astro', 'utf8');
    expect(layout).toContain('deferredCssHref(currentPath)');
    expect(layout).toContain('window.__loadDeferredCss = load');
    for (const event of ['pointerdown', 'keydown', 'focusin', 'wheel', 'touchmove']) {
      expect(layout, event).toContain(`'${event}'`);
    }
    expect(layout).toContain('<noscript>');
    /* Drawer, basket fab, and basket-add all await the deferred sheet
       (bounded) before opening, so a panel never opens unstyled. */
    expect(layout.match(/__loadDeferredCss\(\)/g)?.length).toBeGreaterThanOrEqual(3);
    const build = readFileSync('scripts/build-route-css.mjs', 'utf8');
    expect(build).toContain('partitionDeferred');
    expect(build).toContain('isDeferredSelector');
  });
});
