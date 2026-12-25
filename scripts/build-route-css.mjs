#!/usr/bin/env node
/**
 * Per-route public CSS (wave 2: unused CSS).
 *
 * PublicLayout used to import the whole design system (public.css +
 * site-v2.css + ux-v3.css …) on every page: one 192 KB sheet, 82 % unused
 * per Lighthouse. This script derives, at build time, one purged+minified
 * sheet per public route from the same sources, in the same cascade order,
 * keeping only rules whose selectors can match that route's templates
 * (plus a safelist for JS-toggled states and module chrome that may be
 * switched on from the admin hub at runtime).
 *
 * Output: public/css/<route>.<hash>.css + src/generated/route-css.json.
 * Both are committed so typecheck/dev work on a fresh clone; `npm run
 * build` regenerates them first, so a source edit can never ship stale CSS.
 * The hash in the filename makes the immutable cache header safe.
 */
import { createHash } from 'node:crypto';
import { existsSync, globSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PurgeCSS } from 'purgecss';
import { transform } from 'lightningcss';
import postcss from 'postcss';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8');

/** Resolve `@import './x.css';` recursively, in place, like Vite did. */
function loadCss(rel, seen = new Set()) {
  if (seen.has(rel)) return '';
  seen.add(rel);
  return read(rel).replace(/@import\s+['"]([^'"]+)['"];?/g, (_, spec) =>
    loadCss(join(dirname(rel), spec), seen),
  );
}

/** Global layers in PublicLayout's original import order. */
const GLOBAL_CSS = [
  'src/styles/fonts.css',
  'src/styles/tokens.css',
  'src/styles/utilities.css',
  'src/styles/base.css',
  'src/styles/components.css',
  'src/styles/public.css',
  'src/styles/site-v2.css',
  'src/styles/ux-v3.css',
];

/** Templates every public page renders (chrome + footer + drawer/basket). */
const COMMON_CONTENT = [
  'src/layouts/PublicLayout.astro',
  'src/components/ui/SiteFooter.astro',
  'src/components/ui/Icon.astro',
  'src/components/ui/BrandMark.astro',
  'src/components/ui/LayoutStyles.astro',
  'src/components/ui/Breadcrumbs.astro',
  /* Error templates render through any route (Astro.rewrite('/404') keeps
     the original pathname), so every sheet must carry their rules. */
  'src/pages/404.astro',
  'src/pages/500.astro',
];

/**
 * Route → page stylesheet(s) + templates that can render on it.
 * Keep in sync with src/lib/route-css.ts (guard test pins the key set).
 */
const ROUTES = {
  home: {
    css: ['src/styles/index.css'],
    content: ['src/pages/index.astro', 'src/components/public/*.astro', 'src/data/*.ts'],
  },
  services: {
    css: ['src/styles/services-index.css'],
    content: ['src/pages/services/index.astro', 'src/data/*.ts'],
  },
  'service-slug': {
    css: ['src/styles/services-slug.css'],
    content: ['src/pages/services/[[]slug[]].astro'],
  },
  blog: {
    css: ['src/styles/blog-index.css'],
    content: ['src/pages/blog/index.astro', 'src/components/public/CoverPicture.astro'],
  },
  'blog-slug': {
    css: ['src/styles/blog-slug.css'],
    content: [
      'src/pages/blog/[[]slug[]].astro',
      'src/components/public/CoverPicture.astro',
      'src/lib/content/blog-presenter.ts',
    ],
    /* Article bodies are DB HTML: their classes never appear in templates. */
    safelist: [/^article-/, /^blog-/, /^toc-/, /^prose/],
  },
  booking: {
    css: ['src/styles/booking.css', 'src/components/booking/booking-wizard.css'],
    content: [
      'src/pages/booking.astro',
      'src/components/booking/*.tsx',
      'src/components/booking/booking-shared.ts',
      'src/components/ui/IconReact.tsx',
    ],
  },
  clinic: { css: ['src/styles/clinic.css'], content: ['src/pages/clinic.astro'] },
  contact: { css: ['src/styles/contact.css'], content: ['src/pages/contact.astro'] },
  faq: { css: ['src/styles/faq.css'], content: ['src/pages/faq.astro', 'src/data/faqs.ts'] },
  legal: {
    css: ['src/styles/legal.css'],
    content: ['src/pages/privacy.astro', 'src/pages/terms.astro'],
  },
  'not-found': { css: ['src/styles/404.css'], content: ['src/pages/404.astro'] },
  'server-error': { css: ['src/styles/500.css'], content: ['src/pages/500.astro'] },
};

/**
 * Classes JS toggles at runtime or the admin can switch on (announcement,
 * sticky CTA, WhatsApp float) — absent from a static template scan of a
 * route, but live for real visitors.
 */
const SAFELIST = [
  /^is-/,
  /^has-/,
  /active$/,
  /open$/,
  /visible$/,
  /hidden$/,
  /selected$/,
  /checked$/,
  /completed$/,
  /expanded$/,
  /docked$/,
  /scrolled$/,
  /^js$/,
  /drawer/,
  /basket/,
  /reveal/,
  /^wa-/,
  /announcement/,
  /sticky/,
  /pwa/,
  /^theme-/,
  /^chrome-/,
];

function contentEntries(patterns) {
  return patterns.flatMap((pattern) =>
    globSync(pattern, { cwd: root }).map((file) => ({
      raw: read(file),
      extension: file.split('.').pop(),
    })),
  );
}

