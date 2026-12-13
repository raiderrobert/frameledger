import { it, expect } from "vitest";
import { reference, gaps } from "../lab/probe.mjs";
import { compare, assessControls } from "../lab/report.mjs";
it("does not impute censored actions or ignore unresolved groups", () => {
  const p = {
    supported: true,
    witnesses: [
      [0, 21],
      [2, 23],
      [2, 46],
    ],
    events: [
      [3, 2, 23, 40],
      [3, 0, 21, 112],
    ],
  };
  expect(reference(p, [23, 46], 2)).toMatchObject({
    lower: 50,
    upper: 100,
    worst: 112,
  });
  p.events.push([9, 1, 44, 24]);
  expect(reference(p, [23, 46], 2).unknown).toBe(2);
  expect(gaps([0, 10, 30, 70], 20, 50, 10)?.excess).toBeCloseTo(
    (100 * 20) / 30,
  );
});
it("does not clear tails or missing values on a favorable median", () => {
  const base = Array.from({ length: 12 }, () => ({
    excess: 2,
    p95T: 1,
    max: 40,
  }));
  const tail = base.map((v, i) => (i ? v : { ...v, max: 250 }));
  expect(compare(base, tail, true).absolute).toBe("fail");
  const a = base.map(() => ({ lower: 0, upper: 5, unknown: 2, worst: 88 }));
  expect(compare(a, a, true)).toMatchObject({
    absolute: "inconclusive",
    slow: { decision: "inconclusive" },
  });
});
it("requires three controls and the motion delta on each repeat", () => {
  const ok = ["smooth", "janky", "fast", "delayed"].map((cell, i) => ({
    cell,
    valid: true,
    agree: true,
    controlOK: true,
    correctness: true,
    score: [1, 6, 0, 8][i],
  }));
  expect(assessControls(ok)).toBe(false);
  const repeats = () =>
    [0, 1, 2].flatMap((block) => ok.map((x) => ({ ...x, block })));
  expect(assessControls(repeats())).toBe(true);
  ok[1].score = 5;
  expect(assessControls(repeats())).toBe(false);
});
