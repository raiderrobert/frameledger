import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { session, open } from "./browser.mjs";
const temp = mkdtempSync(join(tmpdir(), "absence-"));
function build(baseline) {
  const GRAPH = join(temp, String(baseline));
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build"], {
    env: { ...process.env, BASELINE: baseline ? "1" : "", GRAPH },
    stdio: ["ignore", "ignore", "pipe"],
  });
  const files = {};
  const graph = readFileSync(GRAPH, "utf8").trim().split("\n").sort();
  assert(
    graph.some((x) => x.includes("entries/pages")) &&
      graph.some((x) => x.includes("nodes/")),
  );
  const sentinel =
    /__flMeter|frameledger-local|node_modules\/frameledger|localMeter|Frameledger:|frameledger\.json|\/lab\/mount\.js|\.\/dist\/(index|overlay|core)\.js|data-frameledger|Reset measurements|Show Frameledger|≥104 ms:/;
  assert(!sentinel.test(graph.join("\n")));
  for (const root of ["build", ".svelte-kit/output"]) {
    for (const f of readdirSync(root, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (!f.isFile()) continue;
      const path = join(f.parentPath, f.name),
        bytes = readFileSync(path);
      assert(!sentinel.test(bytes.toString()), path);
      files[path] = createHash("sha256").update(bytes).digest("hex");
    }
  }
  return { graph, files };
}
async function runtime() {
  let result;
  await session("D", async (page) => {
    const requests = [];
    page.on("request", (r) => requests.push(new URL(r.url()).pathname));
    await page.addInitScript(() => {
      const signals = (window.signals = {
        listeners: [],
        observers: [],
        raf: 0,
      });
      const on = EventTarget.prototype.addEventListener,
        raf = requestAnimationFrame,
        watch = PerformanceObserver.prototype.observe;
      EventTarget.prototype.addEventListener = function (k, ...rest) {
        signals.listeners.push(k);
        return on.call(this, k, ...rest);
      };
      window.requestAnimationFrame = (f) => {
        signals.raf++;
        return raf(f);
      };
      PerformanceObserver.prototype.observe = function (o) {
        signals.observers.push(o.type);
        return watch.call(this, o);
      };
    });
    await open(page, "D");
    await page.evaluate(() => window.prepare("spa"));
    for (let i = 1; i <= 2; i++) {
      await page.mouse.click(80, 44);
      await page.waitForFunction((i) => window.fixture.next.length === i, i, {
        polling: 25,
      });
    }
    await page.waitForTimeout(600);
    result = await page.evaluate(() => ({
      signals: window.signals,
      keys: Object.getOwnPropertyNames(window).sort(),
      dom: document.body.innerHTML,
      host: !!document.querySelector('[aria-label^="Frameledger:"]'),
      meter: "localMeter" in window,
    }));
    assert(!result.meter && !result.host);
    result.requests = requests.sort();
  });
  return result;
}
try {
  const a = build(true),
    off = await runtime(),
    b = build(false),
    on = await runtime();
  assert.deepEqual(b.files, a.files);
  assert.deepEqual(b.graph, a.graph);
  assert.deepEqual(on, off);
  console.log(
    JSON.stringify({
      identicalFiles: Object.keys(b.files).length,
      modules: b.graph.length,
      requests: on.requests.length,
      observers: on.signals.observers,
      raf: on.signals.raf,
      listeners: on.signals.listeners.length,
    }),
  );
} finally {
  rmSync(temp, { recursive: true, force: true });
}
