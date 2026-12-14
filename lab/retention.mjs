import { session, open } from "./browser.mjs";
import { actions } from "../dist/index.js";
import assert from "node:assert/strict";
await session("C", async (page) => {
  await open(page, "C");
  const stats = await page.evaluate(() => {
    window.localMeter.clear();
    const raf = requestAnimationFrame,
      cancel = cancelAnimationFrame;
    let next;
    window.requestAnimationFrame = (f) => {
      next = f;
      return 1;
    };
    window.cancelAnimationFrame = () => {};
    function stress(n) {
      const t = window.localMeter.begin(n);
      for (let i = 1; i <= 20050; i++) next(t + i);
      const r = window.localMeter.finish();
      return {
        length: r.ticks.length,
        overflow: r.overflow,
        last: r.ticks.at(-1),
      };
    }
    try {
      return [stress(), stress(0)];
    } finally {
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = cancel;
    }
  });
  assert(
    stats[0].overflow === 0 &&
      stats[0].length <= 241 &&
      stats[0].last === 20050,
  );
  assert.deepEqual(stats[1], { length: 20000, overflow: 50, last: 20000 });
  await page.evaluate(() => {
    window.prepare("fast");
    window.localMeter.begin();
  });
  for (let i = 0; i < 205; i++) await page.mouse.click(80, 44);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(500);
  const live = await page.evaluate(() => window.localMeter.finish());
  assert.equal(live.overflow, 0);
  assert.equal(live.planned, 5);
  assert(
    live.receipts.every(([, k]) => k < 3) &&
      live.entries.every(([, k]) => k < 3),
  );
  assert.equal(actions(live).lost, 0);
  await page.evaluate(() => {
    window.delay = () => {
      const until = performance.now() + 115;
      while (performance.now() < until) {}
    };
    document.querySelector("#action").addEventListener("click", window.delay);
  });
  for (let i = 0; i < 60; i++) await page.mouse.click(80, 44);
  await page.waitForTimeout(500);
  await page.evaluate(() => window.localMeter.begin(1));
  await page.mouse.click(80, 44);
  await page.waitForTimeout(2100);
  const capture = await page.evaluate(() => window.localMeter.finish());
  console.log(
    JSON.stringify({
      ticks: stats,
      live: live.planned,
      drops: capture.historyDrops,
      slow: actions(capture).slow,
    }),
  );
  assert.equal(actions(capture).slow, 1);
  assert.equal(capture.loss, false);
  const failedDrain = await page.evaluate(() => {
    window.localMeter.begin(1);
    const take = PerformanceObserver.prototype.takeRecords;
    try {
      PerformanceObserver.prototype.takeRecords = () => {
        throw Error("Unavailable");
      };
      return window.localMeter.finish();
    } finally {
      PerformanceObserver.prototype.takeRecords = take;
    }
  });
  assert(failedDrain.loss && actions(failedDrain).lost === 1);
  await page.setViewportSize({ width: 320, height: 568 });
  const render = await page.evaluate(async () => {
    const { attach } = await import("/dist/overlay.js");
    const { start } = await import("/dist/index.js");
    const meter = start(37);
    const status = {
      ...meter.summary(),
      active: true,
      events: true,
      planned: 37,
      unknown: 2,
      upper: (100 * 2) / 37,
      lower: 0,
      count: 120,
      maxGap: 16.7,
    };
    function show(s) {
      const clear = attach({ summary: () => ({ ...status, ...s }) });
      const panel = document
        .querySelector('[aria-label^="Frameledger:"]')
        .shadowRoot.querySelector("section");
      const data = [
        panel.innerText + panel.querySelectorAll(".cell")[3].dataset.tip,
        panel.offsetHeight,
        panel.scrollWidth <= panel.clientWidth,
      ];
      clear();
      return data;
    }
    meter.dispose();
    return [
      show({}),
      show({ loss: true }),
      show({ active: false, invalid: true }),
      show({ planned: 0, events: false }),
    ];
  });
  assert.match(render[0][0], /0–6%/);
  assert.match(render[1][0], /Input loss/);
  assert.match(render[2][0], /Invalid/);
  assert.match(render[3][0], /Motion only/);
  assert(render.every(([, h, fit]) => fit && h === 36));
});
