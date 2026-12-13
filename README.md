# Frameledger

A local development meter for browser callback gaps and slow discrete actions. It measures main-thread timing, not displayed frames, task completion or field INP. No runtime dependencies, automatic storage, remote assets or reporting service.

**Unreleased.** From a clean checkout with Node 26 and pnpm 12.29.0:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm exec playwright install chromium
pnpm check:browser
pnpm proof
```

Run these one at a time. The lockfile pins Svelte 5.61.0 with a version-specific age exception for the fixture. Remove that exception after the package has aged past pnpm’s cutoff. The last two commands use a loopback SvelteKit fixture. For a pinned local install, check out a reviewed full commit SHA, build from its frozen lockfile and run `pnpm pack --pack-destination /absolute/private/directory`. Record the archive SHA-256. In the consuming project, install the verified archive as a dev dependency with `pnpm add -D /absolute/private/directory/frameledger-0.1.0.tgz`. Keep the archive available to clean installs. Do not assume a registry package exists. After a future release, pin an exact reviewed version and integrity in the lockfile.

## SvelteKit 3

Add the serve-only plugin to your Vite config **after installing the reviewed archive**. It targets `src/routes/+layout.svelte` by default. Pass a different project-relative path if needed. The root layout must have a plain instance `<script>` or `<script lang="ts">` block.

```js
import { sveltekit } from '@sveltejs/kit/vite'
import { frameledger } from 'frameledger/vite'

export default {
  plugins: [frameledger(), sveltekit()]
}
```

Start the local server with `VITE_LOCAL_METER=1 pnpm dev`. Without that opt-in there is no meter import. The plugin injects navigation hooks and mount cleanup during dev only. It checks browser, dev server and the compile-time development flag before importing the collector or overlay. It targets Kit 3, not Kit 2. Do not ship a runtime switch.

`pnpm proof` packs and installs the archive in a separate temporary consumer. It checks that dev opt-in changes the panel count from zero to one and compares optimized builds and runtime behavior with and without the plugin, even with opt-in set. Repeat the checks in your own app: the fixture is not proof for a different deployment.

## Reading the meter

The panel ignores pointer input and updates twice a second. It shows the worst full gap among the last 120 callback intervals, not FPS. The second line bounds the percentage of actions whose largest reported duration was at least 104 ms. Missing entries can mean a fast action, unavailable instrumentation or lost data. A range of 0–100% says **unknown**, not fast. Do not treat the live stream as a benchmark. In particular, multi-pointer gestures, canceled presses, label-forwarded clicks, keyboard-generated clicks, key repeats and IME can break the simple ordinal ledger.

- `start()` starts a live epoch. Live mode keeps recent callback timestamps, rotates the click ledger after 200 clicks, trims diagnostic history and does not collect key events. Only the current window is available to seal. Visibility loss, blur, freeze or pagehide stops sampling. A focused visible return starts fresh. Use `start(40)` for a fixed ledger of 40 isolated actions or `start(0)` for motion only. A fixed ledger never resumes after interruption. Start in the foreground. Navigation counts are intent and completion signals, not paint, readiness or a route label.
- `meter.summary()` reads the live snapshot. `attach(meter)` returns a detach function. Call it and `meter.dispose()` at teardown. A fixed capture stops accepting each array at 20,000 records and accepts up to 200 action ordinals. Overflow invalidates scoring. Restart for a new session.
- For an explicit export, wait for two renders and two quiet seconds after the last action, detach, then call `const capture = meter.seal()`. This drains observers and stops collection. Call `download(capture)` only from a deliberate local action **after** sealing. `parse(json)` checks the v1 shape, bounds and numeric domains, not the honesty of imported data. `actions(capture)` returns observed groups, missing reasons and the conservative interval. `motion(ticks, start, end, T)` requires offsets in milliseconds relative to `meter.origin`, complete edge coverage and a calibrated period. Reject invalid or overflowing captures before interpreting gaps. For a repeatable file, pass JSON containing exactly `{capture, start, end, pre, post, period}` to `scoreMotion`. The two calibration arrays contain intervals in ms. The configured period is in ms; unstable or incomplete runs return null.
- The collector uses only timing numbers, normalized group and event ordinals, flags and counts. Event codes 0–4 mean pointer down, pointer up, click, key down and key up. Receipts are [action, code, offset]; entries are [group, code, offset, rounded duration, wait, dispatch]. Times are offsets from the current epoch. Tasks and long animation frames have separate optional counts, null when unavailable. Task rows contain offset and duration. Frame rows add blocking duration, render start and style/layout start where available. Do not add overlapping task and frame durations. No DOM targets, URLs, key values or navigation names are collected. Matching uses exact type and timestamp equality, tested only on Chromium. Only these five event kinds contribute; context menu and keypress entries do not. `historyDrops` counts browser history drops when reported, not loss from the live observer. `loss` indicates a failed event drain. Numeric timing patterns can still be sensitive. Keep captures private.

See [Lab protocol](LAB.md) before interpreting a run. MIT licensed.
