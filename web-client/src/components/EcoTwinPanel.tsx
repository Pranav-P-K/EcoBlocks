/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useMemo, useState } from "react";
import { Line, Bar } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from "chart.js";
import type { ChartOptions } from "chart.js";
import {
  fetchDailySeries,
  fetchAlerts,
  predictPM25,
  type StationInfo,
  type AlertItem,
  type ProxyPredictionResult,
} from "../api/india";
import type { BlockData } from "../api/aqi";
import type { NearestStationMatch } from "../cesium/indianStations";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

type TabId = "monitor" | "visuals" | "forensics" | "proxy" | "alerts";
type RoleMode = "public" | "authority";

const CITY_COLORS: Record<string, string> = {
  Delhi: "#ef4444",
  Bengaluru: "#10b981",
  Chennai: "#0ea5e9",
  Kolkata: "#f59e0b",
  Mumbai: "#8b5cf6",
};

interface Props {
  stations: StationInfo[];
  cityOrder: string[];
  selectedStation: StationInfo | null;
  onSelectStation: (s: StationInfo) => void;
  onResetOverview: () => void;
  clickedCoords: { lat: number; lon: number } | null;
  liveBuildingData: BlockData | null;
  liveLoading: boolean;
  nearestMatch: NearestStationMatch | null;
  selectedBuildingCount: number;
  analytics: any;
  forensics: any;
  modelParams: any;
}

const cardStyle: React.CSSProperties = {
  background: "rgba(30, 41, 59, 0.82)",
  border: "1px solid rgba(71, 85, 105, 0.55)",
  borderRadius: 12,
  padding: "11px 13px",
};

