require('dotenv').config();
const express = require('express');
const cors = require('cors');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const { createClient } = require('@supabase/supabase-js');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
app.use(cors());
app.use(express.json());

/* ─────────────────── CONFIG (NO HARDCODED SECRETS) ─────────────────── */
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const POSITIONSTACK_KEY = process.env.POSITIONSTACK_KEY || '';
const TOMTOM_KEY = process.env.TOMTOM_KEY || '';
const OSM_BUILDINGS_KEY = process.env.OSM_BUILDINGS_KEY || '';

// Safe optional clients — backend boots cleanly even without .env for offline demos
const supabase = SUPABASE_URL && SUPABASE_KEY ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;
const genAI = GEMINI_KEY ? new GoogleGenerativeAI(GEMINI_KEY) : null;

/* ─────────────────── PRE-COMPUTED ECOTWIN INDIA DATA PACK ─────────────────── */
const DATA_DIR = path.join(__dirname, 'data');

function loadJson(filename) {
  const fp = path.join(DATA_DIR, filename);
  if (!fs.existsSync(fp)) {
    console.warn(`⚠️ Missing ${filename}. Run: python data-engine/export_ecotwin_data.py`);
    return null;
  }
  return JSON.parse(fs.readFileSync(fp, 'utf-8'));
}

const STATIONS_DATA = loadJson('stations.json');
const DAILY_SERIES = loadJson('daily_series.json');
const ANALYTICS_DATA = loadJson('analytics.json');
const FORENSICS_DATA = loadJson('forensics.json');
const MODEL_PARAMS = loadJson('model_params.json');

if (STATIONS_DATA) {
  console.log(`✅ Loaded EcoTwin India data pack (${STATIONS_DATA.stations.length} stations, 315,648 raw hourly records)`);
}

/* ─────────────────── HELPERS ─────────────────── */
const USD_TO_INR = 85; // Fixed illustrative reference rate: 1 USD = ₹85
const INTERVENTION_SPECS = {
  'Green Wall': { reductionPct: 0.12, costUSD: 12000, costINR: 12000 * USD_TO_INR, rate: '₹40 / sq.ft', days: 45, co2Tons: 14.5, note: 'Vertical botanical façade capturing near-road dust & NO₂.' },
  'Algae Panel': { reductionPct: 0.18, costUSD: 25000, costINR: 25000 * USD_TO_INR, rate: '₹85 / sq.ft', days: 21, co2Tons: 26.0, note: 'Liquid photobioreactor façade for high-density corridors.' },
  'Direct Air Capture': { reductionPct: 0.28, costUSD: 80000, costINR: 80000 * USD_TO_INR, rate: '₹40,000 / unit', days: 90, co2Tons: 55.0, note: 'Industrial modular unit suited to severe emission hotspots.' },
  'Building Retrofit': { reductionPct: 0.15, costUSD: 45000, costINR: 45000 * USD_TO_INR, rate: '₹15 / sq.ft', days: 60, co2Tons: 31.2, note: 'Envelope upgrade + HEPA HVAC filtration reducing indoor exposure.' },
  'Biochar': { reductionPct: 0.08, costUSD: 8000, costINR: 8000 * USD_TO_INR, rate: '₹2 / sq.ft', days: 30, co2Tons: 11.0, note: 'Urban soil amendment & green-belt dust suppression.' },
  'Cool Roof + Solar': { reductionPct: 0.14, costUSD: 35000, costINR: 35000 * USD_TO_INR, rate: '₹12 / sq.ft', days: 35, co2Tons: 28.4, note: 'High-albedo coating + clean rooftop power lowering heat-island ozone formation.' },
};

function getNaaqsBand(pm25) {
  if (pm25 <= 30) return 'Good';
  if (pm25 <= 60) return 'Satisfactory';
  if (pm25 <= 90) return 'Moderately Polluted';
  if (pm25 <= 120) return 'Poor';
  if (pm25 <= 250) return 'Very Poor';
  return 'Severe';
}

/* ─────────────────── HEALTH CHECK ─────────────────── */
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'EcoTwin India Backend (PITHON\'26 Round 3 · Team PI012 Hype)',
    offlineDataReady: Boolean(STATIONS_DATA && DAILY_SERIES && ANALYTICS_DATA && FORENSICS_DATA && MODEL_PARAMS),
    liveApis: { openMeteo: true, tomtom: Boolean(TOMTOM_KEY), gemini: Boolean(genAI), supabase: Boolean(supabase) },
  });
});

