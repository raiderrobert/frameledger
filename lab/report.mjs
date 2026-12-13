import { summary, contrast } from "./stats.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const orders = ["ABDC", "BCAD", "CDBA", "DACB"];
function median(a) {
  const s = [...a].sort((a, b) => a - b);
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2;
}
function stratify(rows, modeA, modeB) {
  const strata = [[], []];
  rows.forEach((x, i) => {
    const order = orders[i % 4];
    strata[Number(order.indexOf(modeA) > order.indexOf(modeB))].push(x);
  });
  return strata.map(median);
}
export function compare(
  base,
  candidate,
  total = false,
  first = "A",
  second = "C",
) {
  const band = (key, end = key, margin = 0) => {
    const values = (a) => a.map((x) => [x[key], x[end]]);
    const result = contrast(values(base), values(candidate), margin);
    const lower = stratify(result.lower.values, first, second),
      upper = stratify(result.upper.values, first, second);
    const orderConflict = lower.some(
      (v, i) => v > margin && upper[1 - i] < -margin,
    );
    return {
      ...result,
      decision: orderConflict ? "investigate" : result.decision,
      order: { lower, upper },
      orderConflict,
    };
  };
  if ("excess" in candidate[0]) {
    const excess = summary(candidate.map((x) => x.excess)),
      p95 = summary(candidate.map((x) => x.p95T)),
      max = summary(candidate.map((x) => x.max));
    return {
      excess,
      p95,
      max,
      absolute:
        excess.median > 5 || p95.median > 1.5 || max.worst >= 250
          ? "fail"
          : "within",
      motion: band("excess", "excess", total ? 0.5 : 1),
      tail: band("p95T", "p95T", total ? 0.1 : 0.25),
    };
  }
  const lower = summary(candidate.map((x) => x.lower)),
    upper = summary(candidate.map((x) => x.upper)),
    unknown = candidate.some((x) => x.unknown > 0);
  return {
    lower,
    upper,
    observedWorst: candidate.map((x) => x.worst),
    absolute:
      lower.median > 5 || candidate.some((x) => x.worst >= 500)
        ? "fail"
        : unknown || upper.median > 5
          ? "inconclusive"
          : "within",
    slow: band("lower", "upper", 2.5),
  };
}
export function assessControls(rows) {
  if (
    rows.length !== 12 ||
    !rows.every((r) => r.controlOK && r.correctness && r.valid && r.agree)
  )
    return false;
  return [0, 1, 2].every((block) => {
    const group = rows.filter((x) => x.block === block);
    const score = (cell) => group.find((x) => x.cell === cell)?.score;
    return (
      group.length === 4 &&
      ["smooth", "janky", "fast", "delayed"].every((cell) =>
        Number.isFinite(score(cell)),
      ) &&
      score("janky") - score("smooth") >= 5
    );
  });
}
function stats(values) {
  if (!values.length || !values.every(Number.isFinite)) return null;
  return {
    count: values.length,
    median: median(values),
    max: Math.max(...values),
  };
}
export function diagnostics({ sends, completed, state, diagnosticTrace }) {
  return {
    completion: stats(
      completed.map((t, i) => (t === null ? NaN : t - sends[i])),
    ),
    ready: stats(state.ready.map(([t], i) => t - state.receipts[i])),
    next: stats(state.next.map((t, i) => t - state.receipts[i])),
    trace: diagnosticTrace ?? null,
  };
}
function describe(base, other) {
  const r = compare(base, other, false, "A", "D");
  delete r.absolute;
  for (const k of ["slow", "motion", "tail"])
    if (r[k]) {
      delete r[k].decision;
      delete r[k].orderConflict;
    }
  return r;
}
function blockSamples(runs, block) {
  const all = runs.filter((x) => x.block === block);
  for (const attempt of [...new Set(all.map((x) => x.attempt))].sort(
    (a, b) => b - a,
  )) {
    const rows = all.filter((x) => x.attempt === attempt);
    if (
      rows.length === 4 &&
      new Set(rows.map((r) => r.result.mode)).size === 4 &&
      rows.every(
        (x) => x.result.valid && x.result.agree && x.result.correctness,
      )
    )
      return rows;
  }
  return [];
}
export function report(dir) {
  const load = (f) => JSON.parse(readFileSync(resolve(dir, f), "utf8"));
  const manifest = load("manifest.json"),
    files = readdirSync(dir);
  const records = files
    .filter((f) => /-[ABCD]\.json$/.test(f))
    .map((f) => {
      const [, block, attempt] = f.split("-");
      return { ...load(f), block: Number(block), attempt: Number(attempt) };
    })
    .sort((x, y) => x.block - y.block || x.attempt - y.attempt);
  const failures = files.filter((f) => f.endsWith("-failure.json"));
  const output = {
    verdict: "exploratory only",
    kind: manifest.kind,
    attempts: records.length,
    failures: failures.length,
    cells: {},
  };
  if (manifest.kind === "control")
    output.controls =
      !failures.length &&
      assessControls(records.map((x) => ({ ...x.result, block: x.block })));
  for (const cell of manifest.cells) {
    const runs = records.filter((x) => x.result.cell === cell);
    const errors = failures.filter((f) => f.startsWith(cell + "-")).map(load);
    if (
      errors.some((e) => e.kind !== "environment") ||
      runs.some(({ result: r }) => r.watchdog || (r.driver && !r.correctness))
    ) {
      output.cells[cell] = "workload failure";
      continue;
    }
    if (errors.length) {
      output.cells[cell] = "incomplete";
      continue;
    }
    if (manifest.kind === "diagnostic") {
      output.cells[cell] = Object.fromEntries(
        runs.map((r) => [
          r.result.mode,
          {
            valid: r.result.valid,
            environment: r.environment,
            ...diagnostics(r),
          },
        ]),
      );
      continue;
    }
    if (manifest.kind !== "matrix") {
      output.cells[cell] = runs.map((x) => ({ ...x.result, block: x.block }));
      continue;
    }
    const modes = { A: [], B: [], C: [], D: [] };
    const endpoints = {};
    for (let b = 0; b < 12; b++)
      for (const row of blockSamples(runs, b)) {
        const mode = row.result.mode;
        modes[mode].push(row.ref);
        if (row.result.endpoints)
          (endpoints[mode] ??= []).push(row.result.endpoints);
      }
    const { A, B, C, D } = modes;
    output.cells[cell] = Object.values(modes).some((x) => x.length !== 12)
      ? "incomplete"
      : {
          collector: compare(A, B, false, "A", "B"),
          display: compare(B, C, false, "B", "C"),
          total: compare(A, C, true),
          buildMode: describe(A, D),
          endpoints,
        };
  }
  return output;
}
export function pairedDiagnostics(offDir, onDir) {
  const manifests = [offDir, onDir].map((d) =>
    JSON.parse(readFileSync(resolve(d, "manifest.json"), "utf8")),
  );
  if (
    manifests.some(
      (m, i) => m.kind !== "diagnostic" || m.trace !== Boolean(i),
    ) ||
    JSON.stringify({ ...manifests[0], trace: true }) !==
      JSON.stringify(manifests[1])
  )
    throw Error("Unmatched diagnostic manifests");
  const off = report(offDir),
    on = report(onDir);
  const comparison = {};
  for (const cell of manifests[0].cells) {
    comparison[cell] = {};
    for (const mode of "ABCD") {
      const a = off.cells[cell]?.[mode],
        b = on.cells[cell]?.[mode];
      comparison[cell][mode] =
        !a?.valid ||
        !b?.valid ||
        !b.trace ||
        b.trace.lost ||
        !b.trace.events ||
        !a.environment ||
        JSON.stringify(a.environment) !== JSON.stringify(b.environment)
          ? "incomplete"
          : Object.fromEntries(
              ["completion", "ready", "next"].map((k) => [
                k,
                a[k] && b[k] ? b[k].median - a[k].median : null,
              ]),
            );
    }
  }
  return { off, on, traceMinusNoTrace: comparison };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(
    JSON.stringify(
      process.argv[3]
        ? pairedDiagnostics(process.argv[2], process.argv[3])
        : report(process.argv[2]),
      null,
      2,
    ),
  );
