# Frameledger

A local dev toolbar for SvelteKit that spots slow clicks, main-thread stalls, and animation callback gaps while you work.

Watch **Peak** and **Click** as the list scrolls, disappears, and comes back. For this recording, a 160 ms pause was added to the second click in the [demo app](lab/fixture.js).

![Turning Frameledger off and on, scrolling a list, and toggling it twice. Peak jumps to 150 ms and Click reaches 160 ms.](docs/frameledger.gif)

Peak drops back down after the stall, while Click stays at 160 ms. Hover over Click and the tooltip shows `50–50%` ([why it shows a range](#reading-the-dock)): one of the two clicks was slow, and the browser reported both.

## Why use it

Slow clicks and main-thread stalls are easy to miss during local development, and recording a DevTools Performance trace after every edit breaks your flow. Frameledger docks along the bottom of your browser window and updates live as you click, scroll, and navigate, so you catch regressions as soon as you introduce them.

Browsers do not report every fast click through Event Timing. Rather than guessing or averaging FPS, Frameledger reports a conservative range for slow clicks, so unreported clicks show as unknown instead of fast. When you need repeatable comparisons, the same package also exports a manual [Capture API](LAB.md#capture-api) and includes a [lab protocol](LAB.md).

## Install

Frameledger is experimental and not published to npm yet. With Node 26, pnpm 12.29.0, and a reviewed checkout at `../frameledger`, run this from your app's root:

```sh
(cd ../frameledger && pnpm install --frozen-lockfile && pnpm pack)
pnpm add -D ../frameledger/frameledger-0.1.0.tgz
```

`pnpm pack` builds `dist/` and creates the archive. Keep the `.tgz` for clean installs and record the commit SHA and archive SHA-256.

## Setup in SvelteKit 3

Add `frameledger()` before `sveltekit()` in `vite.config.js`:

```js
import { sveltekit } from '@sveltejs/kit/vite'
import { frameledger } from 'frameledger/vite'

export default {
  plugins: [frameledger(), sveltekit()]
}
```

The plugin injects the meter into `src/routes/+layout.svelte`, which needs an instance `<script>` (or `<script lang="ts">` / `<script lang="js">`). If you do not have a root layout yet, this is enough:

```svelte
<script>
  let { children } = $props()
</script>

{@render children()}
```

To target a different layout file, pass its project-relative path to `frameledger('path/to/+layout.svelte')`. To change what the toolbar shows, see [Customize the toolbar](#customize-the-toolbar). The plugin requires SvelteKit 3's `$app/env` and `$app/navigation`.

Start the dev server with the opt-in flag:

```sh
VITE_LOCAL_METER=1 pnpm dev
```

Open your app in Chromium. Restart the dev server without `VITE_LOCAL_METER=1` to remove the toolbar.

## Using the dock

Frameledger docks to the bottom edge of the viewport inside a Shadow DOM host. Hover over or tab to any control or reading for an explanation, and press **Escape** to close a tooltip. On narrow screens, the readings strip scrolls horizontally.

- Press **Cmd+.** on macOS or **Ctrl+.** on Linux and Windows to stop measuring and collapse the dock to a **Show Frameledger** pill in the bottom-right corner. Press it again to reopen the bar and start a fresh sample. The shortcut is ignored while typing in form fields or editable elements, or if your app handles the key first; click the **Frameledger** button on the dock instead.
  You can also [have it hide completely](#hiding-the-toolbar-completely) instead.
- Click **−** to minimize the dock to a slim bar showing only **Peak** while measurement continues, and **↑** to restore the full toolbar.
- Click **↺** to clear the current readings and start a new sample.

### Hiding the toolbar completely

Set the [option](#customize-the-toolbar) `whenOff: 'hidden'` to leave nothing on the page when you turn it off.

Only **Cmd+.** or **Ctrl+.** brings it back, so while it is hidden the shortcut works in text fields too. It stays hidden when you reload or open another page in the same tab. The default, `'pill'`, leaves the **Show Frameledger** button.

## Customize the toolbar

Put your options in one file. Every option can be left out.

```ts
// src/toolbar.ts
import type { ToolbarOptions } from 'frameledger/overlay'

export default {
  position: 'top',
  items: [
    'frame',
    'peak',
    'click',
    {
      label: 'Switches',
      panel(element) {
        const outline = document.createElement('input')
        outline.type = 'checkbox'
        outline.onchange = () => document.body.classList.toggle('outlines', outline.checked)
        element.append(outline, ' Show outlines')
      }
    }
  ],
  theme: { accent: 'var(--brand)', height: '32px' }
} satisfies ToolbarOptions
```

With the Vite plugin, name that file: `frameledger({ options: 'src/toolbar.ts' })`. If you attach the toolbar yourself, pass the options in: `attach(start(), options)`.

- **`position`**: `'bottom'` (default) or `'top'`. The toolbar covers that edge of the page, so add padding there if it hides something.
- **`items`**: what to show, from left to right. Use any of `frame`, `peak`, `jank`, `click`, `wait`, `tasks` and `nav`, mixed with your own content:
  - A button: `{ label, tip, onClick, panel }`. `panel(element, close)` fills a panel that opens next to the bar. **Escape** or a click outside closes it.
  - A function that receives an element in the bar and puts anything you like in it.

  `panel` and the function can return a cleanup function. What you add is part of your page, so your own CSS applies to it. If it throws, the error goes to the console and the rest of the toolbar keeps working.
- **`theme`**: `accent`, `warn`, `bad`, `background`, `surface`, `border`, `text`, `muted`, `font`, `height` and `scheme` (the `color-scheme` for form controls you add; `dark` by default). Each takes a CSS value, including your page's variables.
- **`whenOff`**: `'pill'` (default) or [`'hidden'`](#hiding-the-toolbar-completely).

The minimized bar shows **Peak**, or your first gauge if you leave Peak out.

For anything else, style these parts with `[data-frameledger]::part(name)`: `bar`, `toggle`, `gauge`, `value`, `button`, `content`, `panel`, `tooltip`, `reset`, `minimize`, and each gauge's own name.

## Reading the dock

| Reading | What it shows |
| --- | --- |
| **Frame** | Latest gap between `requestAnimationFrame` callbacks, with a sparkline of up to 48 recent gaps (capped at 100 ms). |
| **Peak** | Longest callback gap in the last 120 intervals. |
| **Jank** | Percentage of those recent gaps that lasted at least 50 ms. |
| **Click** | Slowest click reported by Event Timing, through the next paint. |
| **Wait** | Longest delay before event processing among the timed events used for **Click**. |
| **Tasks** | Count of main-thread long tasks (at least 50 ms) since reset or focus. Its gauge shows the longest one. |
| **Nav** | Completed SvelteKit navigations over started ones (`completed/started`). A canceled visit can leave the counts uneven. |

A dash means there is no reading yet. **N/A** means the browser does not support that API.

The **Click** tooltip counts a click as slow when its longest rounded Event Timing duration reaches 104 ms, and reports a lower-to-upper percentage range. The lower number counts confirmed slow clicks; the upper number adds every click with unknown timing. If the browser had only reported the slow click in the demo above, you would see `50–100%`. Fast clicks can go unreported and browsers can drop entries, so `0–100%` means unknown, not fast.

## Privacy and production safety

Frameledger stays local. It never saves or sends measurements automatically, and it only records timings and counts (no DOM targets, URLs, navigation names, or key values). If you export a capture manually with the Capture API, keep the file private because timing patterns can still be sensitive.

With `whenOff: 'hidden'`, it keeps one setting in `sessionStorage`: that you hid the toolbar in this tab. Nothing else is stored.

Vite skips the plugin during production builds (`apply: 'serve'`) even if `VITE_LOCAL_METER=1` is set. Do not add a runtime switch for it in application code.

Run [`pnpm proof`](LAB.md#setup) to verify dev opt-in and compare production builds with and without the plugin on the included SvelteKit fixture. [Repeat that comparison in your app](LAB.md#production-veto) before shipping.

## Limitations

- `Frame`, `Peak`, and `Jank` measure gaps between `requestAnimationFrame` callbacks, not frames reaching the screen.
- `Click` and `Wait` use local Event Timing, not field INP, and do not tell you when async app work finishes.
- Live mode skips keyboard events and resets the click ledger after 200 clicks. Try one pointer click at a time: canceled presses, multiple pointers, and clicks triggered by labels or keyboards can confuse matching.
- Switching tabs or losing focus pauses the meter and starts all readings fresh when the page regains focus.
- Event matching has only been tested in Chromium, and the Vite plugin requires SvelteKit 3.

[Capture API](LAB.md#capture-api) · [Lab protocol](LAB.md) · [MIT license](LICENSE)
