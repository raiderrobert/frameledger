# Lab protocol v1

These are local decision rules, not browser standards. Use a clean checkout, a frozen lockfile, the bundled Playwright Chromium and one foreground window. Run commands serially with DevTools closed. No parallel browser workers. Run `pnpm build` and `pnpm proof` before the lab. The proof also prepares the optimized preview.

## Setup

From a clean checkout with Node 26 and pnpm 12.29.0, run these commands one at a time:

```sh
pnpm install --frozen-lockfile
pnpm exec tsc --noEmit
pnpm build
pnpm format:check
pnpm test
pnpm exec playwright install chromium
pnpm check:browser
pnpm proof
```

The fixture pins Svelte 5.61.0. Remove its version-specific age exception in `pnpm-workspace.yaml` once it clears pnpm’s cutoff.

## Before measuring

Write a private manifest **outside the checkout** before running. Record the commit and lock hash, exact OS, browser and driver, coarse machine and power profile, thermal state, acceleration and backend category, fixed refresh setting, viewport (1280 × 800 CSS px), zoom (100%), DPR (1), seed (4107), input method (Playwright), exclusions, order and selected primary endpoint. No host names or raw GPU strings. Check AC, foreground focus, thermal state and refresh before each block. Use a clean local profile without extensions, throttling, service workers or remote assets. Keep the window unobscured. Do not change host settings to force a pass.

The runner writes a partial manifest and records a coarse GPU check. It cannot certify the machine, power, thermal state, zoom, display or acceleration. The reporter always withholds a release verdict. Treat headless, software rendering, unknown acceleration, adaptive refresh and unverified environments as exploration only. Never pool them with fixed accelerated 60 or 120 Hz profiles. Use a new private output directory per command. On macOS prefix the node command with `caffeinate -d` for the duration of the run.

```sh
RUN_DIR="$HOME/private/smoke" node lab/run.mjs smoke
RUN_DIR="$HOME/private/controls" HEADED=1 HZ=60 QUALIFY=1 node lab/run.mjs control
RUN_DIR="$HOME/private/matrix" HEADED=1 HZ=60 node lab/run.mjs matrix
node lab/report.mjs "$HOME/private/matrix"
```

The parent directory must exist. Never upload the directory. Set HZ=120 only on a separately verified fixed 120 Hz profile. Append one cell name for a targeted run. Smoke uses three seconds or five actions and one block. Control without QUALIFY runs one full-length exploratory repetition without warmups. Neither qualifies a profile. A full matrix can take many hours: each fresh browser repeats both warmups. Keep all attempts. If the machine cannot stay controlled, stop and mark the study incomplete.

Use `FULL_CHROMIUM=1` for the full Chromium executable instead of its headless shell. This does not turn a headless run into a physical profile. Run `HEADED=1 node lab/lifecycle.mjs` separately on an unlocked display to test real blur, visibility changes and BFCache restore without automation focus emulation. Omit HEADED for the same checks in full headless Chromium. The lifecycle test briefly switches between two local tabs in one disposable browser.

Run a separate diagnostic pair with the same revision and environment, using new directories:

```sh
RUN_DIR="$HOME/private/trace-on" TRACE=1 node lab/run.mjs diagnostic key
RUN_DIR="$HOME/private/trace-off" node lab/run.mjs diagnostic key
node lab/report.mjs "$HOME/private/trace-off" "$HOME/private/trace-on"
```

For a short wiring check only, set `PILOT=1` on both runs to skip warmups and shorten the workload. Reporting compares driver completion from send and semantic ready and next callback from browser receipt, all in milliseconds. A trace records aggregate RunTask duration, not wall time. Diagnostic validity is independent of calibration and Event Timing; a lost or empty trace cannot pass. Never treat a pilot or an unmatched pair as qualification. Rebuild with `pnpm proof` after editing the fixture to avoid testing a stale preview.

## What runs

A is dev without the meter, B dev with the collector, C dev with collector and visible display, D optimized preview without either. One server, browser and page run at a time. The common external probe samples its own callbacks and Event Timing, independent of the package. It scores the run; B and C must agree with it. An unresolved ID is not a fast action. A common observer may hide instrumentation costs. Run `diagnostic` without the probe and compare external completion separately. Repeat with `TRACE=1` and then without it, saving to different directories. The trace listener retains only RunTask counts, summed task durations and loss flags, not raw traces. Compare matched recordings on and off; do not include tracing in normal scores. Inspect partial frames, GPU queues and rendering separately. Disagreement blocks attribution.