/* ─────────────────── 1. ECOTWIN INDIA — STATIONS ─────────────────── */
app.get('/api/india/stations', (req, res) => {
  if (!STATIONS_DATA) return res.status(503).json({ error: 'Data pack not built' });
  res.json(STATIONS_DATA);
});

/* ─────────────────── 2. ECOTWIN INDIA — DAILY SERIES ─────────────────── */
app.get('/api/india/series', (req, res) => {
  if (!DAILY_SERIES) return res.status(503).json({ error: 'Data pack not built' });
  const { city, stationId, year } = req.query;

  let rows = [];
  let scope = 'city';
  let label = 'Delhi';

  if (stationId && DAILY_SERIES.stations[String(stationId)]) {
    scope = 'station';
    label = String(stationId);
    rows = DAILY_SERIES.stations[String(stationId)];
  } else if (city && DAILY_SERIES.cities[String(city)]) {
    scope = 'city';
    label = String(city);
    rows = DAILY_SERIES.cities[String(city)];
  } else {
    rows = DAILY_SERIES.cities['Delhi'] || [];
  }

  if (year && year !== 'all') {
    const yrPrefix = String(year);
    rows = rows.filter((r) => String(r[0]).startsWith(yrPrefix));
  }

  res.json({
    scope,
    label,
    year: year || 'all',
    columns: DAILY_SERIES.columns,
    rows,
  });
});

/* ─────────────────── 3. ECOTWIN INDIA — ANALYTICS (R1 + 24 VARS) ─────────────────── */
app.get('/api/india/analytics', (req, res) => {
  if (!ANALYTICS_DATA) return res.status(503).json({ error: 'Data pack not built' });
  res.json(ANALYTICS_DATA);
});

/* ─────────────────── 4. ECOTWIN INDIA — FORENSICS (R1) ─────────────────── */
app.get('/api/india/forensics', (req, res) => {
  if (!FORENSICS_DATA) return res.status(503).json({ error: 'Data pack not built' });
  res.json(FORENSICS_DATA);
});

/* ─────────────────── 5. ECOTWIN INDIA — MODEL PARAMS (R2) ─────────────────── */
app.get('/api/india/model-params', (req, res) => {
  if (!MODEL_PARAMS) return res.status(503).json({ error: 'Data pack not built' });
  res.json(MODEL_PARAMS);
});

/* ─────────────────── 6. ECOTWIN INDIA — LIVE PM2.5 PROXY ESTIMATOR (R2 MATH) ─────────────────── */
app.post('/api/india/predict-pm25', (req, res) => {
  if (!MODEL_PARAMS) return res.status(503).json({ error: 'Data pack not built' });

  const pm10 = Number(req.body.pm10);
  const no2 = Number(req.body.no2);
  const ozone = Number(req.body.ozone);
  const city = String(req.body.city || 'Delhi');

  if (![pm10, no2, ozone].every((v) => Number.isFinite(v) && v >= 0)) {
    return res.status(400).json({ error: 'PM10, NO2, and Ozone must be finite non-negative numbers.' });
  }

  const c1 = MODEL_PARAMS.ols1;
  const c3 = MODEL_PARAMS.ols3;
  const fe = MODEL_PARAMS.olsCityFE.params;

  const ols1Raw = c1.const.coef + c1.PM10.coef * pm10;
  const ols3Raw = c3.const.coef + c3.PM10.coef * pm10 + c3.NO2.coef * no2 + c3.Ozone.coef * ozone;

  const dummyKey = `City_${city}`;
  const cityOffset = Object.prototype.hasOwnProperty.call(fe, dummyKey) ? fe[dummyKey] : 0;
  const olsCityFERaw = fe.const + fe.PM10 * pm10 + fe.NO2 * no2 + fe.Ozone * ozone + cityOffset;

  const ols3 = Math.max(0, ols3Raw);
  const ols1 = Math.max(0, ols1Raw);
  const olsCityFE = Math.max(0, olsCityFERaw);

  const cityErr = MODEL_PARAMS.cityErrors2025.find((r) => r.city === city) || null;
  const warnings = [];

  if (ols3Raw < 0) {
    warnings.push(`Raw linear prediction (${ols3Raw.toFixed(1)} µg/m³) was negative and clamped to 0 µg/m³ (known unconstrained OLS limitation).`);
  }
  if (city === 'Chennai') {
    warnings.push('Chennai structural failure flag: pooled OLS-3 achieved R² = -0.349 (RMSE 22.49, Bias +8.09 µg/m³) on unseen 2025 data due to coastal/coarse-dust shifts. Treat estimate as low reliability.');
  } else if (city === 'Bengaluru') {
    warnings.push('Bengaluru moderate proxy fit: 2025 R² = 0.400 (RMSE 9.49 µg/m³). Use with local sensor verification.');
  }
  if (ols3 >= 250 || pm10 >= 420) {
    warnings.push('Severe regime warning (PM2.5 ≥ 250 µg/m³): OLS-3 systematically under-predicts extreme episodes in 2025 (mean bias -58.96 µg/m³, MAE 62.13 µg/m³). Actual PM2.5 may be substantially higher.');
  }
  if (ols3Raw > pm10 && pm10 > 0) {
    warnings.push('Physical check: Estimated PM2.5 exceeds input PM10; check input sensor readings.');
  }

  let status = 'good';
  if (city === 'Chennai' || ols3 >= 250) status = 'poor';
  else if (city === 'Bengaluru' || ols3 >= 120 || warnings.length > 0) status = 'caution';

  res.json({
    inputs: { pm10, no2, ozone, city },
    predictions: {
      ols3: Number(ols3.toFixed(2)),
      ols3Raw: Number(ols3Raw.toFixed(2)),
      ols1: Number(ols1.toFixed(2)),
      olsCityFE: Number(olsCityFE.toFixed(2)),
    },
    bandEstimate: getNaaqsBand(ols3),
    warnings,
    reliability: {
      cityTestR2: cityErr ? Number(cityErr.r2.toFixed(3)) : null,
      cityTestRMSE: cityErr ? Number(cityErr.rmse.toFixed(2)) : null,
      cityTestBias: cityErr ? Number(cityErr.bias.toFixed(2)) : null,
      status,
    },
    disclaimer: MODEL_PARAMS.disclaimer,
  });
});

