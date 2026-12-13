import type { Meter } from "./index.js";
export function attach(meter: Meter) {
  const host = document.createElement("div");
  host.setAttribute("role", "note");
  host.setAttribute(
    "aria-label",
    "Frameledger: local callback and interaction timing",
  );
  host.style.cssText =
    "all:initial;position:fixed;right:8px;bottom:8px;z-index:2147483647;pointer-events:none;user-select:none;max-width:calc(100vw - 16px)";
  const panel = document.createElement("div");
  panel.style.cssText =
    "box-sizing:border-box;width:34ch;min-height:48px;max-width:100%;padding:6px 10px;background:#172422;color:#f3faf6;border-left:3px solid #84d2bb;font:12px/18px ui-monospace,monospace;white-space:pre-line;font-variant-numeric:tabular-nums";
  host.attachShadow({ mode: "open" }).append(panel);
  document.body.append(host);
  function paint() {
    const s = meter.summary();
    const input =
      s.planned === 0
        ? "Motion only"
        : s.loss
          ? "Input loss"
          : s.unresolved
            ? "Unmatched input"
            : !s.events
              ? "Input unavailable"
              : s.lower === null
                ? "No clicks yet"
                : "≥104 ms: " +
                  Math.floor(s.lower) +
                  "–" +
                  Math.ceil(s.upper!) +
                  "% · " +
                  s.unknown +
                  " unknown";
    panel.textContent =
      !s.active && (s.planned === undefined || !s.invalid)
        ? "Paused · no active sample"
        : s.invalid
          ? "Invalid · restart capture"
          : "Max gap " +
            (s.count ? s.maxGap.toFixed(1) + " ms" : "—") +
            " · " +
            s.count +
            " gaps\n" +
            input;
  }
  paint();
  const id = setInterval(paint, 500);
  return () => {
    clearInterval(id);
    host.remove();
  };
}
