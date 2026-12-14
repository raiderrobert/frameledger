# Frameledger

A SvelteKit dev tool for spotting slow clicks and gaps between animation callbacks.

Watch the bottom right corner as the list scrolls, disappears and comes back. The [demo app](lab/fixture.js) deliberately stalls the main thread during the second click.

![Scrolling a list and toggling it twice. On the second click, Max gap jumps to 150 ms and the meter reports one of two clicks as slow.](docs/frameledger.gif)

The gap drops back down, but the second line still says [**50–50%**](#read-the-meter). One of the two clicks was slow, and both are accounted for.

## Install

Frameledger is experimental and unreleased. With Node 26, pnpm 12.29.0 and a reviewed checkout at `../frameledger`, run this from your app’s root:

```sh
(cd ../frameledger && pnpm install --frozen-lockfile && pnpm pack)
pnpm add -D ../frameledger/frameledger-0.1.0.tgz
```

`pnpm pack` builds the archive. Keep it for clean installs and record the full commit SHA and archive SHA-256.

## Run it in SvelteKit 3

Add `frameledger()` before `sveltekit()` in `vite.config.js`:

```js
import { sveltekit } from '@sveltejs/kit/vite'
import { frameledger } from 'frameledger/vite'

export default {
  plugins: [frameledger(), sveltekit()]
}
```

The plugin needs an instance `<script>` or `<script lang="ts">` in `src/routes/+layout.svelte`. If you don’t have a root layout yet, this is enough:

```svelte
<script>
  let { children } = $props()
</script>

{@render children()}
```

For a different layout, pass its project-relative path to `frameledger()`. The plugin requires Kit 3’s `$app/env`.

Start the dev server with the meter on:

```sh
VITE_LOCAL_METER=1 pnpm dev
```

Open the app in Chromium. Look for **No clicks yet**, then click a button. The panel updates twice a second and lets clicks pass through. Restart without the flag to turn it off.

## Read the meter

**Max gap** is the longest of the last 120 intervals between `requestAnimationFrame` callbacks. Once the pause falls outside that window, the number drops. It doesn’t tell you how many frames reached the screen or what caused the pause.

**≥104 ms** counts a click as slow if its longest rounded Event Timing duration reaches 104 ms. The lower percentage counts confirmed slow clicks. The upper one includes every unknown. If the browser had only reported the slow click in the demo, you’d see **50–100%**.

A quick click can go unreported, or the browser can lose data. **0–100% means unknown**, not fast.

The click count resets after 200 clicks. Switch tabs to pause the meter. Both lines start fresh when the page regains focus.

Try one pointer click at a time. Live mode skips key events. Canceled presses, multiple pointers and clicks triggered by labels or keyboards can confuse matching. We’ve only tested matching in Chromium. Neither line measures field INP or tells you when your app finished the work.

## Keep it local

The meter doesn’t save or send data automatically. It records timings and counts, not DOM targets, URLs or key values. Keep exported timings private.

The plugin only loads the meter on the dev server with `VITE_LOCAL_METER=1`. Vite skips the plugin in production builds even with the flag set. Don’t ship a runtime switch.

[`pnpm proof`](LAB.md#setup) checks opt-in and compares production builds with and without the plugin in the included SvelteKit app. [Repeat the comparison in your app](LAB.md#production-veto) before shipping.

[Capture API](LAB.md#capture-api) · [Lab protocol](LAB.md) · [MIT license](LICENSE)