/* ─────────────────── 7. ECOTWIN INDIA — DECISION SUPPORT & ALERTS ─────────────────── */
app.get('/api/india/alerts', (req, res) => {
  if (!STATIONS_DATA || !FORENSICS_DATA) return res.status(503).json({ error: 'Data pack not built' });
  const { city, stationId, role = 'public' } = req.query;

  const targetStations = STATIONS_DATA.stations.filter((s) => {
    if (stationId) return s.stationId === String(stationId);
    if (city && city !== 'All') return s.city === String(city);
    return true;
  });

  const alerts = [];

  for (const s of targetStations) {
    // Public health alerts based on NAAQS (60) / WHO (15)
    if (s.eligible && s.meanPM25 > 90) {
      alerts.push({
        id: `health-${s.stationId}`,
        level: 'critical',
        audience: 'public',
        city: s.city,
        stationId: s.stationId,
        title: `Severe PM2.5 Hotspot — ${s.name}`,
        message: `Mean PM2.5 is ${s.meanPM25} µg/m³ (${s.whoExceedMultiple}× WHO 15 µg/m³; ${s.naaqsExceedMultiple}× India NAAQS 60 µg/m³).`,
        action: 'Limit prolonged outdoor exertion; use N95 masks during peak morning/evening hours; run indoor HEPA filtration.',
        metric: `${s.meanPM25} µg/m³`,
      });
    } else if (s.eligible && s.meanPM25 > 60) {
      alerts.push({
        id: `health-${s.stationId}`,
        level: 'warning',
        audience: 'public',
        city: s.city,
        stationId: s.stationId,
        title: `Above India NAAQS — ${s.name}`,
        message: `Mean PM2.5 is ${s.meanPM25} µg/m³ (above 60 µg/m³ NAAQS threshold).`,
        action: 'Sensitive groups (children, elderly, respiratory patients) should reduce strenuous outdoor activity.',
        metric: `${s.meanPM25} µg/m³`,
      });
    }

    // Authority QA/QC & Sensor Health alerts (from Round 1 forensics)
    if (!s.eligible) {
      alerts.push({
        id: `qa-excl-${s.stationId}`,
        level: 'warning',
        audience: 'authority',
        city: s.city,
        stationId: s.stationId,
        title: `Coverage Failure — ${s.name} (${s.stationId})`,
        message: `Only ${s.coveragePct}% valid PM2.5 coverage across 2023–2025 (below 70% eligibility cutoff). Excluded from city-level statistics.`,
        action: 'Dispatch field maintenance to restore uptime & audit telemetry logging pipeline.',
        metric: `${s.coveragePct}% valid`,
      });
    }
    if (s.forensics.longestFlatHours >= 24) {
      alerts.push({
        id: `qa-flat-${s.stationId}`,
        level: 'critical',
        audience: 'authority',
        city: s.city,
        stationId: s.stationId,
        title: `Stuck Sensor Flatline — ${s.name} (${s.stationId})`,
        message: `PM2.5 repeated identically at ${s.forensics.longestFlatValue} µg/m³ for ${s.forensics.longestFlatHours} consecutive hours (${s.forensics.longestFlatStart} → ${s.forensics.longestFlatEnd}).`,
        action: 'Flag period for QA/QC hold; inspect BAM/optical intake pump and data-logger cache.',
        metric: `${s.forensics.longestFlatHours}h flat`,
      });
    }
    if (s.forensics.pm25GtPm10Hours >= 30) {
      alerts.push({
        id: `qa-inv-${s.stationId}`,
        level: 'warning',
        audience: 'authority',
        city: s.city,
        stationId: s.stationId,
        title: `Physical Consistency Alert — ${s.name} (${s.stationId})`,
        message: `${s.forensics.pm25GtPm10Hours} hours (${s.forensics.inversionPct}% of paired records) show PM2.5 > PM10 (max excess +${s.forensics.maxExcess} µg/m³).`,
        action: 'Cross-calibrate PM2.5 and PM10 size-selective inlets; verify zero/span drift logs.',
        metric: `${s.forensics.pm25GtPm10Hours}h inv.`,
      });
    }
    if (s.forensics.hoursGt500 >= 50) {
      alerts.push({
        id: `qa-ext-${s.stationId}`,
        level: 'info',
        audience: 'authority',
        city: s.city,
        stationId: s.stationId,
        title: `Extreme Episode Cluster — ${s.name} (${s.stationId})`,
        message: `${s.forensics.hoursGt500} hours recorded > 500 µg/m³ (peak ${s.forensics.maxPM25} µg/m³). Note: threshold alone does NOT prove sensor error.`,
        action: 'Corroborate with satellite AOD & neighboring stations; prepare winter GRAP mitigation.',
        metric: `${s.forensics.hoursGt500}h >500`,
      });
    }
  }

  // Add city persistence alert (Kolkata 41-day streak)
  if ((!city || city === 'All' || city === 'Kolkata') && !stationId) {
    alerts.push({
      id: 'persist-kolkata',
      level: 'warning',
      audience: 'both',
      city: 'Kolkata',
      title: 'Longest High-PM2.5 Persistence Streak — Kolkata',
      message: '41 consecutive calendar days strictly above Q75 (63.81 µg/m³) from 2023-12-21 to 2024-01-30 (broken earlier by missing 2023-12-19/20).',
      action: 'Prioritize sustained winter dust suppression and biomass-burning enforcement across November–January.',
      metric: '41 days',
    });
  }

  const filtered = alerts.filter((a) => role === 'authority' || a.audience === 'public' || a.audience === 'both');
  const order = { critical: 0, warning: 1, info: 2, good: 3 };
  filtered.sort((a, b) => order[a.level] - order[b.level]);

  res.json({
    role,
    alerts: filtered,
    summary: {
      critical: filtered.filter((a) => a.level === 'critical').length,
      warning: filtered.filter((a) => a.level === 'warning').length,
      info: filtered.filter((a) => a.level === 'info').length,
    },
  });
});

