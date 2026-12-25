import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
const read = (p: string) => readFileSync(p, 'utf8');
describe('perf/cache wave (Himura parity)', () => {
  it('worker cache+smart placement+redacted observability', () => {
    const w = read('wrangler.jsonc');
    expect(w).toContain('"placement": { "mode": "smart" }');
    expect(w).toContain('"cross_version_cache": false');
    expect(w).toContain('"redact_query_string": true');
  });
  it('async css + private no-store + SWR headers', () => {
    const m = read('src/middleware.ts');
    expect(m).toContain('stale-if-error=86400');
    expect(m).toContain('private, no-store');
    expect(m).toContain('rel="preload" as="style"');
  });
  it('no font preload, critical inline, reveal not JS-hidden', () => {
    const l = read('src/layouts/PublicLayout.astro');
    expect(l).not.toContain('as="font"');
    expect(l).toContain('.reveal{opacity:1!important');
  });
});
