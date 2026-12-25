/**
 * Isolate-level cache for public read models (services/prices, FAQ, blog,
 * settings, feature modules).
 *
 * Why: a cold SSR render paid one D1 round-trip per read model, several of
 * them sequential (homepage: services+faq → modules → journal → settings →
 * layout modules again), which measured 190–590 ms of app time on the live
 * site (2026-12-25 wave 2). These models change only when an admin writes,
 * and the HTML edge cache already serves them up to 60 s stale — caching the
 * data for the same 60 s inside the isolate adds no new staleness window,
 * it only removes the D1 latency from repeat renders in the same isolate.
 *
 * Invalidation: every admin content write goes through
 * `purgePublicContent` in the API router, which calls
 * `invalidatePublicDataCache()`. That clears this isolate; other isolates
 * age out within the TTL, exactly like the per-colo HTML cache. Booking
 * writes never read prices from here (booking.ts loads price rows fresh),
 * so a stale tariff can never be charged.
 */

export const PUBLIC_DATA_TTL_MS = 60_000;

interface Entry {
  expiresAt: number;
  promise: Promise<unknown>;
}

/* Keyed by the DB binding object first: tests that hand in a fresh fake DB
   must never see another test's rows, and a WeakMap lets dead bindings go. */
const stores = new WeakMap<object, Map<string, Entry>>();

function storeFor(db: object): Map<string, Entry> {
  let store = stores.get(db);
  if (!store) {
    store = new Map();
    stores.set(db, store);
  }
  return store;
}

/**
 * Return the cached value for `key`, loading (and de-duplicating concurrent
 * loads) on a miss. A rejected load is evicted immediately so a transient D1
 * error is never cached.
 */
export function cachedPublic<T>(
  db: object,
  key: string,
  loader: () => Promise<T>,
  ttlMs: number = PUBLIC_DATA_TTL_MS,
): Promise<T> {
  const store = storeFor(db);
  const now = Date.now();
  const hit = store.get(key);
  if (hit && hit.expiresAt > now) return hit.promise as Promise<T>;

  const promise = loader();
  const entry: Entry = { expiresAt: now + ttlMs, promise };
  store.set(key, entry);
  promise.catch(() => {
    if (store.get(key) === entry) store.delete(key);
  });
  return promise;
}

/** Drop every cached public read model for this DB binding (admin writes). */
export function invalidatePublicDataCache(db: object): void {
  stores.get(db)?.clear();
}