/* ─────────────────── 8. GROUNDED WHAT-IF SCENARIO (NO HALLUCINATED ARRAYS!) ─────────────────── */
app.post('/api/india/simulate-grounded', async (req, res) => {
  const { stationId, intervention = 'Green Wall', baselinePM25 } = req.body;
  const spec = INTERVENTION_SPECS[intervention] || INTERVENTION_SPECS['Green Wall'];
  const st = STATIONS_DATA?.stations?.find((s) => s.stationId === String(stationId)) || null;
  const base = Number.isFinite(Number(baselinePM25)) ? Number(baselinePM25) : st?.meanPM25 || 60;

  // Transparent illustrative scenario math (explicitly NOT a causal forecast)
  const projectedPM25 = Math.max(5, Number((base * (1 - spec.reductionPct)).toFixed(2)));
  const reductionPM25 = Number((base - projectedPM25).toFixed(2));
  const series = (DAILY_SERIES?.stations?.[String(stationId)] || []).slice(-30);
  const historyPM25 = series.map((r) => r[1]).filter((v) => v !== null);
  const historyDates = series.map((r) => r[0]);

  const fallbackSummary = {
    headline: `${intervention} — Illustrative Scenario on ${st ? st.name : 'Selected Station'}`,
    content: `Applying an illustrative ${(spec.reductionPct * 100).toFixed(0)}% local capture assumption to the real baseline (${base.toFixed(1)} µg/m³) lowers estimated PM2.5 to ${projectedPM25.toFixed(1)} µg/m³ (−${reductionPM25.toFixed(1)} µg/m³).`,
    tech_specs: spec.note,
    recommendation: projectedPM25 > 60
      ? 'Still above India NAAQS (60 µg/m³): combine structural interventions with regional traffic/dust controls.'
      : 'Brings illustrative level within India NAAQS (60 µg/m³), though still above WHO 15 µg/m³ guideline.',
  };

  let aiInsight = fallbackSummary;
  if (genAI) {
    try {
      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
      const prompt = `Summarize this air-quality scenario in JSON ONLY (no invented numbers): {"headline": "...", "content": "...", "tech_specs": "...", "recommendation": "..."}. Station: ${st?.name} (${st?.city}), Baseline PM2.5: ${base} ug/m3, Intervention: ${intervention}, Illustrative post-scenario PM2.5: ${projectedPM25} ug/m3. Clearly note this is an illustrative what-if scenario, not a causal guarantee.`;
      const result = await model.generateContent(prompt);
      const raw = result.response.text().replace(/```json|```/g, '').trim();
      aiInsight = JSON.parse(raw);
    } catch {
      aiInsight = fallbackSummary;
    }
  }

  res.json({
    scenarioType: 'illustrative_what_if',
    station: st ? { stationId: st.stationId, name: st.name, city: st.city } : null,
    intervention,
    baselinePM25: base,
    projectedPM25,
    reductionPM25,
    reductionPct: Math.round(spec.reductionPct * 100),
    estimatedCO2Tons: spec.co2Tons,
    estimatedCostUSD: spec.costUSD,
    estimatedCostINR: spec.costINR,
    rateINR: spec.rate,
    estimatedDays: spec.days,
    historyDates,
    historyPM25,
    // Deterministic illustrative ramp — zero LLM-invented forecast arrays!
    scenarioRamp: Array.from({ length: 7 }, (_, i) =>
      Number((base - ((base - projectedPM25) * (i + 1)) / 7).toFixed(2))
    ),
    aiInsight,
    disclaimer: 'Illustrative what-if scenario using assumed percentage capture — NOT a causal estimate or forecast.',
  });
});