- **Controls:** smooth transform, then one 100 ms main-thread block each second, then fast clicks, then 160 ms synchronous work every fifth click. Require three repetitions per profile. Smooth excess ≤2%, no observed slow fast clicks, janky minus smooth ≥5 percentage points, ≥18/20 scheduled stalls overlapping a gap ≥80 ms and all eight delayed clicks recognized. Qualify before interpreting overhead. Use `node lab/check.mjs` for moderate sub-104 delivery, a foreground stall over one second, interruptions, navigation, repeated setup and missing APIs. Test real backgrounding, BFCache and HMR on the target host, too.
- **List:** 10,000 seeded rows, fixed 32 px, render 20 at a time. From row 5,000, issue 600 wheel commands down then 600 up, 8 CSS px at 60 commands/s. Check the midpoint and final position within one row.
- **Canvas:** 2,000 seeded arcs and 200 labels with hit testing. Drag 300 CSS px out and back over 20 seconds at 60 commands/s. Check excursion, return and scene revision. Callback cadence is not scanout.
- **Click and key:** separate 40-action cells, one per second. Toggle populated content or select the next flagged row in a filtered list per ArrowDown. **SPA:** alternate two populated views every two seconds, 40 transitions with an 80 ms local delay. Record the content-ready signal and following callback separately. Transitions must finish before the next action. Never count navigation completion as paint.
- The external monotonic scheduler issues trusted input without waiting for a page render. Record sends, driver completions and page receipt separately. Missing commands or more than 1% of sends drifting over 20 ms invalidate automation. Coalesced motion is allowed. Wrong output, missed transitions, crashes and hangs with a healthy driver are workload failures. Keep every foreground gap. A missing closing callback after five seconds fails motion. The raw reducer returns null because it cannot score the window. The runner records a watchdog failure separately. A crash or hang fails only its cell. A setup error leaves that cell incomplete.

Warm each cell and mode twice, reset, settle for two seconds and collect five seconds of light reference motion on both sides. Discard ten callbacks per calibration only. Require ≥200 positive intervals per side, medians within 5% of the configured period, ≥90% within 10% of their respective median and medians within 3% of each other. Freeze T at the pre-run median. On instability keep only raw gaps. Blur, hidden state, lifecycle changes, HMR, changed environment, clock discontinuities or overflow invalidate affected endpoints. A missing optional diagnostic does not invalidate motion.

## Scores and decisions

For each gap g intersecting the active window, let w be its overlap. Motion excess is `100 × sum(w × max(0, 1 − T/g)) / sum(w)`. Include both bracketing callbacks. Report nearest-rank p95, maximum full gap in ms and periods and count above 1.5T. Never average FPS.

For discrete events, request live Event Timing at 16 ms. Exclude zero IDs. Group by epoch and nonzero ID, retaining the largest rounded duration and resolving ties by earliest start, processing start and event code. A 104 ms entry is a rounded observation, not a precise cutoff. The winning entry's wait, dispatch and clamped residual are approximations, not GPU attribution. Match isolated trusted events by type and timestamp. Wait two renders and at least two quiet seconds, then drain pending entries. With N planned actions, S observed groups ≥104 ms and U unknowns, report [100S/N, 100(S+U)/N]. Never divide by observed groups. Unsupported, censored, lost and ambiguous evidence cannot prove a fast action. Unknowns prevent certifying an absolute maximum.

Rotate ABDC, BCAD, CDBA, DACB three times, rotating fixture order by block. Replace an environmentally invalid whole block in the same order at most twice per cell/profile. Do not replace a workload failure or trim outliers. Require 12 complete blocks. Report B−A, C−B and C−A; D−A compares build modes only. Use run-level pairs. For a separate proposed change, compare optimized builds without the meter in 12 alternating baseline/candidate pairs (six baseline-first), then repeat dev off/on for diagnosis. The included matrix measures meter cost, not two revisions.

Report all run values, midpoint median, nearest-rank quartiles, MAD, worst and order-stratified medians. Pair candidate lower minus baseline upper and candidate upper minus baseline lower. Take rank 3 of 12 lowers through rank 10 of 12 uppers. This is descriptive under dependence or drift; no simultaneous confidence claim. Investigate opposing material conclusions by order.

