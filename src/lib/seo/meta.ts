/**
 * High-converting SEO keywords, metadata defaults, and geo-targeting coordinates
 * for Tehran Laser Clinic (تهران لیزر)
 */

export const DEFAULT_SEO_TITLE =
  'کلینیک تهران لیزر — مرکز تخصصی لیزر موهای زائد با رادو پلاس و دکا در قیطریه';

export const DEFAULT_SEO_DESCRIPTION =
  'کلینیک تخصصی تهران لیزر در قیطریه، خیابان قلندری شمالی. مجهز به دو دستگاه لیزر رادو پلاس (دایود ۸۰۸nm) و دکا (الکساندرایت ۷۵۵nm + ان‌دی‌یاگ ۱۰۶۴nm)، کاور یکبار مصرف استریل، سرمایش بدون درد، تعرفه شفاف و ۱۵٪ تخفیف رزرو آنلاین.';

export const PRIMARY_KEYWORDS = [
  'لیزر موهای زائد تهران',
  'لیزر قیطریه',
  'لیزر تماسی رادو پلاس',
  'کلینیک لیزر قلندری شمالی',
  'لیزر تماسی تهران',
  'قیمت لیزر فول بادی بانوان',
  'لیزر بدون درد با کولینگ',
  'رزرو آنلاین لیزر قیطریه',
  'بهترین مرکز لیزر شمال تهران',
  'لیزر موهای زائد آقایان و بانوان',
  'لیزر دکا قیطریه',
];

export const CLINIC_GEO_LOCATION = {
  region: 'IR-07', // Tehran province ISO 3166-2
  placename: 'Tehran, Qeytarieh',
  position: '35.785564;51.440842',
  icbm: '35.785564, 51.440842',
};

/**
 * Single source of truth for the clinic's NAP + contact facts. Layout markup
 * (header phone chip, footer, drawer) and the JSON-LD node both read from here
 * so a changed phone number or address can never drift between the two.
 */
export const CLINIC_CONTACT = {
  /** Human-readable, Persian-digit display form. Always rendered inside <bdi dir="ltr">. */
  phoneDisplay: '۰۹۰۳ ۵۵۵ ۵۰۹۰',
  /** E.164 dial string for tel: links and schema.org telephone. */
  telephone: '+989035555090',
  streetAddress: 'قیطریه، خیابان قلندری شمالی، نبش کوچه چهاردهم',
  addressLocality: 'تهران',
  addressRegion: 'منطقه ۱ - قیطریه',
  addressCountry: 'IR',
  latitude: 35.785564,
  longitude: 51.440842,
  /** Public social/contact profiles — only verified, live handles belong here. */
  sameAs: ['https://www.instagram.com/tehranlaser_clinic/', 'https://wa.me/989035555090'],
} as const;

/**
 * Opening hours in schema.org shape, plus the Persian copy the footer prints.
 * Both derive from the same table so the visible hours and the machine-readable
 * hours cannot disagree (a mismatch is a Google "business hours" penalty risk).
 */
export const CLINIC_HOURS = {
  weekdays: {
    days: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday'],
    opens: '09:00',
    closes: '20:00',
  },
  thursday: { days: ['Thursday'], opens: '09:00', closes: '18:00' },
} as const;

/** Persian-localized weekday→hours copy, used by the footer block. */
export const CLINIC_HOURS_FA = [
  'شنبه تا چهارشنبه: ۰۹:۰۰ الی ۲۰:۰۰',
  'پنجشنبه‌ها: ۰۹:۰۰ الی ۱۸:۰۰',
  'جمعه‌ها: تعطیل',
] as const;

/**
 * The clinic's treatment wavelengths, in nanometres — per device, not one
 * combined list: Rado Plus is a single-wavelength diode laser (808nm); Deka
 * carries the two shot-based wavelengths (Alexandrite 755nm + Nd:YAG 1064nm).
 * The old combined [755, 808, 1064] list wrongly attributed all three
 * wavelengths to Rado Plus, so it was replaced by the per-device constants.
 */
export const RADO_WAVELENGTH_NM = 808 as const;
export const DEKA_WAVELENGTHS_NM = [755, 1064] as const;

/**
 * Absolute default share image. Social crawlers reject relative og:image URLs;
 * keep the canonical-origin resolution in one place (see buildOgImageUrl).
 */
export const DEFAULT_OG_IMAGE_PATH = '/images/og-share-v1.jpg';
export const DEFAULT_OG_IMAGE_ALT = 'کلینیک تخصصی تهران لیزر — مرکز لیزر موهای زائد قیطریه';

/** Persian digits helper for metadata that must read as Persian numerals. */
export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)] ?? d);
}

/**
 * Resolve a share-image path to an absolute URL on the canonical origin.
 * Accepts an already-absolute URL and returns it untouched.
 */
export function buildOgImageUrl(imagePath: string | undefined, origin: string): string {
  const path = imagePath && imagePath.trim() ? imagePath.trim() : DEFAULT_OG_IMAGE_PATH;
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${origin.replace(/\/+$/, '')}${normalized}`;
}
