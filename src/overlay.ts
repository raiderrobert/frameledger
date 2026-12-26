import type { Meter } from "./index.js";
import { styles } from "./styles.js";

const labels = ["Frame", "Peak", "Jank", "Click", "Wait", "Tasks", "Nav"];
const ms = (n: number | null) =>
  n === null ? "—" : `${n.toFixed(n < 100 ? 1 : 0)} ms`;
const heat = (n: number, warn = 32, bad = 50) =>
  n >= bad ? "hot" : n >= warn ? "warm" : "";
const offKey = "frameledger-off";
const stopped = new WeakSet<Meter>();
let detachCurrent: (() => void) | undefined;

function savedOff() {
  try {
    return sessionStorage.getItem(offKey) === "1";
  } catch {
    return undefined;
  }
}
function saveOff(off: boolean) {
  try {
    if (off) sessionStorage.setItem(offKey, "1");
    else sessionStorage.removeItem(offKey);
  } catch {
    return;
  }
}

export interface ToolbarOptions {
  /**
   * What turning the toolbar off leaves on the page. `"pill"` (the default) leaves a button that
   * turns it back on. `"hidden"` leaves nothing, so only the keyboard shortcut brings it back, and
   * it stays hidden across page loads in the same tab.
   */
  whenOff?: "pill" | "hidden";
}

