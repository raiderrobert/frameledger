import assert from "node:assert/strict";
import { join } from "node:path";
import { session, open } from "./browser.mjs";

const shots = process.env.SHOTS;

await session("C", async (page) => {
  page.setDefaultTimeout(5000);
  const logged = [];
  page.on("console", (m) => m.type() === "error" && logged.push(m.text()));
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "platform", { value: "MacIntel" }),
  );
  await open(page, "C");
  const host = page.locator("[data-frameledger]");
  const names = () => host.locator(".cell span").allTextContents();
  const tip = host.getByRole("tooltip");
  const button = host.getByRole("button", { name: "Tools" });
  const panel = host.getByRole("dialog", { name: "Tools" });
  const focus = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return (el?.shadowRoot?.activeElement ?? el)?.id || el?.localName;
    });
  const shot = (name) =>
    shots && page.screenshot({ path: join(shots, `${name}.png`) });
  const show = (config = {}) =>
    page.evaluate(async ({ items, ...options }) => {
      window.localMeter.clear();
      window.meter?.dispose();
      const { start } = await import("/dist/index.js");
      const { attach } = await import("/dist/overlay.js");
      window.log = [];
      const custom = {
        text(element) {
          element.innerHTML = "<label>Mode <select id=mode><option>A</select>";
          log.push("text");
          return () => log.push("text removed");
        },
        tools: {
          label: "Tools",
          tip: "Try the switches",
          onClick: () => log.push("click"),
          panel(element, close) {
            element.innerHTML =
              "<label><input type=checkbox id=one> First switch</label><br>" +
              "<label><input type=checkbox id=two> Second switch</label><br>" +
              "<button id=done>Done</button>";
            element.querySelector("#done").onclick = close;
            element.querySelector("#two").onchange = () => log.push("two");
            log.push("panel");
            return () => log.push("panel removed");
          },
        },
        other: { label: "Other", panel: (el) => void (el.textContent = "Hi") },
        broken() {
          throw Error("broken content");
        },
        brokenPanel: {
          label: "Broken",
          onClick() {
            throw Error("broken click");
          },
          panel() {
            throw Error("broken panel");
          },
        },
        brokenCleanup: () => () => {
          throw Error("broken cleanup");
        },
      };
      window.meter = start();
      window.detach = attach(window.meter, {
        ...options,
        ...(items && { items: items.map((i) => custom[i] ?? i) }),
      });
    }, config);
  const log = () => page.evaluate(() => window.log.splice(0));

  await show({ items: ["click", "tools", "frame", "text", "wait"] });
  assert.deepEqual(await names(), ["Click", "Frame", "Wait"]);
  const order = await host.evaluate((el) =>
    [...el.shadowRoot.querySelector(".metrics").children].map((c) =>
      c.getAttribute("part"),
    ),
  );
  assert.deepEqual(order, [
    "gauge click",
    "button",
    "gauge frame",
    "content",
    "gauge wait",
  ]);
  await host.locator('[part~="frame"] b').filter({ hasText: /ms/ }).waitFor();
  assert.deepEqual(await log(), ["text"]);

  await button.hover();
  assert.equal(await tip.innerText(), "Try the switches");
  await button.click();
  await panel.waitFor();
  assert(await tip.isHidden());
  assert.equal(await button.getAttribute("aria-expanded"), "true");
  assert.equal(await focus(), "panel");
  const above = async () => {
    const box = await panel.boundingBox(),
      bar = await host.locator("section").boundingBox();
    assert(box.x >= 0 && box.x + box.width <= page.viewportSize().width);
    return box.y >= 0 && box.y + box.height <= bar.y;
  };
  assert(await above());
  await shot("custom-bottom");
  await page.locator("#two").click();
  assert(await page.locator("#two").isChecked());
  assert.equal(await page.evaluate(() => window.meter.summary().intents), 0);
  assert.equal(await page.evaluate(() => window.meter.summary().observed), 0);
  assert.deepEqual(await log(), ["panel", "click", "two"]);
  await page.keyboard.press("Escape");
  assert.equal(await panel.count(), 0);
  assert.equal(await button.getAttribute("aria-expanded"), "false");
  assert.equal(
    await host.evaluate((el) => el.shadowRoot.activeElement.textContent),
    "Tools",
  );
  assert.deepEqual(await log(), ["panel removed"]);

  await page.keyboard.press("Enter");
  await panel.waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await focus(), "one");
  await page.keyboard.press("Space");
  assert(await page.locator("#one").isChecked());
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  assert.equal(await focus(), "done");
  await page.keyboard.press("Enter");
  assert.equal(await panel.count(), 0);
  assert.equal(
    await host.evaluate((el) => el.shadowRoot.activeElement.textContent),
    "Tools",
  );
  await button.click();
  await button.click();
  assert.equal(await panel.count(), 0);
  await button.click();
  await page.mouse.click(400, 300);
  assert.equal(await panel.count(), 0);
  await button.click();
  await page.locator("#action").click();
  assert.equal(await panel.count(), 0);
  assert.equal(await focus(), "action");
  await log();

  await button.click();
  await host.locator("#fold").click();
  await host.locator("section.mini").waitFor();
  assert.equal(await panel.count(), 0);
  assert.equal(await focus(), "fold");
  assert.deepEqual(await host.locator(".cell:visible span").allTextContents(), [
    "Click",
  ]);
  assert.equal(await host.locator(".item:visible").count(), 0);
  await shot("custom-minimized");
  await host.locator("#fold").click();
  await button.click();
  await page.locator("#mode").click();
  assert.equal(await panel.count(), 0);
  assert.equal(await focus(), "mode");
  await page.keyboard.press("Escape");
  await button.click();
  await page.keyboard.press("Meta+.");
  await host.getByRole("button", { name: "Show Frameledger" }).waitFor();
  assert.equal(await panel.count(), 0);
  await page.keyboard.press("Meta+.");
  await button.click();
  await panel.waitFor();
  await log();
  await page.evaluate(() => window.detach());
  assert.deepEqual(await log(), ["panel removed", "text removed"]);
  assert.equal(await host.count(), 0);

  await show({ items: ["tools", "other"], whenOff: "hidden" });
  await page.locator("#action").focus();
  await button.click();
  await page.locator("#one").focus();
  await page.keyboard.press("Meta+.");
  await page.waitForTimeout(100);
  assert.equal(await panel.count(), 1);
  await page.locator("#done").focus();
  await page.keyboard.press("Meta+.");
  await host.waitFor({ state: "detached" });
  assert.equal(await focus(), "action");
  await page.keyboard.press("Meta+.");
  await button.click();
  await host.getByRole("button", { name: "Other" }).click();
  assert.equal(await panel.count(), 0);
  assert.equal(await page.locator("[slot=panel]").innerText(), "Hi");

  const theme = {
    accent: "var(--brand)",
    background: "#fffaf0",
    surface: "#ffe8c7",
    border: "#d9b98a",
    text: "#2b1a00",
    muted: "#6b4d1f",
    font: "Georgia, serif",
    height: "48px",
    scheme: "light",
  };
  await page.addStyleTag({
    content:
      ":root{--brand:rgb(124, 58, 237)} [data-frameledger]::part(button){font-style:italic}",
  });
  await show({
    position: "top",
    items: ["frame", "click", "tools", "text"],
    theme,
  });
  await host.locator('[part~="frame"] b').filter({ hasText: /ms/ }).waitFor();
  const bar = await host.locator("section").boundingBox();
  assert.deepEqual([bar.y, bar.height], [0, 48]);
  const css = (selector, name) =>
    host
      .locator(selector)
      .first()
      .evaluate((el, name) => getComputedStyle(el)[name], name);
  assert.equal(await css("i", "backgroundColor"), "rgb(124, 58, 237)");
  assert.equal(await css("section", "backgroundColor"), "rgb(255, 250, 240)");
  assert.match(await css("b", "fontFamily"), /Georgia/);
  assert.equal(await css(".item", "fontStyle"), "italic");
  assert.equal(await css(".item", "colorScheme"), "light");
  await page.waitForTimeout(400);
  assert(
    await host.locator("canvas").evaluate((c) => {
      const { data } = c.getContext("2d").getImageData(0, 0, 192, 40);
      return data.some(
        (v, i) => i % 4 === 0 && v === 124 && data[i + 1] === 58,
      );
    }),
  );
  await host.locator(".cell").first().focus();
  assert((await tip.boundingBox()).y >= 48);
  await shot("themed-top-tooltip");
  await button.click();
  assert((await panel.boundingBox()).y >= 48);
  await shot("themed-top");
  await page.keyboard.press("Escape");
  await host.locator("#fold").click();
  assert.equal(await host.locator("#fold").innerText(), "↓");
  await shot("themed-top-minimized");
  await page.evaluate(() => {
    const chart = document
      .querySelector("[data-frameledger]")
      .shadowRoot.querySelector("canvas");
    chart.getContext("2d").clearRect(0, 0, 192, 40);
  });
  await page.waitForFunction(() =>
    document
      .querySelector("[data-frameledger]")
      .shadowRoot.querySelector("canvas")
      .getContext("2d")
      .getImageData(0, 0, 192, 40)
      .data.some(Boolean),
  );
  await host.locator("#fold").click();

  await page.setViewportSize({ width: 320, height: 568 });
  await show({
    items: ["frame", "peak", "jank", "click", "text", "wait", "tools"],
  });
  assert(
    await host
      .locator("section")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  );
  await button.focus();
  await page.keyboard.press("Enter");
  assert(await above());
  await shot("custom-narrow");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1280, height: 800 });

  await show({ items: [], theme: { accent: undefined } });
  assert.equal(
    await host.evaluate((el) => el.style.getPropertyValue("--fl-accent")),
    "",
  );
  assert.deepEqual(await names(), []);
  await host.locator("#fold").click();
  await host.locator("#fold").click();
  await host.locator("section.open").waitFor();

  assert.deepEqual(logged, []);
  await show({
    items: ["peak", "broken", "speed", "brokenPanel", "brokenCleanup", "peak"],
  });
  assert.deepEqual(await names(), ["Peak"]);
  await host.locator(".cell b").filter({ hasText: /ms/ }).waitFor();
  assert.match(
    await page.locator("[slot=item-1]").innerText(),
    /Failed to load/,
  );
  await host.getByRole("button", { name: "Broken" }).click();
  assert.match(
    await page.locator("[slot=panel]").innerText(),
    /Failed to load/,
  );
  await page.keyboard.press("Escape");
  assert.equal(await host.getByRole("dialog").count(), 0);
  await page.evaluate(() => window.detach());
  assert.equal(await host.count(), 0);
  assert.equal(logged.length, 5);
  assert(logged.every((text) => text.startsWith("Frameledger:")));

  console.log(
    "Passed: chosen gauges in order, top and bottom, app content and panels by mouse and keyboard, theme, narrow width and failing content",
  );
});
