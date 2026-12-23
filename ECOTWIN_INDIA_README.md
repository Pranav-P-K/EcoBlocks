# EcoTwin India — PITHON'26 Round 3 Prototype

**Team ID:** `PI012` · **Team Name:** Hype · **Members:** Srinivasan E, Harish M, Pranav P K  
**Built by integrating:** `EcoBlocks-PEC-Hackathon` (Express + React/Vite/CesiumJS/Chart.js + Expo WebView) + **PITHON'26 Rounds 1 & 2** verified CPCB dataset & ML pipelines.

## What Was Integrated
1. **Verified Offline Data Engine (`data-engine/export_ecotwin_data.py`):**
   Converts all 36 hourly CSV files (315,648 rows, 12 stations, 5 cities, 2023–2025, 24 variables) + Round 1 forensics + Round 2 zero-leakage OLS models into 5 compact JSON files under `backend/data/` (`677 KB` total — loads instantaneously offline).
2. **Upgraded Backend (`backend/server.js`):**
   - `GET /api/health` — offline data pack & optional live API status
   - `GET /api/india/stations` — 12 stations with real GPS coords, eligibility (`5618` excluded `<70%`), NAAQS bands, WHO× multiples, forensic badges
   - `GET /api/india/series?city=Delhi&year=2025` — valid daily multi-pollutant series (`PM2.5`, `PM10`, `NO2`, `Ozone`)
   - `GET /api/india/analytics` — intra-city spread, 2023→2025 trajectories, monthly/diurnal cycles, 24-variable completeness, Task 6 `>500` sensitivity
   - `GET /api/india/forensics` — Tukey outliers, Kolkata 41-day persistence episode, Velachery `295h` flatline, Aya Nagar `706h PM2.5 > PM10`, sensor-cap events
   - `POST /api/india/predict-pm25` — live Round 2 `OLS-3`, `OLS-3 + City FE`, and `PM10-only` inference with automatic Chennai (`R²=-0.349`) & severe-regime (`≥250` bias `−58.96`) reliability warnings
   - `GET /api/india/alerts?role=public|authority` — dynamic citizen health advisories & authority QA/QC maintenance tickets
   - `POST /api/india/simulate-grounded` — deterministic illustrative what-if scenarios anchored to real station baselines (no LLM-invented forecast arrays)
   - `GET /api/block-data` — optional live Open-Meteo overlay
   - All hardcoded API keys removed → `.env.example` added.
3. **3D Digital Twin Web Client (`web-client/`):**
   - `src/cesium/initViewer.tsx` — bulletproof 3D globe (works **with or without** `VITE_CESIUM_ION_TOKEN` via CartoDB dark basemap fallback, centered on India)
   - `src/cesium/indianStations.ts` — 12 clickable 3D PM2.5 magnitude pillars & anomaly alert rings
   - `src/components/EcoTwinPanel.tsx` — sleek dark Command Center with **Public / Authority Role Toggle** and 5 interactive tabs: **Monitor**, **Visuals**, **Forensics**, **PM2.5 ML**, and **Alerts & 3D**
   - `src/components/DashboardPage.tsx` — wires 3D station clicking + EcoBlocks' 6 original 3D urban interventions (`Green Wall`, `Algae Panel`, `DAC`, `Building Retrofit`, `Biochar`, `Cool Roof + Solar`)
4. **Mobile App (`mobile-app/app/index.tsx`):**
   Configurable `EXPO_PUBLIC_WEB_URL` pointing to the deployed/local dashboard for instant Android/iOS demoing.

## Run Locally (Two Terminals)
```powershell
# Terminal 1: Backend (works 100% offline with zero .env keys!)
cd backend
node server.js

# Terminal 2: Web Client
cd web-client
npm run dev
```
Open `http://localhost:5173` → click **Launch 3D Digital Twin →**.

To rebuild the JSON data pack from the 36 CSVs:
```powershell
python data-engine/export_ecotwin_data.py
```