/** Shows the toolbar for a meter and returns a function that removes it. */
export function attach(meter: Meter, options: ToolbarOptions = {}) {
  const { whenOff = "pill" } = options;
  detachCurrent?.();
  const apple = /Mac|iPhone|iPad/.test(navigator.platform);
  const shortcut = apple ? "⌘ ." : "Ctrl .";
  const host = document.createElement("div");
  if (!document.getElementById("frameledger")) host.id = "frameledger";
  host.setAttribute("role", "region");
  host.setAttribute(
    "aria-label",
    "Frameledger: local callback and interaction timing",
  );
  const root = host.attachShadow({ mode: "open" });
  function add<K extends keyof HTMLElementTagNameMap>(
    parent: ParentNode,
    tag: K,
    text = "",
  ) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  add(root, "style", styles);
  const bar = add(root, "section");
  const toggle = add(bar, "button");
  toggle.id = "toggle";
  add(toggle, "i");
  const title = add(toggle, "span");
  add(toggle, "kbd", shortcut);
  const metrics = add(bar, "div");
  metrics.className = "metrics";
  const cells = labels.map((label) => {
    const cell = add(metrics, "div");
    cell.className = "cell";
    cell.tabIndex = 0;
    add(cell, "span", label);
    add(cell, "b", "—");
    return cell;
  });
  const chart = add(cells[0], "canvas");
  chart.width = 192;
  chart.height = 40;
  const ctx = chart.getContext("2d");
  for (const i of [1, 2, 3, 5]) add(cells[i], "em");
  const reset = add(bar, "button", "↺");
  reset.id = "reset";
  reset.setAttribute("aria-label", "Reset measurements");
  reset.dataset.tip = "Reset all measurements and start a new sample.";
  const fold = add(bar, "button");
  fold.id = "fold";
  const tip = add(root, "div");
  tip.id = "tip";
  tip.setAttribute("role", "tooltip");

  let target: HTMLElement | undefined;
  function position() {
    if (!target) return;
    const box = target.getBoundingClientRect();
    const x = box.x + (box.width - tip.offsetWidth) / 2;
    tip.style.left = `${Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, x))}px`;
  }
  function describe(el?: HTMLElement) {
    if (el && el === target && tip.textContent === el.dataset.tip) return;
    target?.removeAttribute("aria-describedby");
    target = el;
    tip.hidden = !el;
    if (!el) return;
    el.setAttribute("aria-describedby", "tip");
    tip.textContent = el.dataset.tip!;
    position();
  }
  for (const el of [toggle, ...cells, reset, fold]) {
    el.onmouseenter = el.onfocus = () => describe(el);
    el.onmouseleave = el.onblur = () => {
      if (target === el) describe();
    };
  }
  metrics.onscroll = () => {
    if (target && root.activeElement === target) position();
    else describe();
  };
  function show(
    i: number,
    value: string,
    detail: string,
    tone = "",
    fraction = 0,
  ) {
    const cell = cells[i],
      text = cell.querySelector("b")!;
    if (text.textContent !== value) text.textContent = value;
    if (cell.dataset.tip !== detail) cell.dataset.tip = detail;
    if (cell.dataset.tone !== tone) cell.dataset.tone = tone;
    cell.style.setProperty("--fill", `${Math.min(100, fraction * 100)}%`);
  }
  const live = meter.summary().planned === undefined;
  const vanishes = live && whenOff === "hidden";
  function draw() {
    const s = meter.summary();
    bar.classList.toggle("paused", !s.active);
    if (mode === "open") ctx?.clearRect(0, 0, 192, 40);
    if (!s.active || s.invalid) {
      const status = live && !s.active ? "Paused" : "Invalid";
      for (let i = 0; i < cells.length; i++)
        show(
          i,
          i === 1 ? status : "—",
          status === "Paused"
            ? "Sampling restarts on focus."
            : "Restart the capture.",
        );
    } else {
      const peak = s.maxGap;
      show(
        1,
        ms(s.count ? peak : null),
        `Largest gap in the last ${s.count} intervals. The gauge fills at 100 ms.`,
        heat(peak),
        peak / 100,
      );
      if (mode === "open") drawExpanded(s);
    }
    if (target) describe(target);
  }
  function drawExpanded(s: ReturnType<Meter["summary"]>) {
    const late = s.gaps.filter((n) => n >= 50).length;
    const ratio = s.count ? late / s.count : 0;
    show(
      0,
      ms(s.count ? s.gap : null),
      "Latest animation callback gap, not GPU render time. The chart shows up to 48 gaps, capped at 100 ms.",
      heat(s.gap),
    );
    show(
      2,
      s.count ? `${(ratio * 100).toFixed(1)}%` : "—",
      `${late} of ${s.count} recent callback gaps took at least 50 ms. The gauge fills at 10%.`,
      heat(ratio, 0.001, 0.05),
      ratio * 10,
    );
    const worst = s.worst;
    const wait = s.groups.reduce<number | null>(
      (n, g) => Math.max(n ?? 0, g.wait),
      null,
    );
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
    show(
      3,
      worst === null ? missing : ms(worst),
      s.planned === 0
        ? "Motion only."
        : s.events
          ? `Slowest reported ${live ? "click" : "action"} through next paint. ${s.observed} measured, ${s.unknown} unknown.${bounds} Fast clicks may go unreported. Gauge: 200 ms.`
          : "Event Timing unavailable.",
      heat(worst ?? 0, 104, 200),
      (worst ?? 0) / 200,
    );
    show(
      4,
      wait === null ? (s.events ? "—" : "N/A") : ms(wait),
      "Longest wait before processing among the timed events used for Click. A dash means no measurement.",
      heat(wait ?? 0),
    );
    show(
      5,
      s.tasks === null ? "N/A" : String(s.tasks),
      s.tasks === null
        ? "Long Tasks API unavailable."
        : `Main-thread tasks of at least 50 ms since reset or focus. Longest: ${ms(s.longest || null)}. Gauge: 200 ms.`,
      heat(s.longest, 50, 150),
      s.longest / 200,
    );
    show(
      6,
      `${s.completed}/${s.intents}`,
      "SvelteKit navigations completed / started since reset or focus. Canceled visits may not complete.",
      s.completed < s.intents ? "warm" : "",
    );
    if (ctx)
      s.gaps
        .slice(-48)
        .reverse()
        .forEach((n, i) => {
          ctx.fillStyle = n >= 50 ? "#ff806b" : n >= 32 ? "#f6c06b" : "#70d8b8";
          ctx.fillRect(189 - i * 4, 40, 3, -Math.min(40, n * 0.4));
        });
  }
  let mode: "open" | "mini" | "off" = "open";
  let timer: number | undefined;
  let cameFrom: EventTarget | null = null;
  if (vanishes)
    host.addEventListener("focusin", (event) => {
      cameFrom = event.relatedTarget;
    });
  function display(next: typeof mode) {
    describe();
    const off = next === "off",
      mini = next === "mini";
    const focused = off ? root.activeElement : null;
    if (off) {
      stopped.add(meter);
      meter.setLive(false);
    } else if (stopped.delete(meter)) meter.setLive(true);
    mode = next;
    host.dataset.frameledger = mode;
    bar.className = mode;
    bar.classList.toggle("fixed", !live);
    title.textContent = off ? "Show Frameledger" : "Frameledger";
    toggle.dataset.tip = live
      ? vanishes
        ? `Hide Frameledger and stop measuring. Press ${shortcut} to bring it back.`
        : `${off ? "Show" : "Turn off"} Frameledger (${shortcut}). ${off ? "Start a fresh sample." : "It stays off until you turn it back on."}`
      : "Fixed capture";
    toggle.setAttribute(
      "aria-label",
      live
        ? `${off ? "Show" : "Turn off"} Frameledger (${shortcut})`
        : "Frameledger fixed capture",
    );
    fold.textContent = mini ? "↑" : "−";
    fold.dataset.tip = mini
      ? "Restore Frameledger"
      : "Minimize Frameledger without stopping measurement";
    fold.setAttribute("aria-label", fold.dataset.tip);
    clearInterval(timer);
    if (off && vanishes) {
      host.remove();
      if (focused && cameFrom instanceof HTMLElement)
        cameFrom.focus({ preventScroll: true });
      cameFrom = null;
      return;
    }
    if (!host.isConnected) document.body.append(host);
    if (focused && focused !== toggle) toggle.focus();
    if (!off) {
      draw();
      timer = window.setInterval(draw, 150);
    }
  }
  const switchMode = () => {
    display(mode === "off" ? "open" : "off");
    if (vanishes) saveOff(mode === "off");
  };
  toggle.disabled = !live;
  if (live) toggle.onclick = switchMode;
  fold.onclick = () => display(mode === "mini" ? "open" : "mini");
  reset.onclick = () => {
    meter.setLive(true);
    draw();
  };
  const listeners = new AbortController();
  const { signal } = listeners;
  window.addEventListener("resize", position, { signal });
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") describe();
      if (
        !live ||
        event.key !== "." ||
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        event.metaKey !== apple ||
        event.ctrlKey === apple
      )
        return;
      if (
        !(vanishes && mode === "off") &&
        event
          .composedPath()
          .some(
            (el) =>
              el instanceof HTMLElement &&
              (el.isContentEditable ||
                el.matches(
                  "input,textarea,select,[role=textbox],[role=searchbox],[role=combobox]",
                )),
          )
      )
        return;
      setTimeout(() => {
        if (!signal.aborted && !event.defaultPrevented) switchMode();
      }, 0);
    },
    { signal },
  );
  if (vanishes)
    window.addEventListener(
      "pageshow",
      (event) => {
        const off = savedOff();
        if (event.persisted && off !== undefined && off !== (mode === "off"))
          display(off ? "off" : "open");
      },
      { signal },
    );
  display(vanishes && savedOff() ? "off" : "open");
  function detach() {
    if (detachCurrent === detach) detachCurrent = undefined;
    listeners.abort();
    clearInterval(timer);
    host.remove();
  }
  detachCurrent = detach;
  return detach;
}
