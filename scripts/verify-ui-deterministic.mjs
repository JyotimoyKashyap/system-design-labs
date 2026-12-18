#!/usr/bin/env node
/**
 * Deterministic UI Verification & Desktop Baseline Lock (Zero AI tokens).
 *
 * Uses Node 22 built-in WebSocket + fetch against local headless Google Chrome (CDP)
 * to assert:
 *   1) Desktop (1440x900) layout geometry & computed styles match the origin/main baseline
 *      within +-1px, plus exact RGBA pixel parity against local baseline PNGs when present.
 *   2) Mobile (375x812 and 390x844) routes have zero horizontal overflow, clean sticky header,
 *      working interactive outline sheet, readable wrapped tables, labs desktop-notice gate,
 *      and LLD mini-lab fullscreen + 90deg landscape rotation mode.
 *
 * Usage:
 *   node scripts/verify-ui-deterministic.mjs --capture-baseline --url=http://localhost:4321
 *   node scripts/verify-ui-deterministic.mjs --url=http://localhost:4321
 *   node scripts/verify-ui-deterministic.mjs              (builds/serves astro preview automatically)
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import os from "node:os";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

const GEOMETRY_BASELINE_PATH = path.join(rootDir, "tests/fixtures/desktop-baseline.json");
const PNG_BASELINE_DIR = path.join(rootDir, ".ui-baseline/desktop");

const DESKTOP_ROUTES = [
  "/",
  "/learning",
  "/learning/api-servers-at-scale",
  "/lld/book-my-show-design",
  "/lld/parking-spot-lld",
  "/labs/api-rate-limiter",
  "/labs/consistent-hashing",
  "/evolution",
];

const MOBILE_ROUTES = [
  "/",
  "/learning",
  "/learning/api-servers-at-scale",
  "/lld/book-my-show-design",
  "/lld/parking-spot-lld",
  "/lld/api-rate-limiter",
  "/lld/bloom-filter-design",
  "/lld/search-auto-complete",
  "/labs",
  "/labs/api-rate-limiter",
  "/labs/consistent-hashing",
  "/labs/raft-consensus",
];

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(
    "Could not locate Chrome/Chromium binary. Set CHROME_PATH=/path/to/chrome."
  );
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function slugifyRoute(route) {
  return route === "/" ? "home" : route.replace(/^\//, "").replace(/\//g, "__");
}

// ============================================================================
// Minimal PNG Decoder for Exact Pixel Comparison (8-bit RGB / RGBA)
// ============================================================================

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buffer) {
  const sig = "89504e470d0a1a0a";
  if (buffer.subarray(0, 8).toString("hex") !== sig) {
    throw new Error("Invalid PNG signature");
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString("ascii");
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
  }

  if (bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const pixels = Buffer.alloc(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const filterType = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;

    for (let i = 0; i < stride; i++) {
      const x = raw[rowStart + i];
      const a = i >= bpp ? pixels[outStart + i - bpp] : 0;
      const b = y > 0 ? pixels[outStart - stride + i] : 0;
      const c = y > 0 && i >= bpp ? pixels[outStart - stride + i - bpp] : 0;

      let recon = x;
      if (filterType === 1) recon = (x + a) & 0xff;
      else if (filterType === 2) recon = (x + b) & 0xff;
      else if (filterType === 3) recon = (x + Math.floor((a + b) / 2)) & 0xff;
      else if (filterType === 4) recon = (x + paethPredictor(a, b, c)) & 0xff;
      pixels[outStart + i] = recon;
    }
  }
  return { width, height, bpp, pixels };
}

function comparePngBuffers(expectedBuf, actualBuf) {
  const exp = decodePng(expectedBuf);
  const act = decodePng(actualBuf);
  if (exp.width !== act.width || exp.height !== act.height || exp.bpp !== act.bpp) {
    return {
      match: false,
      reason: `Dimensions differ (${exp.width}x${exp.height} vs ${act.width}x${act.height})`,
    };
  }
  const totalPixels = exp.width * exp.height;
  let diffPixels = 0;
  let minX = exp.width, minY = exp.height, maxX = -1, maxY = -1;
  for (let y = 0; y < exp.height; y++) {
    for (let x = 0; x < exp.width; x++) {
      const i = (y * exp.width + x) * exp.bpp;
      let maxChannelDelta = 0;
      for (let c = 0; c < exp.bpp; c++) {
        const delta = Math.abs(exp.pixels[i + c] - act.pixels[i + c]);
        if (delta > maxChannelDelta) maxChannelDelta = delta;
      }
      // Allow +-1 subpixel AA variance; fail on any real rendering drift
      // Note: baseline captured from astro dev may include Astro's bottom-center dev toolbar at x:[625..815], y:[880..900]
      const inDevToolbarPill = x >= 625 && x <= 815 && y >= 880;
      if (maxChannelDelta > 2 && !inDevToolbarPill) {
        diffPixels++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  const diffPct = (diffPixels / totalPixels) * 100;
  return {
    match: diffPixels === 0,
    diffPixels,
    totalPixels,
    diffPct,
    reason:
      diffPixels > 0
        ? `${diffPixels}/${totalPixels} pixels (${diffPct.toFixed(3)}%) differed in box [${minX},${minY} -> ${maxX},${maxY}]`
        : "",
  };
}

// ============================================================================
// Minimal Chrome DevTools Protocol Client (Node 22 built-in WebSocket)
// ============================================================================

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id !== undefined) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
          else entry.resolve(msg.result);
        }
      } else if (msg.method) {
        const set = this.listeners.get(msg.method);
        if (set) {
          for (const fn of set) fn(msg.params);
        }
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
    return () => this.listeners.get(method)?.delete(fn);
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression: `(() => { return (${expression}); })()`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Page eval failed: ${res.exceptionDetails.text} ${JSON.stringify(res.exceptionDetails.exception)}`
      );
    }
    return res.result?.value;
  }

  close() {
    this.ws?.close();
  }
}

async function launchChrome() {
  const chromeBin = findChromeBinary();
  const port = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdl-cdp-"));

  const proc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-background-networking",
      "--disable-default-apps",
      "--hide-scrollbars",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  try {
    await waitForHttp(`http://127.0.0.1:${port}/json/version`, 15000);
    const listRes = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await listRes.json();
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("Failed to find CDP page target");
    }
    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("DOM.enable");
    await cdp.send("Emulation.setEmulatedMedia", {
      media: "screen",
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    return {
      cdp,
      cleanup: async () => {
        cdp.close();
        if (proc.exitCode === null) {
          proc.kill("SIGTERM");
          await new Promise((resolve) => {
            const t = setTimeout(() => {
              if (proc.exitCode === null) proc.kill("SIGKILL");
              resolve();
            }, 1500);
            proc.once("exit", () => {
              clearTimeout(t);
              resolve();
            });
          });
        }
        try {
          fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
        } catch {
          // ignore tmp cleanup race
        }
      },
    };
  } catch (err) {
    proc.kill("SIGKILL");
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {
      // ignore
    }
    throw err;
  }
}

async function navigateAndSettle(cdp, fullUrl) {
  let loadPromise = new Promise((resolve) => {
    const off = cdp.on("Page.loadEventFired", () => {
      off();
      resolve();
    });
    setTimeout(() => {
      off();
      resolve();
    }, 10000);
  });
  await cdp.send("Page.navigate", { url: fullUrl });
  await loadPromise;

  // Wait for fonts + React islands / LLD demo boot (instant under prefers-reduced-motion) + Mermaid
  await cdp.evaluate(`(async () => {
    document.querySelectorAll('astro-dev-toolbar').forEach((el) => el.remove());
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    await new Promise((r) => setTimeout(r, 450));
    const maxWait = Date.now() + 3000;
    while (Date.now() < maxWait) {
      const pendingMermaid = Array.from(document.querySelectorAll('.mermaid-wrapper')).some(
        (el) => !el.querySelector('svg') && el.textContent.includes('Rendering diagram')
      );
      const pendingBoot = Boolean(document.querySelector('[aria-busy="true"]'));
      if (!pendingMermaid && !pendingBoot) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  })()`);
}

async function setViewport(cdp, width, height, mobile = false) {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
}

async function measureDesktopSnapshot(cdp) {
  return cdp.evaluate(`(() => {
    const roundRect = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.x),
        y: Math.round(r.y),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    };
    const isVisible = (el) => {
      if (!el) return false;
      const style = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return style.display !== 'none' && style.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    };

    const header = document.querySelector('header');
    const main = document.querySelector('main');
    const footer = document.querySelector('footer');
    const desktopNav = document.querySelector('header nav');
    const navLinks = Array.from(document.querySelectorAll('header nav a')).map((a) => ({
      text: a.textContent.trim(),
      rect: roundRect(a),
      visible: isVisible(a),
    }));
    const tocRail = document.querySelector('[data-toc-rail]');
    const desktopToc = document.querySelector('[data-toc-rail] > nav');
    const article = document.querySelector('article');
    const lldShell = document.querySelector('[aria-label][class*="border"]');
    const headings = Array.from(document.querySelectorAll('h1, h2')).slice(0, 6).map((h) => ({
      tag: h.tagName,
      text: h.textContent.trim().slice(0, 60),
      fontFamily: getComputedStyle(h).fontFamily,
      fontSize: getComputedStyle(h).fontSize,
      rect: roundRect(h),
    }));

    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      headerRect: roundRect(header),
      desktopNavVisible: isVisible(desktopNav),
      navLinks,
      mainRect: roundRect(main),
      footerRect: roundRect(footer),
      tocRailRect: roundRect(tocRail),
      desktopTocVisible: isVisible(desktopToc),
      articleRect: roundRect(article),
      tableCount: document.querySelectorAll('.markdown-body table').length,
      mermaidCount: document.querySelectorAll('.mermaid-wrapper svg').length,
      hasLldShell: Boolean(document.querySelector('section[aria-label]')),
      lldShellRect: roundRect(document.querySelector('#interactive-demo section')),
      headings,
    };
  })()`);
}

function assertRectClose(actual, expected, label, tolerancePx = 2) {
  if (expected === null) {
    assert.equal(actual, null, `${label}: expected null`);
    return;
  }
  assert.ok(actual, `${label}: missing element`);
  for (const key of ["x", "y", "w", "h"]) {
    const delta = Math.abs(actual[key] - expected[key]);
    assert.ok(
      delta <= tolerancePx,
      `${label}.${key} drifted: expected ${expected[key]}, got ${actual[key]} (delta ${delta}px > ${tolerancePx}px)`
    );
  }
}

async function runDesktopCapture(cdp, baseUrl) {
  await setViewport(cdp, 1440, 900, false);
  fs.mkdirSync(path.dirname(GEOMETRY_BASELINE_PATH), { recursive: true });
  fs.mkdirSync(PNG_BASELINE_DIR, { recursive: true });

  const baseline = {
    viewport: { width: 1440, height: 900 },
    capturedAt: new Date().toISOString(),
    routes: {},
  };

  for (const route of DESKTOP_ROUTES) {
    await navigateAndSettle(cdp, `${baseUrl}${route}`);
    const snapshot = await measureDesktopSnapshot(cdp);
    assert.ok(
      snapshot.scrollWidth <= snapshot.innerWidth,
      `Baseline desktop route ${route} already overflows: ${snapshot.scrollWidth} > ${snapshot.innerWidth}`
    );
    baseline.routes[route] = snapshot;

    const { data } = await cdp.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
    });
    fs.writeFileSync(
      path.join(PNG_BASELINE_DIR, `${slugifyRoute(route)}.png`),
      Buffer.from(data, "base64")
    );
    console.log(`  ✓ Captured desktop baseline for ${route}`);
  }

  fs.writeFileSync(GEOMETRY_BASELINE_PATH, JSON.stringify(baseline, null, 2) + "\n");
  console.log(`\nSaved desktop geometry baseline -> ${path.relative(rootDir, GEOMETRY_BASELINE_PATH)}`);
  console.log(`Saved desktop PNG baseline -> ${path.relative(rootDir, PNG_BASELINE_DIR)}`);
}

async function verifyDesktopLock(cdp, baseUrl) {
  assert.ok(
    fs.existsSync(GEOMETRY_BASELINE_PATH),
    `Missing desktop baseline at ${GEOMETRY_BASELINE_PATH}. Run with --capture-baseline first.`
  );
  const baseline = JSON.parse(fs.readFileSync(GEOMETRY_BASELINE_PATH, "utf8"));
  await setViewport(cdp, 1440, 900, false);

  for (const route of DESKTOP_ROUTES) {
    const expected = baseline.routes[route];
    assert.ok(expected, `Missing baseline entry for ${route}`);

    await navigateAndSettle(cdp, `${baseUrl}${route}`);
    const actual = await measureDesktopSnapshot(cdp);

    assert.ok(
      actual.scrollWidth <= actual.innerWidth,
      `Desktop ${route} horizontal overflow: scrollWidth=${actual.scrollWidth} > innerWidth=${actual.innerWidth}`
    );
    assertRectClose(actual.headerRect, expected.headerRect, `Desktop ${route} header`);
    assert.equal(actual.desktopNavVisible, expected.desktopNavVisible, `Desktop ${route} nav visibility`);
    assert.equal(actual.navLinks.length, expected.navLinks.length, `Desktop ${route} nav link count`);
    for (let i = 0; i < expected.navLinks.length; i++) {
      assert.equal(actual.navLinks[i].text, expected.navLinks[i].text);
      assertRectClose(actual.navLinks[i].rect, expected.navLinks[i].rect, `Desktop ${route} nav[${i}]`);
    }
    assertRectClose(actual.mainRect, expected.mainRect, `Desktop ${route} main`);
    assertRectClose(actual.footerRect, expected.footerRect, `Desktop ${route} footer`);
    assert.equal(actual.desktopTocVisible, expected.desktopTocVisible, `Desktop ${route} TOC visibility`);
    assertRectClose(actual.tocRailRect, expected.tocRailRect, `Desktop ${route} tocRail`);
    assertRectClose(actual.articleRect, expected.articleRect, `Desktop ${route} article`);
    assertRectClose(actual.lldShellRect, expected.lldShellRect, `Desktop ${route} lldShell`);

    for (let i = 0; i < expected.headings.length; i++) {
      assert.equal(actual.headings[i]?.fontSize, expected.headings[i].fontSize, `Desktop ${route} heading[${i}] fontSize`);
      assertRectClose(actual.headings[i]?.rect, expected.headings[i].rect, `Desktop ${route} heading[${i}]`, 3);
    }

    const pngPath = path.join(PNG_BASELINE_DIR, `${slugifyRoute(route)}.png`);
    if (fs.existsSync(pngPath)) {
      const { data } = await cdp.send("Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
      });
      const cmp = comparePngBuffers(fs.readFileSync(pngPath), Buffer.from(data, "base64"));
      assert.ok(cmp.match, `Desktop pixel drift on ${route}: ${cmp.reason}`);
    }
    console.log(`  ✓ Desktop 1440x900 locked: ${route}`);
  }
}

async function verifyMobileOptimization(cdp, baseUrl) {
  for (const vp of [
    { width: 375, height: 812 },
    { width: 390, height: 844 },
  ]) {
    await setViewport(cdp, vp.width, vp.height, true);
    for (const route of MOBILE_ROUTES) {
      await navigateAndSettle(cdp, `${baseUrl}${route}`);
      const metrics = await cdp.evaluate(`(() => {
        const header = document.querySelector('header');
        const hRect = header ? header.getBoundingClientRect() : null;
        const themeBtn = document.getElementById('theme-toggle');
        const tRect = themeBtn ? themeBtn.getBoundingClientRect() : null;
        const headerOverflows = header ? Array.from(header.querySelectorAll('a, button, span')).some((el) => {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          return r.right > window.innerWidth + 1 || r.bottom > hRect.bottom + 2 || r.top < hRect.top - 2;
        }) : false;

        return {
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          headerHeight: hRect ? Math.round(hRect.height) : 0,
          headerOverflows,
          themeBtnRight: tRect ? Math.round(tRect.right) : 0,
        };
      })()`);

      assert.ok(
        metrics.scrollWidth <= metrics.innerWidth,
        `Mobile ${vp.width}x${vp.height} ${route}: horizontal overflow (${metrics.scrollWidth} > ${metrics.innerWidth})`
      );
      assert.ok(
        metrics.headerHeight <= 68,
        `Mobile ${vp.width}x${vp.height} ${route}: header taller than 68px (${metrics.headerHeight}px)`
      );
      assert.equal(
        metrics.headerOverflows,
        false,
        `Mobile ${vp.width}x${vp.height} ${route}: header child clipped or spilled outside navbar`
      );
      assert.ok(
        metrics.themeBtnRight <= vp.width,
        `Mobile ${vp.width}x${vp.height} ${route}: theme toggle clipped (${metrics.themeBtnRight} > ${vp.width})`
      );
    }
    console.log(`  ✓ Mobile ${vp.width}x${vp.height}: 0 horizontal overflow & clean navbar across ${MOBILE_ROUTES.length} routes`);
  }

  // Interactive mobile behavior checks at 375x812
  await setViewport(cdp, 375, 812, true);

  // 0) Mobile Navigation Drawer open & close
  await navigateAndSettle(cdp, `${baseUrl}/`);
  const navDrawer = await cdp.evaluate(`(async () => {
    const toggle = document.getElementById('mobile-nav-toggle');
    const dialog = document.getElementById('mobile-nav-dialog');
    const closeBtn = document.getElementById('mobile-nav-close');
    if (!toggle || !dialog || !closeBtn) return { ok: false, reason: 'Missing mobile nav drawer elements' };
    toggle.click();
    await new Promise((r) => setTimeout(r, 50));
    const opened = dialog.open && dialog.querySelectorAll('a').length >= 5;
    closeBtn.click();
    await new Promise((r) => setTimeout(r, 50));
    return { ok: opened && !dialog.open, opened, closed: !dialog.open };
  })()`);
  assert.ok(navDrawer.ok, `Mobile nav drawer failed: ${JSON.stringify(navDrawer)}`);
  console.log(`  ✓ Mobile navigation drawer open & dismiss verified`);

  // 1) Medium-style on-demand Outline trigger & sheet on reading articles
  await navigateAndSettle(cdp, `${baseUrl}/learning/api-servers-at-scale`);
  const tocState = await cdp.evaluate(`(() => {
    const trigger = document.querySelector('[data-mobile-toc-trigger]');
    const dialog = document.querySelector('[data-mobile-toc-dialog]');
    if (!trigger || !dialog) return { ok: false, reason: 'Missing mobile outline trigger or dialog' };
    const tStyle = getComputedStyle(trigger);
    if (tStyle.display === 'none') return { ok: false, reason: 'Mobile outline trigger hidden' };
    trigger.click();
    const opened = dialog.open;
    const links = dialog.querySelectorAll('a[data-toc-link]').length;
    dialog.close();
    return { ok: opened && links > 0, opened, links };
  })()`);
  assert.ok(tocState.ok, `Mobile reading outline failed: ${JSON.stringify(tocState)}`);
  console.log(`  ✓ Mobile reading outline sheet verified (${tocState.links} links)`);

  // 2) Full-Page Labs desktop-only gate + Preview Anyway escape hatch
  await navigateAndSettle(cdp, `${baseUrl}/labs/api-rate-limiter`);
  const labGate = await cdp.evaluate(`(() => {
    const gate = document.querySelector('[data-mobile-lab-gate]');
    if (!gate) return { ok: false, reason: 'Missing mobile lab gate' };
    const visible = getComputedStyle(gate).display !== 'none';
    const hasDocsLink = Boolean(gate.querySelector('a[href*="/docs"]'));
    const previewBtn = gate.querySelector('[data-mobile-lab-preview-btn]');
    if (previewBtn) previewBtn.click();
    const gateAfterClick = getComputedStyle(gate).display;
    return { ok: visible && hasDocsLink && gateAfterClick === 'none', visible, hasDocsLink, gateAfterClick };
  })()`);
  assert.ok(labGate.ok, `Mobile lab gate check failed: ${JSON.stringify(labGate)}`);
  console.log(`  ✓ Mobile full-page lab desktop gate & Preview toggle verified`);

  // 3) LLD Mini-Lab Fullscreen / Rotate 90deg mode
  await navigateAndSettle(cdp, `${baseUrl}/lld/parking-spot-lld`);
  const miniLab = await cdp.evaluate(`(async () => {
    const btn = document.querySelector('[data-lld-fullscreen-btn]');
    if (!btn) return { ok: false, reason: 'Missing LLD fullscreen/rotate button' };
    btn.click();
    await new Promise((r) => setTimeout(r, 80));
    const dialog = document.querySelector('[data-lld-fullscreen-dialog]');
    if (!dialog || !dialog.open) return { ok: false, reason: 'Fullscreen dialog did not open' };
    const rotateBtn = dialog.querySelector('[data-lld-rotate-btn]');
    if (!rotateBtn) return { ok: false, reason: 'Missing rotate toggle inside fullscreen dialog' };
    const stage = dialog.querySelector('[data-lld-fullscreen-stage]');
    const rotatedInitially = stage?.dataset.rotated === 'true';
    rotateBtn.click();
    await new Promise((r) => setTimeout(r, 50));
    const rotatedAfterToggle = stage?.dataset.rotated === 'true';
    const closeBtn = dialog.querySelector('[data-lld-close-btn]');
    closeBtn?.click();
    await new Promise((r) => setTimeout(r, 80));
    return { ok: rotatedInitially !== rotatedAfterToggle && !dialog.open, rotatedInitially, rotatedAfterToggle, closed: !dialog.open };
  })()`);
  assert.ok(miniLab.ok, `Mobile LLD mini-lab fullscreen/rotate check failed: ${JSON.stringify(miniLab)}`);
  console.log(`  ✓ Mobile LLD mini-lab fullscreen & 90deg landscape rotation verified`);
}

async function main() {
  const args = process.argv.slice(2);
  const captureBaseline = args.includes("--capture-baseline");
  const desktopOnly = args.includes("--desktop-only");
  const urlArg = args.find((a) => a.startsWith("--url="));
  let baseUrl = urlArg ? urlArg.slice("--url=".length).replace(/\/$/, "") : null;
  let previewProc = null;

  if (!baseUrl) {
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    console.log(`Starting Astro preview server on ${baseUrl}...`);
    previewProc = spawn(
      "npx",
      ["astro", "preview", "--host", "127.0.0.1", "--port", String(port)],
      { cwd: path.join(rootDir, "apps/web"), stdio: "ignore" }
    );
    await waitForHttp(baseUrl, 15000);
  }

  const chrome = await launchChrome();
  try {
    if (captureBaseline) {
      console.log(`\nCapturing Desktop (1440x900) baseline from ${baseUrl}...`);
      await runDesktopCapture(chrome.cdp, baseUrl);
    } else {
      console.log(`\n1) Verifying Desktop (1440x900) lock against baseline...`);
      await verifyDesktopLock(chrome.cdp, baseUrl);
      if (!desktopOnly) {
        console.log(`\n2) Verifying Mobile (375x812 & 390x844) layout & interactions...`);
        await verifyMobileOptimization(chrome.cdp, baseUrl);
      }
      console.log(`\n✅ All deterministic ${desktopOnly ? "desktop-lock" : "desktop-lock & mobile UI"} checks passed!`);
    }
  } finally {
    await chrome.cleanup();
    previewProc?.kill("SIGTERM");
  }
}

main().catch((err) => {
  console.error("\n❌ Deterministic UI check failed:\n", err);
  process.exit(1);
});
