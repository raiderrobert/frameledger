# Frameledger

A local development meter for browser callback gaps and slow discrete actions. It measures main-thread timing, not displayed frames, task completion or field INP. No runtime dependencies, automatic storage, remote assets or reporting service.

**Unreleased.** From a clean checkout with Node 26 and pnpm 12.29.0:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm exec playwright install chromium
node lab/check.mjs
pnpm proof
```

Run these one at a time. The last two commands use a loopback SvelteKit fixture. For a pinned local install, check out a reviewed full commit SHA, build from its frozen lockfile and run `pnpm pack --pack-destination /absolute/private/directory`. Record the archive SHA-256. In the consuming project, install the verified archive as a dev dependency with `pnpm add -D /absolute/private/directory/frameledger-0.1.0.tgz`. Keep the archive available to clean installs. Do not assume a registry package exists. After a future release, pin an exact reviewed version and integrity in the lockfile.

## SvelteKit 3

In the persistent root layout, register navigation hooks during initialization. For Kit 2 import from `$app/environment` instead. Set `VITE_LOCAL_METER=1` only in your local dev server environment. Leave it unset otherwise.

```svelte
<script>
  import { browser, dev } from '$app/env'
  import { beforeNavigate, afterNavigate } from '$app/navigation'
  import { onMount } from 'svelte'

  let meter
  beforeNavigate(() => meter?.navigation(false))
  afterNavigate(() => meter?.navigation(true))

  onMount(() => {
    if (!browser || !dev || !import.meta.env.DEV ||
        import.meta.env.VITE_LOCAL_METER !== '1') return

    let dead = false
    let detach
    function stop() {
      dead = true
      detach?.()
      meter?.dispose()
      meter = undefined
    }
    import.meta.hot?.dispose(stop)
    void Promise.all([import('frameledger'), import('frameledger/overlay')])
      .then(([core, view]) => {
        if (dead) return
        meter = core.start()
        detach = view.attach(meter)
      })
    return stop
  })
</script>
```

This snippet is not proof of elimination. Compare locked optimized builds with and without the integration. If even a hook, preload or source map remains, move the entire integration outside the production graph. The fixture does this: a Vite plugin with `apply: 'serve'` injects [the mount](lab/mount.js) only in dev. Its test switch is injected by the driver. See [the proof](lab/proof.mjs). Do not ship a query-string switch.

## Reading the meter

The panel ignores pointer input and updates twice a second. It shows the worst full gap among the last 120 callback intervals, not FPS. The second line bounds the percentage of actions whose largest reported duration was at least 104 ms. Missing entries can mean a fast action, unavailable instrumentation or lost data. A range of 0–100% says **unknown**, not fast. Do not treat the live stream as a benchmark. In particular, typing, multi-pointer gestures, canceled presses, key repeats, keyboard-generated clicks and IME can break the simple ordinal ledger.

- `start()` starts a live epoch. Visibility loss, blur, freeze or pagehide stops sampling. A focused visible return starts fresh. Use `start(40)` for a fixed ledger of 40 isolated actions or `start(0)` for motion only. A fixed ledger never resumes after interruption. Start in the foreground. Navigation counts are intent and completion signals, not paint, readiness or a route label.
- `meter.summary()` reads the live snapshot. `attach(meter)` returns a detach function. Call it and `meter.dispose()` at teardown. A capture stops accepting each array at 20,000 records and accepts up to 200 action ordinals. Overflow invalidates scoring. Restart for a new session.
- For an explicit export, wait for two renders and two quiet seconds after the last action, detach, then call `const capture = meter.seal()`. This drains observers and stops collection. Call `download(capture)` only from a deliberate local action **after** sealing. `parse(json)` checks the v1 shape, bounds and numeric domains, not the honesty of imported data. `actions(capture)` returns observed groups, missing reasons and the conservative interval. `motion(ticks, start, end, T)` requires offsets in milliseconds relative to `meter.origin`, complete edge coverage and a calibrated period. Reject invalid or overflowing captures before interpreting gaps. For a repeatable file, pass JSON containing exactly `{capture, start, end, pre, post, period}` to `scoreMotion`. The two calibration arrays contain intervals in ms. The configured period is in ms; unstable or incomplete runs return null.
- The collector uses only timing numbers, normalized group and event ordinals, flags and counts. Event codes 0–4 mean pointer down, pointer up, click, key down and key up. Receipts are [action, code, offset]; entries are [group, code, offset, rounded duration, wait, dispatch]. Times are offsets from the current epoch. Tasks and long animation frames have separate optional counts, null when unavailable. Task rows contain offset and duration. Frame rows add blocking duration, render start and style/layout start where available. Do not add overlapping task and frame durations. No DOM targets, URLs, key values or navigation names are collected. Numeric timing patterns can still be sensitive. Keep captures private.

See [Lab protocol](LAB.md) before interpreting a run. MIT licensed.
