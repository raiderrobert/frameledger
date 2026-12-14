import { session, open } from "./browser.mjs";
import { probe, reference } from "./probe.mjs";
import { actions, parse } from "../dist/index.js";
import assert from "node:assert/strict";
const panel = '[aria-label^="Frameledger:"]';
await session("C", async (page, _, server) => {
  page.on("pageerror", (e) => console.error(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") console.error(e.text().slice(0, 300));
  });
  await open(page, "C");
  await page.evaluate(() => {
    document.title = "planted-secret";
    document.querySelector("#action").textContent = "planted-secret";
    for (let i = 0; i < 20; i++) window.localMeter.begin();
  });
  assert.equal(await page.locator(panel).count(), 1);
  await page.evaluate(() => {
    window.prepare("moderate");
    window.localMeter.begin(1);
  });
  await page.evaluate(probe);
  await page.click("#action");
  await page.waitForTimeout(2100);
  const { r, p, receipts } = await page.evaluate(() => ({
    r: window.localMeter.finish(),
    p: window.finishProbe(),
    receipts: window.fixture.receipts,
  }));
  assert(!JSON.stringify(r).includes("planted-secret"));
  const a = actions(parse(JSON.stringify(r))),
    b = reference(p, receipts, 1);
  console.log({ moderate: a.worst, reference: b.worst });
  assert(a.worst >= 56 && a.worst < 104 && a.worst === b.worst);
  assert.equal(await page.locator(panel).count(), 0);
  await page.evaluate(() => {
    window.prepare("smooth");
    window.localMeter.begin(0);
    window.schedule(performance.now() + 200, 1, 1100);
  });
  await page.waitForTimeout(1600);
  assert.match(
    await page.locator(panel).locator("section").innerText(),
    /Motion only/,
  );
  const normalHeight = (await page.locator(panel).boundingBox()).height;
  const t = await page.evaluate(() => window.localMeter.finish().ticks);
  assert(t.some((x, i) => x - t[i - 1] > 1000));
  await page.evaluate(() => {
    window.localMeter.begin(1);
    window.dispatchEvent(
      new PageTransitionEvent("pagehide", { persisted: true }),
    );
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await page.waitForTimeout(550);
  assert.match(
    await page.locator(panel).locator("section").innerText(),
    /Invalid/,
  );
  assert.equal((await page.locator(panel).boundingBox()).height, normalHeight);
  assert(await page.evaluate(() => window.localMeter.finish().invalid));
  const lifecycle = await page.context().newCDPSession(page);
  await page.evaluate(() => {
    window.realFreeze = false;
    document.addEventListener("freeze", () => (window.realFreeze = true), {
      once: true,
    });
    window.localMeter.begin(0);
  });
  await lifecycle.send("Emulation.setFocusEmulationEnabled", {
    enabled: false,
  });
  await lifecycle.send("Page.setWebLifecycleState", { state: "frozen" });
  await lifecycle.send("Page.setWebLifecycleState", { state: "active" });
  await page.bringToFront();
  const frozen = await page.evaluate(() => ({
    seen: window.realFreeze,
    invalid: window.localMeter.finish().invalid,
  }));
  if (frozen.seen) assert(frozen.invalid);
  else {
    console.log("No browser freeze delivered; testing lifecycle handlers only");
    await page.evaluate(() => {
      window.localMeter.begin(0);
      document.dispatchEvent(new Event("freeze"));
      document.dispatchEvent(new Event("resume"));
    });
    assert(await page.evaluate(() => window.localMeter.finish().invalid));
  }
  await lifecycle.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await lifecycle.detach();
  await page.evaluate(() => {
    window.prepare("spa");
    window.localMeter.begin(4);
  });
  for (let i = 1; i <= 4; i++) {
    await page.click("#action");
    await page.waitForFunction((i) => window.fixture.next.length === i, i);
  }
  assert.deepEqual(
    await page.evaluate(() => {
      const r = window.localMeter.finish();
      return [r.intents, r.completed];
    }),
    [4, 4],
  );
  await page.evaluate(() => {
    window.localMeter.clear();
    window.prepare("key");
  });
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator("#list").evaluate((el) => el.scrollTop), 32);
  assert.equal(await page.locator('[aria-selected="true"]').count(), 1);
  assert.equal(await page.locator("#rows > div").count(), 20);
  assert.equal(await page.locator("#rows strong").count(), 20);
  await page.evaluate(() => window.prepare("click"));
  await page.mouse.click(80, 44);
  assert(await page.locator("#list").isHidden());
  await page.mouse.click(80, 44);
  assert(await page.locator("#list").isVisible());
  await page.evaluate(() => window.prepare("list"));
  await page.mouse.move(250, 220);
  await page.mouse.wheel(0, 80);
  await page.waitForFunction(
    () => document.querySelector("#list").scrollTop === 160080,
  );
  await page.evaluate(() => window.prepare("canvas"));
  await page.mouse.down();
  await page.mouse.move(550, 220);
  await page.mouse.move(250, 220);
  await page.mouse.up();
  assert.deepEqual(
    await page.evaluate(() => [window.fixture.x, window.fixture.revision]),
    [0, 3],
  );
  const before = await page.evaluate(() => {
    window.localMeter.begin();
    window.testPrior = window.localMeter;
    return document.querySelectorAll('[aria-label^="Frameledger:"]').length;
  });
  assert.equal(before, 1);
  const layout = await server.moduleGraph.getModuleByUrl(
    "/lab/routes/+layout.svelte",
  );
  assert(layout);
  await server.reloadModule(layout);
  await page.waitForFunction(
    () =>
      window.localMeter &&
      window.testPrior &&
      window.localMeter !== window.testPrior,
    undefined,
    { timeout: 5000 },
  );
  assert.equal(await page.locator(panel).count(), 1);
  await page.evaluate(() => {
    Object.defineProperty(window, "PerformanceObserver", { value: undefined });
    window.localMeter.begin(1);
  });
  const unsupported = await page.evaluate(() => window.localMeter.finish());
  assert(
    !unsupported.events &&
      unsupported.tasks === null &&
      unsupported.frames === null,
  );
  console.log(
    "Passed: retention, repeated setup, navigation, lifecycle interruption, unsupported APIs, private export",
  );
});
