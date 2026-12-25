// Worker configuration for @astrojs/cloudflare v15 + the `cf` CLI.
// This file (not wrangler.jsonc) is what `cf deploy` reads; wrangler.jsonc
// stays only for `wrangler d1` CLI commands. Keep the two in sync.
//
// Single deploy path (Himura parity, 2026-12-25): Cloudflare Workers Builds
// on push to main runs migrations then `cf deploy --prebuilt --force`.
// GitHub Actions is CI only — there is no GitHub deploy workflow.
import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'tehran-laser',
    compatibilityDate: '2026-08-22',
    compatibilityFlags: ['nodejs_compat'],
    // Current live state (verified 2026-12-25): workers.dev + previews on,
    // custom domain tehranlesar.ir bound in the dashboard.
    workersDev: true,
    previewUrls: true,
    // Workers Cache in front of the fetch entrypoint. Safe because the
    // middleware stamps explicit Cache-Control on SSR responses: admin/API/
    // non-GET are `private, no-store`, public pages are share-cacheable.
    // crossVersionCache stays false so a deploy never serves the previous
    // version's cached HTML pointing at replaced hashed assets.
    cache: { enabled: true, crossVersionCache: false },
    placement: { mode: 'smart' },
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: { enabled: true, headSamplingRate: 1, persist: true, invocationLogs: true },
      traces: { enabled: true, headSamplingRate: 1, persist: true },
    },
    assets: {
      notFoundHandling: '404-page',
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: 'tehran-laser-db' }),
      BUSINESS_TIMEZONE: bindings.text('Asia/Tehran'),
      // Public origin for canonical/OG/sitemap. tehranlesar.ir is the live
      // custom domain; tehranlaser.ir is a different host, not ours.
      SITE_URL: bindings.text('https://tehranlesar.ir'),
    },
  },
});
