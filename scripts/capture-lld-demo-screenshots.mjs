#!/usr/bin/env node
/**
 * Captures exact #interactive-demo screenshots for every LLD mini-lab
 * using headless Google Chrome via CDP (zero extra npm dependencies).
 *
 * Usage:
 *   node scripts/capture-lld-demo-screenshots.mjs --url=http://localhost:4321
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const urlArg = process.argv.find((a) => a.startsWith("--url="));
const BASE_URL = (urlArg ? urlArg.slice("--url=".length) : "http://localhost:4321").replace(/\/$/, "");
const OUT_DIR = path.join(os.tmpdir(), "lld-demo-raw");

const SLUGS = [
  "api-rate-limiter",
  "bloom-filter-design",
  "book-my-show-design",
  "cache-lld",
  "logging-framework-lld",
  "parking-spot-lld",
  "search-auto-complete",
  "splitwise-lld",
  "task-management-system",
  "vending-machine-lld",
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
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("Could not locate Chrome binary. Set CHROME_PATH.");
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
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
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

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression: `(() => { return (${expression}); })()`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  close() {
    this.ws?.close();
  }
}

async function prepareDemoState(cdp, slug) {
  if (slug === "vending-machine-lld") {
    await cdp.evaluate(`(() => {
      const btn = document.querySelector('#interactive-demo button[aria-label^="A1 "]')
        || Array.from(document.querySelectorAll('#interactive-demo button')).find((b) => (b.textContent || '').includes('Cold Brew'));
      if (btn) btn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 300));
    await cdp.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').toLowerCase().includes('generate upi qr'));
      if (btn) btn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 400));
  } else if (slug === "splitwise-lld") {
    await cdp.evaluate(`(() => {
      const diya = document.querySelector('#interactive-demo [role="button"][aria-label^="Diya"]');
      if (diya) diya.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    await cdp.evaluate(`(() => {
      const btn = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').toLowerCase().includes('record split'));
      if (btn) btn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 700));
  } else if (slug === "logging-framework-lld") {
    await cdp.evaluate(`(() => {
      const blast = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').toLowerCase().includes('blast'));
      if (blast) blast.click();
    })()`);
    await new Promise((r) => setTimeout(r, 300));
    await cdp.evaluate(`(() => {
      const consume = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').toLowerCase().includes('consume next'));
      if (consume) { consume.click(); }
    })()`);
    await new Promise((r) => setTimeout(r, 250));
    await cdp.evaluate(`(() => {
      const consume = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').toLowerCase().includes('consume next'));
      if (consume) { consume.click(); }
    })()`);
    await new Promise((r) => setTimeout(r, 250));
    await cdp.evaluate(`(() => {
      const json = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').trim() === 'JSON');
      if (json) json.click();
    })()`);
    await new Promise((r) => setTimeout(r, 250));
  } else if (slug === "cache-lld") {
    await cdp.evaluate(`(() => {
      const putBtn = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').trim() === 'user:2');
      if (putBtn) putBtn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 200));
    await cdp.evaluate(`(() => {
      const keyBtn = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').trim() === 'user:1');
      if (keyBtn) keyBtn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 200));
  } else if (slug === "task-management-system") {
    await cdp.evaluate(`(() => {
      const start = Array.from(document.querySelectorAll('#interactive-demo button'))
        .find((b) => (b.textContent || '').toLowerCase().includes('done'));
      if (start) start.click();
    })()`);
    await new Promise((r) => setTimeout(r, 250));
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const chromeBin = findChromeBinary();
  const port = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "sdl-og-"));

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

  let cdp;
  try {
    await waitForHttp(`http://127.0.0.1:${port}/json/version`);
    const listRes = await fetch(`http://127.0.0.1:${port}/json/list`);
    const targets = await listRes.json();
    const page = targets.find((t) => t.type === "page") || targets[0];
    cdp = new CdpClient(page.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440,
      height: 1600,
      deviceScaleFactor: 2,
      mobile: false,
    });
    // Skip the 3s boot loader immediately for fast, deterministic captures
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });

    for (const slug of SLUGS) {
      const targetUrl = `${BASE_URL}/lld/${slug}`;
      process.stdout.write(`Capturing ${slug}... `);
      await cdp.send("Page.navigate", { url: targetUrl });

      // Wait for #interactive-demo section and lazy React component to render
      let ready = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        ready = await cdp.evaluate(`(() => {
          const el = document.querySelector('#interactive-demo section');
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          const hasButtons = el.querySelectorAll('button').length >= 5;
          return rect.height > 260 && hasButtons && !el.textContent.includes('Initializing') && !el.textContent.includes('Loading');
        })()`);
        if (ready) break;
        await new Promise((r) => setTimeout(r, 200));
      }
      if (!ready) {
        console.log("WARN (timeout waiting for demo, capturing anyway)");
      }

      await new Promise((r) => setTimeout(r, 350));
      await prepareDemoState(cdp, slug);
      await cdp.evaluate(`document.querySelector('#interactive-demo')?.scrollIntoView({ behavior: 'instant', block: 'start' })`);
      await new Promise((r) => setTimeout(r, 200));

      const rect = await cdp.evaluate(`(() => {
        const el = document.querySelector('#interactive-demo section') || document.querySelector('#interactive-demo');
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          x: Math.max(0, r.left + window.scrollX),
          y: Math.max(0, r.top + window.scrollY),
          width: r.width,
          height: r.height,
        };
      })()`);

      if (!rect) {
        console.log("SKIP (no #interactive-demo found)");
        continue;
      }

      const shot = await cdp.send("Page.captureScreenshot", {
        format: "png",
        captureBeyondViewport: true,
        clip: {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          scale: 1,
        },
      });

      const outPath = path.join(OUT_DIR, `${slug}.png`);
      fs.writeFileSync(outPath, Buffer.from(shot.data, "base64"));
      console.log(`OK (${Math.round(rect.width)}x${Math.round(rect.height)} -> ${outPath})`);
    }
  } finally {
    cdp?.close();
    proc.kill("SIGTERM");
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