/**
 * Drop custom-property definitions and @keyframes nothing references.
 * References are collected from the purged sheet AND the route's templates
 * (scoped component styles / inline styles live outside the sheet), then
 * closed transitively through kept variable values. @font-face is never
 * touched here.
 */
function pruneUnreferenced(css, contentText) {
  const referenced = new Set(
    [...`${css}\n${contentText}`.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]),
  );
  const definitions = [...css.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;}]+)/g)];
  let grew = true;
  while (grew) {
    grew = false;
    for (const [, name, value] of definitions) {
      if (!referenced.has(name)) continue;
      for (const ref of value.matchAll(/var\((--[a-z0-9-]+)/g)) {
        if (!referenced.has(ref[1])) {
          referenced.add(ref[1]);
          grew = true;
        }
      }
    }
  }
  /* Declaration position only ({ or ; before it): a bare --name: pattern
     also matches BEM modifiers with pseudo-classes (.btn--gold:hover). */
  let out = css.replace(/([{;]\s*)(--[a-z0-9-]+)\s*:[^;}]+;?/g, (decl, lead, name) =>
    referenced.has(name) ? decl : lead,
  );

  const animationNames = new Set();
  for (const text of [out, contentText]) {
    for (const [, value] of text.matchAll(/animation(?:-name)?\s*:\s*([^;}]+)/g)) {
      for (const token of value.matchAll(/[a-zA-Z][a-zA-Z0-9-]*/g)) animationNames.add(token[0]);
    }
  }
  out = out.replace(/@keyframes\s+([a-zA-Z0-9-]+)\s*\{(?:[^{}]|\{[^{}]*\})*\}/g, (block, name) =>
    animationNames.has(name) ? block : '',
  );
  return out;
}

/**
 * Remove declarations a later rule with the *identical* selector (same
 * cascade context) overrides — the three design layers restyle the same
 * components, so the earlier copy is dead weight. Exact-selector +
 * exact-property only; shorthand/longhand interactions are left alone,
 * and an earlier !important survives a later normal declaration.
 */
function dedupeOverridden(css) {
  const root = postcss.parse(css);
  const process = (container) => {
    const latest = new Map();
    const rules = [];
    container.each((node) => {
      if (node.type === 'rule') rules.push(node);
      else if (node.type === 'atrule' && node.nodes && !/keyframes/.test(node.name)) process(node);
    });
    for (const rule of rules) {
      let props = latest.get(rule.selector);
      if (!props) latest.set(rule.selector, (props = new Map()));
      rule.each((decl) => {
        if (decl.type !== 'decl') return;
        const prev = props.get(decl.prop);
        if (prev && !(prev.important && !decl.important)) prev.remove();
        if (!prev || decl.important || !prev.important) props.set(decl.prop, decl);
      });
    }
    for (const rule of rules) if (rule.nodes && rule.nodes.length === 0) rule.remove();
  };
  process(root);
  return root.toString();
}

const globalCss = GLOBAL_CSS.map((rel) => loadCss(rel)).join('\n');
const outDir = join(root, 'public/css');
mkdirSync(outDir, { recursive: true });

const manifest = {};
for (const [route, def] of Object.entries(ROUTES)) {
  const source = [
    globalCss,
    ...def.css.map((rel) => loadCss(rel)),
    loadCss('src/styles/404.css'),
    loadCss('src/styles/500.css'),
  ]
    .join('\n')
    /* legal.css print rules used Astro's :global() in a plain sheet, which
       browsers drop as invalid; unwrap so they actually apply in print. */
    .replace(/:global\(([^)]+)\)/g, '$1');
  const entries = contentEntries([...COMMON_CONTENT, ...def.content]);
  const [result] = await new PurgeCSS().purge({
    content: entries,
    css: [{ raw: source }],
    safelist: { standard: [...SAFELIST, ...(def.safelist ?? [])], deep: [/data-astro/] },
    /* Keep every @font-face, @keyframes and custom property: scoped
       component styles and inline styles reference them from outside this
       sheet, so a usage scan of this sheet alone would delete live ones
       (measured: both Vazirmatn faces vanished and text fell back). */
    variables: false,
    keyframes: false,
    fontFace: false,
    defaultExtractor: (content) => content.match(/[A-Za-z0-9-_:/]+/g) || [],
  });
  const { code } = transform({
    filename: `${route}.css`,
    code: Buffer.from(
      dedupeOverridden(pruneUnreferenced(result.css, entries.map((e) => e.raw).join('\n'))),
    ),
    minify: true,
  });
  const hash = createHash('sha256').update(code).digest('hex').slice(0, 10);
  const file = `${route}.${hash}.css`;
  writeFileSync(join(outDir, file), code);
  manifest[route] = `/css/${file}`;
  console.log(`route-css ${route}: ${code.length} bytes -> ${file}`);
}

/* Remove sheets from previous runs that no route references any more. */
for (const file of globSync('*.css', { cwd: outDir })) {
  if (!Object.values(manifest).includes(`/css/${file}`)) rmSync(join(outDir, file));
}

mkdirSync(join(root, 'src/generated'), { recursive: true });
writeFileSync(join(root, 'src/generated/route-css.json'), JSON.stringify(manifest, null, 2) + '\n');
if (!existsSync(join(root, 'src/generated/route-css.json'))) process.exit(1);
