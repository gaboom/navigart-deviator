> [!NOTE]
> Make sure to read [GEMINI.md](GEMINI.md) (for non-Gemini/Antigravity agents).

# Deviator — Engineering & Agent Guide (How?)

> **Documentation Map**: [GEMINI.md](GEMINI.md) · **Why?** [SPEC.md](SPEC.md) · **What?** [README.md](README.md) · **How?** [AGENTS.md](AGENTS.md)

This document defines **how** Deviator is architected, implemented, and verified. Follow these invariants whenever modifying mocks in [`WIP/mock/`](WIP/mock/index.html) or building the production PWA in `docs/`.

---

## 1. Mathematical Spec

### 1.1 Conventions & Normalization
- All headings and courses are normalized to $[0^\circ, 360^\circ)$ via `norm(d) = ((d % 360) + 360) % 360` and formatted as 3-digit tabular numerals (`000°`–`359°`).
- **East is positive (`+`)**, **West is negative (`−`)** for both Magnetic Variation ($V$) and Compass Deviation ($\delta$).
- Fundamental relationship (**C**ompass $\leftrightarrow$ **M**agnetic $\leftrightarrow$ **T**rue):
  $$MC = CC + \delta(CC), \qquad TC = MC + V$$
- During Mode A measurement on steered compass course $CC_i$ with chartplotter reading $COG_i$:
  $$MC_i = \begin{cases} COG_i - V & \text{if reference is TRUE} \\ COG_i & \text{if reference is MAGNETIC} \end{cases}$$
  $$\delta_i = \operatorname{wrap}_{[-180^\circ, +180^\circ)}(MC_i - CC_i)$$
- **The raw chartplotter reading is the source of truth.** A measurement stores $COG_i$ only; $\delta_i$ is always *derived* from it using the session's current reference and variation (`deviationFromCog` in `src/core/math.js`). Correcting variation or the `°M`/`°T` reference during a swing therefore re-derives every measured heading (the `°M`/`°T` toggle states what the plotter displays, it is not a view preference). Review and Save derive $\delta_i$ the same way, and neither `ref` nor `var` is persisted on the saved table.
- Rounding is **symmetric (half away from zero)** everywhere a deviation or variation is rounded for display or storage (`Math.round(-2.5)` would give `−2`), and `−0` is never displayed.

### 1.2 5-Coefficient Harmonic Fit
Given $n \in \{4, 6, 8, 10, 12\}$ evenly spaced compass headings $H_i = i \cdot \frac{360^\circ}{n}$ and consolidated deviations $d_i$ (in degrees):
$$\delta(c) = A + B\sin c + C\cos c + D\sin 2c + E\cos 2c$$
By discrete Fourier orthogonality over evenly spaced points:
- $A = \frac{1}{n}\sum_{i=0}^{n-1} d_i$
- $B = \frac{2}{n}\sum_{i=0}^{n-1} d_i \sin H_i, \qquad C = \frac{2}{n}\sum_{i=0}^{n-1} d_i \cos H_i$
- $D = \begin{cases} 0 & \text{if } n = 4 \\ \frac{2}{n}\sum_{i=0}^{n-1} d_i \sin(2H_i) & \text{if } n \ge 6 \end{cases}$
- $E = \begin{cases} \frac{1}{n}\sum_{i=0}^{n-1} d_i \cos(2H_i) & \text{if } n = 4 \text{ (Nyquist frequency: } \sum \cos^2 2H_i = n\text{)} \\ \frac{2}{n}\sum_{i=0}^{n-1} d_i \cos(2H_i) & \text{if } n \ge 6 \end{cases}$