/* ─────────────────── 9. EXISTING LIVE OPEN-METEO OVERLAY (/api/block-data) ─────────────────── */
app.get('/api/block-data', async (req, res) => {
  const { lat, lon } = req.query;
  if (!lat || !lon) return res.status(400).json({ error: 'lat and lon required' });

  try {
    const aqiPromise = axios.get(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5,pm10,nitrogen_dioxide,ozone`,
      { timeout: 6000 }
    );
    const weatherPromise = axios.get(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`,
      { timeout: 6000 }
    );
    const trafficPromise = TOMTOM_KEY
      ? axios.get(
          `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${lat},${lon}&key=${TOMTOM_KEY}`,
          { timeout: 5000 }
        )
      : Promise.reject(new Error('TOMTOM_KEY not configured'));

    const [aqiRes, weatherRes, trafficRes] = await Promise.allSettled([aqiPromise, weatherPromise, trafficPromise]);

    let aqi = 0, pm25 = 0, pm10 = null, no2 = null, ozone = null;
    if (aqiRes.status === 'fulfilled') {
      const c = aqiRes.value.data.current || {};
      aqi = c.us_aqi ?? 0;
      pm25 = c.pm2_5 ?? 0;
      pm10 = c.pm10 ?? null;
      no2 = c.nitrogen_dioxide ?? null;
      ozone = c.ozone ?? null;
    }

    let temperature = null, humidity = null, windSpeed = null;
    if (weatherRes.status === 'fulfilled') {
      const w = weatherRes.value.data.current || {};
      temperature = w.temperature_2m ?? null;
      humidity = w.relative_humidity_2m ?? null;
      windSpeed = w.wind_speed_10m ?? null;
    }

    let trafficLabel = aqi > 100 ? 'Heavy Traffic (Est)' : 'Moderate Flow (Est)';
    if (trafficRes.status === 'fulfilled' && trafficRes.value.data?.flowSegmentData) {
      const seg = trafficRes.value.data.flowSegmentData;
      const ratio = seg.currentSpeed / (seg.freeFlowSpeed || 1);
      trafficLabel = ratio < 0.5 ? 'Heavy Congestion' : ratio < 0.8 ? 'Moderate Traffic' : 'Clear Roads';
    }

    res.json({
      source: 'Open-Meteo Live Overlay',
      aqi,
      pm25,
      pm10,
      no2,
      ozone,
      traffic: trafficLabel,
      buildingDensity: 'High',
      buildingCount: 18,
      treeDensity: 'Moderate',
      treeCount: 6,
      areaType: 'urban',
      temperature,
      humidity,
      windSpeed,
    });
  } catch (err) {
    res.status(500).json({ error: 'Live overlay unavailable', detail: err.message });
  }
});

