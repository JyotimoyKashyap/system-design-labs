import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const webSrcDir = path.resolve(rootDir, "apps/web/src");

test("Desktop Lock: Navbar preserves desktop inline nav and BrandMark subtitle on sm+", () => {
  const navbar = fs.readFileSync(path.join(webSrcDir, "components/Navbar.astro"), "utf8");
  const brand = fs.readFileSync(path.join(webSrcDir, "components/BrandMark.astro"), "utf8");

  assert.match(navbar, /<nav class="hidden md:flex items-center gap-4">/, "Desktop nav must remain hidden md:flex");
  assert.match(navbar, /id="mobile-nav-toggle"[\s\S]*md:hidden/, "Mobile nav toggle must remain strictly md:hidden");
  assert.match(navbar, /id="mobile-nav-dialog"[\s\S]*md:hidden/, "Mobile nav dialog must remain strictly md:hidden");
  assert.match(brand, /sm:block/, "BrandMark subtitle must remain visible on sm+ viewports");
});

test("Desktop Lock: EditorialLayout & SpecLayout preserve sticky lg TOC rail and keep MobileOutlineSheet lg:hidden", () => {
  const editorial = fs.readFileSync(path.join(webSrcDir, "layouts/EditorialLayout.astro"), "utf8");
  const spec = fs.readFileSync(path.join(webSrcDir, "layouts/SpecLayout.astro"), "utf8");
  const sheet = fs.readFileSync(path.join(webSrcDir, "components/MobileOutlineSheet.astro"), "utf8");

  for (const [name, content] of [
    ["EditorialLayout", editorial],
    ["SpecLayout", spec],
  ]) {
    assert.match(
      content,
      /lg:col-span-3 lg:order-2 lg:sticky lg:top-24/,
      `${name} must keep desktop sticky right TOC rail`
    );
    assert.match(
      content,
      /lg:col-span-9 lg:order-1/,
      `${name} must keep desktop 9-col article body`
    );
    assert.match(content, /<MobileOutlineSheet/, `${name} must mount MobileOutlineSheet`);
  }

  assert.match(sheet, /data-mobile-toc-trigger[\s\S]*lg:hidden/, "Mobile outline trigger must stay lg:hidden");
  assert.match(sheet, /data-mobile-toc-dialog[\s\S]*lg:hidden/, "Mobile outline dialog must stay lg:hidden");
});

test("Desktop Lock: Full-page Labs keep desktop simulation un-gated and gate strictly md:hidden", () => {
  const labPage = fs.readFileSync(path.join(webSrcDir, "pages/labs/[slug].astro"), "utf8");

  assert.match(labPage, /md:h-\[calc\(100vh-65px\)\]/, "Desktop lab height must remain calc(100vh-65px) on md+");
  assert.match(labPage, /data-mobile-lab-gate[\s\S]*md:hidden/, "Mobile lab gate must be strictly md:hidden");
  assert.match(labPage, /data-lab-canvas[\s\S]*hidden md:block/, "Desktop lab canvas must render directly on md+");
});

test("Desktop Lock: LldDemoShell scopes Fullscreen/Rotate trigger to mobile and preserves desktop surface", () => {
  const shell = fs.readFileSync(path.join(webSrcDir, "components/LldDemoShell.tsx"), "utf8");

  assert.match(shell, /data-lld-fullscreen-btn[\s\S]*md:hidden/, "LLD fullscreen trigger must stay md:hidden");
  assert.match(shell, /p-3 sm:p-6/, "Desktop demo surface padding must remain sm:p-6");
  assert.match(shell, /sm:truncate/, "Desktop status strip truncation must remain sm:truncate");
});

test("Desktop Lock: Mobile typography & diagram overrides in global.css are scoped to max-width: 767px", () => {
  const css = fs.readFileSync(path.join(webSrcDir, "styles/global.css"), "utf8");

  assert.match(css, /@media\s*\(max-width:\s*767px\)\s*\{[\s\S]*\.markdown-body/, "Mobile reading overrides must stay inside @media (max-width: 767px)");
  assert.match(css, /\.markdown-body\s+\.table-wrapper\s*>\s*table\s*\{\s*margin:\s*0;\s*\}/, "Wrapped tables must zero inner margin to preserve desktop vertical rhythm");
});

test("Desktop Lock: BookMyShow & ParkingSpot inline mobile fixes preserve sm+ desktop layouts", () => {
  const bms = fs.readFileSync(path.join(webSrcDir, "lld-demos/book-my-show-design/BookMyShowDemo.tsx"), "utf8");
  const parking = fs.readFileSync(path.join(webSrcDir, "lld-demos/parking-spot-lld/ParkingSpotDemo.tsx"), "utf8");

  assert.match(bms, /sm:flex-row sm:items-center/, "BookMyShow seat rows must remain horizontal on sm+");
  assert.match(bms, /sm:w-20 shrink-0 sm:text-right/, "BookMyShow row label column must remain w-20 right-aligned on sm+");
  assert.match(parking, /truncate max-sm:whitespace-normal/, "ParkingSpot lifecycle cards must keep desktop truncate while wrapping on < sm");
});

test("Desktop Lock: Deterministic desktop baseline fixture exists and covers core routes", () => {
  const baselinePath = path.join(rootDir, "tests/fixtures/desktop-baseline.json");
  assert.ok(fs.existsSync(baselinePath), "tests/fixtures/desktop-baseline.json must exist");
  const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
  assert.equal(baseline.viewport.width, 1440);
  assert.equal(baseline.viewport.height, 900);
  for (const route of [
    "/",
    "/learning",
    "/learning/api-servers-at-scale",
    "/lld/book-my-show-design",
    "/lld/parking-spot-lld",
    "/labs/api-rate-limiter",
    "/labs/consistent-hashing",
    "/evolution",
  ]) {
    assert.ok(baseline.routes[route], `Baseline must cover ${route}`);
  }
});
