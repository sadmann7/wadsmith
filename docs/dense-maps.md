# Dense map benchmark

At **5,000 things**, the targets are **at least 45 fps when zooming** and **under 100 ms from input to paint at p95**. Compare `zoom.medianFps` and `keyP95` in a case summary with `tracing` set to `false`.

Run from the repo root with Node 24, pnpm, Google Chrome and the [built engine](../README.md#setup). Use the same machine, browser, engine and display settings for comparisons. Keep the machine idle. The full run can take several minutes.

```sh
pnpm install --frozen-lockfile
pnpm setup:engine
npm install --prefix .cache/bench --no-save playwright@1.66.0
pnpm build
pnpm start -H 127.0.0.1 -p 3000
```

In a second terminal, with the same checkout, run

```sh
export PLAYWRIGHT="$PWD/.cache/bench/node_modules/playwright"
node --experimental-transform-types scripts/bench-dense.mjs
RUNS=3 OUT=.cache/repeats node --experimental-transform-types scripts/bench-dense.mjs 5000
TRACE=1 OUT=.cache/profile node --experimental-transform-types scripts/bench-dense.mjs 5000 MAP12
```

The commands after the export run all five cases once, repeat the target case three times, then profile a subset. The script checks the served page against the local Next production build ID. Rebuild and restart after changing the app.

- `RUNS` defaults to 1. A positive integer repeats the full flow for each selected case, with a fresh browser context per run.
- `BASE_URL` defaults to `http://127.0.0.1:3000`. Use a local production server.
- `PLAYWRIGHT` can point to an existing Playwright package. Set `CHANNEL=chromium` to use Playwright's installed Chromium instead of Google Chrome.
- `OUT` defaults to `.cache/dense`. Each case writes a summary such as `Load5000.summary.json`. Raw results use `Load5000.json` for a single run or `Load5000.1.json`, `Load5000.2.json` and so on for repeats. Traces use the same names with `.trace.json.gz` in place of `.json`. Use a fresh directory for each comparison.
- `FIXTURES` can point to a directory containing the December 17 product test's `Load500.json`, `Load1000.json`, `Load5000.json`, `Load10000.json` and `MAP12.json`. Otherwise the script generates the grid rooms and decompiles MAP12 from the local Freedoom II WAD. Compare the recorded SHA-256 hashes before comparing runs.

## Workload

Each generated grid is a worst case for drawing things. One large room keeps every marker mounted, and nearly all of them are visible at the fitted zoom. The room has one player, clips spaced 64 units apart and an exit on one of its four walls. The totals include the player. Real maps such as Freedoom MAP12 spread things across many rooms. MAP12 has 716 things and 1,066 sectors, so geometry checks and node building cost much more than on the grid. All cases start with editor JSON so WAD decompilation is outside the measurements.

One headless browser runs at 1280 × 800. The script imports through Episode home, opens the second row, switches to lines, zooms around (377, 352), pans out and back with the middle button, alternates vertex and line modes, changes the first room's light, saves, reloads, saves again and builds a WAD. It fails on a page error, a missed mode change or stationary camera, a refused edit, a saved map that differs from the input beyond the light edit, a different map after reload, or a different thing count in the WAD.

## Reading a result

Times are milliseconds. Keep the raw samples. Compare several runs before interpreting small differences.

The summary gives medians across runs for stage times (`medianMs`) and camera rates. It adds stage p95 (`p95Ms`) at 20 runs, when the nearest-rank p95 first differs from the maximum rank. Key latency and frame gaps use all individual events for that case, including for p95. `medianIsolatedMs` uses all measured Node samples. A key median or p95 is null if its rank includes an unreported duration.

Each raw file records one run.

- `ms.import`, `open` and `firstKey` include the UI response and two animation frames each. Sum them for a readiness estimate excluding shell startup. `firstKey` is L.
- `zoom` covers four wheel ticks in and four out (120 pixels each, 28 ms between completed sends). `pan` covers 16 moves over the same round trip each time. `fps` counts animation frame intervals, including unchanged frames. `changedFps` counts only changes to the map transform observed on those frames. Neither counts physical display presentations. `gaps` and `gapP95` describe frame spacing. A slow browser stretches the input sequence.
- `ms.keyP95` is the nearest-rank 95th percentile of 20 real V and L keydowns. `keys[].duration` is Chrome Event Timing from input through the next paint, rounded to 8 ms. Chrome omits short events below its 16 ms reporting threshold. They sort before reported events. A null percentile means the rank fell among the omitted samples. Check for missing durations before claiming a gain. `ms.keyFrameP95` separately summarizes `keys[].frames`, a two-animation-frame estimate from each event timestamp. `ms.input` covers the whole sequence including assertions.
- `ms.edit` includes the public `updateRoom` action and two frames. It includes bridge validation and UI feedback. `ms.save` runs from the save shortcut through reading the completed JSON download. `ms.reload` ends at editor readiness. The second save verifies persistence outside these timings.
- `ms.check` is the edited map’s check worker round trip, including message copies and time waiting for the main thread. The script matches the thing count, first room ID, changed light and job ID, excludes build jobs and waits for the reply before reload. A missing worker result fails the run. `check` includes the issue count and the send time relative to navigation. `ms.buildMenu` ends when Download WAD appears. `ms.buildDownload` includes waiting for it to be enabled, clicking and reading the file. The editor can reuse an earlier worker build.
- `isolated` contains three Node samples after one warm-up. Each operation takes a fresh parsed map where caching matters. Parsing is outside the timers. `validate` runs the inspector via `validateMap`. `checks` includes validation and map warnings. `nodes` times BSP construction on the prepared level. `compile` includes preparing the level, building nodes and packing the WAD. The script checks that lift control lines didn't change the node input. `serialize` measures JSON creation alone. These are independent costs and overlap. Don't add them to the browser timings.

With `TRACE=1`, load the compressed trace in Chrome DevTools Performance. Find the `dense:` and `done:` marks for each stage. `rendering` sums renderer main-thread style updates, layout, pre-paint, paint and layerization events starting between each pair. These durations can fall inside JavaScript calls that force layout. GPU work, raster threads and worker execution are outside those sums. Tracing and CPU sampling add overhead. Use like-for-like recordings for attribution and untraced runs for latency comparisons.

## Follow-ups

The [scoped transitions prototype](https://github.com/sadmann7/wadsmith/tree/sadman/dense-map-save-prototype) limits style updates on shortcuts such as Save. The [canvas batching prototype](https://github.com/sadmann7/wadsmith/tree/sadman/dense-map-canvas-prototype) draws inactive things in one layer outside thing mode. Both experiments live on separate branches.
