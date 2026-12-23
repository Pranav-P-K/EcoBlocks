/* eslint-disable @typescript-eslint/no-explicit-any */
import axios from "axios";
import { API_BASE } from "./aqi";

export interface StationBadge {
  type: "excluded" | "sensor" | "flatline" | "extreme";
  label: string;
}

export interface StationInfo {
  stationId: string;
  name: string;
  zone: string;
  city: string;
  cityCode: number;
  agency: string;
  lat: number;
  lon: number;
  eligible: boolean;
  validCount: number;
  totalRows: number;
  coveragePct: number;
  meanPM25: number;
  meanPM25_2025: number;
  meanPM10: number | null;
  meanNO2: number | null;
  meanOzone: number | null;
  meanCO: number | null;
  meanSO2: number | null;
  meanAT: number | null;
  meanRH: number | null;
  meanWS: number | null;
  naaqsBand: string;
  naaqsColor: string;
  severity: string;
  whoExceedMultiple: number;
  naaqsExceedMultiple: number;
  badges: StationBadge[];
  forensics: {
    pm25GtPm10Hours: number;
    inversionPct: number;
    maxExcess: number;
    longestFlatHours: number;
    longestFlatValue: number | null;
    longestFlatStart: string | null;
    longestFlatEnd: string | null;
    hoursGt500: number;
    hoursGt900: number;
    maxPM25: number | null;
  };
}

export interface StationsPayload {
  cityOrder: string[];
  cityCodes: Record<string, number>;
  cityCenters: Record<string, { lat: number; lon: number; zoomHeight: number }>;
  stations: StationInfo[];
}

export interface AlertItem {
  id: string;
  level: "critical" | "warning" | "info" | "good";
  audience: "public" | "authority" | "both";
  city: string;
  stationId?: string;
  title: string;
  message: string;
  action: string;
  metric?: string;
}

export interface ProxyPredictionResult {
  inputs: { pm10: number; no2: number; ozone: number; city: string };
  predictions: {
    ols3: number;
    ols3Raw: number;
    ols1: number;
    olsCityFE: number;
  };
  bandEstimate: string;
  warnings: string[];
  reliability: {
    cityTestR2: number | null;
    cityTestRMSE: number | null;
    cityTestBias: number | null;
    status: "good" | "caution" | "poor";
  };
  disclaimer: string;
}

// In-memory cache for static /data/*.json fallbacks so deployment works 100% standalone
const staticCache: Record<string, any> = {};

async function fetchStaticJson<T>(filename: string): Promise<T> {
  if (staticCache[filename]) return staticCache[filename] as T;
  const res = await axios.get(`/data/${filename}`, { timeout: 10000 });
  staticCache[filename] = res.data;
  return res.data as T;
}

async function getWithFallback<T>(apiPath: string, staticFile: string): Promise<T> {
  if (API_BASE) {
    try {
      const res = await axios.get(`${API_BASE}${apiPath}`, { timeout: 3500 });
      return res.data as T;
    } catch {
      // Seamless fallback to bundled static JSON in /public/data/
    }
  }
  return fetchStaticJson<T>(staticFile);
}

function getNaaqsBand(pm25: number): string {
  if (pm25 <= 30) return "Good";
  if (pm25 <= 60) return "Satisfactory";
  if (pm25 <= 90) return "Moderately Polluted";
  if (pm25 <= 120) return "Poor";
  if (pm25 <= 250) return "Very Poor";
  return "Severe";
}

export async function fetchStations(): Promise<StationsPayload> {
  return getWithFallback<StationsPayload>("/india/stations", "stations.json");
}

export async function fetchAnalytics(): Promise<any> {
  return getWithFallback<any>("/india/analytics", "analytics.json");
}

export async function fetchForensics(): Promise<any> {
  return getWithFallback<any>("/india/forensics", "forensics.json");
}

export async function fetchModelParams(): Promise<any> {
  return getWithFallback<any>("/india/model-params", "model_params.json");
}

export async function fetchDailySeries(params: {
  city?: string;
  stationId?: string;
  year?: string;
}): Promise<{
  scope: string;
  label: string;
  columns: string[];
  rows: (string | number | null)[][];
}> {
  if (API_BASE) {
    try {
      const res = await axios.get(`${API_BASE}/india/series`, { params, timeout: 3500 });
      return res.data;
    } catch {
      // Fall through to static daily_series.json
    }
  }
  const ds = await fetchStaticJson<any>("daily_series.json");
  let rows: (string | number | null)[][] = [];
  let scope = "city";
  let label = "Delhi";
  if (params.stationId && ds.stations?.[params.stationId]) {
    scope = "station";
    label = params.stationId;
    rows = ds.stations[params.stationId];
  } else if (params.city && ds.cities?.[params.city]) {
    scope = "city";
    label = params.city;
    rows = ds.cities[params.city];
  } else {
    rows = ds.cities?.Delhi || [];
  }
  if (params.year && params.year !== "all") {
    const pfx = String(params.year);
    rows = rows.filter((r) => String(r[0]).startsWith(pfx));
  }
  return { scope, label, columns: ds.columns, rows };
}

