# GRIDBREAK

A browser-based futuristic cyberpunk circuit puzzle game built with React, TypeScript, and Vite. Route high-voltage electrical pathways across 30 handcrafted 7×7 levels organized into 8 campaign sectors, progressing from basic wire alignment to tri-state digital logic, discrete-tick capacitors, and multi-channel quantum teleporters.

---

## Features

- **30 Handcrafted 7×7 Levels across 8 Campaign Sectors** — Deterministic, verified puzzles with progressive mechanic introductions and boss syntheses.
- **Tri-State Signal-Processing Engine (`OFF` / `LOW` / `HIGH`)** — Pure, deterministic discrete-tick evaluation supporting directed flows, multi-branch logic gates, paired portals, capacitor charging, and cycle/oscillation detection.
- **7 Core + 7 Advanced Tile Types** — Straight wire, Corner wire, Source, Destination, Obstacle, Switch, plus Splitter, Diode, Inverter, AND Gate, XOR Gate, Teleporter, and Capacitor.
- **Signal Trace Mode (`T`)** — On-demand circuit debugging overlay highlighting `HI` / `LO` / `0` / `ERR` states, blocked diode ports, teleporter entry/exit roles, and capacitor charge levels without affecting simulation.
- **3-Star Scoring & Cumulative Star Progression** — Rewards par move efficiency, completion speed, and zero-hint solves; unlocks higher sectors via combined previous-level completion and cumulative star milestones (up to 90 stars).
- **Zero-Dependency Audio & Persistence** — Procedural Web Audio API sound effects and toggleable ambient synth music; automatic `localStorage` persistence with backward-compatible schema migration (`v1–v3 → v4`).

---

## Technology Stack

- **UI Framework:** React 19 + TypeScript 5.8 (strict mode)
- **Bundler & Dev Server:** Vite 6
- **Icons:** `lucide-react`
- **Audio:** Browser Web Audio API (zero external audio files)
- **Persistence:** Browser `localStorage` (`gridbreak_save_v1`)
- **Testing:** Vitest 3

No external backend or API keys are required.

---

## Installation & Commands

### Prerequisites
- Node.js 20+ (verified on Node `v22.23.1`) and npm 10+

### Install Dependencies
```bash
npm ci
```

### Development Server
```bash
npm run dev
```
Starts the Vite dev server on `http://localhost:5173`.

### Run Tests
```bash
npm test
```
Runs the full Vitest suite (7 test files, 144 automated tests covering all 30 levels, tri-state logic, star progression, and save migrations).

### Type-Check & Production Build
```bash
npm run build
```
Runs strict TypeScript checking (`tsc`) followed by `vite build`, outputting the deployable static bundle into `dist/`.

### Preview Production Build Locally
```bash
npm run preview
```
Serves the built `dist/` bundle on `http://localhost:4173`.

---

## Deployment

GRIDBREAK compiles to a 100% static client-side bundle in `dist/` configured with relative asset paths (`base: './'`) and in-app state navigation (no server-side URL rewrite rules required).

It can be deployed directly to any static hosting provider:

- **Netlify / Vercel / Cloudflare Pages:** Connect the repository with build command `npm run build` and publish directory `dist`, or drag-and-drop the `dist/` folder directly.
- **GitHub Pages (root or subpath):** Publish the contents of `dist/` to your Pages branch (`base: './'` ensures assets resolve cleanly under both `/` and `/<repo>/`).
- **Nginx / Apache / S3 Static Hosting:** Upload the contents of `dist/` to your web root or bucket.

*Note: Typography uses Google Fonts (`Orbitron`, `Rajdhani`, `JetBrains Mono`) declared in `index.html`, with graceful local sans-serif/monospace fallbacks when played offline.*

---

## Game Controls

| Input | Action |
|---|---|
| **Left Click** | Rotate wire / logic tile 90° clockwise, or toggle Switch `ON` / `OFF` |
| **`T`** | Toggle Signal Trace debugging overlay |
| **`H`** | Apply a Hint (auto-aligns the next unsolved tile along the solution path; 3 per level) |
| **`R`** | Restart the current level immediately |
| **`Esc` / `P`** | Pause or resume gameplay |

*Browser modifier combinations (`Ctrl+R`, `Ctrl+T`, etc.) are ignored so standard browser shortcuts continue working normally.*

---

## Advanced Tile Mechanics

