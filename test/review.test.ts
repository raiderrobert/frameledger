import { it, expect } from "vitest";
import { blank, parse, scoreMotion } from "../src/core.js";
import { reference, gaps, agrees } from "../lab/probe.mjs";
import {
  compare,
  report,
  assessControls,
  diagnostics,
} from "../lab/report.mjs";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
it("accepts all bounded numeric rows even past four million characters", () => {
  const a = 1.2345678901234567,
    r = blank(200);
  r.ticks = Array.from({ length: 20000 }, (_, i) => a * i);
  r.longFrames = Array(20000).fill([a, a, a, a, a]);
  r.frames = 20000;
  r.longTasks = Array(20000).fill([a, a]);
  r.tasks = 20000;
  r.entries = Array(20000).fill([20000, 2, a, a, a, a]);
  r.receipts = Array(20000).fill([200, 2, a]);
  const json = JSON.stringify(r);
  expect(json.length).toBeGreaterThan(4000000);
  expect(parse(json).entries.length).toBe(20000);
  const pre = Array(20000).fill(a);
  expect(
    scoreMotion(
      JSON.stringify({
        capture: r,
        pre,
        post: pre,
        start: 0,
        end: 10,
        period: a,
      }),
    )?.max,
  ).toBeCloseTo(a);
});
it("uses pointer and key release witnesses even without a primary timing entry", () => {
  const p = {
    supported: true,
    events: [
      [4, 0, 12, 104],
      [7, 4, 35, 40],
    ],
    witnesses: [
      [0, 12],
      [1, 13],
      [2, 15],
      [3, 30],
      [4, 35],
    ],
  };
  expect(reference(p, [15, 30], 2).values).toEqual([104, 40]);
  p.events.push([9, 1, 13, 24]);
  expect(reference(p, [15, 30], 2).values).toEqual([null, 40]);
});
it("retains raw gaps and checks all endpoints", () => {
  const raw = gaps([1, 10, 15], 2, 15, null);
  expect(raw).toMatchObject({
    count: 2,
    p95: 9,
    max: 9,
    excess: null,
    p95T: null,
  });
  const m = gaps([1, 10, 15], 2, 15, 9);
  for (const key of ["late", "p95", "p95T", "maxT"])
    expect(agrees(m, { ...m, [key]: 10 }, true)).toBe(false);
  const a = {
    values: [null],
    unknown: 1,
    lower: 0,
    upper: 100,
    unresolved: false,
    lost: false,
    invalid: false,
    supported: true,
  };
  const b = { groups: [], unknown: 1, lower: 0, upper: 100, unresolved: false };
  expect(
    agrees(a, b, false, { events: true, loss: true, invalid: false }),
  ).toBe(false);
});
it("pairs repetitions by block and not filesystem order", () => {
  const rows = [0, 1, 2].flatMap((block) =>
    ["smooth", "janky", "fast", "delayed"].map((cell, i) => ({
      cell,
      block,
      controlOK: true,
      correctness: true,
      agree: true,
      valid: true,
      score: [block, 5 + block, 0, 8][i],
    })),
  );
  [rows[1], rows[9]] = [rows[9], rows[1]];
  expect(assessControls(rows)).toBe(true);
  rows[0].block = 1;
  expect(assessControls(rows)).toBe(false);
});
it("does not mix partial attempts, apply gates to build mode or spread failures", () => {
  const dir = mkdtempSync(join(tmpdir(), "ledger-"));
  const put = (k, x) =>
    writeFileSync(join(dir, k + ".json"), JSON.stringify(x));
  try {
    put("manifest", { kind: "matrix", cells: ["smooth", "list", "canvas"] });
    put("canvas-0-0-A-failure", { failed: true });
    for (const cell of ["smooth", "list"])
      for (let i = 0; i < 12; i++)
        for (const mode of "ABCD") {
          const row = {
            result: { mode, cell, valid: true, agree: true, correctness: true },
            ref: { excess: 0, max: 20, p95T: 1 },
          };
          if (cell === "list" && i === 1 && mode === "A") {
            put("list-1-1-A", row);
            row.result.valid = false;
          }
          put(cell + "-" + i + "-0-" + mode, row);
        }
    const cells = report(dir).cells;
    expect(cells.canvas).toBe("workload failure");
    expect(cells.list).toBe("incomplete");
    expect(cells.smooth.buildMode.motion.decision).toBeUndefined();
    expect(cells.smooth.buildMode.absolute).toBeUndefined();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
it("demotes order conflicts and summarizes trace and completion separately", () => {
  const a = Array(12).fill({ excess: 5, p95T: 1, max: 10 });
  const b = a.map((x, i) => ({ ...x, excess: [7, 3, 3, 7][i % 4] }));
  expect(compare(a, b, true).motion).toMatchObject({
    orderConflict: true,
    decision: "investigate",
  });
  const data = diagnostics({
    sends: [0],
    completed: [10],
    state: { receipts: [100], ready: [[120]], next: [130] },
    diagnosticTrace: { duration: 7, lost: false, events: 1 },
  });
  expect(data).toMatchObject({
    completion: { median: 10 },
    ready: { median: 20 },
    next: { median: 30 },
    trace: { duration: 7 },
  });
});
