import { it, expect } from "vitest";
import {
  cadence,
  motion,
  actions,
  parse,
  blank,
  scoreMotion,
} from "../src/core.js";
import { contrast, summary } from "../lab/stats.mjs";
it("keeps cadence fixed and rejects unstable clocks", () => {
  const a = Array(300).fill(10);
  expect(cadence(a, a, 10)).toBe(10);
  for (const b of [
    a.slice(0, 199),
    a.map(() => 10.4),
    a.map((x, i) => (i % 3 ? x : 15)),
  ])
    expect(cadence(a, b, 10)).toBeNull();
});
it("weights only overlaps, keeps the full tail and refuses missing edges", () => {
  expect(motion([0, 10, 20, 40, 80, 90], 0, 90, 10)?.excess).toBeCloseTo(
    44.444,
  );
  expect(motion([40, 80], 70, 80, 10)).toMatchObject({
    excess: 75,
    max: 40,
    p95T: 4,
  });
  expect(motion([0, 1200], 0, 1200, 10)?.max).toBe(1200);
  expect(motion([10, 20], 0, 20, 10)).toBeNull();
  expect(motion([0, 10, 10, 20], 0, 20, 10)).toBeNull();
});
it("scores only complete, calibrated motion envelopes", () => {
  const capture = blank(0);
  capture.ticks = [0, 10, 20, 30];
  const pre = Array(210).fill(10);
  const envelope = { capture, pre, post: pre, period: 10, start: 1, end: 29 };
  expect(scoreMotion(JSON.stringify(envelope))?.count).toBe(3);
  expect(scoreMotion(JSON.stringify({ ...envelope, post: [] }))).toBeNull();
  expect(() =>
    scoreMotion(JSON.stringify({ ...envelope, route: "secret" })),
  ).toThrow();
  capture.invalid = true;
  expect(scoreMotion(JSON.stringify(envelope))).toBeNull();
});
it("groups late ids and treats missing evidence as unknown", () => {
  const r = blank(40);
  r.events = true;
  r.receipts = Array.from({ length: 40 }, (_, i) => [i + 1, 2, 100 + i * 1000]);
  r.entries = r.receipts
    .slice(0, 37)
    .map(([n, k, t]) => [n, k, t, n < 3 ? 104 : 32, 24, 60]);
  r.entries.push([1, 2, 100, 112, 24, 60], [0, 2, 100, 200, 0, 0]);
  expect(actions(r)).toMatchObject({
    lower: 5,
    upper: 12.5,
    worst: 112,
    censored: 3,
    observed: 37,
  });
  expect(actions(r).groups[0]).toMatchObject({
    wait: 24,
    dispatch: 60,
    residual: 28,
  });
  r.loss = true;
  expect(actions(r).upper).toBe(100);
  r.events = false;
  expect(actions(r).unsupported).toBe(40);
});
it("rejects unapproved fields, oversized captures and unsafe numbers", () => {
  const r = blank(1);
  expect(parse(JSON.stringify(r))).toEqual(r);
  for (const change of [
    { url: "private" },
    { v: 2 },
    { ticks: Array(20001).fill(1) },
    { entries: [[1, 2, 3, "secret", 1, 2]] },
    { ticks: [null] },
    { receipts: [[1, 9, 0]] },
  ])
    expect(() => parse(JSON.stringify({ ...r, ...change }))).toThrow();
  expect(() =>
    parse(JSON.stringify(r).replace('"threshold":16', '"threshold":1e999')),
  ).toThrow();
});
it("rejects ambiguous ownership, uses trustworthy peaks and never bridges loss", () => {
  const r = blank(2);
  r.events = true;
  r.receipts = [
    [1, 2, 100],
    [2, 2, 100],
  ];
  r.entries = [[1, 2, 100, 120, 1, 90]];
  expect(actions(r)).toMatchObject({ unknown: 2, ambiguous: 2 });
  r.receipts[1][2] = 200;
  r.entries.push([1, 2, 200, 128, 1, 2]);
  expect(actions(r).ambiguous).toBe(2);
  r.entries[1][0] = 2;
  expect(actions(r).slow).toBe(2);
  r.entries.push([3, 2, 400, 104, 1, 2]);
  expect(actions(r).lost).toBe(2);
  expect(motion([0, 6001], 0, 1000, 10)).toBeNull();
});
it("validates the numeric diagnostic schema", () => {
  const r = blank(1);
  r.tasks = 1;
  r.longTasks = [[12, 210]];
  r.frames = 1;
  r.longFrames = [[12, 210, 150, null, 170]];
  expect(parse(JSON.stringify(r))).toEqual(r);
  for (const change of [
    { longTasks: [[3, -1]] },
    { frames: null },
    { longFrames: [[3, 4, 5, 6, "secret"]] },
  ])
    expect(() => parse(JSON.stringify({ ...r, ...change }))).toThrow();
});
it("pairs runs conservatively", () => {
  const a = Array(12).fill([0, 5]),
    b = Array(12).fill([2.5, 5]);
  expect(contrast(a, b, 2.5).interval).toEqual([-2.5, 5]);
  expect(summary(Array.from({ length: 12 }, (_, i) => i + 1))).toMatchObject({
    median: 6.5,
    q1: 3,
    q3: 9,
    mad: 3,
  });
  expect(() => contrast([], [], 1)).toThrow();
});
