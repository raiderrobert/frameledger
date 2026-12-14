import assert from "node:assert/strict";
import { session, open } from "./browser.mjs";

await session("C", async (page) => {
  page.setDefaultTimeout(5000);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { value: "MacIntel" }),
  );
  await open(page, "C");
  const host = page.locator('[aria-label^="Frameledger:"]');
  const cells = host.locator(".cell");
  const tip = host.getByRole("tooltip");
  const key = "Meta+.";
  assert.deepEqual(await cells.locator("span").allTextContents(), [
    "Frame",
    "Peak",
    "Jank",
    "Click",
    "Wait",
    "Tasks",
    "Nav",
  ]);
  const metric = (i, text) =>
    cells.nth(i).locator("b").filter({ hasText: text }).waitFor();
  const mode = (name) => host.locator(`section.${name}`).waitFor();
  await metric(0, /ms/);
  assert.equal((await host.boundingBox()).width, 1280);
  assert(
    await cells
      .first()
      .locator("canvas")
      .evaluate((c) =>
        c
          .getContext("2d")
          .getImageData(0, 0, c.width, c.height)
          .data.some(Boolean),
      ),
  );
  await host.locator("#toggle").hover();
  assert.match(await tip.innerText(), /stays off until/i);
  await cells.nth(2).hover();
  assert.match(await tip.innerText(), /50 ms/);
  await page.keyboard.press("Escape");
  assert(await tip.isHidden());
  await cells.nth(3).focus();
  assert.match(await tip.innerText(), /0 measured, 0 unknown/);
  await page.evaluate(() => {
    const editor = document.body.appendChild(document.createElement("div"));
    editor.contentEditable = "true";
    editor.focus();
  });
  await page.keyboard.press(key);
  await page.waitForTimeout(100);
  assert(await host.locator("section.open").isVisible());
  await page.locator("#action").focus();
  await page.keyboard.down("Meta");
  await page.evaluate(() =>
    window.addEventListener("keydown", (e) => e.preventDefault(), {
      once: true,
    }),
  );
  await page.keyboard.press(".");
  await page.keyboard.up("Meta");
  await page.waitForTimeout(100);
  assert(await host.locator("section.open").isVisible());
  await cells.nth(1).focus();
  await page.keyboard.press(key);
  await mode("off");
  assert(await host.locator("#toggle").evaluate((el) => el.matches(":focus")));
  assert(
    await page.evaluate(
      () =>
        document.elementFromPoint(10, innerHeight - 5) !==
        document.querySelector('[aria-label^="Frameledger:"]'),
    ),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForTimeout(100);
  const off = await page.evaluate(() => window.localMeter.finish());
  assert.equal(off.ticks.length, 0);
  await page.evaluate(() => {
    window.prepare("delayed");
    window.localMeter.begin();
  });
  await host.locator("#toggle").click();
  await mode("off");
  await host.locator("#toggle").click();
  await mode("open");
  for (let i = 0; i < 4; i++) await page.click("#action");
  await host.locator("#reset").click();
  await page.evaluate(() =>
    Object.defineProperty(PerformanceEventTiming.prototype, "target", {
      value: null,
    }),
  );
  await host.locator("#fold").evaluate((el) =>
    el.addEventListener(
      "click",
      () => {
        const until = performance.now() + 32;
        while (performance.now() < until) {}
      },
      { once: true },
    ),
  );
  await host.locator("#fold").click();
  await mode("mini");
  const chart = cells.first().locator("canvas");
  await chart.evaluate((canvas) => {
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "red";
    ctx.fillRect(0, 0, 1, 1);
  });
  const frozen = await chart.evaluate((canvas) => canvas.toDataURL());
  await page.click("#action");
  await metric(1, /\d{3} ms/);
  assert.equal(await chart.evaluate((canvas) => canvas.toDataURL()), frozen);
  await host.locator("#fold").click();
  assert.notEqual(await chart.evaluate((canvas) => canvas.toDataURL()), frozen);
  await metric(3, /ms/);
  await metric(4, /ms/);
  await metric(5, /[1-9]/);
  await cells.nth(3).hover();
  assert.match(await tip.innerText(), /1 measured, 0 unknown/);
  for (const i of [1, 2, 3, 5]) {
    assert(
      await cells
        .nth(i)
        .evaluate(
          (el) =>
            parseFloat(getComputedStyle(el).getPropertyValue("--fill")) > 0,
        ),
    );
  }
  const capture = await page.evaluate(() => window.localMeter.finish());
  assert.equal(capture.planned, 1);
  assert.deepEqual(
    capture.receipts.map(([, k]) => k),
    [0, 1, 2],
  );
  await page.evaluate(() => {
    window.prepare("spa");
    window.localMeter.begin();
  });
  await page.click("#action");
  await metric(6, "1/1");
  await page.goBack();
  await metric(6, "2/2");
  await host.locator("#reset").click();
  await metric(6, "0/0");
  await metric(3, "—");
  await page.setViewportSize({ width: 390, height: 650 });
  const strip = await host.locator(".metrics").boundingBox();
  const reset = await host.locator("#reset").boundingBox();
  assert(reset.x > strip.x + strip.width);
  await page.setViewportSize({ width: 320, height: 568 });
  await cells.last().focus();
  await page.waitForTimeout(200);
  const nav = await cells.last().boundingBox();
  assert(nav.x >= 0 && nav.x + nav.width <= 320);
  assert(await tip.isVisible());
  const box = await tip.boundingBox();
  assert(box.x >= 0 && box.x + box.width <= 320);
  await page.evaluate(async () => {
    window.localMeter.clear();
    const { start } = await import("/dist/index.js");
    const { attach } = await import("/dist/overlay.js");
    const meter = start();
    const old = attach(meter);
    const detach = attach(meter);
    old();
    meter.navigation(true);
    window.cleanup = () => {
      detach();
      meter.dispose();
    };
  });
  await page.waitForTimeout(250);
  assert.equal(await host.count(), 1);
  assert.equal(await cells.last().locator("b").innerText(), "0/0");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await metric(1, "Paused");
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await metric(1, /ms/);
  await page.evaluate(() => window.cleanup());
  assert.equal(await host.count(), 0);
  await page.keyboard.press(key);
  await page.waitForTimeout(100);
  assert.equal(await host.count(), 0);
  console.log(
    "Passed: live gauges, shortcuts, controls, excluded toolbar input, routes and narrow screens",
  );
});
