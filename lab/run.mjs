import { verifyPreview } from "./stamp.mjs";
import { session, open } from "./browser.mjs";
import { report, diagnostics } from "./report.mjs";
import { probe, reference, gaps, agrees } from "./probe.mjs";
import { actions, scoreMotion, cadence, parse } from "../dist/index.js";
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { release, platform } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { createRequire } from "node:module";
const cli = process.argv.slice(2),
  kind = cli[0] ?? "smoke",
  cellArg = cli[1];
const controls = ["smooth", "janky", "fast", "delayed"],
  work = ["list", "canvas", "click", "key", "spa"];
const cells = cellArg
  ? [cellArg]
  : kind === "control"
    ? controls
    : kind === "smoke"
      ? ["smooth", "delayed"]
      : work;
if (
  !["smoke", "control", "matrix", "diagnostic"].includes(kind) ||
  cells.some((c) => ![...controls, ...work].includes(c))
)
  throw Error("Unknown protocol");
const short =
    kind === "smoke" || (kind === "diagnostic" && process.env.PILOT === "1"),
  full = kind === "matrix",
  free = kind === "diagnostic";
const hz = Number(process.env.HZ ?? 60);
if (![60, 120].includes(hz)) throw Error("Set HZ to 60 or 120");
const out = resolve(process.env.RUN_DIR ?? ".");
if (
  !process.env.RUN_DIR ||
  out.startsWith(process.cwd()) ||
  realpathSync(resolve(out, "..")).startsWith(process.cwd())
)
  throw Error("Choose a new RUN_DIR outside the repository");
