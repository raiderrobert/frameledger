import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const server = createServer((req, res) => {
  if (["/index.js", "/core.js"].includes(req.url)) {
    res.setHeader("Content-Type", "text/javascript");
    return res.end(readFileSync("dist" + req.url));
  }
  res.setHeader("Content-Type", "text/html");
  res.end(
    req.url === "/"
      ? `<!doctype html><title>Timing check</title><script type="module">
import {start} from '/index.js'
window.startForCheck=()=>start(0);window.fixed=start(0);window.live=start()
window.initial=live.origin
window.signals=[]
for(const kind of ['freeze','resume','visibilitychange','pagehide','pageshow','blur','focus'])window.addEventListener(kind,e=>{if(e.isTrusted)signals.push([kind,document.hidden,e.persisted===true])},true)
</script>`
      : "<!doctype html><title>Return check</title>",
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { once } from "node:events";
const profile = mkdtempSync(join(tmpdir(), "lifecycle-"));
const child = spawn(
  chromium.executablePath(),
  [
    "--user-data-dir=" + profile,
    "--remote-debugging-port=0",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-extensions",
    ...(process.env.HEADED ? [] : ["--headless"]),
    "about:blank",
  ],
  { stdio: ["ignore", "ignore", "pipe"] },
);
const exited = once(child, "exit");
let browser;
try {
  const endpoint = await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("Chromium startup timeout")),
      10000,
    );
    child.stderr.on("data", (data) => {
      const match = data
        .toString()
        .match(
          /DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+)/,
        );
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
  });
  browser = await chromium.connectOverCDP(endpoint, { noDefaults: true });
  const session = await browser.newBrowserCDPSession();
  const { gpu } = await session.send("SystemInfo.getInfo");
  console.log(
    JSON.stringify({
      headed: !!process.env.HEADED,
      version: browser.version(),
      compositing: gpu.featureStatus.gpu_compositing,
      raster: gpu.featureStatus.rasterization,
      software: /swiftshader|llvmpipe/i.test(
        gpu.auxAttributes.glRenderer ?? "",
      ),
      metal: /metal/i.test(gpu.auxAttributes.glRenderer ?? ""),
    }),
  );
  const [context] = browser.contexts();
  const [page] = context.pages();
  const url = "http://127.0.0.1:" + server.address().port;
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.bringToFront();
  console.log(
    await page.evaluate(() => ({
      focused: document.hasFocus(),
      hidden: document.hidden,
      active: window.live?.summary().active,
    })),
  );
  await page.waitForTimeout(400);
  const count = await page.evaluate(() => live.summary().count);
  console.log(JSON.stringify({ count }));
  const other = await page.context().newPage();
  await other.bringToFront();
  await other.waitForTimeout(500);
  await page.bringToFront();
  await page.waitForTimeout(300);
  const status = await page.evaluate(() => ({
    events: signals,
    active: live.summary().active,
    restarted: live.origin > initial,
    invalid: fixed.summary().invalid,
  }));
  console.log(JSON.stringify(status));
  await other.close();
  await page.evaluate(() => {
    window.beforeCache = live.origin;
    window.cacheFixed = startForCheck();
  });
  await page.goto(url + "/away");
  await page.goBack({ waitUntil: "commit", timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  const back = await page.evaluate(() => ({
    events: signals,
    restored: signals.some(([k, , persisted]) => k === "pageshow" && persisted),
    restarted: live.origin > window.beforeCache,
    active: live.summary().active,
    invalid: window.cacheFixed?.summary().invalid,
  }));
  console.log(JSON.stringify(back));
  assert(count > 0, "No foreground callbacks; check display visibility");
  assert(
    status.events.some(([k, h]) => k === "visibilitychange" && h) &&
      status.events.some(([k]) => k === "blur") &&
      status.active &&
      status.invalid &&
      status.restarted,
  );
  assert(back.restored && back.restarted && back.active && back.invalid);
} finally {
  await browser?.close();
  child.kill();
  await exited;
  rmSync(profile, { recursive: true, force: true });
  server.close();
}
