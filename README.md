# HydroWatch — Everyday Flood Depth Checker (Bengaluru)

HydroWatch is a Bengaluru-focused urban flood safety and routing web app. Upload a street-level flood photo (or pick one of 4 built-in Bengaluru corridor presets) to estimate water depth, road risk, vehicle passability, and safety hazards in **English or Kannada (ಕನ್ನಡ)** — then immediately find flood-free detours, publish live city alerts with one-click WhatsApp/SMS warning cards, or draft a complaint to BBMP.

---

## Present Workflow

```text
┌───────────────────┐    ┌──────────────────────────────┐    ┌─────────────────────────┐    ┌────────────────────────────────┐
│  1. Add a Photo   │ -> │ 2. Parallel Depth & Safety   │ -> │ 3. Clear Safety Summary │ -> │        4. Take Action          │
│                   │    │    Check (3 Sub-Agents)      │    │                         │    │                                │
│ • Upload photo or │    │ • Depth & reference sizing   │    │ • Everyday depth & risk │    │ • Safe Routes (detour map)     │
│   pick a sample   │    │ • Safety & summary (EN / KN) │    │ • Vehicle passability   │    │ • City Alerts + PNG/WA/SMS     │
│ • Optional blur,  │    │ • Water line & hazard boxes  │    │ • Interactive overlays  │    │ • Report to BBMP (draft/1533)  │
│   GPS & ruler     │    │ • Streamed live via SSE      │    │ • Optional close-up check│    │                                │
└───────────────────┘    └──────────────────────────────┘    └─────────────────────────┘    └────────────────────────────────┘
```

Language toggle (**English | ಕನ್ನಡ**) in the header switches UI labels, risk ratings, vehicle guidance, generated warning cards, and the language requested from the AI safety summary sub-agent (persisted in `localStorage`).

---

## App Sections & Key Features

### 1. Flood Checker
- **Photo Input & Presets:** Drag-and-drop or upload a street photo, or test 4 bundled Bengaluru flood scenes (`lib/sample-data.js` & `public/samples/`):
  - **Koramangala** (`Minimal`, ~8 cm — Koramangala 4th Block / Inner Ring Road)
  - **Silk Board** (`Moderate`, ~23 cm — Silk Board Junction / Outer Ring Road)
  - **Hebbal Underpass** (`Severe`, ~45 cm — Hebbal Flyover Underpass / Bellary Road)
  - **Bellandur** (`Critical`, ~68 cm — Bellandur Lake / Ecospace Outer Ring Road)
- **Pre-Scan Controls:** Bengaluru corridor & GPS location picker, optional known-object anchor hint, **Privacy Blur** redaction tool before upload, and **Manual Measure** ruler calibration.
- **Parallel Multi-Sub-Agent Scanning:** Server-side **Gemini 4 Flash** (`gemini-4-hydrogen`) runs 3 concurrent sub-agents with `ThinkingLevel.LOW` and streams results progressively over Server-Sent Events (`/api/analyze-image-stream`):
  1. **Depth & Reference Calibration Sub-Agent** — estimates depth, reference anchor, and per-vehicle submersion.
  2. **Safety & Summary Sub-Agent** — generates hazards and plain-language commuter advice in English or Kannada.
  3. **Spatial Overlay Sub-Agent** — detects the water line and bounding boxes for landmarks, vehicles, and dangers.
- **Interactive Results:** HTML5 `<canvas>` overlay with layer toggles (Water Line, Landmarks, Dangers, Vehicles), 4-tier road risk meter, 4-vehicle clearance matrix (Scooters & Motorcycles, Cars & Hatchbacks, SUVs & Tall Cars, Buses & Large Trucks), hazards & safety tips, optional **Pass 2 Close-Up Verification** (`/api/analyze-crops`), Next-Action shortcuts, and GeoJSON export/preview (`/api/hazards.geojson`).

### 2. Safe Routes (`public/safe-routes.js`)
- Powered by **Google Maps Platform** (Maps JS API, Routes library, Places API, Advanced Markers).
- Compares alternative routes for **Car/SUV**, **Two-Wheeler**, and **Walk** (with avoid tolls/highways options) and quick Bengaluru commute presets.
- Syncs active community flood reports from Firestore, flags route overlap with flooded zones, offers a **Flood-Bypass Detour**, shows turn-by-turn steps, and provides a direct Google Maps launch link.

### 3. City Alerts & Warning Card (`public/city-alerts.js`, `public/warning-card.js`)
- **Shared Live Database:** Uses **Firebase Firestore** and **Google Sign-In** so Bengaluru commuters can share and view live flood conditions across devices:
  - `/floodReports/{reportId}` — flood reports (location, ward, corridor, coordinates, depth, severity, passability, summary, status, vote counts).
  - `/floodReports/{reportId}/votes/{userId}` — atomic per-user status confirmations (**Still Flooded** / **Cleared**).
- **Live Feed Filters:** Filter alerts by `All`, `Active Only`, or `Cleared`.
- **One-Click Share & Warning Card:** Generate and share formatted alerts in English or Kannada via **WhatsApp** (`wa.me`), **SMS** (`sms:`), **Copy Alert Text**, or download a **1080×1350 PNG Warning Card** rendered on-device.

