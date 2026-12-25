/**
 * Per-route public stylesheet lookup (wave 2: unused CSS).
 *
 * scripts/build-route-css.mjs derives one purged sheet per route from the
 * design-system sources and writes src/generated/route-css.json. The layout
 * links exactly the sheet for the route being rendered instead of importing
 * the whole system on every page.
 */
import manifest from '../generated/route-css.json';

export type RouteCssKey = keyof typeof manifest;

export function routeCssKey(pathname: string): RouteCssKey {
  if (pathname === '/') return 'home';
  if (pathname === '/services') return 'services';
  if (pathname.startsWith('/services/')) return 'service-slug';
  if (pathname === '/blog') return 'blog';
  if (pathname.startsWith('/blog/')) return 'blog-slug';
  if (pathname === '/booking') return 'booking';
  if (pathname === '/clinic') return 'clinic';
  if (pathname === '/contact') return 'contact';
  if (pathname === '/faq') return 'faq';
  if (pathname === '/privacy' || pathname === '/terms') return 'legal';
  if (pathname === '/500') return 'server-error';
  /* Unknown public paths render the 404 page through the same layout. */
  return 'not-found';
}

export function routeCssHref(pathname: string): string {
  return manifest[routeCssKey(pathname)];
}
