/**
 * Per-route public stylesheet lookup (wave 2: unused CSS; wave 3: module
 * partition).
 *
 * scripts/build-route-css.mjs derives one purged sheet per route from the
 * design-system sources and writes src/generated/route-css.json. The layout
 * links exactly the sheet for the route being rendered instead of importing
 * the whole system on every page. Default-off admin modules
 * (announcement-bar, whatsapp-float, stat-band) get their own sheets, linked
 * only when the module is on — the same predicate that renders the markup —
 * so toggling a module from admin needs no deploy and off modules ship no
 * CSS at all. Hover-only and hidden drawer/basket panel rules live in a
 * per-route deferred sheet loaded on first interaction/scroll intent.
 */
import manifest from '../generated/route-css.json';

export type RouteCssKey = keyof typeof manifest.routes;
export type ModuleCssKey = keyof typeof manifest.modules;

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
  return manifest.routes[routeCssKey(pathname)];
}

export function moduleCssHref(key: ModuleCssKey): string {
  return manifest.modules[key];
}

export function deferredCssHref(pathname: string): string {
  return manifest.deferred[routeCssKey(pathname)];
}