export async function predictPM25(payload: {
  pm10: number;
  no2: number;
  ozone: number;
  city: string;
}): Promise<ProxyPredictionResult> {
  if (API_BASE) {
    try {
      const res = await axios.post(`${API_BASE}/india/predict-pm25`, payload, { timeout: 3500 });
      return res.data;
    } catch {
      // Fall through to exact client-side OLS math using model_params.json
    }
  }

  const mp = await fetchStaticJson<any>("model_params.json");
  const { pm10, no2, ozone, city } = payload;
  const c1 = mp.ols1;
  const c3 = mp.ols3;
  const fe = mp.olsCityFE.params;

  const ols1Raw = c1.const.coef + c1.PM10.coef * pm10;
  const ols3Raw = c3.const.coef + c3.PM10.coef * pm10 + c3.NO2.coef * no2 + c3.Ozone.coef * ozone;
  const cityOffset = Object.prototype.hasOwnProperty.call(fe, `City_${city}`) ? fe[`City_${city}`] : 0;
  const olsCityFERaw = fe.const + fe.PM10 * pm10 + fe.NO2 * no2 + fe.Ozone * ozone + cityOffset;

  const ols3 = Math.max(0, ols3Raw);
  const ols1 = Math.max(0, ols1Raw);
  const olsCityFE = Math.max(0, olsCityFERaw);

  const cityErr = mp.cityErrors2025.find((r: any) => r.city === city) || null;
  const warnings: string[] = [];
  if (ols3Raw < 0) {
    warnings.push(`Raw linear prediction (${ols3Raw.toFixed(1)} µg/m³) was negative and clamped to 0 µg/m³ (known unconstrained OLS limitation).`);
  }
  if (city === "Chennai") {
    warnings.push("Chennai structural failure flag: pooled OLS-3 achieved R² = -0.349 (RMSE 22.49, Bias +8.09 µg/m³) on unseen 2025 data due to coastal/coarse-dust shifts. Treat estimate as low reliability.");
  } else if (city === "Bengaluru") {
    warnings.push("Bengaluru moderate proxy fit: 2025 R² = 0.400 (RMSE 9.49 µg/m³). Use with local sensor verification.");
  }
  if (ols3 >= 250 || pm10 >= 420) {
    warnings.push("Severe regime warning (PM2.5 ≥ 250 µg/m³): OLS-3 systematically under-predicts extreme episodes in 2025 (mean bias -58.96 µg/m³, MAE 62.13 µg/m³). Actual PM2.5 may be substantially higher.");
  }
  if (ols3Raw > pm10 && pm10 > 0) {
    warnings.push("Physical check: Estimated PM2.5 exceeds input PM10; check input sensor readings.");
  }

  let status: "good" | "caution" | "poor" = "good";
  if (city === "Chennai" || ols3 >= 250) status = "poor";
  else if (city === "Bengaluru" || ols3 >= 120 || warnings.length > 0) status = "caution";

  return {
    inputs: payload,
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
    disclaimer: mp.disclaimer,
  };
}