| Gate | Motion excess | p95 gap | Slow actions |
| --- | ---: | ---: | ---: |
| Absolute median | ≤5% | ≤1.5T | upper ≤5% |
| Change, upper paired endpoint | +1 point | +0.25T | +2.5 points |
| Total meter cost, upper paired endpoint | +0.5 points | +0.10T | +2.5 points |

No gap ≥250 ms or observed action ≥500 ms. Require all correctness checks. A lower bound above a limit fails; straddling is inconclusive. Only call a preselected primary endpoint improved if its upper bound is ≤−1 motion point or ≤−2.5 slow points and every other gate clears. No composite grade.

## Capture API

For manual captures, import `start`, `download`, `parse`, `actions`, `motion` and `scoreMotion` from `frameledger`. The optional `attach` function comes from `frameledger/overlay`. These are browser tools. Use them in a local harness, separately from the plugin’s automatic meter.

- `start()` keeps a rolling window of callback timestamps, click data and diagnostics. Only the current window is available to seal. The click ledger resets after 200 clicks. Live mode skips key events and starts fresh after an interruption.
- `start(40)` plans 40 isolated actions. `start(0)` records motion only. Start in the foreground. Blur, visibility loss, freeze or pagehide invalidates a fixed capture and it never resumes. Start a new one. Each array can hold 20,000 records and a capture can cover up to 200 actions. Overflow invalidates scoring.
- `meter.summary()` reads a snapshot. The toolbar uses the same callback gaps, interaction groups, long tasks and navigation signals as the collector. `meter.setLive(false)` stops and clears a live sample. `meter.setLive(true)` starts a fresh one. Neither changes a fixed capture.
- `attach(meter)` returns a detach function. Attaching another toolbar removes the previous view, not its collector. `attach(meter, { whenOff: 'hidden' })` [leaves nothing on the page](README.md#hiding-the-toolbar-completely) when turned off. The README lists [the other options](README.md#customize-the-toolbar). Detach the toolbar and call `meter.dispose()` at teardown to discard the data. Fixed captures don’t offer the live reset or on/off controls.
- To keep a capture instead, wait for two renders and two quiet seconds after the last action. Detach the panel, then call `const capture = meter.seal()` to drain observers and stop collection. Call `download(capture)` only after sealing and only on explicit local request. Timing patterns can be sensitive. Keep the file private.
- `parse(json)` checks the v1 shape, limits and numeric domains, not the honesty of the data. `actions(capture)` returns observed groups, reasons for unknowns and the conservative interval. Key repeats and IME composition invalidate fixed key captures. Matching by exact event type and timestamp has only been tested in Chromium.
- `motion(ticks, start, end, T)` needs millisecond offsets from `meter.origin`, both bracketing callbacks and a calibrated period. Reject invalid or overflowing captures first. `scoreMotion(json)` takes a JSON string with exactly `{capture, start, end, pre, post, period}`. The two calibration arrays contain intervals in ms. The configured period is in ms. Unstable calibration or incomplete coverage returns `null`.

### Capture fields

Times are offsets from the current sampling window. Event codes 0–4 mean pointer down, pointer up, click, key down and key up. Context menu and keypress entries don’t contribute. The collector normalizes interaction IDs to group numbers and does not record targets, URLs, navigation names or key values.

| Field | Meaning |
| --- | --- |
| `receipts` | `[action, code, offset]` |
| `entries` | `[group, code, offset, rounded duration, wait, dispatch]` |
| `tasks`, `frames` | Separate counts for long tasks and long animation frames, `null` when unavailable. Don’t add overlapping durations. |
| `longTasks` | `[offset, duration]` |
| `longFrames` | `[offset, duration, blocking duration, render start, style/layout start]`, with `null` for unavailable details |
| `intents`, `completed` | Navigation signals, not paint or content readiness |
| `historyDrops` | Browser history drops when reported, not loss from the live observer |
| `loss` | The event observer failed to drain. |

## Production veto

`pnpm proof` installs a freshly packed archive in a temporary Kit consumer, reinstalls from the frozen lockfile, verifies dev opt-in and hot reload, then compares the same fixture with the packaged serve-only plugin absent and registered. A fixed build version prevents timestamp variation. Compare sorted emitted module graphs, all bytes under the optimized output and static site (including manifests, maps, HTML, preloads, CSS, client and server), then clean navigations with forced opt-in. Compare requests, observer registrations, listeners, callback requests, globals and DOM. There are no workers in this fixture. Any difference blocks release until explained. Repeat equivalent checks in each consuming app, including its workers and deployment output. The fixture proves nothing about another build.
