function block(ms) {
  const end = performance.now() + ms;
  while (performance.now() < end) {}
}
export function install(side, goto) {
  const q = (s) => document.querySelector(s),
    button = q("#action"),
    list = q("#list"),
    rows = q("#rows"),
    canvas = q("canvas"),
    dot = q("#dot");
  const state = (window.fixture ??= {
    cell: "click",
    receipts: [],
    ready: [],
    next: [],
    stalls: [],
    progress: [],
    side: 0,
    revision: 0,
    x: 0,
  });
  state.side = side;
  let seed = 4107;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  const items = Array.from(
    { length: 10000 },
    (_, i) =>
      (side ? "Birch " : "Maple ") +
      i +
      "   " +
      "leaf ".repeat(1 + Math.floor(random() * 10)) +
      (i % 3 ? "" : " • new"),
  );
  const filtered = items.filter((x) => x.endsWith(" • new"));
  const shapes = Array.from({ length: 2000 }, () => [
    random() * 1000,
    random() * 600,
    random() * 24,
  ]);
  let last = -1;
  function render() {
    const first = Math.floor(list.scrollTop / 32);
    if (last === first) return;
    last = first;
    rows.style.transform = "translateY(" + first * 32 + "px)";
    const visible = state.cell === "key" ? filtered : items;
    rows.replaceChildren(
      ...visible.slice(first, first + 20).map((text, index) => {
        const row = document.createElement("div");
        row.style.height = "32px";
        row.textContent = text;
        if (text.endsWith(" • new")) {
          row.textContent = text.slice(0, -6);
          const badge = document.createElement("strong");
          badge.textContent = "New";
          badge.style.color = "#175343";
          row.append(badge);
        }
        if (state.cell === "key") {
          row.setAttribute("role", "option");
          row.setAttribute(
            "aria-selected",
            String(first + index === state.selected),
          );
          if (first + index === state.selected)
            row.style.background = "#cfeadd";
        }
        return row;
      }),
    );
    if (state.progress.length < 3000)
      state.progress.push([performance.now(), first]);
  }
  function draw(x) {
    const c = canvas.getContext("2d");
    c.clearRect(0, 0, 1000, 600);
    c.save();
    c.translate(x, 0);
    for (const [i, [a, b, r]] of shapes.entries()) {
      c.beginPath();
      c.arc(a, b, r, 0, 7);
      c.strokeStyle = Math.hypot(a - 300, b - 200) < r ? "#a60" : "#265";
      c.stroke();
      if (i < 200) c.fillText(String(i), a, b);
    }
    c.restore();
    state.x = x;
    state.revision++;
    if (state.progress.length < 3000)
      state.progress.push([performance.now(), x]);
  }
  let frame,
    timer,
    base,
    alive = true;
  function animate(t) {
    dot.style.transform = "translateX(" + ((t / 4) % 800) + "px)";
    frame = requestAnimationFrame(animate);
  }
  function ready() {
    if (state.ready.length >= 40) return;
    state.ready.push([
      performance.now(),
      side,
      rows.textContent.length,
      list.hidden,
      list.scrollTop,
      rows.textContent.startsWith(side ? "Birch " : "Maple "),
      state.selected,
    ]);
    requestAnimationFrame(() => state.next.push(performance.now()));
  }
  function stall(ms) {
    const t = performance.now();
    block(ms);
    state.stalls.push([t, performance.now()]);
  }
  async function action(e) {
    if (
      !e.isTrusted ||
      e.repeat ||
      e.isComposing ||
      state.receipts.length >= 40
    )
      return;
    if ((state.cell === "key") !== (e.type === "keydown")) return;
    if (state.cell === "key") {
      if (e.key !== "ArrowDown") return;
      e.preventDefault();
    }
    state.receipts.push(e.timeStamp);
    const n = state.receipts.length;
    if (state.cell === "spa") {
      await new Promise((r) => setTimeout(r, 80));
      if (alive) await goto(side ? "/" : "/other");
      return;
    }
    if (state.cell === "delayed" && n % 5 === 0) stall(160);
    if (state.cell === "moderate") stall(64);
    if (state.cell === "key") {
      state.selected = n;
      list.scrollTop = n * 32;
      render();
    } else if (state.cell === "click") list.hidden = n % 2 === 1;
    q("#state").textContent = String(n);
    ready();
  }
  button.onclick = action;
  button.onkeydown = action;
  list.onscroll = render;
  list.onwheel = (e) => {
    if (e.isTrusted && state.receipts.length < 2000)
      state.receipts.push(e.timeStamp);
  };
  canvas.onpointerdown = (e) => {
    base = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (
      e.isTrusted &&
      e.buttons &&
      base !== undefined &&
      state.receipts.length < 2000
    ) {
      state.receipts.push(e.timeStamp);
      draw(e.clientX - base);
    }
  };
  window.prepare = (cell) => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    Object.assign(state, {
      cell,
      selected: 0,
      receipts: [],
      ready: [],
      next: [],
      stalls: [],
      progress: [],
      x: 0,
      revision: 0,
    });
    last = -1;
    if (cell === "key") list.setAttribute("role", "listbox");
    else list.removeAttribute("role");
    list.hidden = !["key", "list", "click", "spa"].includes(cell);
    canvas.hidden = cell !== "canvas";
    list.scrollTop = cell === "list" ? 160000 : 0;
    render();
    button.focus();
    if (cell === "canvas") draw(0);
  };
  window.light = (on) => {
    cancelAnimationFrame(frame);
    if (on) frame = requestAnimationFrame(animate);
  };
  window.schedule = (start, count, ms) => {
    let i = 0;
    function run() {
      stall(ms);
      if (++i < count)
        timer = setTimeout(run, start + i * 1000 - performance.now());
    }
    timer = setTimeout(run, start - performance.now());
  };
  render();
  if (state.cell === "spa" && state.receipts.length) ready();
  return () => {
    alive = false;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    delete window.prepare;
  };
}
