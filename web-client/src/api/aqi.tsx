import axios from "axios";

const ENV_API_BASE = import.meta.env.VITE_API_BASE
  ? String(import.meta.env.VITE_API_BASE).replace(/\/$/, "")
  : "";

const IS_LOCALHOST =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

// Only hit localhost:5000 when actually running locally (never in production unless VITE_API_BASE is set!)
export const API_BASE: string | null = ENV_API_BASE || (IS_LOCALHOST ? "http://localhost:5000/api" : null);

export interface BlockData {
  aqi: number;
  pm25: number;
  traffic: string;
  buildingDensity: string;
  buildingCount: number;
  treeDensity: string;
  treeCount: number;
  areaType: string;
  temperature: number | null;
  humidity?: number | null;
  windSpeed?: number | null;
}

export async function fetchAQIData(lat: number, lon: number): Promise<BlockData> {
  // 1. Try configured backend if available
  if (API_BASE) {
    try {
      const res = await axios.get(`${API_BASE}/block-data`, {
        params: { lat, lon },
        timeout: 4500,
      });
      return res.data;
    } catch {
      // Fall through to direct Open-Meteo browser fetch (CORS-enabled!)
    }
  }

  // 2. Direct browser fallback to Open-Meteo (zero backend required!)
  const [aqiRes, weatherRes] = await Promise.allSettled([
    axios.get(
      `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=us_aqi,pm2_5`,
      { timeout: 6000 }
    ),
    axios.get(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`,
      { timeout: 6000 }
    ),
  ]);

  let aqi = 0;
  let pm25 = 0;
  if (aqiRes.status === "fulfilled") {
    const c = aqiRes.value.data?.current || {};
    aqi = c.us_aqi ?? 0;
    pm25 = c.pm2_5 ?? 0;
  }

  let temperature: number | null = null;
  let humidity: number | null = null;
  let windSpeed: number | null = null;
  if (weatherRes.status === "fulfilled") {
    const w = weatherRes.value.data?.current || {};
    temperature = w.temperature_2m ?? null;
    humidity = w.relative_humidity_2m ?? null;
    windSpeed = w.wind_speed_10m ?? null;
  }

  return {
    aqi,
    pm25,
    traffic: aqi > 100 ? "Heavy Traffic (Est)" : "Moderate Flow (Est)",
    buildingDensity: "High",
    buildingCount: 18,
    treeDensity: "Moderate",
    treeCount: 6,
    areaType: "urban",
    temperature,
    humidity,
    windSpeed,
  };
}
