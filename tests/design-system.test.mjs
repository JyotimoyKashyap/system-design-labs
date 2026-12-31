import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { autoDiscoverAndSync } from "../scripts/auto-discover-content.mjs";

import { colors, darkColors, themeTokens, typography, shadows, darkShadows, borders } from "../packages/ui/src/tokens.ts";
import {
  buttonVariants,
  cardVariants,
  badgeVariants,
  inputVariants,
  panelVariants,
  filterTabVariants,
  navLinkVariants,
  brandMarkVariants,
  brandWordmarkVariants,
  calloutVariants,
  metricPanelVariants,
  textVariants,
} from "../packages/ui/src/variants.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const webSrcDir = path.resolve(rootDir, "apps/web/src");
const uiSrcDir = path.resolve(rootDir, "packages/ui/src");

if (!fs.existsSync(path.join(webSrcDir, "content/labs"))) {
  autoDiscoverAndSync();
}

function getFilesRecursively(dir, extensions = [".astro", ".tsx", ".ts", ".jsx", ".js"]) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".astro" && entry.name !== "dist") {
        results.push(...getFilesRecursively(fullPath, extensions));
      }
    } else if (entry.isFile() && extensions.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

// ============================================================================
// 1. EDITORIAL MONOGRAPH TOKENS INTEGRITY SUITE
// ============================================================================

test("Tokens: Core Editorial Monograph light palette defines Warm Paper & Ink Primary", () => {
  assert.equal(colors.background, "#faf9f5", "Canvas background must be Warm Paper #faf9f5");
  assert.equal(colors.surface, "#ffffff", "Surface must be #ffffff");
  assert.equal(colors.surfaceAlt, "#f2f0e8", "Alt surface must be #f2f0e8");
  assert.equal(colors.code, "#f4f2ea", "Code surface must be #f4f2ea");
  assert.equal(colors.ink, "#181817", "Primary ink must be #181817");
  assert.equal(colors.primary.bg, "#181817", "Primary button must use Ink Primary #181817");
  assert.equal(colors.accent.terracotta, "#c2593f", "Editorial accent must be Terracotta #c2593f");
  assert.equal(borders.default, "1px solid #dcd9ce", "Default border must use 1px subtle hairline");
});

test("Tokens: Typography uses Newsreader, Instrument Sans, and JetBrains Mono", () => {
  assert.match(typography.display, /Newsreader/i, "Display font must use Newsreader");
  assert.match(typography.body, /Instrument Sans/i, "Body font must use Instrument Sans");
  assert.match(typography.mono, /JetBrains Mono/i, "Mono font must use JetBrains Mono");
});

test("Tokens: Warm Graphite (#232321) dark mode palette defines balanced charcoal surfaces", () => {
  assert.equal(darkColors.background, "#232321", "Dark canvas background must be Warm Graphite #232321");
  assert.equal(darkColors.surface, "#2b2b28", "Dark surface must be #2b2b28");
  assert.equal(darkColors.surfaceMuted, "#333330", "Dark muted surface must be #333330");
  assert.equal(darkColors.code, "#1b1b19", "Dark code surface must be #1b1b19");
  assert.equal(darkColors.ink, "#f2f1ec", "Dark ink must be warm ivory #f2f1ec");
  assert.equal(darkColors.border, "#44443f", "Dark border must be #44443f");
  assert.equal(darkColors.accent.terracotta, "#e07d5c", "Dark accent must be #e07d5c");
  assert.equal(themeTokens.dark.colors.background, "#232321");
  assert.equal(themeTokens.light.colors.background, "#faf9f5");
});

test("Tokens: Shadows remain flat hairline elevation (none)", () => {
  for (const [key, val] of Object.entries(shadows)) {
    assert.equal(val, "none", `Light shadow token '${key}' must be flat ('none')`);
  }
  for (const [key, val] of Object.entries(darkShadows)) {
    assert.equal(val, "none", `Dark shadow token '${key}' must be flat ('none')`);
  }
});

// ============================================================================
// 2. COMPONENT VARIANTS SUITE
// ============================================================================

test("buttonVariants: Enforces 0px corners, Ink Primary CTA, and hairline borders", () => {
  const primaryBtn = buttonVariants({ variant: "primary" });
  assert.match(primaryBtn, /--ink-primary/, "Primary button must use Ink Primary CSS variable");
  assert.match(primaryBtn, /--bg-canvas/, "Primary button must use inverse canvas text variable");
  assert.match(primaryBtn, /rounded-none/, "Button must strictly enforce rounded-none");
  assert.match(primaryBtn, /\bborder\b/, "Button must use 1px structural border");
  assert.match(primaryBtn, /font-mono/, "Button text must use monospace");

  const tonalBtn = buttonVariants({ variant: "tonal" });
  assert.match(tonalBtn, /--accent-soft/, "Tonal button must use soft clay fill");

  const secBtn = buttonVariants({ variant: "secondary" });
  assert.match(secBtn, /--bg-surface-alt/, "Secondary button must use muted alt surface");
});

test("cardVariants & panelVariants: Enforce 0px corners, 1px hairline borders, and dark parity", () => {
  const interactiveCard = cardVariants({ variant: "interactive" });
  assert.match(interactiveCard, /rounded-none/, "Cards must strictly be rounded-none");
  assert.match(interactiveCard, /border-\[var\(--border-subtle\)\]/, "Card must use subtle 1px hairline border");
  assert.match(interactiveCard, /hover:border-\[var\(--border-strong\)\]/, "Interactive card must sharpen border on hover");
  assert.match(interactiveCard, /dark:/, "Card must include dark mode selectors");

  const pnl = panelVariants({ variant: "default" });
  assert.match(pnl, /rounded-none/, "panelVariants must enforce rounded-none");
  assert.match(pnl, /dark:/, "panelVariants must include dark mode selectors");

  const callout = calloutVariants("note");
  assert.match(callout, /rounded-none/, "calloutVariants must enforce rounded-none");

  const metric = metricPanelVariants();
  assert.match(metric, /rounded-none/, "metricPanelVariants must enforce rounded-none");
});

test("badgeVariants, inputVariants, navLinkVariants, and filterTabVariants conform to system contracts", () => {
  const badge = badgeVariants({ variant: "secondary" });
  assert.match(badge, /rounded-none/, "Badges must enforce rounded-none");
  assert.match(badge, /\bborder\b/, "Badges must use crisp 1px border");

  const inp = inputVariants({ variant: "default" });
  assert.match(inp, /rounded-none/, "inputVariants must enforce rounded-none");
  assert.match(inp, /dark:/, "inputVariants must include dark mode adaptations");

  const tab = filterTabVariants({ size: "sm" });
  assert.match(tab, /data-\[active=true\]/, "filterTabVariants must style active state declaratively via data-active");
  assert.match(tab, /rounded-none/, "filterTabVariants must enforce rounded-none");

  const nav = navLinkVariants();
  assert.match(nav, /data-\[active=true\]/, "navLinkVariants must style active link declaratively");

  const mark = brandMarkVariants("md");
  assert.match(mark, /linear-gradient/, "Brand mark must render atmospheric Vertical Spine gradient");
  assert.match(mark, /rounded-none/, "Brand mark must enforce rounded-none");

  const wordmark = brandWordmarkVariants("md");
  assert.match(wordmark, /font-display/, "Brand wordmark must use Newsreader display font");
  assert.match(wordmark, /bg-clip-text/, "Brand wordmark must render Editorial Ink Fade gradient");
});

test("textVariants & TextField: Centralizes all 6 typography roles (heading, subheading, body, label, small, code)", () => {
  const heading = textVariants({ type: "heading", size: "hero" });
  assert.match(heading, /font-display/, "Heading must use display font role");
  assert.match(heading, /--ink-primary/, "Heading must default to primary ink");

  const sub = textVariants({ type: "subheading" });
  assert.match(sub, /font-sans/, "Subheading must use UI sans font role");

  const body = textVariants({ type: "body" });
  assert.match(body, /font-sans/, "Body must use sans font role");

  const label = textVariants({ type: "label" });
  assert.match(label, /font-mono/, "Label must use monospace role");
  assert.match(label, /uppercase/, "Label must be uppercase tracked");

  const small = textVariants({ type: "small" });
  assert.match(small, /font-mono/, "Small metadata must use tabular monospace");

  const code = textVariants({ type: "code" });
  assert.match(code, /font-mono/, "Code role must use monospace");

  assert.ok(fs.existsSync(path.join(uiSrcDir, "components/ui/TextField.tsx")), "TextField.tsx must exist");
  assert.ok(fs.existsSync(path.join(webSrcDir, "components/TextField.astro")), "TextField.astro must exist");
});

test("Anti-Drift Linter: Headings use centralized TextField/textVariants instead of raw font-display classes", () => {
  const dirsToCheck = [
    path.join(webSrcDir, "pages"),
    path.join(webSrcDir, "layouts"),
    path.join(webSrcDir, "components"),
    path.join(webSrcDir, "labs"),
    path.join(webSrcDir, "lld-demos"),
  ];
  const files = dirsToCheck.flatMap((d) => getFilesRecursively(d, [".astro", ".tsx"]));
  const violations = [];

  for (const file of files) {
    const rel = path.relative(rootDir, file);
    const content = fs.readFileSync(file, "utf8");
    if (/\bfont-display\b/.test(content)) {
      violations.push(rel);
    }
  }

  assert.equal(
    violations.length,
    0,
    `Raw font-display classes detected outside @repo/ui:\n  ${violations.join("\n  ")}\nUse <TextField type="heading" /> or textVariants() so font changes happen in one place.`
  );
});

// ============================================================================
// 3. CODEBASE LINTER & STATIC ENFORCEMENT SUITE
// ============================================================================

test("Tokens: CSS tokens.css mirrors canonical tokens.ts values", () => {
  const tokensCssPath = path.join(uiSrcDir, "tokens.css");
  assert.ok(fs.existsSync(tokensCssPath), "packages/ui/src/tokens.css must exist");
  const css = fs.readFileSync(tokensCssPath, "utf8");

  assert.match(css, /:root\s*\{/, "tokens.css must define :root variables");
  assert.match(css, /html\.dark[\s\S]*\{/, "tokens.css must define html.dark overrides");
  assert.match(css, new RegExp(`--bg-canvas:\\s*${colors.background}`, "i"), "tokens.css must mirror light Warm Paper canvas");
  assert.match(css, new RegExp(`--accent:\\s*${colors.accent.terracotta}`, "i"), "tokens.css must mirror light terracotta accent");
  assert.match(css, new RegExp(`--bg-canvas:\\s*${darkColors.background}`, "i"), "tokens.css must mirror dark Warm Graphite canvas");
  assert.match(css, new RegExp(`--accent:\\s*${darkColors.accent.terracotta}`, "i"), "tokens.css must mirror dark clay accent");
});

test("Codebase Linter: Prohibition of retired Silkscreen pixel font and legacy neon brutalist hexes", () => {
  const files = [
    ...getFilesRecursively(webSrcDir),
    ...getFilesRecursively(uiSrcDir),
  ];

  // evolution.astro intentionally shows an archival Era III specimen card; exclude it from legacy-specimen scan
  const forbiddenRegex = /font-silkscreen|\bSilkscreen\b|#FF6B6B|#4ECDC4|#fdfcfb|#0c0a09/i;
  const violations = [];

  for (const file of files) {
    const rel = path.relative(rootDir, file);
    if (rel === "apps/web/src/pages/evolution.astro") continue;
    const content = fs.readFileSync(file, "utf8");
    if (forbiddenRegex.test(content)) {
      violations.push(rel);
    }
  }

  assert.equal(
    violations.length,
    0,
    `Retired Paper Brutalist font/colors detected in:\n  ${violations.join("\n  ")}`
  );
});

test("Codebase Linter: Strict 0px corners (prohibition of rounded-sm/md/lg/xl/2xl/3xl)", () => {
  const files = [
    ...getFilesRecursively(path.join(webSrcDir, "pages")),
    ...getFilesRecursively(path.join(webSrcDir, "components")),
    ...getFilesRecursively(path.join(webSrcDir, "layouts")),
    ...getFilesRecursively(path.join(webSrcDir, "labs")),
    ...getFilesRecursively(path.join(webSrcDir, "lld-demos")),
    ...getFilesRecursively(path.join(uiSrcDir, "components")),
  ];

  const forbiddenRoundedRegex = /\brounded-(?:sm|md|lg|xl|2xl|3xl)\b/;
  const violations = [];

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    if (forbiddenRoundedRegex.test(content)) {
      violations.push(path.relative(rootDir, file));
    }
  }

  const globalCssPath = path.join(webSrcDir, "styles/global.css");
  const globalCss = fs.readFileSync(globalCssPath, "utf8");
  if (/border-radius:\s*(?!0(?:px)?\b|var\()[1-9]/i.test(globalCss)) {
    violations.push("apps/web/src/styles/global.css (non-zero border-radius)");
  }

  assert.equal(
    violations.length,
    0,
    `Prohibited rounded corner classes detected in:\n  ${violations.join("\n  ")}\nEditorial Monograph strictly requires 0px / rounded-none.`
  );
});

test("Codebase Linter: Standard pages consume buttonVariants and cardVariants from @repo/ui", () => {
  const pagesToCheck = [
    path.join(webSrcDir, "pages/index.astro"),
    path.join(webSrcDir, "pages/labs/index.astro"),
    path.join(webSrcDir, "pages/lld/index.astro"),
    path.join(webSrcDir, "pages/notes/index.astro"),
    path.join(webSrcDir, "pages/learning/index.astro"),
  ];

  const catalogCardPath = path.join(webSrcDir, "components/CatalogCard.astro");
  assert.ok(
    fs.readFileSync(catalogCardPath, "utf8").includes("cardVariants"),
    "CatalogCard.astro must consume cardVariants from @repo/ui"
  );

  for (const pagePath of pagesToCheck) {
    const content = fs.readFileSync(pagePath, "utf8");
    assert.ok(content.includes("buttonVariants"), `Page ${path.basename(pagePath)} must consume buttonVariants`);
    assert.ok(
      content.includes("cardVariants") || content.includes("CatalogCard"),
      `Page ${path.basename(pagePath)} must consume cardVariants or CatalogCard`
    );
  }
});

test("Anti-Drift Linter: All buttons and catalog cards consume @repo/ui primitives", () => {
  const filesToCheck = [
    ...getFilesRecursively(path.join(webSrcDir, "pages")),
    ...getFilesRecursively(path.join(webSrcDir, "layouts")),
    ...getFilesRecursively(path.join(webSrcDir, "components")),
    ...getFilesRecursively(path.join(webSrcDir, "labs")),
    ...getFilesRecursively(path.join(webSrcDir, "lld-demos")),
  ].filter((f) => f.endsWith(".astro") || f.endsWith(".tsx") || f.endsWith(".jsx"));

  const violations = [];

  for (const file of filesToCheck) {
    const relPath = path.relative(rootDir, file);
    const content = fs.readFileSync(file, "utf8");

    const buttonTagRegex = /<button\b([^>]*?)>/gs;
    let match;
    while ((match = buttonTagRegex.exec(content)) !== null) {
      const tagAttributes = match[1];
      const usesButtonVariants =
        tagAttributes.includes("buttonVariants") ||
        tagAttributes.includes("filterTabVariants") ||
        tagAttributes.includes("btnVariants");

      if (!usesButtonVariants && /class(?:Name)?:?list?=\s*["'{]/i.test(tagAttributes)) {
        violations.push(`${relPath}: <button> element uses ad-hoc styling: ${match[0].slice(0, 90)}...`);
      }
    }

    if (file.endsWith("index.astro")) {
      if (content.includes("<article") && !content.includes("cardVariants")) {
        violations.push(`${relPath}: Catalog page renders <article> cards without cardVariants`);
      }
    }
  }

  assert.equal(
    violations.length,
    0,
    `Anti-Drift Design System Violations detected:\n\n${violations.map((v) => `  ✖ ${v}`).join("\n")}`
  );
});

// ============================================================================
// 4. TEMPLATES, SHIKI, MERMAID, EVOLUTION & INFRASTRUCTURE CHECKS
// ============================================================================

test("Templates: EditorialLayout & SpecLayout expose clickable outlines without outer envelope cards", () => {
  const editorial = fs.readFileSync(path.join(webSrcDir, "layouts/EditorialLayout.astro"), "utf8");
  const spec = fs.readFileSync(path.join(webSrcDir, "layouts/SpecLayout.astro"), "utf8");

  assert.match(editorial, /data-toc-link=/, "EditorialLayout must render clickable outline links");
  assert.match(editorial, /ArticleEnhancements/, "EditorialLayout must mount ArticleEnhancements");
  assert.doesNotMatch(editorial, /cardVariants/, "EditorialLayout must keep reading canvas unboxed (no enveloping card)");

  assert.match(spec, /data-toc-link=/, "SpecLayout must render clickable Spec Outline links");
  assert.match(spec, /<slot name="demo"\s*\/>/, "SpecLayout must expose named 'demo' slot");
  assert.match(spec, /ArticleEnhancements/, "SpecLayout must mount ArticleEnhancements");

  const enhancements = fs.readFileSync(path.join(webSrcDir, "components/ArticleEnhancements.astro"), "utf8");
  assert.match(enhancements, /getMermaidThemeConfig/, "ArticleEnhancements must sync Mermaid with @repo/ui theme");
  assert.match(enhancements, /from ['"]@repo\/ui\/tokens['"]/, "ArticleEnhancements must import from @repo/ui/tokens (not bare React barrel) so non-React pages load cleanly");
  assert.match(enhancements, /updateActiveHeading/, "ArticleEnhancements must highlight active TOC items on scroll");
  assert.match(enhancements, /keepActiveVisibleInRail/, "ArticleEnhancements must keep active outline items visible inside long rails");
});

test("Syntax Highlighting: astro.config.mjs configures dual Shiki themes and global.css styles variables", () => {
  const astroCfg = fs.readFileSync(path.join(rootDir, "apps/web/astro.config.mjs"), "utf8");
  assert.match(astroCfg, /shikiConfig/, "astro.config.mjs must configure shikiConfig");
  assert.match(astroCfg, /github-light/, "astro.config.mjs must configure github-light theme");
  assert.match(astroCfg, /github-dark-dimmed/, "astro.config.mjs must configure github-dark-dimmed theme");

  const globalCss = fs.readFileSync(path.join(webSrcDir, "styles/global.css"), "utf8");
  assert.match(globalCss, /--shiki-light/, "global.css must style Shiki light variables");
  assert.match(globalCss, /--shiki-dark/, "global.css must style Shiki dark variables");
  assert.match(globalCss, /html\.dark body[\s\S]*?#232321/, "global.css must define #232321 Warm Graphite dark ground");
  assert.match(globalCss, /@import\s+["'][^"']*tokens\.css["']/, "global.css must import @repo/ui tokens.css");
  assert.match(globalCss, /@variant\s+dark\s+\(&:where\(\.dark,\s*\.dark\s+\*\)\);/, "global.css must register dark variant");
  assert.match(globalCss, /\.markdown-body\s+a\[href\^="http"\]::after\s*\{[^}]*content:\s*" ↗"/s, "global.css must mark external links with ↗");
});

test("Evolution Page: Linked quietly in Footer & Homepage colophon, excluded from Navbar", () => {
  const navbar = fs.readFileSync(path.join(webSrcDir, "components/Navbar.astro"), "utf8");
  const footer = fs.readFileSync(path.join(webSrcDir, "components/Footer.astro"), "utf8");
  const homepage = fs.readFileSync(path.join(webSrcDir, "pages/index.astro"), "utf8");
  const evolution = path.join(webSrcDir, "pages/evolution.astro");

  assert.ok(fs.existsSync(evolution), "apps/web/src/pages/evolution.astro must exist");
  assert.doesNotMatch(navbar, /\/evolution/, "Navbar must omit /evolution so placement stays understated");
  assert.match(footer, /\/evolution/, "Footer must include quiet /evolution directory link");
  assert.match(homepage, /\/evolution/, "Homepage must include quiet colophon link to /evolution");

  const evoContent = fs.readFileSync(evolution, "utf8");
  assert.match(evoContent, /prefers-reduced-motion/, "evolution.astro must honor prefers-reduced-motion");
  assert.match(evoContent, /IntersectionObserver/, "evolution.astro must update stage as chapters scroll into view");
});

test("Codebase Linter: Living Design Showcase, ThemeToggle, and BaseLayout are configured", () => {
  const showcasePage = path.join(webSrcDir, "pages/design.astro");
  assert.ok(fs.existsSync(showcasePage), "design.astro must exist");
  assert.match(fs.readFileSync(showcasePage, "utf8"), /<DesignShowcase/, "design.astro must mount <DesignShowcase />");

  const navbar = fs.readFileSync(path.join(webSrcDir, "components/Navbar.astro"), "utf8");
  assert.match(navbar, /<ThemeToggle\s*\/>/, "Navbar.astro must mount ThemeToggle");

  const baseLayout = fs.readFileSync(path.join(webSrcDir, "layouts/BaseLayout.astro"), "utf8");
  assert.match(baseLayout, /localStorage\.getItem\(['"]theme['"]\)/, "BaseLayout must run zero-FOUC theme check");
  assert.match(baseLayout, /Newsreader/, "BaseLayout must load Newsreader display font");
  assert.match(baseLayout, /Instrument\+Sans/, "BaseLayout must load Instrument Sans body font");
});

test("Auto-Discovery: Visualizer registry, LLD demo registry, and content collections adhere to schema", () => {
  assert.ok(fs.existsSync(path.join(webSrcDir, "labs/registry.ts")), "labs/registry.ts must exist");
  assert.ok(fs.existsSync(path.join(webSrcDir, "lld-demos/registry.ts")), "lld-demos/registry.ts must exist");
  assert.ok(fs.existsSync(path.join(webSrcDir, "components/LldDemoShell.tsx")), "LldDemoShell.tsx must exist");
  assert.ok(fs.existsSync(path.join(webSrcDir, "components/DynamicLldDemo.tsx")), "DynamicLldDemo.tsx must exist");

  const labsDir = path.join(webSrcDir, "content/labs");
  const notesDir = path.join(webSrcDir, "content/notes");
  const lldDir = path.join(webSrcDir, "content/lld");
  const learningDir = path.join(webSrcDir, "content/learning");

  assert.ok(fs.readdirSync(labsDir).length >= 6);
  assert.ok(fs.readdirSync(notesDir).length >= 1);
  assert.ok(fs.readdirSync(lldDir).length >= 2);
  assert.ok(fs.readdirSync(learningDir).length >= 1);
});

test("OG Preview Engine: Mirrors Editorial Monograph tokens and covers all routes", () => {
  const ogScriptPath = path.join(rootDir, "scripts/generate-all-og-images.py");
  assert.ok(fs.existsSync(ogScriptPath), "scripts/generate-all-og-images.py must exist");
  const ogScript = fs.readFileSync(ogScriptPath, "utf8");

  assert.doesNotMatch(
    ogScript,
    /#fdfcfb|#ff6b6b|#4ecdc4|#1c1917|Arial Black|Silkscreen/i,
    "OG generator must not retain retired Paper Brutalist palette or fonts"
  );
  assert.match(ogScript, new RegExp(colors.background, "i"), "OG generator must mirror Warm Paper canvas token");
  assert.match(ogScript, new RegExp(colors.ink, "i"), "OG generator must mirror Ink Primary token");
  assert.match(ogScript, new RegExp(colors.accent.terracotta, "i"), "OG generator must mirror Terracotta accent token");
  assert.match(ogScript, new RegExp(colors.border, "i"), "OG generator must mirror subtle hairline border token");

  const publicDir = path.join(rootDir, "apps/web/public");
  assert.ok(fs.existsSync(path.join(publicDir, "og-image.png")), "Master og-image.png must exist");
  for (const section of ["labs", "lld", "notes", "learning", "radar", "evolution", "design"]) {
    assert.ok(
      fs.existsSync(path.join(publicDir, "og/sections", `${section}.png`)),
      `Section OG image og/sections/${section}.png must exist`
    );
  }
  for (const collection of ["labs", "lld", "notes", "learning"]) {
    const entries = fs
      .readdirSync(path.join(webSrcDir, "content", collection))
      .filter((f) => f.endsWith(".md") || f.endsWith(".mdx"));
    for (const file of entries) {
      const slug = file.replace(/\.(md|mdx)$/, "");
      assert.ok(
        fs.existsSync(path.join(publicDir, "og", collection, `${slug}.png`)),
        `OG preview image missing for ${collection}/${slug}.png (run: npm run build:og)`
      );
    }
  }
});
