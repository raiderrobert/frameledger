export const limit = 20000;
const captureBytes = 1024 + limit * 32 * (1 + 3 + 6 + 5 + 2);
type Frame = [number, number, number | null, number | null, number | null];
type Receipt = [number, number, number];
type Entry = [number, number, number, number, number, number];
export function blank(planned = 0) {
  if (!Number.isInteger(planned) || planned < 0 || planned > 200)
    throw RangeError();
  return {
    v: 1,
    threshold: 16,
    planned,
    events: false,
    loss: false,
    historyDrops: 0,
    overflow: 0,
    invalid: false,
    ticks: [] as number[],
    receipts: [] as Receipt[],
    entries: [] as Entry[],
    tasks: null as number | null,
    frames: null as number | null,
    longFrames: [] as Frame[],
    longTasks: [] as [number, number][],
    intents: 0,
    completed: 0,
  };
}
export type Capture = ReturnType<typeof blank>;
export function parse(json: string): Capture {
  if (json.length > captureBytes) throw RangeError();
  const r = JSON.parse(json);
  const num = (x: number) =>
    Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER;
  const int = (x: number, n = limit) => num(x) && Number.isInteger(x) && x <= n;
  const array = (a: any, fn: (x: any) => boolean) =>
    Array.isArray(a) && a.length <= limit && a.every(fn);
  if (
    !r ||
    Object.keys(r).length !== Object.keys(blank()).length ||
    !Object.keys(blank()).every((k) => Object.hasOwn(r, k)) ||
    r.v !== 1 ||
    r.threshold !== 16 ||
    !int(r.planned, 200) ||
    ![r.events, r.loss, r.invalid].every((x) => typeof x === "boolean") ||
    ![r.tasks, r.frames].every((x) => x === null || int(x, 1e9)) ||
    ![r.historyDrops, r.overflow, r.intents, r.completed].every((x) =>
      int(x, 1e9),
    ) ||
    !array(
      r.longFrames,
      (x) =>
        Array.isArray(x) &&
        x.length === 5 &&
        num(x[0]) &&
        num(x[1]) &&
        x.slice(2).every((y) => y === null || num(y)),
    ) ||
    !array(r.longTasks, (x) => array(x, num) && x.length === 2) ||
    r.longFrames.length !== (r.frames ?? 0) ||
    r.longTasks.length !== (r.tasks ?? 0) ||
    !array(r.ticks, num) ||
    !array(
      r.receipts,
      (x) =>
        array(x, num) &&
        x.length === 3 &&
        int(x[0], r.planned) &&
        x[0] > 0 &&
        int(x[1], 4),
    ) ||
    !array(
      r.entries,
      (x) => array(x, num) && x.length === 6 && int(x[0]) && int(x[1], 4),
    )
  )
    throw Error("Invalid capture");
  return r;
}
export function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y),
    i = s.length >> 1;
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
}
export function cadence(pre: number[], post: number[], period: number) {
  function valid(a: number[]) {
    const m = median(a);
    return (
      period > 0 &&
      Number.isFinite(period) &&
      a.length >= 200 &&
      a.every((x) => x > 0 && Number.isFinite(x)) &&
      Math.abs(m - period) <= period * 0.05 &&
      a.filter((x) => Math.abs(x - m) <= m * 0.1).length >= 0.9 * a.length
    );
  }
  return valid(pre) &&
    valid(post) &&
    Math.abs(median(pre) - median(post)) <= 0.03 * median(pre)
    ? median(pre)
    : null;
}
export function motion(ticks: number[], start: number, end: number, T: number) {
  if (!(
    T > 0 &&
    Number.isFinite(T) &&
    end > start &&
    ticks.length >= 2 &&
    ticks[0] <= start &&
    ticks.at(-1)! >= end
  ))
    return null;
  let excess = 0,
    late = 0;
  const gaps: number[] = [];
  for (let i = 1; i < ticks.length; i++) {
    const a = ticks[i - 1],
      b = ticks[i],
      g = b - a,
      w = Math.min(b, end) - Math.max(a, start);
    if (!(g > 0 && Number.isFinite(g))) return null;
    if (w > 0) {
      if (a < end && b > end + 5000) return null;
      gaps.push(g);
      excess += w * Math.max(0, 1 - T / g);
      if (g > 1.5 * T) late++;
    }
  }
  gaps.sort((a, b) => a - b);
  const p95 = gaps[Math.ceil(0.95 * gaps.length) - 1],
    max = gaps.at(-1)!;
  return {
    excess: (100 * excess) / (end - start),
    count: gaps.length,
    late,
    p95,
    max,
    p95T: p95 / T,
    maxT: max / T,
  };
}
export function scoreMotion(json: string) {
  if (json.length > captureBytes + limit * 64 + 1024) throw RangeError();
  const record = JSON.parse(json);
  if (!record || Object.keys(record).length !== 6)
    throw Error("Invalid motion record");
  const { capture, pre, post, start, end, period } = record;
  const positive = (n: number) => Number.isFinite(n) && n > 0;
  if (
    ![pre, post].every(
      (a) => Array.isArray(a) && a.length <= limit && a.every(positive),
    ) ||
    !positive(period) ||
    !Number.isFinite(start) ||
    start < 0 ||
    !Number.isFinite(end) ||
    end <= start
  )
    throw Error("Invalid motion record");
  const data = parse(JSON.stringify(capture));
  const T = cadence(pre, post, period);
  return T && !data.invalid && !data.overflow
    ? motion(data.ticks, start, end, T)
    : null;
}
export function actions(r: Capture) {
  const groups = [],
    n = r.planned;
  let slow = 0,
    censored = 0,
    ambiguous = 0,
    unsupported = 0,
    lost = 0,
    missing = 0;
  const ids = new Map<number, Set<number>>(),
    owners = new Map<number, Set<number>>(),
    wins = new Map<number, Entry>(),
    verified = new Map<number, number>();
  const names = ["pointerdown", "pointerup", "click", "keydown", "keyup"];
  const byKind = Array.from(
    { length: 5 },
    () => new Map<number, Set<number>>(),
  );
  for (const [i, k, t] of r.receipts) {
    if (k === 2 || k === 3) verified.set(i, (verified.get(i) ?? 0) + 1);
    const map = byKind[k];
    if (!map.has(t)) map.set(t, new Set());
    map.get(t)!.add(i);
  }
  let unresolved = false;
  for (const e of r.entries) {
    const [id, k, t, d, w] = e;
    if (!id) continue;
    const a = wins.get(id);
    if (
      !a ||
      d > a[3] ||
      (d === a[3] &&
        (t < a[2] ||
          (t === a[2] && (w < a[4] || (w === a[4] && names[k] < names[a[1]])))))
    )
      wins.set(id, e);
    const matches = byKind[k].get(t);
    if (!matches) {
      unresolved = true;
      continue;
    }
    if (!owners.has(id)) owners.set(id, new Set());
    for (const i of matches) {
      owners.get(id)!.add(i);
      if (!ids.has(i)) ids.set(i, new Set());
      ids.get(i)!.add(id);
    }
  }
  for (let i = 1; i <= n; i++) {
    if (!r.events) {
      unsupported++;
      continue;
    }
    if (r.loss || r.invalid || r.overflow || unresolved) {
      lost++;
      continue;
    }
    if (!verified.has(i)) {
      missing++;
      continue;
    }
    const set = ids.get(i);
    if (verified.get(i) !== 1 || (set && set.size > 1)) {
      ambiguous++;
      continue;
    }
    if (!set) {
      censored++;
      continue;
    }
    const id = [...set][0];
    if (owners.get(id)!.size !== 1) {
      ambiguous++;
      continue;
    }
    const [, , , duration, wait, dispatch] = wins.get(id)!;
    if (duration >= 104) slow++;
    groups.push({
      ordinal: i,
      duration,
      wait,
      dispatch,
      residual: Math.max(0, duration - wait - dispatch),
      clamped: duration < wait + dispatch,
      rounded: true,
    });
  }
  const observed = groups.length,
    unknown = n - observed;
  return {
    groups,
    unresolved,
    observed,
    slow,
    censored,
    ambiguous,
    unsupported,
    lost,
    missing,
    unknown,
    worst: observed ? Math.max(...groups.map((g) => g.duration)) : null,
    lower: n ? (100 * slow) / n : null,
    upper: n ? (100 * (slow + unknown)) / n : null,
  };
}
