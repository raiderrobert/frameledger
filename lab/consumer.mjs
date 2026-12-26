import { session, open } from "./browser.mjs";
import assert from "node:assert/strict";
await session("A", async (page, _, server) => {
  const enabled = process.env.VITE_LOCAL_METER === "1";
  const panel = page.locator('[aria-label^="Frameledger:"]');
  const requests = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { value: "Linux" });
    const observers = new Set();
    const { observe, disconnect } = PerformanceObserver.prototype;
    PerformanceObserver.prototype.observe = function (options) {
      observe.call(this, options);
      if (["longtask", "event", "long-animation-frame"].includes(options.type))
        observers.add(this);
    };
    PerformanceObserver.prototype.disconnect = function () {
      observers.delete(this);
      disconnect.call(this);
    };
    window.countObservers = () => observers.size;
  });
  await open(page, "A");
  page.setDefaultTimeout(6000);
  if (enabled) await panel.waitFor();
  await page.waitForTimeout(650);
  assert.equal(await panel.count(), Number(enabled));
  if (!enabled) {
    assert(!requests.some((p) => p.includes("frameledger")));
    assert.equal(await page.evaluate(() => window.countObservers()), 0);
  } else {
    const mode = (name) => panel.locator(`section.${name}`).waitFor();
    await mode("open");
    assert.equal(await panel.locator("kbd").innerText(), "Ctrl .");
    assert.match(await panel.locator(".cell b").first().innerText(), /ms/);
    await page.evaluate(() => window.prepare("spa"));
    await page.click("#action");
    await panel.locator(".cell b").last().filter({ hasText: "1/1" }).waitFor();
    const before = await page.evaluate(() => {
      window.oldHost = document.querySelector("[data-frameledger]");
      return window.countObservers();
    });
    assert.equal(before, 3);
    assert.deepEqual(await panel.locator(".cell span").allTextContents(), [
      "Frame",
      "Peak",
      "Nav",
    ]);
    const content = panel.getByText("From the options file");
    await content.waitFor();
    const layout = await server.moduleGraph.getModuleByUrl(
      "/lab/routes/+layout.svelte",
    );
    assert(layout);
    await server.reloadModule(layout);
    await page.waitForFunction(
      () => window.oldHost && !window.oldHost.isConnected,
      undefined,
      { timeout: 6000 },
    );
    await mode("open");
    assert.equal(await panel.count(), 1);
    assert.equal(await content.count(), 1);
    assert.equal(await page.evaluate(() => window.optionCleanups), 1);
    assert.equal(await page.evaluate(() => window.countObservers()), before);
    await page.keyboard.press("Control+.");
    await mode("off");
    assert.equal(await page.evaluate(() => window.countObservers()), 0);
    await page.keyboard.press("Control+.");
    await mode("open");
    assert.equal(await page.evaluate(() => window.countObservers()), before);
  }
  console.log(
    JSON.stringify({ installed: true, enabled, panels: await panel.count() }),
  );
});
