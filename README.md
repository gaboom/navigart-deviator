# Deviator (`navigart-deviator`)

> **Live App**: [deviator.navigart.net](https://deviator.navigart.net)  
> **Documentation Map**: [GEMINI.md](GEMINI.md) · **Why?** [SPEC.md](SPEC.md) · **What?** [README.md](README.md) · **How?** [AGENTS.md](AGENTS.md)

**Deviator** is an offline-first Progressive Web App (PWA) for swinging a yacht's magnetic compass, building its deviation curve and table, and converting courses between **Compass**, **Magnetic**, and **True**.

---

## What It Does

1. **Measure Deviation ("Swinging the Compass")**
   - Guides helmsman and navigator through `6x` ($60^\circ$), `8x` ($45^\circ$, default), or `12x` ($30^\circ$) evenly spaced compass headings.
   - Supports a single 360° round or two opposite-direction rounds (**Starboard `▶`** and **Port `◀`**) on the same heading grid to cancel compass and helm turning lag.
   - Accepts **Chartplotter GNSS Course Over Ground ($COG$)** in either **Magnetic** (default) or **True** reference (auto-filling local Magnetic Variation via an offline WMM2025 lookup from device geolocation, with `0°` fallback).
   - Uses a cockpit-friendly **drag-only heading tape** and **`±1°` steppers**—no popup keyboards.

2. **Review & Re-measure Readings**
   - Plots the continuous 5-coefficient harmonic deviation curve ($\delta(c) = A + B\sin c + C\cos c + D\sin 2c + E\cos 2c$) on a `10E..10W` axis alongside raw Starboard (`▶`) and Port (`◀`) measurements and spread markers.
   - Lets crew hover/pin any heading row or point and hold `◀ PORT` or `STARBOARD ▶` (`1200ms`) to re-measure on the water before saving.

3. **Save Immutable Deviations**
   - Instantly saves approved deviations locally (`0.5°` precision + UTC ISO-8601 timestamp + rounds metadata; measurement-time variation is never stored) with optional free-form boat/compass naming later via inline rename.
   - Saved deviation values are final and cannot be altered.

4. **Convert Any Course (`Compass ↔ Magnetic ↔ True`)**
   - Interactive converter sharing the exact same deviation curve chart layout & axes, with live chart cursor, barrel tape, and `±1°` steppers.
   - Converts **Compass ↔ Magnetic ↔ True** using fixed-point iterative inversion and user-supplied current **Variation** (silent one-shot offline WMM2025 auto-fill or `±30°` manual steppers) to compute **Compass Error (`Variation + Deviation`)**.

5. **Share Without a Backend**
   - Exports a human-readable deviation table for chat apps (WhatsApp, Signal, SMS) together with a self-contained `#t=v1&...` URL hash link that other crew members can open to import the table.

---

## Screen Flow

```mermaid
flowchart TD
    Start["1 · Start<br/>(START / Open Saved / Settings)"] --> Setup["2 · Setup<br/>(6x/8x/12x, Start Heading, Direction, Ref & Var)"]
    Start --> Saved["6 · Saved<br/>(PORT/STBD/PORT-STBD · Rename / Hold Delete)"]
    Start --> Settings["7 · Settings<br/>(Light / Night / Auto, Language, Hold Erase)"]
    Setup --> Measure["3 · Measure<br/>(Steer CC, Tape ±1°, COG/Ref/Var, PREV / TURN / ABORT→FINISH)"]
    Measure -->|All headings measured: FINISH| Review["4 · Review<br/>(Harmonic Curve + Per-Heading Table + Hold Re-measure / Save)"]
    Review -->|Hold PORT / STBD| Measure
    Review -->|SAVE DEVIATION| Deviation["5 · Deviation & Converter<br/>(Chart, Header/Rename, Barrel Tape, Compass/Magnetic/True/Error, Share)"]
    Saved --> Deviation
    Deviation -->|Settings| Settings
    Deviation -->|Close · opened from Saved| Saved
    Deviation -->|Close · after save or import| Start
    Setup -->|Back| Start
    Settings -->|Close| Start
    Measure -.->|1.2s Hold ABORT| Start
    Review -.->|1.2s Hold ABORT| Start
```

---

## Repository Structure

| Path | Description |
| :--- | :--- |
| [GEMINI.md](GEMINI.md) | Documentation map linking Why ([SPEC.md](SPEC.md)), What ([README.md](README.md)), and How ([AGENTS.md](AGENTS.md)). |
| [SPEC.md](SPEC.md) | **Why?** Domain background, pedagogical rationale, UX philosophy, and scope. |
| [README.md](README.md) | **What?** Functional overview, screen flow, and repository layout. |
| [AGENTS.md](AGENTS.md) | **How?** Engineering architecture, mathematical formulas, UX invariants, and testing guide. |
| [`src/`](src/public/index.html) | The app source: dependency-free logic modules ([`math.js`](src/core/math.js) harmonic fit and conversion, [`wmm.js`](src/core/wmm.js) offline WMM2025 declination at full degree 12, [`session.js`](src/core/session.js) measurement state machine, [`share.js`](src/core/share.js), [`time.js`](src/core/time.js), [`store.js`](src/core/store.js) `localStorage`), plus the router, [screens](src/screens/), UI kit, CSS, manifest and icons. |
| [`test/`](test/) | `node:test` unit tests (`npm test`) plus NOAA's WMM2025 coefficient file and test values as fixtures (public-domain US Government data). |
| [`e2e/`](e2e/) | Playwright browser tests (`npm run e2e`, dev only): full flow, behaviours, viewport × theme matrix, offline. |
| [`scripts/`](scripts/) | Zero-dependency tooling: `build.mjs` (`src/` → `docs/` plus service worker), `serve.mjs`, `make-icons.mjs`. |
| [`WIP/mock/`](WIP/mock/index.html) | Signed-off 7-screen HTML/CSS/JS prototype (`start`, `setup`, `measure`, `review`, `deviation`, `saved`, `settings`) validating layout, themes, math, and controls across viewports. |
| [`docs/`](docs/README.md) | Built production PWA (generated by `npm run build`, never edited by hand) served via GitHub Pages at `deviator.navigart.net`; deployment steps are in [AGENTS.md §5](AGENTS.md). |
| [`.github/workflows/ci.yml`](.github/workflows/ci.yml) | CI: unit tests, `docs/` build check, browser tests. |
| [LICENCE.md](LICENCE.md) | Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0) full legal text. |

---

## License

Copyright &copy; 2026 [NAVIGART](https://navigart.net) by Gábor Csipek-Czigola.

This work is licensed under the [Creative Commons Attribution-ShareAlike 4.0 International License](https://creativecommons.org/licenses/by-sa/4.0/) ([verbatim legal text](LICENCE.md)).