### 4. Report to BBMP
- Carries over the scanned photo evidence preview, depth/risk summary, ward, and coordinates.
- Checks BBMP Sahaaya portal reachability via `GET /api/bbmp/check` and surfaces the **24/7 BBMP Helpline (`1533`)**.
- Generates an editable complaint draft (category, area/ward/GPS, landmark, subject, details) with one-click copy buttons, **Save Photo to Attach**, and a direct link to the BBMP Sahaaya portal.

---

## Configuration

Copy or configure the variables listed in `.env.example` (never commit real secrets):

| Variable | Purpose |
| :--- | :--- |
| `GEMINI_API_KEY` | Server-side Gemini API key used by `lib/gemini-vision.js` and `lib/ollama-vision.js` for the parallel Gemini 4 Flash (`gemini-4-hydrogen`) vision pipeline. |
| `VITE_GOOGLE_MAPS_API_KEY` | Google Maps Platform key served to the Safe Routes view via `GET /api/maps/config`. |
| `PORT` | HTTP server port (defaults to `3000`). |

Firebase configuration and security rules live in `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, and `security_spec.md`.

---

## Quick Start

```bash
npm install
npm start
```

Open **http://localhost:3000** in your browser.

---

## REST API Endpoints (`server.js`)

The Node.js `node:http` server enforces a **15 MB** JSON payload guard and path-traversal protection for static files.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Server health and active model configuration. |
| `GET` | `/api/models` | Active vision model info (`gemini-4-hydrogen`). |
| `GET` | `/api/samples` | Metadata for the 4 bundled Bengaluru flood presets. |
| `GET` | `/api/corridors` | Bengaluru flood-prone corridor definitions. |
| `GET` | `/api/bbmp/check` | Checks reachability of the BBMP Sahaaya portal (with `1533` helpline info). |
| `GET` | `/api/maps/config` | Returns client-side Google Maps Platform configuration. |
| `GET` | `/api/hazards.geojson` | Exports active flood hazard points as GeoJSON. |
| `GET` | `/firebase-applet-config.json` | Serves Firebase web app configuration. |
| `POST` | `/api/analyze-image` | Runs the 3 concurrent Gemini sub-agents and returns the merged JSON result. |
| `POST` | `/api/analyze-image-stream` | Runs the same 3 sub-agents and streams progressive SSE `partial` events before the final result. |
| `POST` | `/api/analyze-crops` | Runs Pass 2 close-up crop sub-agents concurrently to refine water-line depth estimates. |
| `POST` | `/api/reports/reset` | Resets in-memory server report state. |

---

## Scripts & Tests

| Command | Description |
| :--- | :--- |
| `npm start` | Starts `server.js` on `PORT` (default `3000`). |
| `npm run build` | Syntax-checks server, `lib/`, and `public/` JS files (including `city-alerts.js` as an ES module). |
| `npm run lint` | Runs the same Node syntax checks across server and client scripts. |
| `npm test` / `npm run test:alerts` | Runs `test/unit_m4_alerts_i18n.js` (bilingual prompts, warning card, and alerts verification). |
| `npx eslint firestore.rules` | Validates Firestore security rules using `@firebase/eslint-plugin-security-rules`. |
| `npm run test:unit` | Runs legacy `unit_m1.js`, `unit_m2.js`, and `unit_m3.js` suites (note: these contain assertions from an earlier multi-engine design). |
| `npm run test:benchmark` | Runs `test/benchmark_accuracy.js`. |

---

## Project Structure

- `server.js` — Node.js HTTP server, static file hosting, SSE streaming, and REST API routes
- `lib/`
  - `gemini-vision.js` — `@google/genai` client wrapper for Gemini 4 Flash (`gemini-4-hydrogen`) with `ThinkingLevel.LOW`
  - `ollama-vision.js` — Multi-sub-agent parallel Gemini vision pipeline (filename retained from an earlier version; local Ollama mode is not used)
  - `depth-calibration.js` — Reference-object depth calibration and vehicle passability logic
  - `geojson.js` — GeoJSON serialization for flood hazards
  - `terrain.js` — Bengaluru corridor and terrain metadata
  - `sample-data.js` — 4 bundled Bengaluru flood presets and image fingerprinting
- `public/`
  - `index.html` — 4-section layout (Flood Checker, Safe Routes, City Alerts, Report to BBMP)
  - `style.css` — Light white + bright accent UI styling
  - `app.js` — Flood Checker, canvas overlays, blur/measure tools, SSE client, and Report to BBMP workflow
  - `safe-routes.js` — Google Maps alternative routes, flood overlap detection, and detour builder
  - `city-alerts.js` — Firebase Auth & Firestore live city alerts feed with atomic voting (ES module)
  - `warning-card.js` — WhatsApp/SMS formatter and 1080×1350 PNG warning card generator
  - `i18n.js` — English & Kannada (`ಕನ್ನಡ`) translation dictionary and toggle state
  - `samples/` — Bundled Bengaluru preset JPEGs (`koramangala.jpg`, `silk-board.jpg`, `hebbal-underpass.jpg`, `bellandur.jpg`)
- `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, `security_spec.md` — Firebase configuration, data schema, and security rules
- `test/` — `unit_m4_alerts_i18n.js` (current), `benchmark_accuracy.js`, legacy `unit_m1.js`–`unit_m3.js`, `verify_analyzer.js`, and `e2e/`
