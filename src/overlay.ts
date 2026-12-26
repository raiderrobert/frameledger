import type { Meter } from "./index.js";
import { gauges, read, type Gauge, type Reading } from "./gauges.js";
import { styles } from "./styles.js";

export type { Gauge };

const withLevel: readonly Gauge[] = ["peak", "jank", "click", "tasks"];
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

/**
 * Puts an app's own content in `element`, which is part of the page, so the app's CSS applies.
 * Return a function to clean up when the content is removed.
 */
export type ToolbarContent = (element: HTMLElement) => void | (() => void);

/** A button of the app's own, styled like the toolbar's. */
export interface ToolbarButton {
  label: string;
  /** Tooltip text. */
  tip?: string;
  onClick?: () => void;
  /**
   * Fills a panel that the button opens and closes. It runs on every opening, and its cleanup on
   * every closing. Call `close` to close the panel from inside.
   */
  panel?: (element: HTMLElement, close: () => void) => void | (() => void);
}

/** Any CSS values, including the page's own variables, such as `var(--brand)`. */
export interface ToolbarTheme {
  /** The status dot, the focus outline and gauges in their normal range. */
  accent?: string;
  /** Gauges that are getting slow. */
  warn?: string;
  /** Gauges that are slow. */
  bad?: string;
  background?: string;
  /** Tooltips, panels and whatever the pointer is over. */
  surface?: string;
  /** Lines, and the empty part of gauges. */
  border?: string;
  text?: string;
  /** Gauge names and icons. */
  muted?: string;
  font?: string;
  /** Height of the full bar. The default is `36px`. */
  height?: string;
  /** `color-scheme` for form controls in your content. The default is `dark`. */
  scheme?: string;
}

export interface ToolbarOptions {
  /** The edge of the window the toolbar sits on. The default is `"bottom"`. */
  position?: "bottom" | "top";
  /** What the bar shows, from left to right. The default is every gauge. */
  items?: readonly (Gauge | ToolbarButton | ToolbarContent)[];
  theme?: ToolbarTheme;
  /**
   * What turning the toolbar off leaves on the page. `"pill"` (the default) leaves a button that
   * turns it back on. `"hidden"` leaves nothing, so only the keyboard shortcut brings it back, and
   * it stays hidden across page loads in the same tab.
   */
  whenOff?: "pill" | "hidden";
}

