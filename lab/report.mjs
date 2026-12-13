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
    return {
      ...result,
      order: { lower, upper },
      orderConflict: lower.some((v, i) => v > margin && upper[1 - i] < -margin),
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
  const by = (name) => rows.filter((x) => x.cell === name);
  return (
    ["smooth", "janky", "fast", "delayed"].every((n) => by(n).length === 3) &&
    by("janky").every((r, i) => r.score - by("smooth")[i].score >= 5)
  );
}
export function report(dir) {
  const load = (f) => JSON.parse(readFileSync(resolve(dir, f), "utf8"));
  const manifest = load("manifest.json");
  const files = readdirSync(dir);
  const records = files.filter((f) => /-[ABCD]\.json$/.test(f)).map(load);
  const results = records.map((r) => r.result);
  const output = {
    verdict: "exploratory only",
    kind: manifest.kind,
    attempts: results.length,
    failures: files.filter((f) => f.endsWith("-failure.json")).length,
    cells: {},
  };
  if (manifest.kind === "control") output.controls = assessControls(results);
  for (const cell of manifest.cells) {
    const runs = records.filter((r) => r.result.cell === cell);
    if (
      runs.some(({ result: r }) => r.watchdog || (r.driver && !r.correctness))
    ) {
      output.cells[cell] = "workload failure";
      continue;
    }
    if (manifest.kind !== "matrix") {
      output.cells[cell] = runs.map((x) => x.result);
      continue;
    }
    const modes = { A: [], B: [], C: [], D: [] };
    for (let i = 0; i < 12; i++) {
      const names = files.filter(
        (f) => f.startsWith(cell + "-" + i + "-") && /-[ABCD]\.json$/.test(f),
      );
      for (const mode of Object.keys(modes)) {
        const name = names
          .filter((f) => f.endsWith("-" + mode + ".json"))
          .sort()
          .at(-1);
        if (!name) continue;
        const r = load(name);
        if (r.result.valid && r.result.agree) modes[mode].push(r.ref);
      }
    }
    const { A, B, C, D } = modes;
    output.cells[cell] =
      Object.values(modes).some((x) => x.length !== 12) || output.failures
        ? "incomplete"
        : {
            collector: compare(A, B, false, "A", "B"),
            display: compare(B, C, false, "B", "C"),
            total: compare(A, C, true),
            buildMode: compare(A, D, false, "A", "D"),
          };
  }
  return output;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(report(process.argv[2]), null, 2));
