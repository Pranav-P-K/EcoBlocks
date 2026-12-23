import axios from "axios";

const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:5000/api";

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

export async function fetchStations(): Promise<StationsPayload> {
  const res = await axios.get(`${API_BASE}/india/stations`);
  return res.data;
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
  const res = await axios.get(`${API_BASE}/india/series`, { params });
  return res.data;
}

export async function fetchAnalytics(): Promise<any> {
  const res = await axios.get(`${API_BASE}/india/analytics`);
  return res.data;
}

export async function fetchForensics(): Promise<any> {
  const res = await axios.get(`${API_BASE}/india/forensics`);
  return res.data;
}

export async function fetchModelParams(): Promise<any> {
  const res = await axios.get(`${API_BASE}/india/model-params`);
  return res.data;
}

export async function predictPM25(payload: {
  pm10: number;
  no2: number;
  ozone: number;
  city: string;
}): Promise<ProxyPredictionResult> {
  const res = await axios.post(`${API_BASE}/india/predict-pm25`, payload);
  return res.data;
}

export async function fetchAlerts(params: {
  city?: string;
  stationId?: string;
  role?: "public" | "authority";
}): Promise<{ alerts: AlertItem[]; summary: { critical: number; warning: number; info: number } }> {
  const res = await axios.get(`${API_BASE}/india/alerts`, { params });
  return res.data;
}

export async function simulateGrounded(payload: {
  stationId: string;
  intervention: string;
  baselinePM25: number;
}): Promise<any> {
  const res = await axios.post(`${API_BASE}/india/simulate-grounded`, payload);
  return res.data;
}