The Phase 03B signal engine evaluates three distinct signal states: **`OFF`** (undriven/floating), **`LOW`** (driven inactive signal, e.g., downstream of an `OFF` Switch fed by `HIGH`, or an Inverter receiving `HIGH`), and **`HIGH`** (active voltage).

1. **Splitter (`splitter`):** Multi-port passive junction hub (`T-junction` 3-way or `Cross` 4-way) that fans an incoming signal simultaneously across all other connected ports.
2. **Diode (`diode`):** Strict one-way semiconductor (`S → N` at `0°`). Permits forward flow and blocks reverse flow (logged as blocked ports in Signal Trace Mode).
3. **Inverter (`inverter`):** Reverses driven signals (`HIGH → LOW`, `LOW → HIGH`). An undriven `OFF` input outputs `OFF` (never creates free power).
4. **AND Gate (`and_gate`):** Requires both inputs to be driven (`!== OFF`). Emits `HIGH` only when `HIGH + HIGH`; emits `LOW` for `HIGH + LOW` or `LOW + LOW`; emits `OFF` if either input is undriven.
5. **XOR Gate (`xor_gate`):** Requires both inputs to be driven (`!== OFF`). Emits `HIGH` when `HIGH + LOW` or `LOW + HIGH`; emits `LOW` for `HIGH + HIGH` (conflict) or `LOW + LOW`; emits `OFF` if either input is undriven.
6. **Teleporter (`teleporter`):** Color-coded portal pairs (`A` Cyan, `B` Violet, `C` Amber, `D` Magenta) forming lossless virtual bridges across sealed walls. Displays dynamic entry/exit indicators and safely handles loops.
7. **Capacitor (`capacitor`):** Discrete-tick charge storage element (`S → N` at `0°`). Accumulates charge across discrete simulation ticks when fed `HIGH` until reaching its `chargeThreshold`, then emits steady `HIGH`. Evaluation is stateless and deterministic.

**Oscillation & Fault Protection:** Unstable feedback loops (combinational odd-inverter rings or temporal capacitor-inverter loops) trigger an `oscillation_fault` diagnostic banner, highlight faulty tiles in red, and prevent victory until the loop is stabilized.

---

## Campaign Sectors (30 Levels)

| Sector | Name | Levels | Focus & Star Unlock Range |
|---|---|---:|---|
| **SECTOR 01** | **INITIATION** | 1–3 | Linear wiring, corners, obstacle bypasses (`0–4 ★`) |
| **SECTOR 02** | **CONVERGENCE** | 4–5 | Parallel routing and switch relays (`6–9 ★`) |
| **SECTOR 03** | **OVERLOAD** | 6–8 | Double junctions, restricted move budgets, false connections (`12–18 ★`) |
| **SECTOR 04** | **CORE BREACH** | 9–10 | Dense expert multi-switch matrices (`22–25 ★`) |
| **SECTOR 05** | **SYNAPTIC** | 11–15 | Splitter, Diode, Inverter, AND Gate, and Synaptic Bridge boss (`27–36 ★`) |
| **SECTOR 06** | **QUANTUM** | 16–20 | Teleporters (`A`/`B`), Capacitors, and Quantum Lock boss (`39–50 ★`) |
| **SECTOR 07** | **CRITICAL** | 21–25 | XOR Gate, interference grids, 3-capacitor cascades, Critical Mass boss (`53–65 ★`) |
| **SECTOR 08** | **SINGULARITY** | 26–30 | Triple/quad portals, Paradox Loop suppression, Omega Conduit, and Singularity finale (`68–80 ★`) |

---

## Save Data & Progression Behavior

- Progress and settings persist automatically in `localStorage` under key **`gridbreak_save_v1`** (current schema version **`4`**).
- Unlocking Level `N` (`N ≥ 2`) requires **both** completing Level `N - 1` **and** reaching Level `N`'s cumulative star threshold (`2★` for Level 2 up to `80★` for Level 30 out of `90★` maximum).
- Replaying a completed level never duplicates stars; total stars increase strictly by `max(0, newStars - previousBestStars)`.
- Older saves (`v1`, `v2`, `v3`) migrate automatically to `v4` on load while retaining all earned stars, completed levels, best scores, settings, and previously unlocked levels.
- **Reset Progress** (Settings screen, with two-step confirmation) clears level progress back to Level 1 while preserving audio and animation preferences.

---

## License

No license file is currently included in this repository. Add an explicit `LICENSE` file before publishing publicly if you intend to grant third-party usage or redistribution rights.