### 1.3 Course Conversion ($CC \leftrightarrow MC \leftrightarrow TC$)
- **Forward ($CC \to MC$)**: `toMC(cc) = norm(cc + dev(cc))`
- **Inverse ($MC \to CC$)**: Fixed-point iteration $c \leftarrow MC - \delta(c)$ converges geometrically with ratio $\lvert d\delta/dc \rvert \approx 0.017 \times$ (degrees of harmonic amplitude), i.e. about $0.2$ for a $10^\circ$ curve. Iterate until the step is below $10^{-10\circ}$ (cap 100) rather than a fixed 10 steps, which only reaches $\sim 10^{-3\circ}$ on a $30^\circ$ curve:
  ```js
  const toCC = mc => { let c = mc; for (let i = 0; i < 100; i++) { const next = mc - dev(c), done = Math.abs(next - c) < 1e-10; c = next; if (done) break; } return norm(c); };
  ```
- **True Course & Compass Error (Conversion Time)**:
  Using user-supplied current variation $V_{\text{current}}$ (never stored on the saved table):
  $$\text{Compass Error}(CC) = V_{\text{current}} + \delta(CC), \qquad TC = norm(MC + V_{\text{current}}) = norm(CC + \text{Compass Error}(CC))$$

### 1.4 Offline WMM2025 Magnetic Variation (`src/core/wmm.js`)
- **Full degree-12** World Magnetic Model (WMM2025, epoch `2025.0`, valid to `2030.0`, Schmidt semi-normalized Gauss coefficients $g_n^m, h_n^m$ and secular variation $\dot{g}_n^m, \dot{h}_n^m$, 90 rows, ~2 KB of coefficients) evaluates magnetic declination at `(lat, lon, date)` offline and matches NOAA's published test values to `< 0.01°`. The coefficient table is generated from NOAA's `WMM.COF` (public domain), never retyped; `test/wmm.test.js` asserts it equals `test/fixtures/WMM2025.COF` and reproduces `test/fixtures/WMM2025_TEST_VALUES.txt`.
- **Why not degree 6** (the earlier `< 2.5 KB` / `< 0.1°` target): measured against degree 12 at sea level within $\pm 60^\circ$ latitude, truncating to degree 6 errs by more than `1°` at ~7 % of positions (worst ≈ `3.8°`) and hand-copied coefficients had 14 typos. After `2030.0` the model is extrapolated and a new WMM release must be embedded.
- When the user selects `TRUE` reference on Setup and variation has not been manually edited, `detectVariation()` (a Promise that always resolves) requests `navigator.geolocation.getCurrentPosition` (`timeout: 4000ms`), rounds the computed declination half-away-from-zero to an integer degree in $[-30^\circ, +30^\circ]$, and resolves `{ variation: 0, source: 'fallback' }` on error, timeout, missing API or permission denial.

---

## 2. UI & Interaction Invariants

1. **Strictly Vertical Portrait Layout & Desktop/Embed Constraint**:
   - Every screen uses a single top-to-bottom vertical CSS Grid (`grid-template-columns: 1fr`, `height: 100dvh`, `overflow: hidden` on active workflow screens, `gap: 3px` on `--gut` background).
   - `.app` is constrained to a portrait column (`width: min(100vw, 480px, 62dvh); height: 100dvh; margin: 0 auto; container-type: size;`) and sized exclusively with container query units (`cqmin`, `cqw`, `cqh`) so typography and controls scale from `.app`'s own box on phones, 4K desktop monitors, `<iframe>` embeds, and Web Components.
   - Portrait orientation is locked via `manifest.json` (`"orientation": "portrait-primary"`) and `screen.orientation.lock('portrait-primary')`. If a small mobile screen (`@media (orientation: landscape) and (max-height: 540px)`) ignores the lock, `.tilt-guard` displays a full-screen prompt to rotate upright.
   - Hero numerals are sized with `cqw`/`cqh` from `.app` (never nest `container-type: inline-size` on grid children that also use `cqh`, and always set `contain: size` on `<canvas>` elements so HiDPI `cv.width = w * dpr` buffer scaling never feeds back into CSS Flex/Grid intrinsic track widths).
   - Use Golden Ratio ($\varphi = 1.618$) proportions when dividing rows, gaps, or internal component geometry.
