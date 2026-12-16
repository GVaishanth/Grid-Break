# GRIDBREAK

**Current Version:** `v1.1.0`

A browser-based futuristic cyberpunk circuit puzzle game built with React, TypeScript, and Vite. Route high-voltage electrical pathways across 30 handcrafted campaign levels (8 sectors) and a deterministic **Daily Circuit Challenge** featuring tri-state digital logic, discrete-tick capacitors, and multi-channel quantum teleporters.

---

## Live Website

- **GitHub Pages URL:** *Pending repository remote configuration — automated via `.github/workflows/deploy.yml` once pushed to `main` and GitHub Pages (GitHub Actions source) is enabled.*

---

## Features

- **30 Handcrafted 7×7 Campaign Levels (8 Sectors):** Deterministic, engine-verified puzzles spanning Initiation, Convergence, Overload, Core Breach, Synaptic, Quantum, Critical, and Singularity.
- **Daily Circuit Challenge (v1.1.0):** One deterministic UTC-seeded puzzle every day (`#1` from `2026-01-01`), validated through the live signal engine before presentation, with one Official attempt per day, unlimited Practice Mode, live UTC countdown, and persistent streaks & performance statistics.
- **Tri-State Signal-Processing Engine (`OFF` / `LOW` / `HIGH`):** Deterministic discrete-tick evaluation supporting directed flows, multi-branch logic gates, paired teleporters, capacitor charge buildup, and combinational/temporal oscillation detection.
- **7 Core + 7 Advanced Tile Types:** Straight wire, Corner wire, Source, Destination, Obstacle, Switch, plus Splitter, Diode, Inverter, AND Gate, XOR Gate, Teleporter, and Capacitor.
- **Signal Trace Mode (`T`):** Live debugging overlay showing `HI` / `LO` / `0` / `ERR` states, blocked diode ports, teleporter entry/exit roles, and capacitor charge levels without affecting simulation.
- **3-Star Scoring & Cumulative Star Progression:** 90 campaign stars with progressive unlock gates (`0★` to `80★`) and backward-compatible `localStorage` persistence (`gridbreak_save_v1`, schema `v5`).
- **Procedural Audio & Static Portability:** Zero-dependency Web Audio API SFX and ambient music; builds to a self-contained static bundle with full favicon/touch/PWA icon branding.

---

## Technology Stack

- **UI Framework:** React 19 + TypeScript 5.8 (strict mode)
- **Bundler & Dev Server:** Vite 6
- **Icons:** `lucide-react`
- **Audio & Storage:** Browser Web Audio API & `localStorage` (`gridbreak_save_v1`)
- **Testing:** Vitest 3 (8 suites, 150 automated tests)

No backend or external API keys are required.

---

## Installation & Local Development

### Prerequisites
- Node.js 20+ (verified on Node `v22.23.1`) and npm 10+

### Install Dependencies
```bash
npm ci
```

### Start Development Server
```bash
npm run dev
```
Serves the app at `http://localhost:5173`.

### Run Tests & Type-Checking
```bash
npm test
npx tsc --noEmit
```

### Production Build & Local Preview
```bash
npm run build
npm run preview
```
Outputs the deployable static website into `dist/` and serves it at `http://localhost:4173`.

---

## GitHub Pages Deployment

Automated deployment is configured in **`.github/workflows/deploy.yml`**:

- Triggers automatically on pushes to **`main`** and manually via **`workflow_dispatch`**.
- Runs `npm ci`, `npm test`, and `npx tsc --noEmit` as hard gates before building (deployment is skipped if validation fails).
- Builds `dist/` with a repository-aware base path (`VITE_BASE_PATH=/${{ github.event.repository.name }}/`) so project sites work cleanly at `https://<username>.github.io/<repository>/`.
- Publishes via `actions/configure-pages@v5`, `actions/upload-pages-artifact@v3`, and `actions/deploy-pages@v4` with minimum permissions (`contents: read`, `pages: write`, `id-token: write`).

To enable on your GitHub repository:
1. Push branch `main` to GitHub.
2. In GitHub **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.
3. The workflow deploys automatically and reports the live Pages URL.

---

## Game Controls

| Input | Action |
|---|---|
| **Left Click** | Rotate wire / logic tile 90° clockwise, or toggle Switch `ON` / `OFF` |
| **`T`** | Toggle Signal Trace debugging overlay |
| **`H`** | Apply a Hint (auto-aligns the next unsolved tile along the solution path; 3 per level) |
| **`R`** | Restart the current level (disabled during Official Daily attempts; enabled in Campaign & Daily Practice) |
| **`Esc` / `P`** | Pause or resume gameplay |

---

## Advanced Tile Mechanics

The engine evaluates three distinct signal states: **`OFF`** (undriven/floating), **`LOW`** (driven inactive signal), and **`HIGH`** (active voltage).

1. **Splitter:** Multi-port passive junction hub (`T-junction` 3-way or `Cross` 4-way) fanning signals across all connected ports.
2. **Diode:** Strict one-way semiconductor (`S → N` at `0°`); blocks reverse current.
3. **Inverter:** Reverses driven signals (`HIGH → LOW`, `LOW → HIGH`); undriven `OFF` stays `OFF`.
4. **AND Gate:** Emits `HIGH` only when both inputs are `HIGH`; any `OFF` input emits `OFF`.
5. **XOR Gate:** Emits `HIGH` when one input is `HIGH` and the other is driven `LOW`; `HIGH + HIGH` and `LOW + LOW` emit `LOW`; any `OFF` input emits `OFF`.
6. **Teleporter:** Color-coded portal pairs (`A` Cyan, `B` Violet, `C` Amber, `D` Magenta) jumping signals across sealed walls with entry/exit indicators.
7. **Capacitor:** Accumulates `HIGH` charge across discrete simulation ticks up to `chargeThreshold`, then emits steady `HIGH`.

---

## Campaign Sectors (30 Levels)

| Sector | Name | Levels | Focus & Star Range |
|---|---|---:|---|
| **SECTOR 01** | **INITIATION** | 1–3 | Linear wiring, corners, obstacle bypasses (`0–4 ★`) |
| **SECTOR 02** | **CONVERGENCE** | 4–5 | Parallel routing and switch relays (`6–9 ★`) |
| **SECTOR 03** | **OVERLOAD** | 6–8 | Double junctions, restricted move budgets, false connections (`12–18 ★`) |
| **SECTOR 04** | **CORE BREACH** | 9–10 | Dense expert multi-switch matrices (`22–25 ★`) |
| **SECTOR 05** | **SYNAPTIC** | 11–15 | Splitter, Diode, Inverter, AND Gate (`27–36 ★`) |
| **SECTOR 06** | **QUANTUM** | 16–20 | Teleporters (`A`/`B`), Capacitors (`39–50 ★`) |
| **SECTOR 07** | **CRITICAL** | 21–25 | XOR Gate, interference grids, multi-capacitor cascades (`53–65 ★`) |
| **SECTOR 08** | **SINGULARITY** | 26–30 | Multi-portal relays, Paradox Loop suppression, Singularity finale (`68–80 ★`) |

---

## Save Data & Progression

- Stored locally under `localStorage` key **`gridbreak_save_v1`** (current schema **`v5`**).
- Preserves all campaign progress (`v1–v4 → v5`) without resetting player stars, scores, or unlocks.
- Daily Challenge records are stored separately inside `saveData.daily.records[YYYY-MM-DD]` and never modify campaign stars or unlocks.

---

## License

No license file is currently included in this repository. Add an explicit `LICENSE` file before publishing publicly if you intend to grant third-party usage or redistribution rights.
