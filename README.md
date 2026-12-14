# Frameledger

A SvelteKit dev tool for spotting slow clicks and gaps between animation callbacks.

Watch **Peak** and **Click** as the list disappears and comes back. For this recording, I added a 160 ms pause to the second click in the [demo app](lab/fixture.js).

![Turning Frameledger off and on, scrolling a list and toggling it twice. Peak jumps to 150 ms and Click reaches 160 ms.](docs/frameledger.gif)

Peak drops back down. Click stays at 160 ms. Hover over it and you’ll see [**50–50%**](#read-the-meter). One of the two clicks was slow, and the browser reported both.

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

Open the app in Chromium. Hover over a reading or tab to it for an explanation. On a narrow screen, scroll the readings sideways.

Press **Cmd+.** on Mac or **Ctrl+.** elsewhere to stop measuring. Press it again to start fresh. If you’re typing in a field or your app handles the shortcut, use the Frameledger button instead.

**−** keeps measuring with just Peak visible. **↑** restores the toolbar. **↺** clears the readings. Restart the dev server without the flag to remove the toolbar.

## Read the meter

**Frame** shows the latest gap between `requestAnimationFrame` callbacks. **Peak** shows the longest of the last 120 gaps. **Jank** tells you what percentage of those gaps lasted at least 50 ms. These aren’t counts of frames that reached the screen.

**Click** shows the slowest click the browser reported, through the next paint. **Wait** shows the longest delay before processing among the events used to time those clicks. A dash means there’s no reading yet. **N/A** means the browser doesn’t support the measurement.

The Click tooltip counts a click as slow if its longest rounded Event Timing duration reaches 104 ms. The lower percentage counts confirmed slow clicks. The upper one includes every unknown. If the browser had only reported the slow click in the demo, you’d see **50–100%**. A quick click can go unreported, or the browser can lose data. **0–100% means unknown**, not fast.

**Tasks** counts long tasks on the main thread. Its gauge shows the longest one. **Nav** shows completed SvelteKit navigations over started ones. A canceled visit can leave the counts uneven.

The click count resets after 200 clicks. Switch tabs to pause the meter. All readings start fresh when the page regains focus.

Try one pointer click at a time. Live mode skips key events. Canceled presses, multiple pointers and clicks triggered by labels or keyboards can confuse matching. We’ve only tested matching in Chromium. The toolbar doesn’t measure field INP or tell you when your app finished the work.

## Keep it local

The meter doesn’t save or send data automatically. It records timings and counts, not DOM targets, URLs or key values. Keep exported timings private.

The plugin only loads the meter on the dev server with `VITE_LOCAL_METER=1`. Vite skips the plugin in production builds even with the flag set. Don’t ship a runtime switch.

[`pnpm proof`](LAB.md#setup) checks opt-in and compares production builds with and without the plugin in the included SvelteKit app. [Repeat the comparison in your app](LAB.md#production-veto) before shipping.

[Capture API](LAB.md#capture-api) · [Lab protocol](LAB.md) · [MIT license](LICENSE)