if (kind !== "control") verifyPreview();
mkdirSync(out, { mode: 0o700 });
function save(name, value) {
  writeFileSync(resolve(out, name + ".json"), JSON.stringify(value), {
    flag: "wx",
    mode: 0o600,
  });
}
const orders = ["ABDC", "BCAD", "CDBA", "DACB"];
const sha = (b) => createHash("sha256").update(b).digest("hex");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
save("manifest", {
  kind,
  cells,
  hz,
  protocol: 1,
  short,
  orders,
  seed: 4107,
  driver: createRequire(import.meta.url)("playwright/package.json").version,
  os: platform(),
  release: release(),
  revision: git("rev-parse", "HEAD"),
  dirty: !!git("status", "--porcelain"),
  lock: sha(readFileSync("pnpm-lock.yaml")),
  headed: !!process.env.HEADED,
  fullChromium: !!process.env.FULL_CHROMIUM,
  viewport: [1280, 800],
  dpr: 1,
  input: "Playwright",
  trace: free && process.env.TRACE === "1",
  profile: "unverified",
  power: "unknown",
  acceleration: "unknown",
  exclusions: "invalid-only",
});
const now = () => performance.now();
async function wait(t) {
  while (t - now() > 1) await sleep(Math.max(1, t - now() - 1));
}
async function sync(page) {
  let best = Infinity,
    offset = 0;
  for (let i = 0; i < 9; i++) {
    const a = now(),
      b = await page.evaluate(() => performance.now()),
      c = now();
    if (c - a < best) {
      best = c - a;
      offset = b - (a + c) / 2;
    }
  }
  return offset;
}
async function calibration(page) {
  return page.evaluate(async () => {
    window.light(true);
    const ticks = [],
      start = performance.now();
    await new Promise((resolve) =>
      requestAnimationFrame(function sample(t) {
        ticks.push(t);
        if (t - start < 5000) requestAnimationFrame(sample);
        else resolve();
      }),
    );
    window.light(false);
    return ticks.slice(11).map((x, i) => x - ticks[i + 10]);
  });
}
async function measure(page, mode, cell, progress) {
  Object.assign(progress, {
    sends: [],
    completed: [],
    pre: [],
    state: null,
    p: null,
    r: null,
  });
  const moving = ["smooth", "janky", "canvas", "list"].includes(cell),
    control = controls.includes(cell),
    drawing = cell === "canvas",
    wheel = cell === "list";
  const seconds = short ? 3 : 20,
    step = moving ? 1000 / 60 : cell === "spa" ? 2000 : 1000;
  const n = moving ? seconds * 60 : short ? 5 : 40;
  await page.evaluate((c) => {
    window.localMeter?.clear();
    window.prepare(c);
  }, cell);
  await page.mouse.move(250, 220);
  await page.evaluate(() => document.querySelector("#action").focus());
  await sleep(2000);
  const pre = free ? [] : await calibration(page);
  if (!free) await page.evaluate(probe);
  const origin = await page.evaluate(
    (n) => window.localMeter?.begin(n) ?? 0,
    moving ? 0 : n,
  );
  if (drawing) await page.mouse.down();
  const offset = await sync(page),
    start = now() + 300,
    from = start + offset,
    end = from + n * step;
  await page.evaluate(
    ({ cell, from, seconds }) => {
      if (cell === "smooth" || cell === "janky") window.light(true);
      if (cell === "janky") window.schedule(from + 400, seconds, 100);
    },
    { cell, from, seconds },
  );
  const sends = progress.sends,
    pending = [],
    completed = progress.completed;
  progress.pre = pre;
  for (let i = 0; i < n; i++) {
    await wait(start + i * step);
    if (moving && control) continue;
    sends.push(now() - start);
    const op = drawing
      ? page.mouse.move(250 + Math.min(i + 1, n - i - 1) / 2, 220)
      : wheel
        ? page.mouse.wheel(0, i < n / 2 ? 8 : -8)
        : cell === "key"
          ? page.keyboard.press("ArrowDown")
          : page.mouse.click(80, 44);
    pending.push(
      op.then(
        () => {
          completed[i] = now() - start;
        },
        () => {
          completed[i] = null;
        },
      ),
    );
  }
  await wait(start + n * step);
  await Promise.all(pending);
  if (drawing) await page.mouse.up();
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await sleep(2000);
  const { state, p, r } = await page.evaluate(() => {
    window.light(false);
    return {
      state: {
        ...window.fixture,
        scroll: document.querySelector("#list").scrollTop,
        hidden: document.querySelector("#list").hidden,
      },
      p: window.finishProbe?.(),
      r: window.localMeter?.finish(),
    };
  });
  Object.assign(progress, { state, p, r, from, end, origin });
  const post = free ? [] : await calibration(page);
  if (r) parse(JSON.stringify(r));
  const T = cadence(pre, post, 1000 / hz);
  const driver =
    sends.length === (moving && control ? 0 : n) &&
    completed.length === sends.length &&
    completed.every(Number.isFinite) &&
    sends.filter((t, i) => Math.abs(t - i * step) > 20).length <=
      sends.length * 0.01;
  const positions = state.progress.map((x) => x[1]);
  const correctness = moving
    ? wheel
      ? Math.abs(state.scroll - 160000) <= 32 &&
        Math.max(...positions) >= 5000 + Math.floor(n / 8) - 1
      : drawing
        ? state.x === 0 &&
          state.revision > 1 &&
          Math.max(...positions) >= n / 4 - 5 &&
          positions.some((x) => Math.abs(x - n / 8) <= 5)
        : true
    : state.receipts.length === n &&
      state.ready.length === n &&
      state.next.length === n &&
      state.ready.every(
        ([t, side, len, hidden, scroll, content, selected], i) =>
          t < from + (i + 1) * step &&
          t >= state.receipts[i] &&
          len > 0 &&
          content &&
          (cell !== "click" || hidden === (i % 2 === 0)) &&
          (cell !== "key" || (scroll === 32 * (i + 1) && selected === i + 1)) &&
          (cell !== "spa" || side === (i + 1) % 2),
      ) &&
      (cell !== "key" || state.scroll === 32 * n) &&
      (cell !== "click" || state.hidden === (n % 2 === 1));
  const ref = free
    ? null
    : moving
      ? gaps(p.times, from, end, T)
      : reference(p, state.receipts, n);
  const own =
    !r || free
      ? null
      : moving
        ? T
          ? scoreMotion(
              JSON.stringify({
                capture: r,
                start: from - origin,
                end: end - origin,
                period: 1000 / hz,
                pre,
                post,
              }),
            )
          : null
        : actions(r);
  const agree = free
    ? null
    : ["B", "C"].includes(mode)
      ? !!r && agrees(ref, own, moving, r)
      : true;
  const watchdog =
    !free && moving && !p.times.some((t) => t >= end && t <= end + 5000);
  const overlaps =
    cell !== "janky" || free
      ? null
      : state.stalls.filter(([a, b]) =>
          p.times.some(
            (t, i) => t > a && p.times[i - 1] < b && t - p.times[i - 1] >= 80,
          ),
        ).length;
  const valid = free
    ? driver &&
      correctness &&
      !r?.invalid &&
      !r?.overflow &&
      (!["B", "C"].includes(mode) || !!r)
    : !!(
        driver &&
        correctness &&
        T &&
        !p?.invalid &&
        !r?.invalid &&
        !r?.overflow &&
        ref &&
        !watchdog &&
        (moving || (p.supported && !p.lost && !r?.loss && !ref.unresolved))
      );
  const controlOK =
    !control || free
      ? null
      : cell === "smooth"
        ? !!T && ref?.excess <= 2
        : cell === "janky"
          ? overlaps >= seconds * 0.9
          : cell === "fast"
            ? ref.slow === 0
            : ref.values.every((v, i) => (i + 1) % 5 !== 0 || v >= 104);
  const result = {
    cell,
    mode,
    T,
    driver,
    correctness,
    watchdog,
    valid,
    agree,
    controlOK,
    overlaps,
    raw:
      moving && ref ? { p95: ref.p95, max: ref.max, count: ref.count } : null,
    score: T ? (ref?.excess ?? ref?.slow) : null,
    unknown: ref?.unknown,
    max: ref?.max ?? ref?.worst,
  };
  return {
    result,
    ref,
    own,
    p,
    r,
    origin,
    pre,
    post,
    state,
    from,
    end,
    sends,
    completed,
  };
}
async function recordTrace(browser) {
  const cdp = await browser.newBrowserCDPSession();
  let events = 0,
    duration = 0,
    lost = false;
  cdp.on("Tracing.dataCollected", ({ value }) => {
    for (const e of value)
      if (e.name === "RunTask" && e.ph === "X" && Number.isFinite(e.dur)) {
        events++;
        duration += e.dur / 1000;
      }
  });
  const done = new Promise((resolve) =>
    cdp.once("Tracing.tracingComplete", (e) => {
      lost = !!e.dataLossOccurred;
      resolve();
    }),
  );
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,disabled-by-default-devtools.timeline",
    transferMode: "ReportEvents",
  });
  return async () => {
    await cdp.send("Tracing.end");
    await done;
    await cdp.detach();
    return { events, duration, lost };
  };
}
async function run(mode, cell, id, progress) {
  let result;
  await session(mode, async (page, browser) => {
    const cdp = await browser.newBrowserCDPSession();
    const { gpu } = await cdp.send("SystemInfo.getInfo");
    const hardware =
      gpu.featureStatus?.gpu_compositing === "enabled" &&
      !/SwiftShader|llvmpipe/i.test(gpu.auxAttributes?.glRenderer ?? "");
    const environment = {
      browser: browser.version(),
      hardware,
      backend: hardware ? "accelerated" : "software-or-unknown",
    };
    progress.environment = environment;
    progress.stage = "opening";
    await open(page, mode);
    const timed = async () => {
      let deadline;
      progress.stage = "measuring";
      return Promise.race([
        measure(page, mode, cell, progress),
        new Promise((_, reject) => {
          deadline = setTimeout(
            () => reject(Error("Workload timeout")),
            125000,
          );
        }),
      ]).finally(() => clearTimeout(deadline));
    };
    if (
      full ||
      (free && !short) ||
      (kind === "control" && process.env.QUALIFY)
    ) {
      for (let i = 0; i < 2; i++)
        save(id + "-warm" + i, { environment, ...(await timed()) });
    }
    const finish =
      free && process.env.TRACE === "1" ? await recordTrace(browser) : null;
    const sample = await timed();
    if (finish) {
      sample.diagnosticTrace = await finish();
      sample.result.valid &&=
        !sample.diagnosticTrace.lost && sample.diagnosticTrace.events > 0;
    }
    if (free || cell === "spa") sample.result.endpoints = diagnostics(sample);
    result = sample.result;
    save(id, { environment, ...sample });
    console.log(JSON.stringify({ id, ...environment, ...result }));
  });
  return result;
}
const retries = {};
let failed = false;
for (
  let b = 0;
  b < (full ? 12 : kind === "control" && process.env.QUALIFY ? 3 : 1);
  b++
) {
  for (let j = 0; j < cells.length; j++) {
    const cell = cells[(j + b) % cells.length],
      order = kind === "control" ? "C" : orders[b % 4];
    for (let attempt = 0; ; attempt++) {
      const rows = [];
      for (const mode of order) {
        const id = [cell, b, attempt, mode].join("-");
        const progress = { stage: "setup" };
        try {
          rows.push(await run(mode, cell, id, progress));
        } catch (e) {
          const problem =
            progress.stage === "measuring" || /crash/i.test(e.message)
              ? "workload"
              : "environment";
          save(id + "-failure", { failed: true, kind: problem, progress });
          console.error(JSON.stringify({ id, problem }));
          failed = true;
          break;
        }
      }
      if (rows.length !== order.length) break;
      if (
        rows.some(
          (x) =>
            x.watchdog ||
            (x.driver && !x.correctness) ||
            (x.valid && x.agree === false) ||
            (kind === "control" && (!x.controlOK || !x.valid)) ||
            (free && !x.valid),
        )
      )
        failed = true;
      if (
        !full ||
        rows.some((x) => !x.agree && x.valid) ||
        rows.every((x) => x.valid) ||
        rows.some((x) => x.watchdog || (x.driver && !x.correctness)) ||
        (retries[cell] ?? 0) >= 2
      )
        break;
      retries[cell] = (retries[cell] ?? 0) + 1;
    }
  }
}
if (kind === "control" && !cellArg) {
  const output = report(out);
  if (
    process.env.QUALIFY
      ? !output.controls
      : !(output.cells.janky[0]?.score - output.cells.smooth[0]?.score >= 5)
  )
    failed = true;
}
if (failed) process.exitCode = 1;
