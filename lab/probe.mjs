export function probe() {
  const data = {
    times: [],
    events: [],
    witnesses: [],
    historyDrops: 0,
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
  const kinds = ["pointerdown", "pointerup", "click", "keydown", "keyup"];
  for (const [kind, type] of kinds.entries())
    window.addEventListener(
      type,
      (e) => {
        if (e.isTrusted) push(data.witnesses, [kind, e.timeStamp]);
      },
      { capture: true, passive: true, signal: life.signal },
    );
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
        kinds.indexOf(e.name),
        e.startTime,
        e.duration,
      ]);
    }
  }
  let observer;
  if (
    window.PerformanceObserver &&
    PerformanceObserver.supportedEntryTypes.includes("event") &&
    window.PerformanceEventTiming &&
    "interactionId" in PerformanceEventTiming.prototype
  ) {
    observer = new PerformanceObserver((l, _, o) => {
      if (o?.droppedEntriesCount) data.historyDrops = o.droppedEntriesCount;
      consume(l.getEntries());
    });
    try {
      observer.observe({ type: "event", durationThreshold: 16 });
      data.supported = true;
    } catch {
      observer.disconnect();
      observer = undefined;
    }
  }
  window.finishProbe = () => {
    cancelAnimationFrame(request);
    life.abort();
    if (observer) {
      try {
        consume(observer.takeRecords());
      } catch {
        data.lost = true;
      } finally {
        observer.disconnect();
      }
    }
    delete window.finishProbe;
    return data;
  };
}
export function reference(p, receipts, n) {
  const owners = new Map(),
    peaks = new Map(),
    byAction = Array.from({ length: n }, () => new Set());
  let unresolved = false;
  const witnesses = [];
  let ordinal = 0;
  for (const [kind, t] of p.witnesses) {
    if (kind === 2 || kind === 3) ordinal++;
    witnesses.push({ kind, t, i: kind < 2 ? ordinal : ordinal - 1 });
  }
  for (const [id, kind, t, d] of p.events) {
    if (!id) continue;
    peaks.set(id, Math.max(d, peaks.get(id) ?? 0));
    const hits = witnesses.filter((w) => w.kind === kind && w.t === t);
    if (!hits.length) unresolved = true;
    for (const { i } of hits) {
      if (!byAction[i]) {
        unresolved = true;
        continue;
      }
      if (!owners.has(id)) owners.set(id, new Set());
      owners.get(id).add(i);
      byAction[i].add(id);
    }
  }
  const values = byAction.map((ids, i) => {
    const primary = witnesses.filter(
      (w) => w.i === i && (w.kind === 2 || w.kind === 3),
    );
    if (
      !p.supported ||
      p.lost ||
      p.invalid ||
      unresolved ||
      ids.size !== 1 ||
      primary.length !== 1 ||
      primary[0].t !== receipts[i]
    )
      return null;
    const [id] = ids;
    return owners.get(id).size === 1 ? peaks.get(id) : null;
  });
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
    lost: !!p.lost,
    invalid: !!p.invalid,
    supported: p.supported,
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
    excess: T
      ? 100 *
        (1 -
          samples.reduce((s, x) => s + x.w * Math.min(1, T / x.d), 0) /
            (end - start))
      : null,
    p95: ranked[Math.ceil(0.95 * ranked.length) - 1],
    p95T: T ? ranked[Math.ceil(0.95 * ranked.length) - 1] / T : null,
    max: ranked.at(-1),
    maxT: T ? ranked.at(-1) / T : null,
    late: T ? ranked.filter((x) => x > 1.5 * T).length : null,
    count: ranked.length,
  };
}
export function agrees(ref, own, moving, r) {
  if (!ref || !own) return false;
  if (moving)
    return ["excess", "p95", "p95T", "max", "maxT", "late", "count"].every(
      (k) => Number.isFinite(ref[k]) && Math.abs(ref[k] - own[k]) < 1e-6,
    );
  return (
    ref.invalid === r.invalid &&
    ref.lost === r.loss &&
    ref.supported === r.events &&
    ["unknown", "lower", "upper", "unresolved"].every(
      (k) => ref[k] === own[k],
    ) &&
    ref.values.every(
      (x, i) =>
        x === (own.groups.find((g) => g.ordinal === i + 1)?.duration ?? null),
    )
  );
}
