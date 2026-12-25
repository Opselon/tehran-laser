import { describe, expect, it, vi } from 'vitest';
import {
  cachedPublic,
  invalidatePublicDataCache,
  PUBLIC_DATA_TTL_MS,
} from '../../src/server/public-data-cache';

/**
 * Wave 2 TTFB: public read models are isolate-cached for 60 s. These tests
 * pin the contract that makes that safe — invalidation on admin writes,
 * no caching of failures, and no leakage between DB bindings.
 */
describe('cachedPublic', () => {
  it('loads once and serves repeats from the isolate cache', async () => {
    const db = {};
    const loader = vi.fn(async () => ({ value: 1 }));
    await expect(cachedPublic(db, 'k', loader)).resolves.toEqual({ value: 1 });
    await expect(cachedPublic(db, 'k', loader)).resolves.toEqual({ value: 1 });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('de-duplicates concurrent loads', async () => {
    const db = {};
    let release!: (v: number) => void;
    const loader = vi.fn(() => new Promise<number>((res) => (release = res)));
    const a = cachedPublic(db, 'k', loader);
    const b = cachedPublic(db, 'k', loader);
    release(7);
    await expect(a).resolves.toBe(7);
    await expect(b).resolves.toBe(7);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('reloads after invalidation (admin write path)', async () => {
    const db = {};
    const loader = vi.fn(async () => loader.mock.calls.length);
    await expect(cachedPublic(db, 'k', loader)).resolves.toBe(1);
    invalidatePublicDataCache(db);
    await expect(cachedPublic(db, 'k', loader)).resolves.toBe(2);
  });

  it('never caches a rejected load', async () => {
    const db = {};
    const loader = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('d1 down'))
      .mockResolvedValueOnce('ok');
    await expect(cachedPublic(db, 'k', loader)).rejects.toThrow('d1 down');
    await expect(cachedPublic(db, 'k', loader)).resolves.toBe('ok');
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('isolates entries per DB binding', async () => {
    const a = {};
    const b = {};
    await cachedPublic(a, 'k', async () => 'a');
    await expect(cachedPublic(b, 'k', async () => 'b')).resolves.toBe('b');
    await expect(cachedPublic(a, 'k', async () => 'x')).resolves.toBe('a');
  });

  it('expires after the TTL', async () => {
    vi.useFakeTimers();
    try {
      const db = {};
      const loader = vi.fn(async () => loader.mock.calls.length);
      await expect(cachedPublic(db, 'k', loader)).resolves.toBe(1);
      vi.advanceTimersByTime(PUBLIC_DATA_TTL_MS + 1);
      await expect(cachedPublic(db, 'k', loader)).resolves.toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