2. **Heading Tape, Discrete Slider & Steppers**:
   - **Setup Discrete Starting-Heading Slider (`.dslider`)**: Single-line rail with a physical sliding thumb (`.dthumb`) that tracks horizontal pointer drag 1:1 and snaps to the $n \in \{6, 8, 12\}$ evenly spaced headings. Vertical internal split uses Golden Ratio powers ($\varphi^{-2} = 38.2\%$ from top to number center, $\varphi^{-2} = 38.2\%$ from number center to ruler line at $76.4\%$, and $\varphi^{-3} = 23.6\%$ below the ruler line) so unselected numbers have strictly equal space above and below. When switching from higher precision to lower precision, `snapHeading(cur, H)` rounds the current starting heading to the nearest available heading in `H` (measuring distance **circularly** and breaking equal-distance ties toward north: downward in the first half $< 180^\circ$ and upward in the second half $\ge 180^\circ$, so the rule is mirror-symmetric; e.g. `12x → 6x` at `330°` gives `000°`. The prototype's non-circular version returned `300°`).
   - **Setup Back (production-only addition)**: the bottom row is `[ ◀ BACK | START ▶ ]` using the `#nav` proportions (`1fr 2.8fr`, START keeps the accent). BACK is a plain tap (no hold, setup holds nothing worth protecting) and returns to `start`. Setup choices persist in `deviator.active` (`screen: 'setup'`) so a reload resumes there.
   - **Setup & Inline Variation Steppers (`#vm`, `#vp`)**: When variation is positive (`+E`), the `+` button renders in the selected (`.on`) state and flashes unselected (`.flash` / `:active`) while tapped; when negative (`−W`), the `−` button renders `.on` and flashes unselected while tapped; when `0°`, both buttons render unselected.
   - **Measurement COG Instrument (`#cogZone`) & Cylindrical Barrel Tape (`Tape`)**:
     - **Physics-like 1:1 cylindrical barrel drag, zero momentum, plain tap is a no-op**: Pointer capture tracks continuous floating-point degrees (`vFloat`, `ppd` scaled to fit cleanly) with $\sin\theta$ cylindrical tick projection, edge alpha falloff, upper grip ticks, a lower lubber line that stops below the `10°` numbers (`h * 0.50`), and smooth spring-snap to the integer degree on pointer release. On `measure.html`, `Tape` draws the deviation band between `CC` (`steer(k)`) and `MC` (`vFloat` in `°M`, `vFloat - vr` in `°T`) in translucent accent color, plus a muted variation band between `MC` and `TC` (`vFloat`) in `°T`, and positions zero-layout-impact boundary labels below `#tapeT` (`CC` and `MC` in `°M` when deviation $\ne 0$; `CC`, `MC`, and `TC` in `°T`, stacking coincident marks vertically on separate lines under one centered tick). Paired with pronounced `−` and `+` buttons (`1 tap = ±1°`, press-and-hold repeats every `90ms` after a `450ms` delay).
     - **Symmetrical 3-Column `.cog-mid` Row (`COG` | `000°M`/`000°T` | Right Slot)**:
       - Uses the exact same 3-column tracks (`--side-w`, `minmax(0, 1fr)`, `--side-w`) and vertical instrument height (`--inst-h`) as `#tapeT` below it so `#cogMag` aligns pixel-for-pixel in width and height with the tape bar, and `#cogCtrl` right-aligns with the `+` button.
       - Center magnifier (`#cogMag`) has a `2px solid var(--fg)` hairline frame matching `#cogCtrl`/`#tapeT` and fixed unit column (`grid-template-columns: auto .65em`) so switching `M` $\leftrightarrow$ `T` never shifts `000°` or any surrounding element.
       - Starts white (unmeasured). Changing COG via `−`/`+`/tape drag or clicking the white `#cogMag` box marks `measured[k] = true` (turns `#cogMag` blue permanently for that heading, even if returned to the default value).
       - Right slot shows ambient dark-grey **`VARIATION`** (`+4°`, `−3°`, `0°`) when unmeasured in `°T` (empty in `°M`); switches to ambient dark-grey **`DEVIATION`** (`0°`, `+4°`, `−3°`) once measured; and opens the hairline inline variation editor (`°M`/`°T` segmented toggle pinned at the top edge in both modes, **`VARIATION`** label + `−`/`+` variation bar below shown only when `°T` is selected) either when clicking the visible **`VARIATION`** readout (unmeasured `°T`) or when clicking `T`/`M` (`#cogUnit`) on an already-measured (blue) value. Clicking or touching anywhere outside `#cogCtrl` immediately closes it and restores the ambient slot (`VARIATION` if unmeasured `°T`, hidden if unmeasured `°M`, or `DEVIATION` if measured).
3. **Progress Lights & Directional Shapes (`#lights`) & Navigation (`#nav`)**:
   - Starboard round (`dir === 'stbd'`): right-pointing SVG triangles filling **left-to-right** (`j = 0 .. n-1`), paired with `[ ◀ PREV | TURN <step>° STARBOARD ▶ | ABORT/FINISH ]`.
   - Port round (`dir === 'port'`): left-pointing SVG triangles filling **right-to-left** (`#lights.port { flex-direction: row-reverse; }`, `j = 0` at far right advancing left), paired with swapped navigation `[ ABORT/FINISH | TURN <step>° PORT ◀ | PREV ▶ ]` (`#nav.port`).
   - Unmeasured headings (`!measured[j]`): **empty outline triangle** in `--muted` grey (never green/red before measurement). Measured headings (`measured[j]`): **full solid triangle** in green (`--stbd`) or red (`--port`).
   - All triangles are scaled larger (`clamp(19px, 5.2cqw, 26px)`), with **no square frame** on the active heading; instead, the active heading's triangle (`.lt.cur`) is displayed **even bigger** (`clamp(29px, 8cqw, 40px)`). Tapping any indicator light jumps directly to that heading.
   - `#next` (`TURN <step>° STARBOARD ▶` / `TURN <step>° PORT ◀`) renders **grey** (`.t.alt`, still clickable) when the current heading has not been measured yet, turns **accent** (`.t.acc`) once the current heading is measured while headings remain (`abortMode`), and returns to **grey** (`.t.alt`) once all headings are measured (or in `remeasure` mode) so only `FINISH` renders **accent**.
   - The abort/finish navigation tile (`#exit`, right in Starboard, left in Port) reads `ABORT` until all $n$ headings in the active round are measured (`measured.every(Boolean)`), at which point it transforms into `FINISH` (accent tile, single tap → `review.html`). In `ABORT` mode, a quick tap is a no-op; holding for `1200ms` (`Mock.HOLD_MS`) sweeps a reddish overlay (`rgba(225,75,40,.46)` in Light / `rgba(245,58,74,.38)` in Night, distinct from `--port`) across `#exit` and navigates directly to `start.html` (or `review.html` during re-measurement) on completion.
   - **Abort scope (production)**: edits are staged in a draft and committed only on `FINISH`. Aborting a *first* round discards the whole session (→ `start`); aborting a *second* round returns to `review` and discards only that round's partial readings; aborting a *single-heading re-measure* returns to `review` with the heading's previous reading restored (the prototype reset it to the `0°` default as soon as re-measurement began).
4. **Uniform Inline Hold-to-Confirm (`HOLD_MS = 1200ms`)**:
   - Never use `window.confirm()`, small modal popups, or a separate confirmation page (`confirm.html` removed).
   - Every destructive or reset action (`ABORT` on `measure.html`/`review.html`, `#rePort`/`#reStbd` on `review.html`, `.del` `DELETE` on `saved.html`, and `#erase` `ERASE ALL DATA` on `settings.html`) binds `hold(el, HOLD_MS, ...)` with a live `requestAnimationFrame` progress bar (`--p: 0..1`) that resets immediately on release/cancel.
5. **System Back Button, Persistence & Disabled Browser/OS Misc Interactions**:
   - Production app traps `popstate` via `history.pushState` so Android/iOS edge-back gestures do nothing.
   - Every state transition and measurement change persists immediately to `localStorage` so reloading or reopening the PWA resumes at the exact workflow step. Setup and measurement resume from `deviator.active`; `deviation`, `saved` and `settings` resume from `deviator.nav`.
   - **Screen router (production)**: a single page with a state-based router (no query-string state). Each screen exits explicitly: `setup` → `BACK` → `start`; `deviation` `CLOSE` returns to `saved` if it was opened from Saved, otherwise (opened from Review after saving, or from a share import) to `start`; `settings` `CLOSE` returns to whichever screen opened it (reachable from `start` and `deviation` only).
   - Globally disable all miscellaneous browser interactions across the app: prevent `contextmenu` (right-click / long-press menu), `selectstart` / text selection (`user-select: none`, except inside `<input>`), `dragstart` (`-webkit-user-drag: none`), `-webkit-touch-callout: none`, `-webkit-tap-highlight-color: transparent`, and `overscroll-behavior: none`.
6. **Local Icons (production)**:
   - The favicon and every PWA icon are **local files** derived from the Deviator curve-and-dot glyph used in the `start` wordmark (`favicon.svg`, `favicon.ico`, `192`/`512` PNG, maskable PNG, apple-touch icon), so installability and the offline app never depend on `navigart.net`. This replaces the prototype rule that linked `https://navigart.net/logo.svg` externally; the `WIP/mock/` pages keep the external link.
7. **Analytics (Google Tag Manager)**:
   - The only third-party request is the navigart.net GTM container `GTM-5WJQTQDZ` (shared with the other navigart.net sites), injected by an inline snippet in `src/public/index.html` (never edit `docs/index.html` by hand; `npm run build` regenerates it).
   - Guards, keep all three: it runs only when `location.hostname === 'deviator.navigart.net'` (never localhost, `file://` or e2e); it starts on the window `load` event, after `main.js` has imported and cleared a `#t=…` share hash; and it is skipped if a `#t=` hash is still present. A shared table's title and readings must never reach analytics. It loads async and the service worker ignores cross-origin requests, so offline use is unaffected.
   - If the container ever enables history-change tracking, the back-trap `history.pushState` calls may register as extra page views; keep share data out of any custom `dataLayer` event.

---

## 3. Data & URL-Hash Sharing Format

### `localStorage` Keys
- `deviator.theme`: `'light' | 'night' | 'auto'` (default `'auto'`)
- `deviator.active`: JSON of in-progress measurement session (or `null` when idle); versioned envelope `{ "v": 1, … }`. Holds raw chartplotter readings per round and heading, never derived deviations.
- `deviator.nav`: `{ "v": 1, "screen": "deviation" | "saved" | "settings", "id"?: <table id>, "from"?: <screen>, "origin"?: <screen> }`, the resume point and return target outside a measurement session (or absent). `from` is the screen that opened this one; `origin` is only used by `settings` opened from `deviation`, so `CLOSE` can rebuild that deviation with its own `from`.
- `deviator.tables`: JSON array of saved tables (starts `[]`; pure `0.5°`-precision compass deviation only so harmonic fit & converter reproduce the exact Review curve bit-for-bit, formatted as symmetric integers in UI tables via `fmtDev`; timestamps stored internally in shortest ISO-8601 UTC `YYYY-MM-DDTHH:MM:SSZ`; default `title` is `""` and displays the local-time conversion of `createdAt` without duplicating it in metadata, moving the local time into the subtitle once the user sets a non-empty `title`; `rounds` records `'both' | 'stbd' | 'port'` for the `PORT-STBD` / `STBD` / `PORT` badge; no measurement `ref` or `var` is ever persisted):
  ```json
  {
    "id": "2026-11-17-mi3a1b",
    "title": "",
    "createdAt": "2026-11-17T21:15:08Z",
    "n": 8,
    "rounds": "both",
    "dev": [-1.5, 2, 4, 3, -0.5, -3, -3.5, -3]
  }
  ```

### Share URL Hash Format
- `https://deviator.navigart.net/#t=v1&title=<title>&d=<YYYY-MM-DD>&n=<6|8|12>&dev=<d0,d1,...>` with optional `&c=<YYYY-MM-DDTHH:MM:SSZ>` (full creation time) and `&r=<both|stbd|port>`; links without them still import (`createdAt` falls back to `<d>T00:00:00Z`, `rounds` to `both`).
- **Import is silent**: opening a link saves the table (no confirmation screen), clears the hash with `history.replaceState` so a reload cannot import twice, skips a table whose `title`, `n` and `dev` match one already saved, rejects any `n` other than `6 | 8 | 12`, and opens the table in `deviation` (`CLOSE` → `start`).

---

## 4. Working with the Mocks & Automated Verification

- **Mock Rules**: Keep exactly one HTML file per flow state in [`WIP/mock/`](WIP/mock/index.html) (`start.html`, `setup.html`, `measure.html`, `review.html`, `deviation.html`, `saved.html`, `settings.html`). Never create versioned duplicates (`v1`, `v2`).
- **Local Server**:
  ```powershell
  npx --yes http-server WIP/mock -p 8080 -c-1 --silent
  ```
- **Browser Verification**:
  Verify all 7 flow states across phone portrait (`390×844`), phone landscape (`844×390`), and tablet (`1024×768`) in both Light and Night modes, checking that `scrollWidth <= innerWidth`, `scrollHeight <= innerHeight`, and zero console/page errors occur. (When capturing headless Chromium screenshots on Windows, pass `--force-device-scale-factor=1 --window-size=540,860` because Windows enforces a `504px` minimum outer window width.)
- **Page-by-Page Mock Sign-Off Status (All 7 Screens Complete)**:
  - **Page 1 (`start.html`)**: Signed off (starts empty with zero saved deviations; `Open saved` / `Deviation` appears once saved; brand wordmark + logo link to `https://deviator.navigart.net`; bottom `#foot` strip `© 2026 NAVIGART by Gábor Csipek-Czigola` matching Review table header height with `©` → GitHub `LICENCE.md`, `2026` → repo, `NAVIGART` → `navigart.net`).
  - **Page 2 (`setup.html`)**: Signed off (`6x`/`8x`/`12x` precision, `.dslider` start heading, turning direction, `MAGNETIC`/`TRUE` reference + WMM2025 auto-default; *known Back gap noted below*).
  - **Page 3 (`measure.html`)**: Signed off (`measure-complete.html` removed; `measure.html?complete=1` covers the all-measured `FINISH` state → `review.html`; no debug GPS readout).
  - **Page 4 (`review.html`, merged with `finish.html` & single-heading remeasure)**: Signed off (unified `44cqh` / `10E..10W` chart; `SAVE DEVIATION` persists `{ id, title: "", createdAt, n, rounds, dev }` and opens `deviation.html`; holding `◀ PORT` / `STARBOARD ▶` with no selection on a measured round starts re-measurement from the setup `start` heading).
  - **Page 5 (`deviation.html`, formerly `deviation-table.html`)**: Signed off (unified `44cqh` top borderless chart matching `review.html` axes/rulers/labels/curve coordinates, blue `--ovl` points, no table grid; `#headBar` moved below chart with silent `+TZ ↔ Z` toggle and click-name `#renBox`; barrel tape + `VARIATION ±30°` with silent one-shot WMM2025 auto-fill and no `WMM2025 AUTO` button; neutral clickable 3-tile outputs `Magnetic`/`Compass`, `True`/`Magnetic`, and rotating `Compass Error` → `VARIATION + DEVIATION =` → `$var + $dev =`, flashing `--acc` on tap, aligned `1fr 1fr 1fr` with `[ SHARE | SETTINGS | CLOSE ]`).
  - **Page 6 (`saved.html`)**: Signed off (empty default `title` shows local `+TZ` timestamp, silent `+TZ ↔ Z` toggle, top metadata line `PORT`/`STBD`/`PORT-STBD <n>x HEADING · D AVG <x>° MAX <y>`, clean subtitle without `"Tap to open"`, inline `RENAME` + compass-type examples, `1200ms` hold `DELETE`).
  - **Page 7 (`settings.html`)**: Signed off (`Appearance` Light/Night/Auto, `Language`, `About`, `1200ms` hold `ERASE ALL DATA`, `CLOSE`; debug GPS cross-check removed).
  - *(Removed states: `confirm.html` → inline `1200ms` holds; `save.html` → instant UTC save + inline rename; `measure-complete.html` → `FINISH` on `measure.html`.)*
- **Source layout** (one directory per role; each file has a single reason to change):
  ```
  src/
    core/      pure logic, no DOM: math, wmm, time, store (the only localStorage user), session, share
    app/       boot (main.js) and the state router (router.js)
    ui/        kit.js (tape, chart, hold, stepper), shell.js (theme, guards, back trap), common.js (escaping, rename editor)
    screens/   one module per screen: start, setup, measure, review, deviation, saved, settings
    styles/    app.css (tokens, shared instruments), screens.css (per-screen, scoped under .app.<screen>)
    public/    files served as they are at the site root: index.html, 404.html, manifest.webmanifest, favicons, icons/
  test/        unit tests for src/core (node:test) and NOAA fixtures
  e2e/         browser tests (Playwright, dev only)
  scripts/     build.mjs, serve.mjs, make-icons.mjs, sw.template.js
  docs/        generated site (GitHub Pages root), never edited by hand
  WIP/mock/    the signed-off prototype, kept as the visual reference
  ```
  Dependency direction: `screens → ui → core`, and `app → screens`; `core` imports nothing outside `core`.
- **Production Build (`src/` → `docs/`) — Status & Commands**:
  - **Logic modules** are plain ES modules with no dependencies and no DOM: `src/core/math.js` (norm/wrap, harmonic fit, `toMC`/`toCC`, conversion, deviation derivation, `snapHeading`), `src/core/wmm.js` (WMM2025), `src/core/time.js` (UTC/local timestamps), `src/core/store.js` (the only `localStorage` user; validates on read, never throws), `src/core/session.js` (the measurement state machine: raw COG per round and heading, staged `draft`, `normalizeActive` validation of resumed state), `src/core/share.js` (hash encode/parse and the chat text).
  - **UI**: `src/app/main.js` (boot, import, resume), `src/app/router.js` (one mounted screen at a time, persists `deviator.nav`), `src/screens/*.js` (one module per screen, each `mount(ctx) → dispose`), `src/ui/kit.js` (Tape, `drawCurve`, `hold`, `stepper`, ported from the mocks and returning disposers), `src/ui/shell.js` (theme, guards, tilt guard, back trap), `src/ui/common.js` (escaping, rename editor), `src/styles/app.css` + `src/styles/screens.css`. **All user text goes through `esc()` before `innerHTML`** (titles arrive from share links).
  - **Commands** (`package.json`): `npm test` (unit, `node:test`, no installs, run after any change under `src/`), `npm run build` (`src/` → `docs/`, write `docs/sw.js` with the precache list and a content-hash version), `npm run build:check` (fails if `docs/` is not identical to a fresh build), `npm run verify` (unit tests + build check + browser tests, the same three steps CI runs), `npm run serve` (static server for `docs/` on port 8080), `npm run e2e` (build, then Playwright against Chromium; the only dev dependency is `playwright-core`; set `E2E_SHOTS=e2e/screenshots` (git-ignored) to save screenshots). `docs/` is committed build output: run `npm run build` before committing `src/` changes. Icons come from `node scripts/make-icons.mjs` (zero-dependency PNG/ICO encoder; outputs committed).
  - **Tests**: 55 unit tests (formulas, NOAA WMM2025 reference data, storage corruption, session transitions, share parsing) and 26 browser tests (`e2e/`): the full flow, resume after reload, abort/back semantics, damaged stored state, share import (silent, once, XSS-safe, invalid), the viewport × theme × screen matrix with overflow and console-error checks, behaviours (raw-COG re-derivation, second round, staged re-measure, rename, delete/erase holds, geolocation) and offline operation with the service worker.
  - **Service worker**: cache-first precache of the whole app. It has no `skipWaiting()` and no `clients.claim()`, so a new version installs in the background and takes over only on the next cold start (a test enforces this). `404.html` is served by GitHub Pages for unknown paths and is not precached.
  - Production deliberately differs from the mock in: setup `BACK`; origin-aware `deviation` `CLOSE`; circular `snapHeading`; symmetric rounding in `fmtSigned`/variation; staged-draft abort semantics; local icons; full degree-12 WMM with correct coefficients (the mock's embedded table has 14 wrong values and is degree 6); measured readings re-derived from raw COG.
- **Next Steps**:
  1. **Done**: flow audit, router, session model, all 7 screens, share import/export, local icons, manifest, offline service worker, `404.html`, build script, unit and browser tests (viewport × theme matrix included).
  2. **Before going live**: test on real devices (iOS Safari and Android Chrome: install to home screen, orientation lock, offline cold start, geolocation prompt, share sheet, 1200 ms holds with gloves/wet fingers), then enable GitHub Pages on `docs/` with the `deviator.navigart.net` CNAME.
  3. **Later (v2)**: rich link previews in messaging apps (URL `#hash` fragments are invisible to scrapers and static meta tags), `manifest.json` `protocol_handlers` / deep links, a second language, an in-app prompt when a new version is waiting, and embedding a new WMM release after `2030.0`.

---

## 5. Deployment (GitHub Pages, `docs/` on `main`)

The site is the `docs/` folder of `main`, served at `https://deviator.navigart.net`. There is no deploy workflow: pushing `main` publishes. CI (`.github/workflows/ci.yml`) runs on every push and pull request and checks unit tests, that `docs/` equals a fresh build of `src/`, and the browser tests.

**One-time setup** (repository owner):
1. **Settings → Pages → Build and deployment**: Source *Deploy from a branch*, branch `main`, folder `/docs`.
2. **Settings → Pages → Custom domain**: `deviator.navigart.net` (the `docs/CNAME` file already holds it, and `docs/.nojekyll` switches Jekyll off).
3. **DNS** at the `navigart.net` provider: a `CNAME` record `deviator` → `gaboom.github.io` (no `A` records needed for a subdomain).
4. When GitHub has issued the certificate, tick **Enforce HTTPS**. HTTPS is required: service workers, geolocation and the install prompt do not work without it.

**Release routine**:
1. Edit `src/`; `npm run verify` (it rebuilds `docs/` through the e2e step).
2. Commit `src/` and the regenerated `docs/` together, push `main`. Pages publishes within a couple of minutes.
3. Open the site once online. The new service worker installs in the background and takes over on the next cold start (all app windows closed), never mid-measurement.

**Rollback**: `git revert` the release commit and push. Phones that already took the newer worker move to the reverted build on their next cold start, because the cache version is a hash of the shipped files.

**Things to know**:
- Pages answers every request with `Cache-Control: max-age=600`. The worker precaches with `cache: 'reload'`, so one install never mixes files from two deployments; `sw.js` itself is always revalidated by the browser.
- Unknown paths get `docs/404.html` (not precached). The app has no deep routes: sharing uses only the `#t=v1&…` hash on `/`.
- The WMM2025 model is valid until `2030.0`. Before then embed the next NOAA release in `src/core/wmm.js` (the unit tests compare against the fixture files in `test/fixtures/`).
