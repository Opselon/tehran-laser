import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { resolveCanonicalOrigin } from '../lib/seo/canonical';
import { all } from '../db/query';
import { getModuleStateMap } from '../server/features';
import { isModuleOn } from '../domain/features/state';

/**
 * Canonical origin emitted in every <loc>. `SITE_URL` var wins, so the sitemap
 * always points at the live origin (see resolveCanonicalOrigin). Do not
 * hardcode the tehranlaser.ir vanity domain here — it is not live yet.
 */
const ORIGIN = resolveCanonicalOrigin();

/**
 * Last editorial review of the service-detail template and the static pages
 * listed in TEMPLATE_REVIEWED_LOCS (zone content, related links, FAQ, claim
 * cleanup). Service lastmod is max(DB updated_at, this date) so a template
 * content change refreshes lastmod even when the DB row did not change.
 * Bump ONLY when the template/static copy actually changes.
 */
const TEMPLATE_CONTENT_REVIEWED = '2026-12-27';
const TEMPLATE_REVIEWED_LOCS = new Set(['/', '/services', '/clinic', '/faq', '/blog']);

/** Escape XML special characters so DB-sourced slugs/titles can't break the sitemap. */
/** Slugs are DB-sourced; a malformed row must not emit a broken <loc>. */
function isValidSlug(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]*$/i.test(value);
}

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

interface StaticUrl {
  loc: string;
  changefreq: string;
  priority: string;
  lastmod?: string | undefined;
}

/**
 * All indexable public pages. Every entry must correspond to a real file under
 * src/pages/ — a <loc> that 404s wastes crawl budget and can get the whole
 * sitemap distrusted. Verified against the route list in src/lib/seo/routes.ts;
 * admin/api/404/500 are excluded on purpose (see robots.txt).
 */
const staticUrls: StaticUrl[] = [
  { loc: '/', changefreq: 'daily', priority: '1.0' },
  { loc: '/services', changefreq: 'weekly', priority: '0.9' },
  { loc: '/booking', changefreq: 'daily', priority: '0.9' },
  { loc: '/clinic', changefreq: 'monthly', priority: '0.8' },
  { loc: '/contact', changefreq: 'monthly', priority: '0.8' },
  { loc: '/faq', changefreq: 'monthly', priority: '0.7' },
  { loc: '/blog', changefreq: 'weekly', priority: '0.8' },
  { loc: '/privacy', changefreq: 'yearly', priority: '0.3' },
  { loc: '/terms', changefreq: 'yearly', priority: '0.3' },
];

/**
 * Static pages whose content tracks the catalog (services/blog). They inherit
 * the newest DB content timestamp as <lastmod> so crawlers re-fetch on change.
 * Legal pages (/privacy, /terms, /booking) are excluded — they change rarely,
 * and a stale-inaccurate lastmod gets the whole element ignored by Google.
 */
const CONTENT_BACKED_LOCS = new Set(['/', '/services', '/blog', '/faq', '/clinic', '/contact']);

function buildUrlEntry(url: StaticUrl): string {
  const lastmod = url.lastmod ? `\n    <lastmod>${xmlEscape(url.lastmod)}</lastmod>` : '';
  return `  <url>
    <loc>${ORIGIN}${url.loc}</loc>${lastmod}
    <changefreq>${url.changefreq}</changefreq>
    <priority>${url.priority}</priority>
  </url>`;
}

export const GET: APIRoute = async () => {
  // A disabled module's routes 404/redirect; listing them wastes crawl
  // budget and can sour the whole sitemap. Default on if the read fails.
  let blogOn = true;
  let bookingOn = true;
  try {
    const modules = await getModuleStateMap(env.DB);
    blogOn = isModuleOn(modules, 'content-blog');
    bookingOn = isModuleOn(modules, 'online-booking');
  } catch {
    // keep defaults
  }
  let serviceRows: Array<{ slug: string; updatedAt: string }> = [];
  let blogRows: Array<{ slug: string; publishedAt: string; updatedAt?: string }> = [];

  try {
    serviceRows = await all<{ slug: string; updatedAt: string }>(
      env.DB,
      `SELECT slug, updated_at AS updatedAt FROM services WHERE active = 1 ORDER BY display_order ASC`,
    );
    blogRows = await all<{ slug: string; publishedAt: string; updatedAt?: string }>(
      env.DB,
      `SELECT slug, published_at AS publishedAt, updated_at AS updatedAt FROM blog_posts WHERE status = 'published' ORDER BY published_at DESC`,
    );
  } catch {
    // If DB is unreachable during static generation, static URLs still emit cleanly
  }

  // Slugs come from the DB; keep malformed rows out of the sitemap rather than
  // emitting a <loc> that 404s (a few bad URLs can sour a crawler on the file).
  const validServices = serviceRows.filter((s) => isValidSlug(s.slug));
  const validBlog = blogRows.filter((b) => isValidSlug(b.slug));
  if (validServices.length < serviceRows.length || validBlog.length < blogRows.length) {
    console.warn(
      `[sitemap] skipped ${serviceRows.length - validServices.length} service(s) and ` +
        `${blogRows.length - validBlog.length} blog post(s) with malformed slugs.`,
    );
  }

  const serviceUrls: StaticUrl[] = validServices.map((s): StaticUrl => ({
    loc: `/services/${s.slug}`,
    changefreq: 'weekly',
    priority: '0.8',
    lastmod:
      s.updatedAt && s.updatedAt.slice(0, 10) > TEMPLATE_CONTENT_REVIEWED
        ? s.updatedAt.slice(0, 10)
        : TEMPLATE_CONTENT_REVIEWED,
  }));

  const blogUrls: StaticUrl[] = (blogOn ? validBlog : []).map((b): StaticUrl => ({
    loc: `/blog/${b.slug}`,
    changefreq: 'monthly',
    priority: '0.7',
    lastmod: (b.updatedAt || b.publishedAt || '').slice(0, 10) || undefined,
  }));

  // Newest catalog timestamp drives <lastmod> for the content-backed static pages.
  const newestContent = [
    ...validServices.map((s) => s.updatedAt),
    ...validBlog.map((b) => b.updatedAt || b.publishedAt),
  ]
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop();

  const mergedStatic: StaticUrl[] = staticUrls
    .filter((u) => (u.loc !== '/blog' || blogOn) && (u.loc !== '/booking' || bookingOn))
    .map((u) => {
      if (u.lastmod) return u;
      const candidates = [
        CONTENT_BACKED_LOCS.has(u.loc) && newestContent ? newestContent.slice(0, 10) : '',
        TEMPLATE_REVIEWED_LOCS.has(u.loc) ? TEMPLATE_CONTENT_REVIEWED : '',
      ].filter(Boolean);
      return candidates.length ? { ...u, lastmod: candidates.sort().pop() } : u;
    });

  const items = [...mergedStatic, ...serviceUrls, ...blogUrls].map((url) =>
    buildUrlEntry(url as StaticUrl),
  );

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${items.join('\n')}
</urlset>
`;

  return new Response(xml, {
    status: 200,
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
};
