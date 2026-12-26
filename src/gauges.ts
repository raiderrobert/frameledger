import type { Meter } from "./index.js";

export const gauges = [
  "frame",
  "peak",
  "jank",
  "click",
  "wait",
  "tasks",
  "nav",
] as const;

/** A built-in reading. */
export type Gauge = (typeof gauges)[number];

type Summary = ReturnType<Meter["summary"]>;

export interface Reading {
  value: string;
  detail: string;
  tone?: string;
  fraction?: number;
}

const ms = (n: number | null) =>
  n === null ? "—" : `${n.toFixed(n < 100 ? 1 : 0)} ms`;
const heat = (n: number, warn = 32, bad = 50) =>
  n >= bad ? "hot" : n >= warn ? "warm" : "";

export function read(gauge: Gauge, s: Summary, live: boolean): Reading {
  switch (gauge) {
    case "frame":
      return {
        value: ms(s.count ? s.gap : null),
        detail:
          "Latest animation callback gap, not GPU render time. The chart shows up to 48 gaps, capped at 100 ms.",
        tone: heat(s.gap),
      };
    case "peak":
      return {
        value: ms(s.count ? s.maxGap : null),
        detail: `Largest gap in the last ${s.count} intervals. The gauge fills at 100 ms.`,
        tone: heat(s.maxGap),
        fraction: s.maxGap / 100,
      };
    case "jank": {
      const late = s.gaps.filter((n) => n >= 50).length;
      const ratio = s.count ? late / s.count : 0;
      return {
        value: s.count ? `${(ratio * 100).toFixed(1)}%` : "—",
        detail: `${late} of ${s.count} recent callback gaps took at least 50 ms. The gauge fills at 10%.`,
        tone: heat(ratio, 0.001, 0.05),
        fraction: ratio * 10,
      };
    }
    case "click": {
      const missing =
        s.planned === 0
          ? "Motion only"
          : !s.events
            ? "N/A"
            : s.loss
              ? "Input loss"
              : s.unresolved
                ? "Unmatched"
                : "—";
      const bounds =
        s.lower === null
          ? ""
          : ` ≥104 ms: ${Math.floor(s.lower)}–${Math.ceil(s.upper!)}%.`;
      return {
        value: s.worst === null ? missing : ms(s.worst),
        detail:
          s.planned === 0
            ? "Motion only."
            : s.events
              ? `Slowest reported ${live ? "click" : "action"} through next paint. ${s.observed} measured, ${s.unknown} unknown.${bounds} Fast clicks may go unreported. Gauge: 200 ms.`
              : "Event Timing unavailable.",
        tone: heat(s.worst ?? 0, 104, 200),
        fraction: (s.worst ?? 0) / 200,
      };
    }
    case "wait": {
      const wait = s.groups.reduce<number | null>(
        (n, g) => Math.max(n ?? 0, g.wait),
        null,
      );
      return {
        value: wait === null ? (s.events ? "—" : "N/A") : ms(wait),
        detail:
          "Longest wait before processing among the timed events used for Click. A dash means no measurement.",
        tone: heat(wait ?? 0),
      };
    }
    case "tasks":
      return {
        value: s.tasks === null ? "N/A" : String(s.tasks),
        detail:
          s.tasks === null
            ? "Long Tasks API unavailable."
            : `Main-thread tasks of at least 50 ms since reset or focus. Longest: ${ms(s.longest || null)}. Gauge: 200 ms.`,
        tone: heat(s.longest, 50, 150),
        fraction: s.longest / 200,
      };
    case "nav":
      return {
        value: `${s.completed}/${s.intents}`,
        detail:
          "SvelteKit navigations completed / started since reset or focus. Canceled visits may not complete.",
        tone: s.completed < s.intents ? "warm" : "",
      };
  }
}
