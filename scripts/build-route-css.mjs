#!/usr/bin/env node
/**
 * Per-route public CSS (wave 2: unused CSS; wave 3: dead source CSS).
 *
 * PublicLayout used to import the whole design system (public.css +
 * site-v2.css + ux-v3.css …) on every page: one 192 KB sheet, 82 % unused
 * per Lighthouse. This script derives, at build time, one purged+minified
 * sheet per public route from the same sources, in the same cascade order,
 * keeping only rules whose selectors can match that route's templates
 * (plus a safelist for JS-toggled states and module chrome that may be
 * switched on from the admin hub at runtime).
 *
 * Wave 3 additions, all output-only (sources keep every layer, so a future
 * light theme is not destroyed):
 *  - Module partition: announcement-bar / whatsapp-float / stat-band are
 *    default-off admin modules, yet their CSS shipped in every route sheet.
 *    Their rules are extracted from the global layers into separate hashed
 *    sheets the layout links only when the module is actually on (same
 *    predicate as the markup), so toggling from admin needs no deploy.
 *  - Generalized dedupe: a declaration a later rule overrides through an
 *    always-true ancestor prefix (body.theme-dark-obsidian …, body …,
 *    html …) is dead on every public page (all render dark) and is dropped
 *    from the output sheet only.
 *  - Class-inventory filter: PurgeCSS token-scans templates, so generic
 *    component rules (.card, .table, .modal …) survive on routes that never
 *    render those classes (the token appears in unrelated strings). Rules
 *    whose every selector needs a class absent from the route's class
 *    inventory (and not a known JS/module/DB state) are dropped.
 *  - Error sheets: 404/500 rules only ship on routes that can render them
 *    (not-found, server-error, and the two slug routes that rewrite to
 *    /404), not on every public page.
 *
 * Output: public/css/<route>.<hash>.css + module-<key>.<hash>.css +
 * src/generated/route-css.json. Both are committed so typecheck/dev work on
 * a fresh clone; `npm run build` regenerates them first, so a source edit
 * can never ship stale CSS. The hash in the filename makes the immutable
 * cache header safe.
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
];

/** Error templates render through slug routes via Astro.rewrite('/404'). */
const ERROR_CONTENT = ['src/pages/404.astro', 'src/pages/500.astro'];

/**
 * Route → page stylesheet(s) + templates that can render on it.
 * Keep in sync with src/lib/route-css.ts (guard test pins the key set).
 * `errorCss` routes can render the 404 template (directly or by rewrite),
 * so their sheet must carry the error rules; other routes never render it.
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
    errorCss: true,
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
    /* Article bodies are DB HTML: their classes never appear in templates.
       Inventory-only: migration seeds carry the stored article markup. */
    inventory: ['migrations/*.sql'],
    safelist: [/^article-/, /^blog-/, /^toc-/, /^prose/],
    errorCss: true,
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
  'not-found': { css: ['src/styles/404.css'], content: ['src/pages/404.astro'], errorCss: true },
  'server-error': { css: ['src/styles/500.css'], content: ['src/pages/500.astro'], errorCss: true },
};

/**
 * Default-off admin modules whose CSS is partitioned into its own sheet.
 * A selector belongs to the module when one of its classes matches the
 * module pattern (announcement-*, wa-float*, stat-band*). Page-level
 * residuals (e.g. the blog sheets' announcement wrap rule) stay in the
 * route sheet: moving them into the shared module sheet would change
 * announcement behaviour on every other route.
 */
const MODULES = {
  'announcement-bar': { pattern: /^announcement-/, content: ['src/layouts/PublicLayout.astro'] },
  'whatsapp-float': { pattern: /^wa-float/, content: ['src/layouts/PublicLayout.astro'] },
  'stat-band': { pattern: /^stat-band/, content: ['src/pages/index.astro'] },
};

