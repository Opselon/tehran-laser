/**
 * Presentation helpers shared by the blog index and the homepage journal strip.
 *
 * Both surfaces show the same DB rows, so a rule that only one of them applied
 * would be a bug on the other. Pure functions — no Astro, no DOM — so the rules
 * are unit-tested rather than eyeballed.
 */

/**
 * The public image CSP is `img-src 'self' data: blob:`, so an off-site cover is
 * refused before it loads: that logs a CSP violation and leaves a broken image.
 * Treat any cover the CSP would reject as absent so the caller's CSS fallback
 * renders instead.
 */
export function cspSafeCover(url: string | null | undefined, origin: string): string | undefined {
  if (!url) return undefined;
  const value = url.trim();
  if (!value) return undefined;
  if (value.startsWith('data:') || value.startsWith('blob:')) return value;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    if (new URL(value, origin).origin === origin) return value;
  } catch {
    // Unparsable reference — never emit it.
  }
  return undefined;
}

/** Rough reading estimate; minimum 3 so a stub post does not claim "1 minute". */
export function readingMinutes(text: string | null | undefined): number {
  const words = (text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3, Math.ceil(words / 150));
}

export interface CoverVariants {
  avifSrcset: string;
  webpSrcset: string;
  jpegSrcset: string;
  width: number;
  height: number;
}

/** Intrinsic sizes of the self-hosted covers (scripts/optimize-images.mjs
 *  derives the 560/800/1200 ladder; width/height attrs must match the real
 *  aspect or Lighthouse image-aspect-ratio fails and CLS follows). */
const COVER_DIMS: Record<string, { width: number; height: number }> = {
  'laser-hair-removal-guide': { width: 1200, height: 800 },
  'skin-preparation-laser-safety': { width: 1200, height: 785 },
};

/**
 * Responsive variants for a self-hosted blog cover, or null for any other
 * cover (admin-uploaded/external), which renders as a plain <img>.
 * Before this, every card shipped the single 1200w JPEG (115–129 KiB) into
 * a ~350px slot — image-delivery-insight estimated 159–197 KiB savings.
 */
export function coverVariants(cover: string | undefined): CoverVariants | null {
  if (!cover) return null;
  const match = cover.match(/^\/images\/blog\/([a-z0-9-]+)-1200-v1\.jpg$/);
  if (!match) return null;
  const base = `/images/blog/${match[1]}`;
  const srcset = (ext: string) =>
    [560, 800, 1200].map((w) => `${base}-${w}-v1.${ext} ${w}w`).join(', ');
  const dims = COVER_DIMS[match[1]!] ?? { width: 1200, height: 800 };
  return {
    avifSrcset: srcset('avif'),
    webpSrcset: srcset('webp'),
    jpegSrcset: srcset('jpg'),
    ...dims,
  };
}