export const EcoTwinPanel: React.FC<Props> = ({
  stations,
  cityOrder,
  selectedStation,
  onSelectStation,
  onResetOverview,
  clickedCoords,
  liveBuildingData,
  liveLoading,
  nearestMatch,
  selectedBuildingCount,
  analytics,
  forensics,
  modelParams,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("monitor");
  const [role, setRole] = useState<RoleMode>("public");

  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  // Visuals state
  const [seriesCity, setSeriesCity] = useState<string>("Delhi");
  const [seriesYear, setSeriesYear] = useState<string>("all");
  const [seriesRows, setSeriesRows] = useState<(string | number | null)[][]>([]);
  const [activePollutant, setActivePollutant] = useState<1 | 2 | 3 | 4>(1);
  const [subVisual, setSubVisual] = useState<"daily" | "compare" | "seasonal" | "diurnal">("daily");

  // Proxy estimator state (Round 2 OLS-3)
  const [proxyCity, setProxyCity] = useState<string>("Delhi");
  const [inPM10, setInPM10] = useState<number>(210);
  const [inNO2, setInNO2] = useState<number>(45);
  const [inO3, setInO3] = useState<number>(30);
  const [proxyResult, setProxyResult] = useState<ProxyPredictionResult | null>(null);

  const activeSt = selectedStation;

  useEffect(() => {
    if (selectedStation) {
      setSeriesCity(selectedStation.city);
      setProxyCity(selectedStation.city);
      if (selectedStation.meanPM10) setInPM10(Math.round(selectedStation.meanPM10));
      if (selectedStation.meanNO2) setInNO2(Math.round(selectedStation.meanNO2));
      if (selectedStation.meanOzone) setInO3(Math.round(selectedStation.meanOzone));
    }
  }, [selectedStation]);

  useEffect(() => {
    fetchAlerts({
      stationId: activeTab === "alerts" ? undefined : selectedStation?.stationId,
      role,
    })
      .then((res) => setAlerts(res.alerts || []))
      .catch(() => setAlerts([]));
  }, [role, selectedStation, activeTab]);

  useEffect(() => {
    fetchDailySeries({ city: seriesCity, year: seriesYear })
      .then((res) => setSeriesRows(res.rows || []))
      .catch(() => setSeriesRows([]));
  }, [seriesCity, seriesYear]);

  useEffect(() => {
    const t = setTimeout(() => {
      predictPM25({ pm10: inPM10, no2: inNO2, ozone: inO3, city: proxyCity })
        .then(setProxyResult)
        .catch(() => setProxyResult(null));
    }, 100);
    return () => clearTimeout(t);
  }, [inPM10, inNO2, inO3, proxyCity]);

  const chartDarkOpts: ChartOptions<"line"> = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#cbd5e1", font: { size: 10 } } } },
      scales: {
        x: { ticks: { color: "#94a3b8", font: { size: 9 }, maxTicksLimit: 7 }, grid: { color: "rgba(148,163,184,0.12)" } },
        y: { ticks: { color: "#94a3b8", font: { size: 9 } }, grid: { color: "rgba(148,163,184,0.15)" } },
      },
    }),
    []
  );

  const pollMeta = {
    1: { name: "PM2.5 (µg/m³)", color: CITY_COLORS[seriesCity] || "#ef4444" },
    2: { name: "PM10 (µg/m³)", color: "#38bdf8" },
    3: { name: "NO₂ (µg/m³)", color: "#f59e0b" },
    4: { name: "Ozone (µg/m³)", color: "#34d399" },
  }[activePollutant];

  const dailyChartData = useMemo(
    () => ({
      labels: seriesRows.map((r) => String(r[0]).slice(2)),
      datasets: [
        {
          label: `${seriesCity} · ${pollMeta.name}`,
          data: seriesRows.map((r) => (r[activePollutant] === null ? null : Number(r[activePollutant]))),
          borderColor: pollMeta.color,
          backgroundColor: `${pollMeta.color}22`,
          borderWidth: 1.5,
          pointRadius: 0,
          tension: 0.2,
          fill: true,
        },
      ],
    }),
    [seriesRows, seriesCity, activePollutant, pollMeta]
  );

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          zIndex: 30,
          pointerEvents: "auto",
          background: "rgba(11, 18, 32, 0.92)",
          color: "#f8fafc",
          border: "1px solid #38bdf8",
          borderRadius: 10,
          padding: "8px 14px",
          fontWeight: 700,
          fontSize: "0.78rem",
          cursor: "pointer",
          boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
        }}
      >
        📊 EcoTwin India
      </button>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        top: 12,
        right: 12,
        bottom: 12,
        width: "min(440px, calc(100vw - 310px))",
        minWidth: 340,
        zIndex: 30,
        pointerEvents: "auto",
        background: "rgba(11, 18, 32, 0.92)",
        backdropFilter: "blur(14px)",
        border: "1px solid rgba(71, 85, 105, 0.65)",
        borderRadius: 16,
        color: "#f1f5f9",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        boxShadow: "0 16px 48px rgba(0, 0, 0, 0.55)",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      {/* HEADER (no subtitle line-wrap!) */}
      <div style={{ padding: "11px 14px", borderBottom: "1px solid rgba(71,85,105,0.5)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: "0.98rem", fontWeight: 800, whiteSpace: "nowrap" }}>
            🌍 EcoTwin <span style={{ color: "#34d399" }}>India</span>
          </div>
          <div style={{ fontSize: "0.64rem", color: "#94a3b8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            PITHON&apos;26 · Team PI012 · 315,648 CPCB rows
          </div>
        </div>
        <div style={{ display: "flex", gap: 5, alignItems: "center", flexShrink: 0 }}>
          <div style={{ display: "flex", background: "rgba(30,41,59,0.9)", borderRadius: 7, padding: 2, border: "1px solid #334155" }}>
            {(["public", "authority"] as RoleMode[]).map((m) => (
              <button
                key={m}
                onClick={() => setRole(m)}
                style={{
                  border: "none",
                  borderRadius: 5,
                  padding: "3px 7px",
                  fontSize: "0.66rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  background: role === m ? "#0ea5e9" : "transparent",
                  color: role === m ? "#fff" : "#94a3b8",
                }}
              >
                {m === "public" ? "Public" : "Authority"}
              </button>
            ))}
          </div>
          <button onClick={onResetOverview} title="Overview of India" style={{ background: "#1e293b", color: "#e2e8f0", border: "1px solid #334155", borderRadius: 6, padding: "3px 7px", fontSize: "0.68rem", cursor: "pointer" }}>
            India
          </button>
          <button onClick={() => setCollapsed(true)} title="Collapse panel" style={{ background: "#1e293b", color: "#94a3b8", border: "1px solid #334155", borderRadius: 6, padding: "3px 7px", fontSize: "0.68rem", cursor: "pointer" }}>
            ✕
          </button>
        </div>
      </div>

      {/* TABS */}
      <div style={{ display: "flex", gap: 3, padding: "7px 10px", borderBottom: "1px solid rgba(71,85,105,0.4)", overflowX: "auto" }}>
        {[
          { id: "monitor", label: "Monitor" },
          { id: "visuals", label: "Visuals" },
          { id: "forensics", label: "Forensics" },
          { id: "proxy", label: "PM2.5 ML" },
          { id: "alerts", label: "Alerts" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as TabId)}
            style={{
              flex: "0 0 auto",
              padding: "5px 10px",
              borderRadius: 7,
              border: activeTab === t.id ? "1px solid #38bdf8" : "1px solid transparent",
              background: activeTab === t.id ? "rgba(56,189,248,0.16)" : "transparent",
              color: activeTab === t.id ? "#38bdf8" : "#94a3b8",
              fontSize: "0.73rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* BODY */}
      <div style={{ flex: 1, overflowY: "auto", padding: "11px 12px", display: "flex", flexDirection: "column", gap: 10 }}>
        {/* ───────── TAB 1: MONITOR (SIDE-BY-SIDE LIVE BUILDING + MATCHED CPCB STATION) ───────── */}
        {activeTab === "monitor" && (
          <>
            {/* 12 Station Quick-Jump Pills (Color coding strictly inside dashboard!) */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
              {stations.map((s) => {
                const sel = activeSt?.stationId === s.stationId;
                return (
                  <button
                    key={s.stationId}
                    onClick={() => onSelectStation(s)}
                    style={{
                      padding: "3px 7px",
                      borderRadius: 999,
                      fontSize: "0.65rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      border: sel ? `1px solid ${s.naaqsColor}` : "1px solid #334155",
                      background: sel ? `${s.naaqsColor}33` : "rgba(30,41,59,0.7)",
                      color: sel ? "#fff" : "#cbd5e1",
                    }}
                  >
                    <span style={{ color: s.naaqsColor }}>●</span> {s.city.slice(0, 3)}·{s.name.split(" ")[0]}
                    {!s.eligible ? " (Excl)" : s.badges.length > 0 ? " ⚠" : ""}
                  </button>
                );
              })}
            </div>

            {/* LIVE CLICKED BUILDING CARD */}
            {clickedCoords && (
              <div style={{ ...cardStyle, borderLeft: "4px solid #38bdf8" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <div style={{ fontSize: "0.75rem", fontWeight: 800, color: "#38bdf8" }}>
                    Live Location Telemetry
                  </div>
                  <span style={{ fontSize: "0.64rem", color: "#94a3b8" }}>
                    {clickedCoords.lat.toFixed(4)}, {clickedCoords.lon.toFixed(4)}
                  </span>
                </div>
                {liveLoading ? (
                  <div style={{ fontSize: "0.74rem", color: "#94a3b8" }}>Fetching Open-Meteo live data...</div>
                ) : liveBuildingData ? (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                    {[
                      ["US AQI", liveBuildingData.aqi],
                      ["PM2.5", `${liveBuildingData.pm25}`],
                      ["Temp", `${liveBuildingData.temperature ?? "—"}°C`],
                      ["Traffic", liveBuildingData.traffic],
                      ["Humidity", `${(liveBuildingData as any).humidity ?? "—"}%`],
                      ["Selected", `${selectedBuildingCount} bldg`],
                    ].map(([l, v]) => (
                      <div key={String(l)} style={{ background: "rgba(15,23,42,0.75)", borderRadius: 7, padding: "6px 7px" }}>
                        <div style={{ fontSize: "0.6rem", color: "#94a3b8" }}>{l}</div>
                        <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "#e2e8f0" }}>{v}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: "0.72rem", color: "#fbbf24" }}>Live telemetry unavailable offline.</div>
                )}

                {/* Proximity match badge */}
                {nearestMatch && nearestMatch.withinCatchment && (
                  <div style={{ marginTop: 7, fontSize: "0.67rem", color: "#6ee7b7" }}>
                    ✓ Within 15 km of <strong>{nearestMatch.station.name}</strong> ({nearestMatch.distanceKm} km) — shown below side-by-side.
                  </div>
                )}
                {nearestMatch && !nearestMatch.withinCatchment && nearestMatch.withinNearby && (
                  <button
                    onClick={() => onSelectStation(nearestMatch.station)}
                    style={{
                      marginTop: 7,
                      width: "100%",
                      padding: "5px 8px",
                      borderRadius: 6,
                      border: "1px solid #38bdf8",
                      background: "rgba(56,189,248,0.12)",
                      color: "#bae6fd",
                      fontSize: "0.68rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      textAlign: "left",
                    }}
                  >
                    Nearest CPCB station: <strong>{nearestMatch.station.name}</strong> ({nearestMatch.distanceKm} km) → View
                  </button>
                )}
                {(!nearestMatch || !nearestMatch.withinNearby) && (
                  <div style={{ marginTop: 7, fontSize: "0.66rem", color: "#94a3b8" }}>
                    Outside 50 km catchment of the 12 CPCB stations — showing live Open-Meteo telemetry only.
                  </div>
                )}
              </div>
            )}

            {/* VERIFIED CPCB STATION CARD (Side-by-side when matched <=15 km OR clicked from pills) */}
            {activeSt ? (
              <div style={{ ...cardStyle, borderLeft: `4px solid ${activeSt.naaqsColor}` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6, marginBottom: 8 }}>
                  <div>
                    <div style={{ fontSize: "0.86rem", fontWeight: 800 }}>
                      {activeSt.name} <span style={{ color: "#94a3b8", fontWeight: 500, fontSize: "0.72rem" }}>#{activeSt.stationId}</span>
                    </div>
                    <div style={{ fontSize: "0.67rem", color: "#94a3b8" }}>
                      {activeSt.city} · {activeSt.agency} · Verified CPCB (2023–2025)
                    </div>
                  </div>
                  <span style={{ padding: "2px 8px", borderRadius: 999, fontSize: "0.64rem", fontWeight: 700, background: `${activeSt.naaqsColor}28`, color: activeSt.naaqsColor, border: `1px solid ${activeSt.naaqsColor}`, whiteSpace: "nowrap" }}>
                    {activeSt.eligible ? activeSt.naaqsBand : "Excluded (<70%)"}
                  </span>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                  {[
                    ["Mean PM2.5", `${activeSt.meanPM25}`, "µg/m³", activeSt.naaqsColor],
                    ["2025 PM2.5", `${activeSt.meanPM25_2025}`, "µg/m³", "#e2e8f0"],
                    ["Coverage", `${activeSt.coveragePct}%`, `${activeSt.validCount.toLocaleString()}h`, activeSt.eligible ? "#34d399" : "#f87171"],
                    ["PM10", activeSt.meanPM10 ?? "—", "µg/m³", "#38bdf8"],
                    ["NO₂", activeSt.meanNO2 ?? "—", "µg/m³", "#f59e0b"],
                    ["Ozone", activeSt.meanOzone ?? "—", "µg/m³", "#34d399"],
                  ].map(([lbl, val, unit, col]) => (
                    <div key={String(lbl)} style={{ background: "rgba(15,23,42,0.72)", borderRadius: 7, padding: "6px 7px" }}>
                      <div style={{ fontSize: "0.6rem", color: "#94a3b8" }}>{lbl}</div>
                      <div style={{ fontSize: "0.95rem", fontWeight: 800, color: String(col) }}>{val}</div>
                      <div style={{ fontSize: "0.59rem", color: "#64748b" }}>{unit}</div>
                    </div>
                  ))}
                </div>

                {/* WHO & NAAQS bars (strictly inside dashboard) */}
                <div style={{ marginTop: 9, fontSize: "0.68rem", color: "#cbd5e1" }}>
                  WHO (15 µg/m³): <strong style={{ color: "#f87171" }}>{activeSt.whoExceedMultiple}×</strong> · India NAAQS (60 µg/m³): <strong style={{ color: activeSt.naaqsExceedMultiple > 1 ? "#fb923c" : "#34d399" }}>{activeSt.naaqsExceedMultiple}×</strong>
                  <div style={{ height: 6, background: "#0f172a", borderRadius: 4, overflow: "hidden", marginTop: 4 }}>
                    <div style={{ width: `${Math.min(100, activeSt.whoExceedMultiple * 11)}%`, height: "100%", background: "linear-gradient(90deg,#10b981,#f59e0b,#ef4444)" }} />
                  </div>
                </div>

                {activeSt.badges.length > 0 && (
                  <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {activeSt.badges.map((b, i) => (
                      <span key={i} style={{ fontSize: "0.64rem", padding: "2px 7px", borderRadius: 5, background: "rgba(245,158,11,0.18)", color: "#fef3c7", border: "1px solid rgba(245,158,11,0.4)" }}>
                        ⚠ {b.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={cardStyle}>
                <div style={{ fontSize: "0.78rem", color: "#cbd5e1", fontWeight: 600 }}>Select a station pill above or click any building on the globe</div>
                <div style={{ fontSize: "0.69rem", color: "#94a3b8", marginTop: 4 }}>
                  Clicking a building within <strong>15 km</strong> of any of the 12 CPCB stations automatically displays its verified 2023–2025 statistics here side-by-side.
                </div>
              </div>
            )}
          </>
        )}

        {/* ───────── TAB 2: VISUALS ───────── */}
        {activeTab === "visuals" && analytics && (
          <>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {[
                { id: "daily", label: "Daily" },
                { id: "compare", label: "R1 Spread & Trend" },
                { id: "seasonal", label: "Monthly" },
                { id: "diurnal", label: "Diurnal" },
              ].map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSubVisual(s.id as any)}
                  style={{ padding: "4px 8px", borderRadius: 6, fontSize: "0.69rem", fontWeight: 700, cursor: "pointer", border: "1px solid #334155", background: subVisual === s.id ? "#38bdf8" : "#1e293b", color: subVisual === s.id ? "#082f49" : "#cbd5e1" }}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {subVisual === "daily" && (
              <div style={cardStyle}>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginBottom: 8 }}>
                  <select value={seriesCity} onChange={(e) => setSeriesCity(e.target.value)} style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "3px 7px", fontSize: "0.71rem" }}>
                    {cityOrder.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <select value={seriesYear} onChange={(e) => setSeriesYear(e.target.value)} style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "3px 7px", fontSize: "0.71rem" }}>
                    <option value="all">2023–2025</option>
                    <option value="2023">2023</option>
                    <option value="2024">2024</option>
                    <option value="2025">2025</option>
                  </select>
                  <select value={activePollutant} onChange={(e) => setActivePollutant(Number(e.target.value) as any)} style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "3px 7px", fontSize: "0.71rem" }}>
                    <option value={1}>PM2.5</option>
                    <option value={2}>PM10</option>
                    <option value={3}>NO₂</option>
                    <option value={4}>Ozone</option>
                  </select>
                </div>
                <div style={{ height: 220 }}><Line data={dailyChartData} options={chartDarkOpts} /></div>
              </div>
            )}

            {subVisual === "compare" && (
              <>
                <div style={cardStyle}>
                  <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: 6 }}>Intra-City Station Mean Range (µg/m³)</div>
                  <div style={{ height: 155 }}>
                    <Bar
                      data={{
                        labels: analytics.cityRanges.map((r: any) => r.city),
                        datasets: [{ data: analytics.cityRanges.map((r: any) => r.range_2dp), backgroundColor: analytics.cityRanges.map((r: any) => CITY_COLORS[r.city]), borderRadius: 5 }],
                      }}
                      options={{ ...chartDarkOpts, plugins: { legend: { display: false } } } as any}
                    />
                  </div>
                </div>
                <div style={cardStyle}>
                  <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: 6 }}>Three-Year Trajectory (2023 → 2025 %)</div>
                  <div style={{ height: 155 }}>
                    <Bar
                      data={{
                        labels: analytics.trajectories.map((r: any) => r.city),
                        datasets: [{ data: analytics.trajectories.map((r: any) => r.pct_change_2dp), backgroundColor: analytics.trajectories.map((r: any) => r.pct_change_2dp >= 0 ? "#ef4444" : "#10b981"), borderRadius: 5 }],
                      }}
                      options={{ ...chartDarkOpts, plugins: { legend: { display: false } } } as any}
                    />
                  </div>
                </div>
              </>
            )}

            {subVisual === "seasonal" && (
              <div style={cardStyle}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: 6 }}>Monthly Seasonal Cycle (PM2.5 µg/m³)</div>
                <div style={{ height: 225 }}>
                  <Line
                    data={{
                      labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
                      datasets: cityOrder.map((c) => ({ label: c, data: analytics.monthly[c], borderColor: CITY_COLORS[c], borderWidth: 2, tension: 0.3, pointRadius: 1.5 })),
                    }}
                    options={chartDarkOpts}
                  />
                </div>
              </div>
            )}

            {subVisual === "diurnal" && (
              <div style={cardStyle}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, marginBottom: 6 }}>Diurnal Profile (00–23h PM2.5 µg/m³)</div>
                <div style={{ height: 225 }}>
                  <Line
                    data={{
                      labels: Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}`),
                      datasets: cityOrder.map((c) => ({ label: c, data: analytics.diurnal[c], borderColor: CITY_COLORS[c], borderWidth: 2, tension: 0.3, pointRadius: 1.5 })),
                    }}
                    options={chartDarkOpts}
                  />
                </div>
              </div>
            )}
          </>
        )}

        {/* ───────── TAB 3: FORENSICS ───────── */}
        {activeTab === "forensics" && forensics && analytics && (
          <>
            <div style={{ fontSize: "0.68rem", padding: "7px 9px", borderRadius: 8, background: "rgba(245,158,11,0.12)", borderLeft: "3px solid #f59e0b", color: "#fde68a" }}>
              <strong>Note:</strong> {forensics.disclaimer}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
              <div style={{ ...cardStyle, borderColor: "#ef4444" }}>
                <div style={{ fontSize: "0.61rem", color: "#fca5a5", fontWeight: 700 }}>STUCK SENSOR</div>
                <div style={{ fontSize: "1.12rem", fontWeight: 800, color: "#f87171" }}>295 hrs</div>
                <div style={{ fontSize: "0.64rem", color: "#cbd5e1" }}>Velachery #288 @ 7.73</div>
              </div>
              <div style={{ ...cardStyle, borderColor: "#f59e0b" }}>
                <div style={{ fontSize: "0.61rem", color: "#fde68a", fontWeight: 700 }}>PM2.5 &gt; PM10</div>
                <div style={{ fontSize: "1.12rem", fontWeight: 800, color: "#fbbf24" }}>706 hrs</div>
                <div style={{ fontSize: "0.64rem", color: "#cbd5e1" }}>Aya Nagar #108 (2.85%)</div>
              </div>
              <div style={cardStyle}>
                <div style={{ fontSize: "0.61rem", color: "#94a3b8", fontWeight: 700 }}>PERSISTENCE</div>
                <div style={{ fontSize: "1.12rem", fontWeight: 800, color: "#fbbf24" }}>41 days</div>
                <div style={{ fontSize: "0.64rem", color: "#cbd5e1" }}>Kolkata (&gt;63.81)</div>
              </div>
              <div style={cardStyle}>
                <div style={{ fontSize: "0.61rem", color: "#94a3b8", fontWeight: 700 }}>HOURS &gt; 500</div>
                <div style={{ fontSize: "1.12rem", fontWeight: 800, color: "#f87171" }}>609 elig.</div>
                <div style={{ fontSize: "0.64rem", color: "#cbd5e1" }}>Anand Vihar #301: 334h</div>
              </div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: "0.73rem", fontWeight: 700, marginBottom: 5 }}>Kolkata 41-Day Episode (&gt; Q75 = {forensics.longestEpisode.q75})</div>
              <div style={{ height: 145 }}>
                <Line
                  data={{
                    labels: forensics.longestEpisode.series.map((d: any) => d.date.slice(5)),
                    datasets: [
                      { label: "PM2.5", data: forensics.longestEpisode.series.map((d: any) => d.pm25), borderColor: "#f59e0b", borderWidth: 1.7, pointRadius: 1.5 },
                      { label: "Q75", data: forensics.longestEpisode.series.map(() => forensics.longestEpisode.q75), borderColor: "#ef4444", borderDash: [4, 4], borderWidth: 1.2, pointRadius: 0 },
                    ],
                  }}
                  options={chartDarkOpts}
                />
              </div>
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: "0.73rem", fontWeight: 700, marginBottom: 5 }}>Task 6 · Excluding PM2.5 &gt; 500 µg/m³ (% Δ)</div>
              <div style={{ height: 130 }}>
                <Bar
                  data={{
                    labels: analytics.task6Sensitivity500.map((r: any) => r.city),
                    datasets: [{ data: analytics.task6Sensitivity500.map((r: any) => r.pctChange), backgroundColor: analytics.task6Sensitivity500.map((r: any) => CITY_COLORS[r.city]), borderRadius: 4 }],
                  }}
                  options={{ ...chartDarkOpts, plugins: { legend: { display: false } } } as any}
                />
              </div>
            </div>
          </>
        )}

        {/* ───────── TAB 4: LIVE PM2.5 PROXY LAB ───────── */}
        {activeTab === "proxy" && modelParams && (
          <>
            <div style={{ fontSize: "0.68rem", padding: "7px 9px", borderRadius: 8, background: "rgba(56,189,248,0.12)", borderLeft: "3px solid #38bdf8", color: "#bae6fd" }}>
              <strong>Round 2 OLS-3:</strong> {modelParams.disclaimer}
            </div>
            <div style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: "0.76rem", fontWeight: 700 }}>PM2.5 Estimator</span>
                <select value={proxyCity} onChange={(e) => setProxyCity(e.target.value)} style={{ background: "#0f172a", color: "#f8fafc", border: "1px solid #334155", borderRadius: 6, padding: "2px 7px", fontSize: "0.71rem" }}>
                  {cityOrder.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              {[
                { label: "PM10 (µg/m³)", val: inPM10, set: setInPM10, max: 700, col: "#38bdf8" },
                { label: "NO₂ (µg/m³)", val: inNO2, set: setInNO2, max: 200, col: "#f59e0b" },
                { label: "Ozone (µg/m³)", val: inO3, set: setInO3, max: 150, col: "#34d399" },
              ].map((sl) => (
                <div key={sl.label} style={{ marginBottom: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.7rem" }}>
                    <span>{sl.label}</span>
                    <strong style={{ color: sl.col }}>{sl.val}</strong>
                  </div>
                  <input type="range" min={0} max={sl.max} value={sl.val} onChange={(e) => sl.set(Number(e.target.value))} style={{ width: "100%", accentColor: sl.col }} />
                </div>
              ))}
              {proxyResult && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 5 }}>
                    <div style={{ background: "rgba(15,23,42,0.85)", borderRadius: 7, padding: 6, border: "1px solid #38bdf8" }}>
                      <div style={{ fontSize: "0.59rem", color: "#94a3b8" }}>OLS-3</div>
                      <div style={{ fontSize: "1.05rem", fontWeight: 800, color: "#38bdf8" }}>{proxyResult.predictions.ols3}</div>
                    </div>
                    <div style={{ background: "rgba(15,23,42,0.85)", borderRadius: 7, padding: 6 }}>
                      <div style={{ fontSize: "0.59rem", color: "#94a3b8" }}>City FE</div>
                      <div style={{ fontSize: "1.02rem", fontWeight: 700 }}>{proxyResult.predictions.olsCityFE}</div>
                    </div>
                    <div style={{ background: "rgba(15,23,42,0.85)", borderRadius: 7, padding: 6 }}>
                      <div style={{ fontSize: "0.59rem", color: "#94a3b8" }}>PM10-Only</div>
                      <div style={{ fontSize: "1.02rem", fontWeight: 700 }}>{proxyResult.predictions.ols1}</div>
                    </div>
                  </div>
                  <div style={{ marginTop: 6, fontSize: "0.66rem", color: "#94a3b8" }}>
                    2025 {proxyCity}: R² = <strong style={{ color: proxyResult.reliability.status === "poor" ? "#f87171" : "#34d399" }}>{proxyResult.reliability.cityTestR2}</strong> · RMSE {proxyResult.reliability.cityTestRMSE}
                  </div>
                  {proxyResult.warnings.map((w, i) => (
                    <div key={i} style={{ marginTop: 5, padding: "5px 7px", borderRadius: 6, fontSize: "0.65rem", background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.45)", color: "#fecaca" }}>
                      ⚠ {w}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={cardStyle}>
              <div style={{ fontSize: "0.72rem", fontWeight: 700, marginBottom: 5 }}>2025 Out-of-Year Benchmark</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.66rem" }}>
                <thead>
                  <tr style={{ color: "#94a3b8", borderBottom: "1px solid #334155" }}>
                    <th style={{ textAlign: "left", padding: "3px 2px" }}>Model</th>
                    <th style={{ textAlign: "right" }}>Train R²</th>
                    <th style={{ textAlign: "right" }}>Test RMSE</th>
                    <th style={{ textAlign: "right" }}>Test R²</th>
                  </tr>
                </thead>
                <tbody>
                  {modelParams.modelTable.map((r: any) => (
                    <tr key={r.name} style={{ borderBottom: "1px solid rgba(51,65,85,0.4)" }}>
                      <td style={{ padding: "3px 2px" }}>{r.name}</td>
                      <td style={{ textAlign: "right" }}>{r.train.r2.toFixed(3)}</td>
                      <td style={{ textAlign: "right" }}>{r.test.rmse.toFixed(2)}</td>
                      <td style={{ textAlign: "right", color: r.test.r2 > 0.8 ? "#34d399" : "#f87171" }}>{r.test.r2.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* ───────── TAB 5: ALERTS & RECOMMENDATIONS ───────── */}
        {activeTab === "alerts" && (
          <>
            <div style={{ fontSize: "0.75rem", fontWeight: 700 }}>
              {role === "public" ? "Public Health Advisories" : "Authority & QA/QC Tickets"} ({alerts.length})
            </div>
            {alerts.map((a) => {
              const col = a.level === "critical" ? "#ef4444" : a.level === "warning" ? "#f59e0b" : "#38bdf8";
              return (
                <div key={a.id} style={{ ...cardStyle, borderLeft: `4px solid ${col}`, padding: "8px 10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <strong style={{ fontSize: "0.73rem" }}>{a.title}</strong>
                    {a.metric && <span style={{ fontSize: "0.63rem", color: col, fontWeight: 700, whiteSpace: "nowrap" }}>{a.metric}</span>}
                  </div>
                  <div style={{ fontSize: "0.67rem", color: "#cbd5e1", margin: "2px 0" }}>{a.message}</div>
                  <div style={{ fontSize: "0.66rem", color: "#6ee7b7" }}><strong>Action:</strong> {a.action}</div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
};