/**
 * Classes JS toggles at runtime or the admin can switch on (sticky CTA) —
 * absent from a static template scan of a route, but live for real
 * visitors. Announcement/WhatsApp/stat-band left this list in wave 3:
 * their rules are partitioned into module sheets instead.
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

/** Split a selector list on top-level commas. */
function splitSelectors(selector) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of selector) {
    if ('(['.includes(ch)) depth++;
    if (')]'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

function selectorClasses(selector) {
  return [...selector.matchAll(/\.(-?[A-Za-z_][A-Za-z0-9_-]*)/g)].map((m) => m[1]);
}

/**
 * Extract one module's rules from a stylesheet, splitting mixed selector
 * lists. Returns { rest, module } CSS strings; module rules keep their
 * original order and at-rule context (each clone is re-wrapped in its
 * @media/@supports chain), so cascade inside the module sheet matches the
 * order the rules had in the global layers.
 */
function partitionModule(css, pattern) {
  const ast = postcss.parse(css);
  const extracted = [];
  const contextOf = (node) => {
    const chain = [];
    let p = node.parent;
    while (p) {
      if (p.type === 'atrule') chain.unshift({ name: p.name, params: p.params });
      p = p.parent;
    }
    return chain;
  };
  const rules = [];
  ast.walkRules((rule) => {
    if (!rule.parent?.name?.includes('keyframes')) rules.push(rule);
  });
  for (const rule of rules) {
    const selectors = splitSelectors(rule.selector);
    const mine = selectors.filter((sel) => selectorClasses(sel).some((cls) => pattern.test(cls)));
    if (mine.length === 0) continue;
    const clone = rule.clone();
    clone.selector = mine.join(',');
    extracted.push({ chain: contextOf(rule), css: clone.toString() });
    const rest = selectors.filter((sel) => !mine.includes(sel));
    if (rest.length === 0) rule.remove();
    else rule.selector = rest.join(',');
  }
  const moduleCss = extracted
    .map(({ chain, css: ruleCss }) =>
      chain.reduceRight((inner, at) => `@${at.name} ${at.params}{${inner}}`, ruleCss),
    )
    .join('\n');
  return { rest: ast.toString(), module: moduleCss };
}

/**
 * Drop custom-property definitions and @keyframes nothing references.
 * References are collected from the purged sheet AND the route's templates
 * (scoped component styles / inline styles live outside the sheet), then
 * closed transitively through kept variable values. @font-face is never
 * touched here.
 */
function pruneUnreferenced(css, contentText) {
  /* References count only from real declarations and templates — not from
     inside other custom-property definitions. The wave-2 version collected
     var() from the whole sheet, so a variable referenced only by a dead
     variable (e.g. --admin-btn-gold: var(--gradient-gold-btn)) kept both
     alive: 174 of 283 defined variables on the home sheet were dead. */
  const ast = postcss.parse(css);
  const definitions = new Map();
  ast.walkDecls(/^--/, (decl) => {
    if (!definitions.has(decl.prop)) definitions.set(decl.prop, []);
    definitions.get(decl.prop).push(decl.value);
  });
  const referenced = new Set();
  const collect = (text) => {
    for (const match of text.matchAll(/var\((--[a-z0-9-]+)/g)) referenced.add(match[1]);
  };
  ast.walkDecls((decl) => {
    if (!decl.prop.startsWith('--')) collect(decl.value);
  });
  ast.walkAtRules((atRule) => collect(atRule.params));
  collect(contentText);
  let grew = true;
  while (grew) {
    grew = false;
    for (const name of [...referenced]) {
      for (const value of definitions.get(name) ?? []) {
        for (const match of value.matchAll(/var\((--[a-z0-9-]+)/g)) {
          if (!referenced.has(match[1])) {
            referenced.add(match[1]);
            grew = true;
          }
        }
      }
    }
  }
  ast.walkDecls(/^--/, (decl) => {
    if (!referenced.has(decl.prop)) decl.remove();
  });
  ast.walkRules((rule) => {
    if (rule.nodes && rule.nodes.length === 0) rule.remove();
  });
  let out = ast.toString();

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
 * Ancestor prefixes that match on every public page: the layout always
 * renders <body class="theme-dark-obsidian"> inside <html>. A later rule
 * `body.theme-dark-obsidian .x { color: … }` therefore overrides an earlier
 * `.x { color: … }` for every element the earlier rule can match (higher
 * specificity, same elements), so the earlier declaration is dead weight
 * in the output sheet. Sources keep both layers untouched.
 */
const ALWAYS_ANCESTORS = ['body.theme-dark-obsidian', '.theme-dark-obsidian', 'body', 'html'];

/** Base selectors a selector covers for every element matching the base. */
function coveredBases(selector) {
  const bases = [selector];
  for (const prefix of ALWAYS_ANCESTORS) {
    if (selector.startsWith(`${prefix} `)) bases.push(selector.slice(prefix.length + 1));
  }
  return bases;
}

/**
 * Remove declarations a later rule overrides for every element they can
 * match: identical selector, or the same selector behind an always-true
 * ancestor prefix (see above), in the same cascade context. Exact-property
 * only; shorthand/longhand interactions are left alone, and an earlier
 * !important survives a later normal declaration. A declaration in a
 * multi-selector rule is removed only when every selector is covered.
 */
function dedupeOverridden(css) {
  const ast = postcss.parse(css);
  const contextOf = (node) => {
    const chain = [];
    let p = node.parent;
    while (p) {
      if (p.type === 'atrule') chain.unshift(`${p.name} ${p.params}`);
      p = p.parent;
    }
    return chain.join('|');
  };
  const rules = [];
  ast.walkRules((rule) => {
    if (!rule.parent?.name?.includes('keyframes')) rules.push(rule);
  });
  let order = 0;
  const entries = [];
  for (const rule of rules) {
    const ctx = contextOf(rule);
    const selectors = splitSelectors(rule.selector);
    rule.each((decl) => {
      if (decl.type !== 'decl') return;
      const idx = order++;
      for (const sel of selectors) {
        entries.push({ idx, ctx, sel, prop: decl.prop, important: !!decl.important, decl });
      }
    });
  }
  const cover = new Map();
  for (const entry of entries) {
    for (const base of coveredBases(entry.sel)) {
      const key = `${entry.ctx}\n${base}\n${entry.prop}`;
      if (!cover.has(key)) cover.set(key, []);
      cover.get(key).push(entry);
    }
  }
  const byDecl = new Map();
  for (const entry of entries) {
    if (!byDecl.has(entry.decl)) byDecl.set(entry.decl, []);
    byDecl.get(entry.decl).push(entry);
  }
  for (const [decl, declEntries] of byDecl) {
    const dead = declEntries.every((entry) => {
      const candidates = cover.get(`${entry.ctx}\n${entry.sel}\n${entry.prop}`) || [];
      return candidates.some(
        (other) =>
          other.decl !== decl && other.idx > entry.idx && !(entry.important && !other.important),
      );
    });
    if (dead) decl.remove();
  }
  for (const rule of rules) if (rule.nodes && rule.nodes.length === 0) rule.remove();
  return ast.toString();
}

/**
 * Class inventory of a route: every class name its templates can render.
 * Collected from class/className/class:list attributes (including template
 * literals), classList toggles, and hyphenated string literals (data-driven
 * class names). JS state classes and DB-article classes are exempted by
 * pattern in the filter below.
 */
function classInventory(contentText) {
  const inventory = new Set();
  for (const match of contentText.matchAll(
    /class(?:Name|:list)?\s*=\s*(?:\{([^\n]*)\}|"([^"]*)"|'([^']*)')/g,
  )) {
    const segment = match[1] || match[2] || match[3] || '';
    for (const token of segment.matchAll(/[A-Za-z][A-Za-z0-9_-]*/g)) inventory.add(token[0]);
  }
  for (const match of contentText.matchAll(
    /classList\.(?:add|toggle|remove|contains)\(\s*['"`]([^'"`]+)['"`]/g,
  )) {
    inventory.add(match[1]);
  }
  for (const match of contentText.matchAll(/['"`]([a-z][a-z0-9]*(?:-[a-z0-9]+)+)['"`]/g)) {
    inventory.add(match[1]);
  }
  return inventory;
}

/** Classes that may appear without being in the static inventory. */
const DYNAMIC_CLASS =
  /^(is-|has-|js$|theme-|chrome-|article-|blog-|toc-|prose|active$|open$|visible$|hidden$|selected$|checked$|completed$|expanded$|docked$|scrolled$)|-(active|open|visible|hidden|selected|checked|completed|expanded|docked|scrolled)$|drawer|basket|sticky|pwa/;

/**
 * Drop rules whose every selector requires a class the route never renders.
 * PurgeCSS alone keeps them when the class token appears anywhere in the
 * template text (comments, unrelated strings, longer class names).
 */
function filterByInventory(css, inventory) {
  const ast = postcss.parse(css);
  const rules = [];
  ast.walkRules((rule) => {
    if (!rule.parent?.name?.includes('keyframes')) rules.push(rule);
  });
  for (const rule of rules) {
    const selectors = splitSelectors(rule.selector);
    const usable = selectors.some((sel) => {
      const classes = selectorClasses(sel);
      return classes.every((cls) => inventory.has(cls) || DYNAMIC_CLASS.test(cls));
    });
    if (!usable) rule.remove();
  }
  return ast.toString();
}

/**
 * Deferred partition (wave 3): hover-only rules and the hidden drawer /
 * basket panel rules cannot affect first paint — nothing is hovered and
 * both panels start hidden — yet they were ~10 KB of every route sheet and
 * most of its remaining Lighthouse unused CSS. They move to a per-route
 * deferred sheet the layout loads on first interaction/scroll intent
 * (drawer/basket open handlers await it, so a panel never opens unstyled;
 * no-JS gets it through <noscript>). Print and prefers-reduced-motion
 * rules stay critical: print rendering and motion-sensitive users must not
 * race an async sheet. Focus styles stay critical for keyboard users.
 */
function isDeferredSelector(selector) {
  if (selector.includes(':hover') && !selector.includes(':focus')) return true;
  if (/body\.(drawer|basket)-open/.test(selector)) return true;
  return selectorClasses(selector).some(
    (cls) =>
      /^(mobile-drawer|basket-drawer|drawer|basket-scrim)$/.test(cls) ||
      (/^(drawer|basket)-/.test(cls) && !/^basket-(fab|count)/.test(cls)) ||
      /* Footer sits below the fold on every public page (and is
         content-visibility:auto); the loader's IntersectionObserver
         fetches the deferred sheet 800px before it scrolls in, and
         beforeprint covers printing. PWA chip is hidden until the
         install prompt fires. */
      cls === 'site-footer' ||
      cls.startsWith('footer-') ||
      cls.startsWith('pwa-'),
  );
}

function partitionDeferred(css) {
  const ast = postcss.parse(css);
  const extracted = [];
  const contextOf = (node) => {
    const chain = [];
    let p = node.parent;
    while (p) {
      if (p.type === 'atrule') chain.unshift({ name: p.name, params: p.params });
      p = p.parent;
    }
    return chain;
  };
  const rules = [];
  ast.walkRules((rule) => {
    if (!rule.parent?.name?.includes('keyframes')) rules.push(rule);
  });
  for (const rule of rules) {
    const chain = contextOf(rule);
    if (chain.some((at) => /print|prefers-reduced-motion:\s*reduce/.test(at.params))) continue;
    const selectors = splitSelectors(rule.selector);
    const mine = selectors.filter(isDeferredSelector);
    if (mine.length === 0) continue;
    const clone = rule.clone();
    clone.selector = mine.join(',');
    extracted.push({ chain, css: clone.toString() });
    const rest = selectors.filter((sel) => !mine.includes(sel));
    if (rest.length === 0) rule.remove();
    else rule.selector = rest.join(',');
  }
  const deferred = extracted
    .map(({ chain, css: ruleCss }) =>
      chain.reduceRight((inner, at) => `@${at.name} ${at.params}{${inner}}`, ruleCss),
    )
    .join('\n');
  return { critical: ast.toString(), deferred };
}

function minify(css) {
  return transform({ filename: 'sheet.css', code: Buffer.from(css), minify: true }).code;
}

async function buildSheet({ source, entries, safelist = [], inventoryText, deferred = false }) {
  const [result] = await new PurgeCSS().purge({
    content: entries,
    css: [{ raw: source }],
    safelist: { standard: [...SAFELIST, ...safelist], deep: [/data-astro/] },
    /* Keep every @font-face, @keyframes and custom property: scoped
       component styles and inline styles reference them from outside this
       sheet, so a usage scan of this sheet alone would delete live ones
       (measured: both Vazirmatn faces vanished and text fell back). */
    variables: false,
    keyframes: false,
    fontFace: false,
    defaultExtractor: (content) => content.match(/[A-Za-z0-9-_:/]+/g) || [],
  });
  const contentText = entries.map((e) => e.raw).join('\n');
  const inventory = classInventory(inventoryText ?? contentText);
  const filtered = filterByInventory(result.css, inventory);
  const processed = dedupeOverridden(pruneUnreferenced(filtered, contentText));
  if (!deferred) return minify(processed);
  const parts = partitionDeferred(processed);
  return { critical: minify(parts.critical), deferred: minify(parts.deferred) };
}

const globalCss = GLOBAL_CSS.map((rel) => loadCss(rel)).join('\n');

/* Partition default-off module CSS out of the global layers once; every
   route sheet is built from what remains. */
let globalRouteCss = globalCss;
const moduleSources = {};
for (const [key, def] of Object.entries(MODULES)) {
  const { rest, module } = partitionModule(globalRouteCss, def.pattern);
  globalRouteCss = rest;
  moduleSources[key] = module;
}

const outDir = join(root, 'public/css');
mkdirSync(outDir, { recursive: true });

const manifest = { routes: {}, modules: {}, deferred: {} };
const writeSheet = (name, code) => {
  const hash = createHash('sha256').update(code).digest('hex').slice(0, 10);
  const file = `${name}.${hash}.css`;
  writeFileSync(join(outDir, file), code);
  console.log(`route-css ${name}: ${code.length} bytes -> ${file}`);
  return `/css/${file}`;
};

for (const [route, def] of Object.entries(ROUTES)) {
  const source = [
    globalRouteCss,
    ...def.css.map((rel) => loadCss(rel)),
    ...(def.errorCss ? [loadCss('src/styles/404.css'), loadCss('src/styles/500.css')] : []),
  ]
    .join('\n')
    /* legal.css print rules used Astro's :global() in a plain sheet, which
       browsers drop as invalid; unwrap so they actually apply in print. */
    .replace(/:global\(([^)]+)\)/g, '$1');
  const entries = contentEntries([
    ...COMMON_CONTENT,
    ...(def.errorCss ? ERROR_CONTENT : []),
    ...def.content,
  ]);
  const inventoryText = [
    ...entries.map((e) => e.raw),
    ...contentEntries(def.inventory ?? []).map((e) => e.raw),
  ].join('\n');
  const { critical, deferred } = await buildSheet({
    source,
    entries,
    safelist: def.safelist ?? [],
    inventoryText,
    deferred: true,
  });
  manifest.routes[route] = writeSheet(route, critical);
  manifest.deferred[route] = writeSheet(`${route}-deferred`, deferred);
}

for (const [key, def] of Object.entries(MODULES)) {
  const entries = contentEntries(def.content);
  /* Module sheets rely on the route sheet for custom properties and
     @font-face; they are never linked alone. Inventory comes from the
     layout/index markup that renders the module. */
  const code = await buildSheet({ source: moduleSources[key], entries });
  manifest.modules[key] = writeSheet(`module-${key}`, code);
}

/* Remove sheets from previous runs that nothing references any more. */
const referenced = new Set([
  ...Object.values(manifest.routes),
  ...Object.values(manifest.modules),
  ...Object.values(manifest.deferred),
]);
for (const file of globSync('*.css', { cwd: outDir })) {
  if (!referenced.has(`/css/${file}`)) rmSync(join(outDir, file));
}

mkdirSync(join(root, 'src/generated'), { recursive: true });
writeFileSync(join(root, 'src/generated/route-css.json'), JSON.stringify(manifest, null, 2) + '\n');
if (!existsSync(join(root, 'src/generated/route-css.json'))) process.exit(1);
