# GRIDBREAK

**Current Version:** `v2.0.0`

A browser-based futuristic cyberpunk circuit puzzle game built with React, TypeScript, and Vite. Route high-voltage electrical pathways across a 30-level campaign (8 sectors), compete on deterministic **Daily Circuit Challenges**, design and share custom circuits in **Circuit Forge**, and step through deterministic solve sessions in the **Circuit Replay Studio**.

---

## Features

- **30 Handcrafted 7×7 Campaign Levels (8 Sectors):** Deterministic, engine-verified puzzles spanning Initiation, Convergence, Overload, Core Breach, Synaptic, Quantum, Critical, and Singularity.
- **Tri-State Signal-Processing Engine (`OFF` / `LOW` / `HIGH`):** Pure discrete-tick evaluation supporting directed flows, Splitter fanout, Diode one-way blocking, Inverters, AND & XOR logic gates, paired Teleporter channels (`A–D`), discrete-tick Capacitors, and combinational/temporal oscillation detection.
- **Signal Trace Mode (`T`):** Live debugging overlay showing `HI` / `LO` / `0` / `ERR` states, blocked diode ports, teleporter entry/exit roles, and capacitor charge levels without altering simulation.
- **Daily Circuit Challenge:** One deterministic UTC-seeded puzzle every day (`#1` from `2026-01-01`), engine-validated before presentation, with one Official attempt per day, unlimited Practice Mode, live UTC countdown, and persistent streaks & performance statistics.
- **Circuit Forge (Custom Puzzle Editor):** Build, configure, test-play, validate, save, and share custom 7×7 puzzles using all 13 playable tiles, 50-step Undo/Redo, 1-click Verify & Scramble, an isolated local puzzle library (`gridbreak_forge_v1`), and compact validated `GBF1:` share codes.
- **Circuit Replay System:** Automatic deterministic action logging (`rotate`, `toggle`, `hint`, `restart`, `complete`) for completed Campaign and Daily runs with Play/Pause, Step Forward/Backward, Timeline Slider, `0.5×–4×` playback speed, synchronized signal telemetry, local library (`gridbreak_replays_v1`), and validated `.gridbreak-replay.json` file export/import.
- **Zero-Backend Static Portability:** Procedural Web Audio API SFX/music, full favicon/touch/PWA branding (`public/`), and automated GitHub Pages workflow (`.github/workflows/deploy.yml`).

---

## Technology Stack

- **UI Framework:** React 19 + TypeScript 5.8 (strict mode)
- **Bundler & Dev Server:** Vite 6
- **Icons:** `lucide-react`
- **Audio & Persistence:** Browser Web Audio API & `localStorage`
- **Testing:** Vitest 3 (10 test suites, 159 automated tests)

No backend or external API keys are required.

---

## Setup & Execution Instructions

### Option A — Serve the Prebuilt Static Site (`dist/`)
The release package includes a ready-to-run production build inside `dist/` configured with relative asset paths (`base: './'`). Serve `dist/` with any static file server (e.g., `npx serve dist`, Python `python3 -m http.server --directory dist`, Nginx, Netlify, Cloudflare Pages, or GitHub Pages).

### Option B — Local Development & Build from Source
**Prerequisites:** Node.js 20+ (verified on Node `v22.23.1`) and npm 10+.

```bash
# 1. Install exact locked dependencies
npm ci

# 2. Start local development server (http://localhost:5173)
npm run dev

# 3. Run the full automated test suite (159 tests)
npm test

# 4. Run strict TypeScript type-checking
npx tsc --noEmit

# 5. Build production static bundle into dist/
npm run build

# 6. Preview the production bundle locally (http://localhost:4173)
npm run preview
```

---

## GitHub Pages Deployment

Automated deployment is configured in `.github/workflows/deploy.yml`:

- Triggers on pushes to `main` and manual `workflow_dispatch`.
- Runs `npm ci`, `npm test`, and `npx tsc --noEmit` before building (skips deploy if validation fails).
- Builds with repository-aware `VITE_BASE_PATH=/${{ github.event.repository.name }}/` and deploys `dist/` via official GitHub Pages actions (`configure-pages@v5`, `upload-pages-artifact@v3`, `deploy-pages@v4`).

---

## Game Controls

| Input | Action |
|---|---|
| **Left Click** | Rotate wire/logic tile 90° CW, or toggle Switch `ON`/`OFF` (in Forge: place/rotate tile) |
| **Right Click** *(Forge)* | Inspect and configure an existing tile without overwriting it |
| **`T`** | Toggle Signal Trace debugging overlay |
| **`H`** | Apply a Hint (auto-aligns next unsolved tile; 3 per level) |
| **`R`** | Restart level (disabled during Official Daily runs; in Forge: rotate selected tile/tool) |
| **`Ctrl+Z` / `Ctrl+Y`** *(Forge)* | Undo / Redo editor changes |
| **`Esc` / `P`** | Pause or resume gameplay |

---

## Advanced Tile Mechanics

1. **Splitter:** Multi-port passive junction hub (`T-junction` 3-way or `Cross` 4-way) fanning signals across all connected ports.
2. **Diode:** Strict one-way semiconductor (`S → N` at `0°`); blocks reverse current.
3. **Inverter:** Reverses driven signals (`HIGH → LOW`, `LOW → HIGH`); undriven `OFF` stays `OFF`.
4. **AND Gate:** Emits `HIGH` only when both inputs are `HIGH`; any `OFF` input emits `OFF`.
5. **XOR Gate:** Emits `HIGH` when one input is `HIGH` and the other is driven `LOW`; `HIGH+HIGH` and `LOW+LOW` emit `LOW`; any `OFF` input emits `OFF`.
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

## Save Data & Storage Keys

GRIDBREAK isolates data across three client-side `localStorage` keys:

- **`gridbreak_save_v1`** *(schema `v5`, automatic migration from `v1–v4`)*: Campaign unlocks, completions, stars, best scores, settings, and Daily Challenge official records & streaks.
- **`gridbreak_forge_v1`**: Custom puzzles created or imported in Circuit Forge.
- **`gridbreak_replays_v1`**: Recorded & imported deterministic Circuit Replays (up to 30 most recent).

---

## License

No license file is currently included in this repository. Add an explicit `LICENSE` file before publishing publicly if you intend to grant third-party usage or redistribution rights.
