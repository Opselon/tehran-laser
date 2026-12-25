import { defineMiddleware } from 'astro:middleware';
import { env } from 'cloudflare:workers';
import { loadAuthUser } from './server/auth/session';
import { readSessionCookie } from './lib/security/session-cookie';
import { fail } from './lib/api/respond';
import {
  EDGE_TTL_S,
  getEdgeCacheStore,
  isEdgeCacheable,
  readEdgeCache,
  writeEdgeCache,
} from './lib/http/edge-cache';
import {
  REQUEST_ID_HEADER,
  logRequest,
  resolveRequestId,
  serverTimingHeader,
} from './lib/http/observability';
import type { AuthUser } from './domain/rbac/rbac.types';

/** Routes that must never render or respond before authentication is established (§326).
 *  `/admin/login` is the gate itself and stays public; everything else under `/admin`,
 *  the whole admin API, and `/api/v1/me` require a live session. */
function needsAuth(pathname: string): boolean {
  if (pathname.startsWith('/api/v1/admin') || pathname.startsWith('/api/v1/me')) return true;
  if (!pathname.startsWith('/admin')) return false;
  return pathname !== '/admin/login';
}

/** CSP exceptions are documented in SECURITY.md — keep them in sync. 'unsafe-inline'
 *  for scripts is required by Astro's inline hydration preamble and React island bootstrap;
 *  'unsafe-eval' is deliberately absent (§86). */
function applySecurityHeaders(response: Response): void {
  const h = response.headers;
  if (!h.has('content-security-policy')) {
    h.set(
      'content-security-policy',
      [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
  }
  if (!h.has('referrer-policy')) h.set('referrer-policy', 'strict-origin-when-cross-origin');
  if (!h.has('x-content-type-options')) h.set('x-content-type-options', 'nosniff');
  if (!h.has('permissions-policy')) {
    h.set('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  }
  if (!h.has('strict-transport-security')) {
    h.set('strict-transport-security', 'max-age=31536000; includeSubDomains');
  }
}

/** Anonymous public pages may sit at the edge for a minute (§64). Anything authenticated,
 *  admin, or API is untouched — API handlers set their own cache-control header. */
function applyPublicCache(response: Response, request: Request, pathname: string): void {
  if (request.method !== 'GET') return;
  if (pathname.startsWith('/api') || pathname.startsWith('/admin')) return;
  if (response.status !== 200) return;
  if (response.headers.has('cache-control')) return;
  response.headers.set(
    'cache-control',
    'public, max-age=60, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400',
  );
}

/* ── Edge HTML cache ─────────────────────────────────────────────────────────
   `cache-control` above only reaches the browser; a Worker response is *not*
   stored by Cloudflare's CDN on its own. Every anonymous page view therefore
   paid a full SSR render plus the D1 reads behind it (~400 ms TTFB measured
   from Tehran on a cold colo), even though the markup is identical for every
   visitor. Putting the rendered HTML in `caches.default` turns repeat views in
   the same colo into a ~20-40 ms hit.

   The rules that decide what may be shared live in `lib/http/edge-cache.ts`
   and are unit-tested there; this file only wires them into the request flow.
   A stored copy keeps the security headers applied below, so a hit is
   identical to a miss in every respect except speed. */

export const onRequest = defineMiddleware(async (context, next) => {
  const startedAt = Date.now();
  const { pathname } = context.url;
  const requestId = resolveRequestId(context.request);
  const token = readSessionCookie(context.request);

  /** Stamp the correlation headers on every exit path (hit, block, render). */
  const finish = (response: Response, cache?: 'HIT' | 'MISS'): Response => {
    const durationMs = Date.now() - startedAt;
    response.headers.set(REQUEST_ID_HEADER, requestId);
    response.headers.set('server-timing', serverTimingHeader(durationMs));
    if (cache) response.headers.set('x-edge-cache', cache);
    logRequest({
      requestId,
      method: context.request.method,
      pathname,
      status: response.status,
      durationMs,
      ...(cache ? { cache } : {}),
      ...(context.locals.auth ? { userId: context.locals.auth.id } : {}),
    });
    return response;
  };

  const auth: AuthUser | null = token ? await loadAuthUser(env.DB, token) : null;

  /* Authentication is a hard gate (§54, SECURITY.md): an anonymous caller must never reach
     an admin handler. API callers get the 401 envelope, browsers are sent to the login
     screen. Never substitute a synthetic admin user — that made every admin route (and
     every customer record, booking and setting behind it) readable and writable by anyone
     on the internet, and left `requirePermission` unreachable as a control. */
  if (needsAuth(pathname) && !auth) {
    const blocked = pathname.startsWith('/api/')
      ? fail('AUTH_REQUIRED', 'ابتدا وارد حساب مدیریت شوید.')
      : context.redirect(
          `/admin/login?next=${encodeURIComponent(pathname + context.url.search)}`,
          302,
        );
    applySecurityHeaders(blocked);
    return finish(blocked);
  }

  context.locals.auth = auth;

  /* Read path: serve an anonymous page straight from the edge cache. The read
     happens before `next()`, so a hit skips SSR and every D1 query behind it. */
  const cache = !token && isEdgeCacheable(context.request, pathname) ? getEdgeCacheStore() : null;
  if (cache) {
    const hit = await readEdgeCache(cache, context.url);
    if (hit) {
      const replayed = new Response(hit.body, hit);
      applySecurityHeaders(replayed);
      return finish(replayed, 'HIT');
    }
  }

  let response = await next();
  // First paint (Iran slow mobile): public HTML async CSS + inline critical
  // in layout; admin keeps render-blocking CSS.
  if (
    !pathname.startsWith('/admin') &&
    !pathname.startsWith('/api') &&
    (response.headers.get('content-type') || '').includes('text/html')
  ) {
    const html = await response.text();
    const asyncHtml = html.replace(
      /<link rel="stylesheet" href="([^"]+)">/g,
      '<link rel="preload" as="style" href="$1" onload="this.onload=null;this.rel=\'stylesheet\'"><noscript><link rel="stylesheet" href="$1"></noscript>',
    );
    response = new Response(asyncHtml, response);
  }
  if (
    (pathname.startsWith('/admin') ||
      pathname.startsWith('/api') ||
      context.request.method !== 'GET') &&
    !response.headers.has('cache-control')
  ) {
    response.headers.set('cache-control', 'private, no-store');
  }
  applySecurityHeaders(response);
  /* A session cookie on a public route can still mean a personalized render: never cache it. */
  if (!token) applyPublicCache(response, context.request, pathname);

  if (cache) {
    /* A stored copy must carry the shared-cache TTL; the API envelope's
       `no-store` is right for a personal response but would make the whole
       public-JSON cache pointless. Errors keep their own headers so a blip is
       never cached by a browser or an intermediate proxy. */
    if (response.status === 200) {
      response.headers.set(
        'cache-control',
        `public, max-age=${EDGE_TTL_S}, s-maxage=300, stale-while-revalidate=3600, stale-if-error=86400`,
      );
    }
    await writeEdgeCache(cache, context.url, response);
  }

  return finish(response, cache ? 'MISS' : undefined);
});
