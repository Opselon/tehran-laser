import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Single deploy path (Himura parity): Cloudflare Workers Builds deploys on
// push to main (D1 migrations, then `cf deploy --prebuilt --force`).
// GitHub Actions is CI only; a second deploy workflow would race Builds.
describe('single deploy path', () => {
  it('has no GitHub deploy or manual-migrate workflow', () => {
    expect(existsSync('.github/workflows/cd.yml')).toBe(false);
    expect(existsSync('.github/workflows/db-migrate.yml')).toBe(false);
    expect(existsSync('.github/workflows/ci.yml')).toBe(true);
  });

  it('CI never deploys', () => {
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
    expect(ci).not.toMatch(/wrangler deploy|cf deploy/);
  });

  it('cf CLI is pinned and cf:deploy uses the prebuilt output', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.devDependencies.cf).toBeTruthy();
    expect(pkg.dependencies['@astrojs/cloudflare']).toMatch(/^\^15\./);
    expect(pkg.scripts['cf:deploy']).toContain('cf deploy --prebuilt');
  });

  it('cloudflare.config.ts carries cache/placement/observability parity', () => {
    const cfg = readFileSync('cloudflare.config.ts', 'utf8');
    expect(cfg).toContain("name: 'tehran-laser'");
    expect(cfg).toContain('crossVersionCache: false');
    expect(cfg).toContain("placement: { mode: 'smart' }");
    expect(cfg).toContain('redactQueryString: true');
    expect(cfg).toContain("bindings.d1({ name: 'tehran-laser-db' })");
  });
});
