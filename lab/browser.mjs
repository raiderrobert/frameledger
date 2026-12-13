import { chromium } from "playwright";
import { createServer, preview } from "vite";
export async function session(mode, run) {
  const dev = mode !== "D";
  const options = { host: "127.0.0.1", port: 43831, strictPort: true };
  const server = dev
    ? await createServer({ server: options, logLevel: "error" })
    : await preview({ preview: options, logLevel: "error" });
  let browser;
  try {
    if (dev) await server.listen();
    browser = await chromium.launch({
      headless: !process.env.HEADED,
      channel: process.env.FULL_CHROMIUM ? "chromium" : undefined,
    });
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      serviceWorkers: "block",
    });
    const external = [],
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === "http://127.0.0.1:43831")
        return route.continue();
      external.push("denied");
      return route.abort();
    });
    await page.addInitScript(
      (mode) => (window.labMode = mode),
      mode === "D" ? "C" : mode,
    );
    await run(page, browser, server);
    if (errors.length || external.length)
      throw Error(JSON.stringify({ errors, external }));
  } finally {
    await browser?.close();
    await server.close();
  }
}
export async function open(page, mode) {
  await page.goto("http://127.0.0.1:43831/");
  await page.bringToFront();
  await page.waitForFunction(
    (m) => !!window.prepare && (!["B", "C"].includes(m) || !!window.localMeter),
    mode,
    { timeout: 8000, polling: 25 },
  );
}
