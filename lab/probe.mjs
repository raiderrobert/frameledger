export function probe() {
  const data = {
    times: [],
    events: [],
    lost: false,
    invalid: false,
    supported: false,
  };
  const ids = new Map();
  function push(a, x) {
    if (a.length >= 20000) data.invalid = true;
    else a.push(x);
  }
  let request;
  function tick(t) {
    push(data.times, t);
    request = requestAnimationFrame(tick);
  }
  request = requestAnimationFrame(tick);
  const life = new AbortController();
  for (const k of ["blur", "pagehide", "freeze", "visibilitychange"])
    window.addEventListener(k, () => (data.invalid = true), {
      capture: k !== "blur",
      signal: life.signal,
    });
  if (document.hidden || !document.hasFocus()) data.invalid = true;
  function consume(entries) {
    for (const e of entries) {
      if (
        !e.interactionId ||
        !["click", "pointerdown", "pointerup", "keydown", "keyup"].includes(
          e.name,
        )
      )
        continue;
      if (ids.size >= 20000) {
        data.invalid = true;
        return;
      }
      if (!ids.has(e.interactionId)) ids.set(e.interactionId, ids.size + 1);
      push(data.events, [
        ids.get(e.interactionId),
        e.name === "click" || e.name === "keydown",
        e.startTime,
        e.duration,
      ]);
    }
  }
  let observer;
  if (
    PerformanceObserver.supportedEntryTypes.includes("event") &&
    window.PerformanceEventTiming &&
    "interactionId" in PerformanceEventTiming.prototype
  ) {
    observer = new PerformanceObserver((l, _, o) => {
      if (o?.droppedEntriesCount) data.lost = true;
      consume(l.getEntries());
    });
    observer.observe({ type: "event", durationThreshold: 16 });
    data.supported = true;
  }
  window.finishProbe = () => {
    cancelAnimationFrame(request);
    life.abort();
    if (observer) {
      consume(observer.takeRecords());
      observer.disconnect();
    }
    delete window.finishProbe;
    return data;
  };
}
export function reference(p, receipts, n) {
  const matches = new Map(),
    durations = new Map();
  let unresolved = false;
  for (const [id, primary, t, d] of p.events) {
    durations.set(id, Math.max(d, durations.get(id) ?? 0));
    if (!primary) continue;
    const i = receipts.indexOf(t);
    if (
      i < 0 ||
      receipts.lastIndexOf(t) !== i ||
      (matches.has(id) && matches.get(id) !== i)
    )
      unresolved = true;
    matches.set(id, i);
  }
  const values = Array(n).fill(null);
  for (const [id, d] of durations) {
    const i = matches.get(id);
    if (i === undefined || values[i] !== null) {
      unresolved = true;
      continue;
    }
    values[i] = d;
  }
  if (!p.supported || p.lost || p.invalid || unresolved) values.fill(null);
  const slow = values.filter((d) => d >= 104).length,
    unknown = values.filter((d) => d === null).length;
  return {
    values,
    unknown,
    slow,
    lower: (100 * slow) / n,
    upper: (100 * (slow + unknown)) / n,
    worst: unknown === n ? null : Math.max(...values.filter((x) => x !== null)),
    unresolved,
  };
}
export function gaps(times, start, end, T) {
  const samples = [];
  for (let i = 1; i < times.length; i++) {
    const left = times[i - 1],
      right = times[i];
    if (right <= left) return null;
    if (right > start && left < end)
      samples.push({
        left,
        right,
        d: right - left,
        w: Math.min(end, right) - Math.max(start, left),
      });
  }
  if (
    !samples.length ||
    samples[0].left > start ||
    samples.at(-1).right < end ||
    samples.at(-1).right > end + 5000
  )
    return null;
  const ranked = samples.map((x) => x.d).sort((a, b) => a - b);
  return {
    excess:
      100 *
      (1 -
        samples.reduce((s, x) => s + x.w * Math.min(1, T / x.d), 0) /
          (end - start)),
    p95: ranked[Math.ceil(0.95 * ranked.length) - 1],
    p95T: ranked[Math.ceil(0.95 * ranked.length) - 1] / T,
    max: ranked.at(-1),
    maxT: ranked.at(-1) / T,
    late: ranked.filter((x) => x > 1.5 * T).length,
    count: ranked.length,
  };
}
