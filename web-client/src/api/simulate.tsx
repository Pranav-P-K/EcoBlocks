import axios from "axios";
import { API_BASE } from "./aqi";

export interface SimulationRequest {
  blockId: number;
  intervention: string;
  currentAQI: number;
  userId?: string;
  buildingDensity: string | null;
  areaType: string | null;
  treeDensity: string | null;
  treeCount: number;
  traffic: string | null;
  lat: number;
  lon: number;
}

export interface AIInsightData {
  headline: string;
  content: string;
  tech_specs: string;
  recommendation: string;
}

export interface SimulationResult {
  newAQI: number;
  reductionAmount: number;
  credits: number;
  estimatedCost: number;
  aiInsight: string | AIInsightData;
  estimatedDays: number;
  dailyAQIHistory: number[];
  trafficHistory: number[];
  aqiForecast: number[];
  trafficForecast: number[];
}

const USD_TO_INR = 85;
const LOCAL_SPECS: Record<
  string,
  { reductionPct: number; costINR: number; days: number; co2Tons: number; note: string }
> = {
  "Green Wall": { reductionPct: 0.12, costINR: 12000 * USD_TO_INR, days: 45, co2Tons: 14.5, note: "Vertical botanical façade capturing near-road dust & NO₂." },
  "Algae Panel": { reductionPct: 0.18, costINR: 25000 * USD_TO_INR, days: 21, co2Tons: 26.0, note: "Liquid photobioreactor façade for high-density corridors." },
  "Direct Air Capture": { reductionPct: 0.28, costINR: 80000 * USD_TO_INR, days: 90, co2Tons: 55.0, note: "Industrial modular unit suited to severe emission hotspots." },
  "Building Retrofit": { reductionPct: 0.15, costINR: 45000 * USD_TO_INR, days: 60, co2Tons: 31.2, note: "Envelope upgrade + HEPA HVAC filtration reducing indoor exposure." },
  "Biochar": { reductionPct: 0.08, costINR: 8000 * USD_TO_INR, days: 30, co2Tons: 11.0, note: "Urban soil amendment & green-belt dust suppression." },
  "Cool Roof + Solar": { reductionPct: 0.14, costINR: 35000 * USD_TO_INR, days: 35, co2Tons: 28.4, note: "High-albedo coating + clean rooftop power lowering heat-island ozone formation." },
};

export async function runSimulation(payload: SimulationRequest): Promise<SimulationResult> {
  if (API_BASE) {
    try {
      const res = await axios.post(`${API_BASE}/simulate`, payload, { timeout: 4500 });
      return res.data;
    } catch {
      // Fall through to identical client-side deterministic math
    }
  }

  const spec = LOCAL_SPECS[payload.intervention] || LOCAL_SPECS["Green Wall"];
  const currentAQI = payload.currentAQI || 100;
  const newAQI = Math.max(0, Math.round(currentAQI * (1 - spec.reductionPct)));

  return {
    newAQI,
    reductionAmount: spec.co2Tons,
    credits: Math.round(spec.co2Tons),
    estimatedCost: spec.costINR,
    estimatedDays: spec.days,
    dailyAQIHistory: Array.from({ length: 30 }, (_, i) =>
      Math.max(10, Math.round(currentAQI + Math.sin(i / 4) * 8))
    ),
    trafficHistory: Array(30).fill(28),
    aqiForecast: Array.from({ length: 7 }, (_, i) =>
      Math.max(0, Math.round(currentAQI - ((currentAQI - newAQI) * (i + 1)) / 7))
    ),
    trafficForecast: Array(7).fill(30),
    aiInsight: {
      headline: `${payload.intervention} — Illustrative Scenario`,
      content: `Assumed ${(spec.reductionPct * 100).toFixed(0)}% local reduction shifts baseline AQI from ${currentAQI} to ${newAQI}. Not a causal guarantee.`,
      tech_specs: spec.note,
      recommendation: "Combine with source-level emissions controls for sustained improvement.",
    },
  };
}