export async function fetchAlerts(params: {
  city?: string;
  stationId?: string;
  role?: "public" | "authority";
}): Promise<{ alerts: AlertItem[]; summary: { critical: number; warning: number; info: number } }> {
  if (API_BASE) {
    try {
      const res = await axios.get(`${API_BASE}/india/alerts`, { params, timeout: 3500 });
      return res.data;
    } catch {
      // Fall through to exact client-side rule engine
    }
  }

  const stData = await fetchStaticJson<StationsPayload>("stations.json");
  const role = params.role || "public";
  const targets = stData.stations.filter((s) => {
    if (params.stationId) return s.stationId === String(params.stationId);
    if (params.city && params.city !== "All") return s.city === String(params.city);
    return true;
  });

  const alerts: AlertItem[] = [];
  for (const s of targets) {
    if (s.eligible && s.meanPM25 > 90) {
      alerts.push({
        id: `health-${s.stationId}`,
        level: "critical",
        audience: "public",
        city: s.city,
        stationId: s.stationId,
        title: `Severe PM2.5 Hotspot — ${s.name}`,
        message: `Mean PM2.5 is ${s.meanPM25} µg/m³ (${s.whoExceedMultiple}× WHO 15 µg/m³; ${s.naaqsExceedMultiple}× India NAAQS 60 µg/m³).`,
        action: "Limit prolonged outdoor exertion; use N95 masks during peak morning/evening hours; run indoor HEPA filtration.",
        metric: `${s.meanPM25} µg/m³`,
      });
    } else if (s.eligible && s.meanPM25 > 60) {
      alerts.push({
        id: `health-${s.stationId}`,
        level: "warning",
        audience: "public",
        city: s.city,
        stationId: s.stationId,
        title: `Above India NAAQS — ${s.name}`,
        message: `Mean PM2.5 is ${s.meanPM25} µg/m³ (above 60 µg/m³ NAAQS threshold).`,
        action: "Sensitive groups (children, elderly, respiratory patients) should reduce strenuous outdoor activity.",
        metric: `${s.meanPM25} µg/m³`,
      });
    }
    if (!s.eligible) {
      alerts.push({
        id: `qa-excl-${s.stationId}`,
        level: "warning",
        audience: "authority",
        city: s.city,
        stationId: s.stationId,
        title: `Coverage Failure — ${s.name} (${s.stationId})`,
        message: `Only ${s.coveragePct}% valid PM2.5 coverage across 2023–2025 (below 70% eligibility cutoff). Excluded from city-level statistics.`,
        action: "Dispatch field maintenance to restore uptime & audit telemetry logging pipeline.",
        metric: `${s.coveragePct}% valid`,
      });
    }
    if (s.forensics.longestFlatHours >= 24) {
      alerts.push({
        id: `qa-flat-${s.stationId}`,
        level: "critical",
        audience: "authority",
        city: s.city,
        stationId: s.stationId,
        title: `Stuck Sensor Flatline — ${s.name} (${s.stationId})`,
        message: `PM2.5 repeated identically at ${s.forensics.longestFlatValue} µg/m³ for ${s.forensics.longestFlatHours} consecutive hours (${s.forensics.longestFlatStart} → ${s.forensics.longestFlatEnd}).`,
        action: "Flag period for QA/QC hold; inspect BAM/optical intake pump and data-logger cache.",
        metric: `${s.forensics.longestFlatHours}h flat`,
      });
    }
    if (s.forensics.pm25GtPm10Hours >= 30) {
      alerts.push({
        id: `qa-inv-${s.stationId}`,
        level: "warning",
        audience: "authority",
        city: s.city,
        stationId: s.stationId,
        title: `Physical Consistency Alert — ${s.name} (${s.stationId})`,
        message: `${s.forensics.pm25GtPm10Hours} hours (${s.forensics.inversionPct}% of paired records) show PM2.5 > PM10 (max excess +${s.forensics.maxExcess} µg/m³).`,
        action: "Cross-calibrate PM2.5 and PM10 size-selective inlets; verify zero/span drift logs.",
        metric: `${s.forensics.pm25GtPm10Hours}h inv.`,
      });
    }
    if (s.forensics.hoursGt500 >= 50) {
      alerts.push({
        id: `qa-ext-${s.stationId}`,
        level: "info",
        audience: "authority",
        city: s.city,
        stationId: s.stationId,
        title: `Extreme Episode Cluster — ${s.name} (${s.stationId})`,
        message: `${s.forensics.hoursGt500} hours recorded > 500 µg/m³ (peak ${s.forensics.maxPM25} µg/m³). Note: threshold alone does NOT prove sensor error.`,
        action: "Corroborate with satellite AOD & neighboring stations; prepare winter GRAP mitigation.",
        metric: `${s.forensics.hoursGt500}h >500`,
      });
    }
  }
  if ((!params.city || params.city === "All" || params.city === "Kolkata") && !params.stationId) {
    alerts.push({
      id: "persist-kolkata",
      level: "warning",
      audience: "both",
      city: "Kolkata",
      title: "Longest High-PM2.5 Persistence Streak — Kolkata",
      message: "41 consecutive calendar days strictly above Q75 (63.81 µg/m³) from 2023-12-21 to 2024-01-30 (broken earlier by missing 2023-12-19/20).",
      action: "Prioritize sustained winter dust suppression and biomass-burning enforcement across November–January.",
      metric: "41 days",
    });
  }

  const filtered = alerts.filter((a) => role === "authority" || a.audience === "public" || a.audience === "both");
  const order = { critical: 0, warning: 1, info: 2, good: 3 };
  filtered.sort((a, b) => order[a.level] - order[b.level]);

  return {
    alerts: filtered,
    summary: {
      critical: filtered.filter((a) => a.level === "critical").length,
      warning: filtered.filter((a) => a.level === "warning").length,
      info: filtered.filter((a) => a.level === "info").length,
    },
  };
}
