import { actions, blank, limit, parse, type Capture } from "./core.js";
export {
  actions,
  cadence,
  motion,
  scoreMotion,
  parse,
  type Capture,
} from "./core.js";
const kinds = ["pointerdown", "pointerup", "click", "keydown", "keyup"];
function toolbarInput(target: EventTarget | null) {
  let node = target;
  while (node instanceof Element) {
    if (node.closest("[data-frameledger]")) return true;
    const root = node.getRootNode();
    node = root instanceof ShadowRoot ? root.host : null;
  }
  return false;
}
export function start(planned?: number) {
  let r = blank(planned);
  let enabled = true,
    taskCount = 0,
    longest = 0,
    active = false,
    disposed = false,
    frame = 0,
    ordinal = 0,
    gap = 0,
    previous: number | undefined;
  let epoch = performance.now();
  const rolling = planned === undefined;
  let ledgerStart = epoch;
  function resetInputs(t: number) {
    ledgerStart = t;
    ordinal = 0;
    r.planned = 0;
    r.receipts = [];
    r.entries = [];
    ids.clear();
  }
  let live = new AbortController();
  const ids = new Map<number, number>();
  const ignored: [number, number][] = [];
  const drains: (() => void)[] = [];
  const overflow = () => {
    r.overflow = Math.min(1e9, r.overflow + 1);
  };
  function append<T>(a: T[], x: T) {
    if (a.length < limit) a.push(x);
    else if (!rolling) overflow();
    else if (a === r.receipts || a === r.entries)
      resetInputs(performance.now());
    else {
      a.splice(0, limit / 2);
      a.push(x);
    }
  }
  function tick(t: number) {
    if (!active) return;
    if (t >= epoch) {
      if (previous !== undefined) {
        if (t <= previous) {
          if (rolling) r.ticks = [];
          else r.invalid = true;
          gap = 0;
        } else gap = t - previous;
      }
      previous = t;
      if (rolling && r.ticks.length >= 241) r.ticks.splice(0, 120);
      append(r.ticks, t - epoch);
    }
    frame = requestAnimationFrame(tick);
  }
  function input(e: Event) {
    if (!active || !e.isTrusted || e.timeStamp < epoch || planned === 0) return;
    const k = kinds.indexOf(e.type);
    if (toolbarInput(e.target)) {
      if (ignored.length >= 96) ignored.shift();
      ignored.push([k, e.timeStamp]);
      return;
    }
    if (rolling) {
      if (k >= 3) return;
      if (ordinal >= 200) resetInputs(e.timeStamp);
    }
    if (
      k === 3 &&
      ((e as KeyboardEvent).repeat || (e as KeyboardEvent).isComposing)
    ) {
      r.invalid = true;
      return;
    }
    if (k === 3 || k === 2) ordinal++;
    const n = k < 2 ? ordinal + 1 : ordinal;
    if (!n || n > (planned ?? 200)) {
      overflow();
      return;
    }
    if (planned === undefined) r.planned = Math.max(r.planned, n);
    append(r.receipts, [n, k, e.timeStamp - epoch]);
  }
  function observe(type: string, add: (e: PerformanceEntry) => void) {
    try {
      if (!PerformanceObserver.supportedEntryTypes.includes(type)) return false;
      const consume = (entries: PerformanceEntry[]) => {
        for (const e of entries) if (e.startTime >= epoch) add(e);
      };
      const observer = new PerformanceObserver(
        (list, _, info?: { droppedEntriesCount?: number }) => {
          if (!active) return;
          if (type === "event" && info?.droppedEntriesCount)
            r.historyDrops = Math.min(1e9, info.droppedEntriesCount);
          consume(list.getEntries());
        },
      );
      const config =
        type === "event" ? { type, durationThreshold: 16 } : { type };
      observer.observe(config);
      drains.push(() => {
        try {
          consume(observer.takeRecords());
        } catch {
          if (type === "event") r.loss = true;
        } finally {
          observer.disconnect();
        }
      });
      return true;
    } catch {
      return false;
    }
  }
  function begin() {
    if (
      !enabled ||
      disposed ||
      active ||
      document.hidden ||
      !document.hasFocus()
    )
      return;
    r = blank(planned);
    epoch = performance.now();
    ledgerStart = epoch;
    ids.clear();
    ordinal = gap = taskCount = longest = 0;
    previous = undefined;
    active = true;
    r.events =
      planned !== 0 &&
      typeof PerformanceEventTiming !== "undefined" &&
      "interactionId" in PerformanceEventTiming.prototype &&
      observe("event", (entry) => {
        const e = entry as PerformanceEventTiming,
          k = kinds.indexOf(e.name);
        if (
          k < 0 ||
          !e.interactionId ||
          e.startTime < ledgerStart ||
          (rolling && k >= 3) ||
          (e.target
            ? toolbarInput(e.target)
            : ignored.some(([kind, t]) => kind === k && t === e.startTime))
        )
          return;
        if (!ids.has(e.interactionId)) {
          if (ids.size >= limit) {
            if (rolling) resetInputs(performance.now());
            else overflow();
            return;
          }
          ids.set(e.interactionId, ids.size + 1);
        }
        append(r.entries, [
          ids.get(e.interactionId)!,
          k,
          e.startTime - epoch,
          e.duration,
          e.processingStart - e.startTime,
          e.processingEnd - e.processingStart,
        ]);
      });
    if (
      observe("longtask", (e) => {
        taskCount++;
        longest = Math.max(longest, e.duration);
        append(r.longTasks, [e.startTime - epoch, e.duration]);
        r.tasks = r.longTasks.length;
      })
    )
      r.tasks = 0;
    if (
      observe("long-animation-frame", (entry) => {
        const e = entry as PerformanceEntry & {
          blockingDuration?: number;
          renderStart?: number;
          styleAndLayoutStart?: number;
        };
        const relative = (t?: number) => (t && t >= epoch ? t - epoch : null);
        append(r.longFrames, [
          e.startTime - epoch,
          e.duration,
          e.blockingDuration ?? null,
          relative(e.renderStart),
          relative(e.styleAndLayoutStart),
        ]);
        r.frames = r.longFrames.length;
      })
    )
      r.frames = 0;
    frame = requestAnimationFrame(tick);
  }
  function halt() {
    active = false;
    cancelAnimationFrame(frame);
    for (const drain of drains.splice(0)) drain();
    ids.clear();
    ignored.length = 0;
  }
  function interrupt() {
    if (active) {
      r.invalid = true;
      halt();
    }
  }
  function resume() {
    if (planned === undefined) begin();
  }
  function listen(target: EventTarget, type: string, fn: (e: Event) => void) {
    target.addEventListener(type, fn, {
      signal: live.signal,
      capture: type !== "blur",
      passive: true,
    });
  }
  function connect() {
    for (const kind of rolling ? kinds.slice(0, 3) : kinds)
      listen(window, kind, input);
    for (const type of ["pagehide", "blur"]) listen(window, type, interrupt);
    listen(document, "freeze", interrupt);
    for (const type of ["pageshow", "focus"]) listen(window, type, resume);
    listen(document, "resume", resume);
    listen(document, "visibilitychange", () =>
      document.hidden ? interrupt() : resume(),
    );
    begin();
    if (!active) r.invalid = true;
  }
  connect();
  function dispose() {
    halt();
    live.abort();
    disposed = true;
    r = blank();
    previous = undefined;
    gap = 0;
  }
  return {
    dispose,
    setLive(on: boolean) {
      if (!rolling || disposed) return;
      enabled = on;
      halt();
      live.abort();
      r = blank();
      gap = taskCount = longest = 0;
      if (on) {
        live = new AbortController();
        connect();
      }
    },
    get origin() {
      return epoch;
    },
    navigation(done: boolean) {
      if (active) {
        if (rolling && done && r.completed >= r.intents) return;
        const k = done ? "completed" : "intents";
        r[k] = Math.min(1e9, r[k] + 1);
      }
    },
    summary() {
      const tail = r.ticks.slice(-121);
      const gaps = tail.slice(1).map((t, i) => t - tail[i]);
      return {
        active,
        planned,
        loss: r.loss,
        invalid: r.invalid || !!r.overflow,
        gap,
        gaps,
        maxGap: Math.max(0, ...gaps),
        count: gaps.length,
        tasks: r.tasks === null ? null : taskCount,
        longest,
        intents: r.intents,
        completed: r.completed,
        events: r.events,
        ...actions(r),
      };
    },
    seal(): Capture {
      if (disposed) throw Error("Already disposed");
      halt();
      live.abort();
      const result = parse(JSON.stringify(r));
      disposed = true;
      r = blank();
      return result;
    },
  };
}
export type Meter = ReturnType<typeof start>;
export function download(capture: Capture) {
  const data = parse(JSON.stringify(capture));
  const a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob([JSON.stringify(data)], { type: "application/json" }),
    );
  a.href = url;
  a.download = "frameledger.json";
  try {
    a.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
