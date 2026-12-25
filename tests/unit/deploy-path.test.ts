import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Single deploy path, everything on Cloudflare (owner decision 2026-12-25).
// Cloudflare Workers Builds runs the full gate suite as its build command
// (`npm run ci:verify`: lint, format, audit, typecheck, tests, build) and
// only then the deploy command (D1 migrations, then `cf deploy --prebuilt
// --force`). A red gate means no deploy and the previous version stays
// live — fail-closed. There is deliberately NO GitHub Actions workflow:
// no GitHub minutes, no second test path racing Builds. Branch pushes get
// the same ci:verify via Workers Builds Previews before merge.
describe('single deploy path (all-Cloudflare)', () => {
  it('has no GitHub Actions workflow at all', () => {
    expect(existsSync('.github/workflows/ci.yml')).toBe(false);
    expect(existsSync('.github/workflows/cd.yml')).toBe(false);
    expect(existsSync('.github/workflows/db-migrate.yml')).toBe(false);
  });

  it('ci:verify runs every gate fail-closed, build last', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    const verify: string = pkg.scripts['ci:verify'];
    for (const gate of [
      'npm run lint',
      'npm run format:check',
      'npm audit --omit=dev --audit-level=high',
      'npm run typecheck',
      'npm test',
      'npm run build',
    ]) {
      expect(verify).toContain(gate);
    }
    expect(verify.indexOf('npm run build')).toBeGreaterThan(verify.indexOf('npm test'));
    expect(verify).toContain('&&');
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
