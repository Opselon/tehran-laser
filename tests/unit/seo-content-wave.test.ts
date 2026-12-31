/**
 * SEO content wave guards (2026-12-27).
 *
 * Editorial rules protected here:
 *  1. No absolute medical claims in public copy (painless / permanent /
 *     zero-risk / international-degree / quality-guarantee / approved-tariff).
 *  2. Every active service slug has zone-specific content and related links,
 *     and the six men's zones receive inbound links from other service pages.
 *  3. FAQPage schema text is exactly the visible FAQ text (same builder).
 *  4. MedicalProcedure offers cover every gender x device combination with
 *     real prices in IRR, and no aggregateRating/Review/testimonial exists.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ env: {} }));
import {
  SERVICE_AREA_CONTENT,
  SERVICE_GUIDE_LINKS,
  buildServiceFaqs,
} from '../../src/lib/content/service-areas';
import { createFAQPageSchema, createMedicalProcedureSchema } from '../../src/lib/seo/schema';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

function walk(dir: string, extensions: string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(resolve(root, dir))) {
    const rel = join(dir, entry);
    const abs = resolve(root, rel);
    if (statSync(abs).isDirectory()) out.push(...walk(rel, extensions));
    else if (extensions.some((ext) => entry.endsWith(ext))) out.push(rel);
  }
  return out;
}

const publicSources = [
  ...walk('src/pages', ['.astro']).filter((f) => !f.startsWith('src/pages/admin/')),
  ...walk('src/components/public', ['.astro']),
  ...walk('src/components/ui', ['.astro']),
  ...walk('src/components/booking', ['.tsx']),
  ...walk('src/layouts', ['.astro']),
  ...walk('src/data', ['.ts']),
  ...walk('src/lib/content', ['.ts']),
  ...walk('src/lib/seo', ['.ts']),
];
const publicText = publicSources.map((f) => `\n/* ${f} */\n${read(f)}`).join('');

const ACTIVE_SLUGS = [
  'face',
  'upper-lip',
  'chin',
  'neck',
  'underarm',
  'full-arms',
  'upper-arm',
  'forearm',
  'chest',
  'abdomen',
  'navel-line',
  'back',
  'bikini',
  'buttocks',
  'gluteal-line',
  'full-legs',
  'thigh',
  'inner-thigh',
  'lower-leg',
  'full-body',
  'forehead',
  'beard-line',
  'ear',
  'behind-ear',
  'shoulder',
  'under-chin-back-neck',
];
const MEN_SLUGS = [
  'forehead',
  'beard-line',
  'ear',
  'behind-ear',
  'shoulder',
  'under-chin-back-neck',
];

describe('no absolute medical claims in public copy', () => {
  it.each([
    'بدون درد',
    'کاهش دائمی',
    'به صفر می‌رساند',
    'به صفر می‌رسد',
    'مدرک بین‌المللی',
    'ضمانت کیفیت',
    'تعرفه مصوب',
    'تعرفه‌های مصوب',
    'حذف قطعی مو',
    'تخریب قطعی',
    'اثربخشی قطعی',
    'گارانتی اثربخشی',
    'سه طول موج ۷۵۵ و ۸۰۸ و ۱۰۶۴',
  ])('public copy contains no «%s»', (phrase) => {
    expect(publicText).not.toContain(phrase);
  });

  it('home H1 makes no absolute promise', () => {
    const home = read('src/pages/index.astro');
    const h1 = home.match(/<h1 class="hero-title">([\s\S]*?)<\/h1>/)?.[1] ?? '';
    expect(h1).toContain('قیطریه');
    expect(h1).not.toContain('قطعی');
    expect(h1).not.toContain('بدون درد');
  });

  it('migration 0020 fixes the three-wavelength error and adds the price guide', () => {
    const mig = read('migrations/0020_blog_price_guide_and_claims.sql');
    expect(mig).toContain('laser-hair-removal-price-guide-tehran');
    expect(mig).toContain('رادو پلاس، لیزر تماسی دایود ۸۰۸');
    expect(mig).toContain('۲٬۹۸۰٬۰۰۰');
    expect(mig).toContain('۵٬۹۸۰٬۰۰۰');
    expect(mig).toContain('احساس جلسه را کمتر می‌کند');
  });

  it('migration 0021 adds the mens laser guide with owner tariffs only', () => {
    const mig = read('migrations/0021_blog_mens_laser_guide.sql');
    expect(mig).toContain('mens-laser-hair-removal-qeytarieh-guide');
    expect(mig).toContain('۳٬۴۹۰٬۰۰۰');
    expect(mig).toContain('۵٬۹۸۰٬۰۰۰');
    expect(mig).toContain('استعلام قیمت');
    expect(mig).not.toContain('بدون درد');
    expect(mig).not.toContain('حذف کامل و قطعی برای همه تضمین');
  });

  it('migration 0022 adds womens full-body Tehran guide with city keyword', () => {
    const mig = read('migrations/0022_blog_full_body_women_tehran.sql');
    expect(mig).toContain('full-body-laser-hair-removal-women-tehran');
    expect(mig).toContain('لیزر موهای زائد فول‌بادی بانوان در تهران');
    expect(mig).toContain('۲٬۹۸۰٬۰۰۰');
    expect(mig).toContain('۴٬۹۸۰٬۰۰۰');
    expect(mig).not.toContain('بدون درد');
  });

  it('migration 0023 adds bikini Tehran guide with city keyword', () => {
    const mig = read('migrations/0023_blog_bikini_tehran.sql');
    expect(mig).toContain('bikini-laser-hair-removal-tehran-guide');
    expect(mig).toContain('لیزر بیکینی در تهران');
    expect(mig).toContain('۵۵۰٬۰۰۰');
    expect(mig).toContain('۸۵۰٬۰۰۰');
    expect(mig).not.toContain('بدون درد');
  });

  it('migration 0024 adds facial Tehran guide with city keyword', () => {
    const mig = read('migrations/0024_blog_face_tehran.sql');
    expect(mig).toContain('facial-laser-hair-removal-tehran-guide');
    expect(mig).toContain('لیزر موهای زائد صورت در تهران');
    expect(mig).toContain('۳۹۰٬۰۰۰');
    expect(mig).toContain('۶۵۰٬۰۰۰');
    expect(mig).not.toContain('بدون درد');
  });

  it('migration 0025 adds cheap full-body Tehran guide, honest framing', () => {
    const mig = read('migrations/0025_blog_cheap_full_body_tehran.sql');
    expect(mig).toContain('cheap-full-body-laser-tehran-guide');
    expect(mig).toContain('لیزر کل بدن ارزان در تهران');
    expect(mig).toContain('۲٬۵۳۳٬۰۰۰');
    expect(mig).toContain('۲٬۹۶۶٬۵۰۰');
    expect(mig).not.toContain('بدون درد');
  });
});

describe('zone-specific service content and internal linking', () => {
  it('every active slug has distinct scope/sensitivity/care/defer content', () => {
    expect(Object.keys(SERVICE_AREA_CONTENT).sort()).toEqual([...ACTIVE_SLUGS].sort());
    const scopes = new Set<string>();
    for (const slug of ACTIVE_SLUGS) {
      const c = SERVICE_AREA_CONTENT[slug];
      if (!c) throw new Error(`missing content for ${slug}`);
      for (const field of [c.scope, c.sensitivity, c.care, c.defer]) {
        expect(field.length, slug).toBeGreaterThan(60);
      }
      scopes.add(c.scope);
      expect(c.related.length, slug).toBeGreaterThanOrEqual(4);
      expect(c.related.length, slug).toBeLessThanOrEqual(6);
      expect(c.related).not.toContain(slug);
      for (const rel of c.related) expect(ACTIVE_SLUGS, `${slug} -> ${rel}`).toContain(rel);
    }
    expect(scopes.size).toBe(ACTIVE_SLUGS.length);
  });

  it("men's zones each receive inbound related links from at least 3 service pages", () => {
    const inbound = new Map<string, number>();
    for (const slug of ACTIVE_SLUGS) {
      for (const rel of SERVICE_AREA_CONTENT[slug]?.related ?? []) {
        inbound.set(rel, (inbound.get(rel) ?? 0) + 1);
      }
    }
    for (const slug of MEN_SLUGS) {
      expect(inbound.get(slug) ?? 0, slug).toBeGreaterThanOrEqual(3);
    }
    for (const slug of ACTIVE_SLUGS) {
      expect(inbound.get(slug) ?? 0, slug).toBeGreaterThanOrEqual(2);
    }
  });

  it('guide links point at the nine real articles with descriptive anchors', () => {
    expect(SERVICE_GUIDE_LINKS.map((g) => g.href)).toEqual([
      '/blog/laser-hair-removal-price-guide-tehran',
      '/blog/rado-plus-vs-deka-laser-comparison',
      '/blog/skin-preparation-and-laser-safety',
      '/blog/laser-hair-removal-complete-guide',
      '/blog/mens-laser-hair-removal-qeytarieh-guide',
      '/blog/full-body-laser-hair-removal-women-tehran',
      '/blog/bikini-laser-hair-removal-tehran-guide',
      '/blog/facial-laser-hair-removal-tehran-guide',
      '/blog/cheap-full-body-laser-tehran-guide',
    ]);
    for (const g of SERVICE_GUIDE_LINKS) expect(g.label.length).toBeGreaterThan(20);
  });

  it('service template renders related services, guides and visible FAQ', () => {
    const tpl = read('src/pages/services/[slug].astro');
    expect(tpl).toContain('خدمات مرتبط با لیزر');
    expect(tpl).toContain('راهنمای مرتبط پیش از رزرو');
    expect(tpl).toContain('پرسش‌های پرتکرار لیزر');
    expect(tpl).toContain('listPublicServices');
    expect(tpl).toContain('createFAQPageSchema(serviceFaqs)');
  });
});

describe('FAQ schema matches visible text', () => {
  it('schema questions/answers are exactly the builder output', () => {
    const faqs = buildServiceFaqs({
      name: 'خط ریش',
      priceAnswer: 'تعرفه هر جلسه لیزر خط ریش: آقایان با رادو پلاس ۳۵۰٬۰۰۰ تومان.',
      care: 'شیو ملایم ۲۴ ساعت قبل.',
    });
    expect(faqs).toHaveLength(4);
    const schema = createFAQPageSchema(faqs);
    expect(schema['@type']).toBe('FAQPage');
    expect(schema.mainEntity.map((q) => q.name)).toEqual(faqs.map((f) => f.question));
    expect(schema.mainEntity.map((q) => q.acceptedAnswer.text)).toEqual(faqs.map((f) => f.answer));
    expect(faqs[0]?.answer).toContain('۳۵۰٬۰۰۰');
  });
});

describe('MedicalProcedure offers', () => {
  it('emits one IRR offer per gender x device combination', () => {
    const schema = createMedicalProcedureSchema({
      name: 'خط ریش',
      slug: 'beard-line',
      offers: [
        { name: 'لیزر خط ریش آقایان با رادو پلاس', price: 350_000 },
        { name: 'لیزر خط ریش آقایان با دکا', price: 500_000 },
      ],
    }) as { offers?: Array<{ price: number; priceCurrency: string; name: string }> };
    expect(schema.offers).toHaveLength(2);
    expect(schema.offers?.[0]).toMatchObject({ price: 3_500_000, priceCurrency: 'IRR' });
    expect(schema.offers?.[1]).toMatchObject({ price: 5_000_000, priceCurrency: 'IRR' });
  });

  it('emits no offers when no real price exists', () => {
    const schema = createMedicalProcedureSchema({ name: 'سرشانه', slug: 'shoulder' }) as {
      offers?: unknown;
    };
    expect(schema.offers).toBeUndefined();
  });

  it('no aggregateRating, Review schema or testimonial in public copy', () => {
    expect(publicText).not.toMatch(/aggregateRating\s*:/);
    expect(publicText).not.toMatch(/'@type':\s*'Review'/);
    expect(publicText.toLowerCase()).not.toContain('testimonial');
  });
});

describe('sitemap template-review lastmod', () => {
  it('service lastmod uses the 2026-12-27 template review floor', () => {
    const sitemap = read('src/pages/sitemap.xml.ts');
    expect(sitemap).toContain("TEMPLATE_CONTENT_REVIEWED = '2026-12-27'");
    expect(sitemap).toContain('TEMPLATE_REVIEWED_LOCS');
  });
});

describe('OpenSEO audit 2026-12-31 title/meta trims', () => {
  it('migration 0026 keeps rendered blog titles <=60 and metas <=160', () => {
    const sql = read('migrations/0026_openseo_title_meta_trim.sql');
    const titles = [...sql.matchAll(/seo_title = '([^']+)'/g)].map((m) => m[1] ?? '');
    expect(titles).toHaveLength(6);
    for (const t of titles) expect(t.length + ' — تهران لیزر'.length).toBeLessThanOrEqual(60);
    const metas = [...sql.matchAll(/seo_description = '([^']+)'/g)].map((m) => m[1] ?? '');
    expect(metas).toHaveLength(2);
    for (const m of metas) expect(m.length).toBeLessThanOrEqual(160);
  });
});
