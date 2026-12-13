import { session, open } from "./browser.mjs";
import assert from "node:assert/strict";
await session("A", async (page) => {
  const enabled = process.env.VITE_LOCAL_METER === "1";
  const panel = page.locator('[aria-label^="Frameledger:"]');
  const requests = [];
  page.on("request", (r) => requests.push(new URL(r.url()).pathname));
  await open(page, "A");
  if (enabled) await panel.waitFor({ timeout: 6000 });
  await page.waitForTimeout(650);
  assert.equal(await panel.count(), Number(enabled));
  if (!enabled) assert(!requests.some((p) => p.includes("frameledger")));
  else assert.match(await panel.locator("div").innerText(), /Max gap/);
  console.log(
    JSON.stringify({ installed: true, enabled, panels: await panel.count() }),
  );
});
