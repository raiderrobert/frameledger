import assert from "node:assert/strict";
import { session, open } from "./browser.mjs";

await session("C", async (page) => {
  page.setDefaultTimeout(5000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { value: "MacIntel" });
    const observers = new Set();
    const { observe, disconnect } = PerformanceObserver.prototype;
    PerformanceObserver.prototype.observe = function (options) {
      observe.call(this, options);
      if (["longtask", "event"].includes(options.type)) observers.add(this);
    };
    PerformanceObserver.prototype.disconnect = function () {
      observers.delete(this);
      disconnect.call(this);
    };
    window.countObservers = () => observers.size;
  });
  const host = page.locator("[data-frameledger]");
  const bar = host.locator("section.open");
  const press = async () => {
    await page.keyboard.press("Meta+.");
    await page.waitForTimeout(100);
  };
  async function load(options) {
    await open(page, "C");
    await page.evaluate(async (options) => {
      window.localMeter.clear();
      const { start } = await import("/dist/index.js");
      const { attach } = await import("/dist/overlay.js");
      window.meter = start();
      window.detach = attach(window.meter, options);
    }, options);
  }
  const hidden = { whenOff: "hidden" };
  const gone = async () => {
    assert.equal(await host.count(), 0);
    assert.equal(
      await page.evaluate(() => window.meter.summary().active),
      false,
    );
    assert.equal(await page.evaluate(() => window.countObservers()), 0);
  };
  const saved = () => page.evaluate(() => JSON.stringify(sessionStorage));

  await load();
  await press();
  await host
    .getByRole("button", { name: "Show Frameledger" })
    .waitFor({ state: "visible" });
  assert.doesNotMatch(await saved(), /frameledger/);
  await load();
  await bar.waitFor();

  await load(hidden);
  await bar.waitFor();
  assert.doesNotMatch(await saved(), /frameledger/);
  await host.locator("#toggle").hover();
  assert.match(
    await host.getByRole("tooltip").innerText(),
    /Press ⌘ \. to bring it back/,
  );
  await press();
  await gone();
  assert.match(await saved(), /"frameledger-off":"1"/);
  assert(
    await page.evaluate(() =>
      document
        .elementsFromPoint(innerWidth - 10, innerHeight - 5)
        .every((el) => !el.shadowRoot),
    ),
  );
  await page.mouse.move(400, 300);
  await press();
  await bar.waitFor();
  assert(await host.getByRole("tooltip").isHidden());
  assert(await page.evaluate(() => window.meter.summary().count < 60));
  assert.doesNotMatch(await saved(), /frameledger/);

  await page.locator("#action").focus();
  await host.locator(".cell").nth(3).focus();
  assert(await host.getByRole("tooltip").isVisible());
  await press();
  await gone();
  assert.equal(await page.evaluate(() => document.activeElement.id), "action");
  await press();
  await bar.waitFor();
  assert(await host.getByRole("tooltip").isHidden());

  await host.locator("#fold").click();
  await host.locator("section.mini").waitFor();
  await host.locator("#toggle").click();
  await gone();

  await load(hidden);
  await gone();
  await page.evaluate(() => {
    const field = document.body.appendChild(document.createElement("input"));
    field.id = "field";
    field.focus();
  });
  await press();
  await bar.waitFor();
  await press();
  await bar.waitFor();
  await page.locator("#field").blur();
  await press();
  await gone();
  await page.evaluate(() => window.detach());
  await press();
  assert.equal(await host.count(), 0);

  await load();
  await bar.waitFor();
  await load(hidden);
  await gone();
  await page.evaluate(() => {
    sessionStorage.removeItem("frameledger-off");
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    );
  });
  await bar.waitFor();

  await page.addInitScript(() =>
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    }),
  );
  await load(hidden);
  await bar.waitFor();
  await press();
  await gone();
  await press();
  await bar.waitFor();
  console.log(
    "Passed: pill by default; hidden mode leaves nothing, restores focus, survives reloads and tolerates blocked storage",
  );
});