/** Shows the toolbar for a meter and returns a function that removes it. */
export function attach(meter: Meter, options: ToolbarOptions = {}) {
  const {
    position = "bottom",
    items = gauges,
    theme = {},
    whenOff = "pill",
  } = options;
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
  host.dataset.position = position;
  for (const [name, value] of Object.entries(theme))
    if (value !== undefined) host.style.setProperty(`--fl-${name}`, value);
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
  bar.part.add("bar");
  const toggle = add(bar, "button");
  toggle.id = "toggle";
  toggle.part.add("toggle");
  add(toggle, "i");
  const title = add(toggle, "span");
  add(toggle, "kbd", shortcut);
  const metrics = add(bar, "div");
  metrics.className = "metrics";
  const cells = new Map<Gauge, HTMLElement>();
  const described: HTMLElement[] = [toggle];
  const cleanups: (() => void)[] = [];
  let ctx: CanvasRenderingContext2D | null = null;

  function failed(error: unknown) {
    console.error("Frameledger: this app's toolbar content failed.", error);
  }
  function run<T extends unknown[]>(
    fill: (...args: T) => unknown,
    ...args: T
  ): (() => void) | undefined {
    try {
      const clean = fill(...args);
      if (typeof clean === "function")
        return () => {
          try {
            clean();
          } catch (error) {
            failed(error);
          }
        };
    } catch (error) {
      failed(error);
      const [element] = args;
      if (element instanceof HTMLElement)
        element.textContent = "Failed to load. See the console.";
    }
  }
  function slot(parent: HTMLElement, name: string) {
    add(parent, "slot").name = name;
    const content = add(host, "div");
    content.slot = name;
    return content;
  }
  function addGauge(gauge: Gauge) {
    const cell = add(metrics, "div");
    cell.className = "cell";
    cell.part.add("gauge", gauge);
    cell.tabIndex = 0;
    add(cell, "span", gauge[0].toUpperCase() + gauge.slice(1));
    add(cell, "b", "—").part.add("value");
    if (gauge === "frame") {
      const chart = add(cell, "canvas");
      chart.width = 192;
      chart.height = 40;
      ctx = chart.getContext("2d");
    }
    if (withLevel.includes(gauge)) add(cell, "em");
    cells.set(gauge, cell);
    described.push(cell);
  }
  function addButton({ label, tip, onClick, panel }: ToolbarButton) {
    const button = add(metrics, "button", label);
    button.className = "item";
    button.part.add("button");
    if (tip) button.dataset.tip = tip;
    if (panel) {
      button.setAttribute("aria-haspopup", "dialog");
      button.setAttribute("aria-expanded", "false");
    }
    button.onclick = () => {
      if (panel) {
        if (opened?.button === button) closePanel();
        else openPanel(button, label, panel);
      }
      if (onClick) run(onClick);
    };
    described.push(button);
  }
  for (const [i, item] of items.entries()) {
    if (typeof item === "function") {
      const box = add(metrics, "div");
      box.className = "item";
      box.part.add("content");
      const clean = run(item, slot(box, `item-${i}`));
      if (clean) cleanups.push(clean);
    } else if (typeof item === "object") addButton(item);
    else if (!gauges.includes(item))
      console.error(`Frameledger: there is no "${item}" gauge.`);
    else if (!cells.has(item)) addGauge(item);
  }
  const lead = cells.has("peak") ? "peak" : [...cells.keys()][0];
  if (lead) cells.get(lead)!.classList.add("lead");
  const reset = add(bar, "button", "↺");
  reset.id = "reset";
  reset.part.add("reset");
  reset.setAttribute("aria-label", "Reset measurements");
  reset.dataset.tip = "Reset all measurements and start a new sample.";
  const fold = add(bar, "button");
  fold.id = "fold";
  fold.part.add("minimize");
  described.push(reset, fold);
  const tip = add(root, "div");
  tip.id = "tip";
  tip.part.add("tooltip");
  tip.setAttribute("role", "tooltip");

  let target: HTMLElement | undefined;
  function center(el: HTMLElement, over: HTMLElement) {
    const box = over.getBoundingClientRect();
    const x = box.x + (box.width - el.offsetWidth) / 2;
    el.style.left = `${Math.max(6, Math.min(innerWidth - el.offsetWidth - 6, x))}px`;
  }
  function place() {
    if (target) center(tip, target);
    if (opened) center(opened.panel, opened.button);
  }
  function describe(el?: HTMLElement) {
    if (!el?.dataset.tip || el === opened?.button) el = undefined;
    if (el && el === target && tip.textContent === el.dataset.tip) return;
    target?.removeAttribute("aria-describedby");
    target = el;
    tip.hidden = !el;
    if (!el) return;
    el.setAttribute("aria-describedby", "tip");
    tip.textContent = el.dataset.tip!;
    place();
  }

  let opened:
    | {
        button: HTMLElement;
        panel: HTMLElement;
        content: HTMLElement;
        resize: ResizeObserver;
        clean?: () => void;
      }
    | undefined;
  function openPanel(
    button: HTMLElement,
    label: string,
    fill: NonNullable<ToolbarButton["panel"]>,
  ) {
    closePanel();
    const panel = document.createElement("div");
    tip.before(panel);
    panel.id = "panel";
    panel.part.add("panel");
    panel.tabIndex = -1;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", label);
    const content = slot(panel, "panel");
    const resize = new ResizeObserver(place);
    const current = { button, panel, content, resize };
    opened = current;
    button.setAttribute("aria-expanded", "true");
    describe();
    const clean = run(fill, content, () => {
      if (opened === current) closePanel();
    });
    if (opened !== current) return clean?.();
    opened.clean = clean;
    place();
    resize.observe(panel);
    if (!content.contains(document.activeElement)) panel.focus();
  }
  function closePanel() {
    if (!opened) return;
    const { button, panel, content, resize, clean } = opened;
    const focused = document.activeElement;
    if (
      !focused ||
      focused === document.body ||
      content.contains(focused) ||
      panel.contains(root.activeElement)
    )
      button.focus({ preventScroll: true });
    opened = undefined;
    describe();
    button.setAttribute("aria-expanded", "false");
    resize.disconnect();
    clean?.();
    content.remove();
    panel.remove();
  }
  for (const el of described) {
    el.onmouseenter = el.onfocus = () => describe(el);
    el.onmouseleave = el.onblur = () => {
      if (target === el) describe();
    };
  }
  metrics.onscroll = () => {
    if (root.activeElement !== target) describe();
    place();
  };
  function show(
    gauge: Gauge,
    { value, detail, tone = "", fraction = 0 }: Reading,
  ) {
    const cell = cells.get(gauge)!,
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
    const charted = mode === "open" || lead === "frame";
    if (charted) ctx?.clearRect(0, 0, 192, 40);
    if (!s.active || s.invalid) {
      const status = live && !s.active ? "Paused" : "Invalid";
      for (const gauge of cells.keys())
        show(gauge, {
          value: gauge === lead ? status : "—",
          detail:
            status === "Paused"
              ? "Sampling restarts on focus."
              : "Restart the capture.",
        });
    } else {
      for (const gauge of cells.keys())
        if (mode === "open" || gauge === lead)
          show(gauge, read(gauge, s, live));
      if (charted) drawChart(s.gaps);
    }
    if (target) describe(target);
  }
  function color(name: "accent" | "warn" | "bad", fallback: string) {
    if (!theme[name]) return fallback;
    return getComputedStyle(host).getPropertyValue(`--fl-${name}`) || fallback;
  }
  function drawChart(gaps: number[]) {
    if (!ctx) return;
    const good = color("accent", "#70d8b8"),
      warn = color("warn", "#f6c06b"),
      bad = color("bad", "#ff806b");
    for (const [i, n] of gaps.slice(-48).reverse().entries()) {
      ctx.fillStyle = n >= 50 ? bad : n >= 32 ? warn : good;
      ctx.fillRect(189 - i * 4, 40, 3, -Math.min(40, n * 0.4));
    }
  }
  let mode: "open" | "mini" | "off" = "open";
  let timer: number | undefined;
  let cameFrom: EventTarget | null = null;
  if (vanishes)
    host.addEventListener("focusin", (event) => {
      const from = event.relatedTarget;
      if (!(from instanceof Node && host.contains(from))) cameFrom = from;
    });
  function display(next: typeof mode) {
    const focused = next === "off" && host.contains(document.activeElement);
    if (next !== "open") closePanel();
    describe();
    const off = next === "off",
      mini = next === "mini";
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
    fold.textContent = mini ? (position === "top" ? "↓" : "↑") : "−";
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
    if (focused && root.activeElement !== toggle) toggle.focus();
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
  window.addEventListener("resize", place, { signal });
  host.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || event.defaultPrevented || !opened) return;
    event.preventDefault();
    event.stopPropagation();
    closePanel();
  });
  let pressed: EventTarget[] = [];
  window.addEventListener(
    "pointerdown",
    (event) => {
      pressed = event.composedPath();
    },
    { signal, capture: true },
  );
  window.addEventListener(
    "click",
    (event) => {
      const path = [...pressed, ...event.composedPath()];
      pressed = [];
      if (!opened || !event.isTrusted) return;
      if (
        ![opened.panel, opened.content, opened.button].some((el) =>
          path.includes(el),
        )
      )
        closePanel();
    },
    { signal, capture: true },
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape") {
        if (!event.defaultPrevented) closePanel();
        describe();
      }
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
    closePanel();
    for (const clean of cleanups.splice(0)) clean();
    host.remove();
  }
  detachCurrent = detach;
  return detach;
}