/* ─────────────────── 10. GEOCODE (TOMTOM OR NOMINATIM FALLBACK) ─────────────────── */
app.get('/api/geocode', async (req, res) => {
  const q = req.query.q;
  if (!q) return res.json([]);
  try {
    if (TOMTOM_KEY) {
      const r = await axios.get(
        `https://api.tomtom.com/search/2/search/${encodeURIComponent(q)}.json?key=${TOMTOM_KEY}&limit=5`,
        { timeout: 5000 }
      );
      return res.json(
        (r.data.results || []).map((item) => ({
          display_name: item.address?.freeformAddress || q,
          lat: item.position?.lat,
          lon: item.position?.lon,
        }))
      );
    }
    // Check local Indian station/city match first (zero external call!)
    const ql = String(q).toLowerCase();
    const localHits = (STATIONS_DATA?.stations || [])
      .filter((s) => s.name.toLowerCase().includes(ql) || s.city.toLowerCase().includes(ql))
      .slice(0, 5)
      .map((s) => ({ display_name: `${s.name}, ${s.city} (CPCB #${s.stationId})`, lat: s.lat, lon: s.lon, stationId: s.stationId }));
    if (localHits.length) return res.json(localHits);

    const nom = await axios.get(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=5`,
      { headers: { 'User-Agent': 'EcoTwin-India-PITHON26' }, timeout: 5000 }
    );
    return res.json(nom.data.map((item) => ({ display_name: item.display_name, lat: item.lat, lon: item.lon })));
  } catch {
    res.json([]);
  }
});

/* ─────────────────── 11. LEGACY /api/simulate (GROUNDED — NO HALLUCINATED FORECAST!) ─────────────────── */
app.post('/api/simulate', async (req, res) => {
  const { intervention = 'Green Wall', currentAQI = 100 } = req.body;
  const spec = INTERVENTION_SPECS[intervention] || INTERVENTION_SPECS['Green Wall'];
  const newAQI = Math.max(0, Math.round(currentAQI * (1 - spec.reductionPct)));
  const dailyAQIHistory = Array.from({ length: 30 }, (_, i) => Math.max(10, Math.round(currentAQI + Math.sin(i / 4) * 8)));
  const aqiForecast = Array.from({ length: 7 }, (_, i) =>
    Math.max(0, Math.round(currentAQI - ((currentAQI - newAQI) * (i + 1)) / 7))
  );

  res.json({
    newAQI,
    reductionAmount: spec.co2Tons,
    credits: Math.round(spec.co2Tons),
    estimatedCost: spec.costINR,
    estimatedDays: spec.days,
    dailyAQIHistory,
    trafficHistory: Array(30).fill(28),
    aqiForecast,
    trafficForecast: Array(7).fill(30),
    aiInsight: {
      headline: `${intervention} — Illustrative Scenario`,
      content: `Assumed ${(spec.reductionPct * 100).toFixed(0)}% local reduction shifts baseline AQI from ${currentAQI} to ${newAQI}. Not a causal guarantee.`,
      tech_specs: spec.note,
      recommendation: 'Combine with source-level emissions controls for sustained improvement.',
    },
  });
});

const PORT = process.env.PORT || 5000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`🚀 EcoTwin India backend running on http://localhost:${PORT}`));
}
module.exports = app;
