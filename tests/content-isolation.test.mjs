import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const webSrcDir = path.resolve(rootDir, "apps/web/src");

test("Content Isolation: Notes pages strictly link only to notes hierarchy", () => {
  const notesSlugPage = path.join(webSrcDir, "pages/notes/[slug].astro");
  assert.ok(fs.existsSync(notesSlugPage), "notes/[slug].astro must exist");

  const content = fs.readFileSync(notesSlugPage, "utf8");
  assert.match(content, /backLink="\/notes"/i, "Notes page backLink must point to /notes");
  assert.match(content, /backLabel="Back to All Notes"/i, "Notes page backLabel must be 'Back to All Notes'");
  assert.ok(!content.includes("/labs/"), "Notes page must not inject forced lab links");
  assert.ok(!content.includes("/lld/"), "Notes page must not inject forced LLD links");
});

test("Content Isolation: LLD pages strictly link only to LLD hierarchy and omit Full Lab buttons", () => {
  const lldSlugPage = path.join(webSrcDir, "pages/lld/[slug].astro");
  assert.ok(fs.existsSync(lldSlugPage), "lld/[slug].astro must exist");

  const content = fs.readFileSync(lldSlugPage, "utf8");
  assert.match(content, /backLink="\/lld"/i, "LLD page backLink must point to /lld");
  assert.match(content, /backLabel="Back to All LLD"/i, "LLD page backLabel must be 'Back to All LLD'");
  assert.ok(!content.includes("/labs/"), "LLD page must not inject forced lab links");
  assert.ok(!content.includes("/notes/"), "LLD page must not inject forced note links");
  assert.ok(!content.includes("launchAppLink"), "LLD page must not include launchAppLink / Full Lab link");
});

test("Content Isolation: Learning pages strictly link only to learning hierarchy", () => {
  const learningSlugPage = path.join(webSrcDir, "pages/learning/[slug].astro");
  assert.ok(fs.existsSync(learningSlugPage), "learning/[slug].astro must exist");

  const content = fs.readFileSync(learningSlugPage, "utf8");
  assert.match(content, /backLink="\/learning"/i, "Learning page backLink must point to /learning");
  assert.match(content, /backLabel="Back to All Learning"/i, "Learning page backLabel must be 'Back to All Learning'");
  assert.ok(!content.includes("/labs/"), "Learning page must not inject forced lab links");
  assert.ok(!content.includes("/notes/"), "Learning page must not inject forced note links");
  assert.ok(!content.includes("/lld/"), "Learning page must not inject forced LLD links");
});

test("Content Isolation: EditorialLayout and SpecLayout do not inject hardcoded cross-content cards", () => {
  for (const layoutName of ["EditorialLayout.astro", "SpecLayout.astro"]) {
    const layoutPath = path.join(webSrcDir, "layouts", layoutName);
    assert.ok(fs.existsSync(layoutPath), `${layoutName} must exist`);
    const content = fs.readFileSync(layoutPath, "utf8");

    assert.ok(!content.includes("Related Visualizer"), `${layoutName} must not inject forced visualizer cards`);
    assert.ok(!content.includes("Related Low-Level Design"), `${layoutName} must not inject forced LLD cards`);
    assert.ok(!content.includes("Accompanying Note"), `${layoutName} must not inject forced note cards`);
  }
});
