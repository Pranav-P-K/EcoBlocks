/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useState, useRef, useEffect } from "react";
import type { SelectedBuilding } from "../cesium/cityMode";

interface Props {
  onSearch: (city: string, lat?: number, lon?: number) => void;
  onLocateMe: (lat: number, lon: number) => void;
  onSelectIntervention: (value: string | null) => void;
  onSimulate: () => void;
  onClearBuildings: () => void;
  onViewAnalytics?: () => void;
  selectedIntervention: string | null;
  selectedBuildings: SelectedBuilding[];
  simulationSummary?: {
    intervention: string;
    buildingCount: number;
    newAQI: number;
    initialAQI: number;
    reductionAmount: number;
    estimatedCost: number;
    estimatedDays: number;
  } | null;
  isSimulating?: boolean;
}

const USD_TO_INR = 85;
const INTERVENTIONS = [
  { id: "green-wall", name: "Green Wall", emoji: "🌿", description: "Vertical gardens reducing dust", cost: 12000 * USD_TO_INR, rate: "₹40 / sq.ft" },
  { id: "algae-panel", name: "Algae Panel", emoji: "🧪", description: "Bio-reactive CO₂ capture", cost: 25000 * USD_TO_INR, rate: "₹85 / sq.ft" },
  { id: "direct-air-capture", name: "Direct Air Capture", emoji: "🏭", description: "Modular carbon removal", cost: 80000 * USD_TO_INR, rate: "₹40,000 / unit" },
  { id: "retrofit", name: "Building Retrofit", emoji: "🏗️", description: "Envelope & HEPA HVAC", cost: 45000 * USD_TO_INR, rate: "₹15 / sq.ft" },
  { id: "biochar", name: "Biochar", emoji: "🪨", description: "Soil & belt sequestration", cost: 8000 * USD_TO_INR, rate: "₹2 / sq.ft" },
  { id: "cool-roof", name: "Cool Roof + Solar", emoji: "☀️", description: "High albedo & clean power", cost: 35000 * USD_TO_INR, rate: "₹12 / sq.ft" },
];

const formatINR = (amount: number) => `₹${Math.round(amount).toLocaleString("en-IN")}`;

export const Sidebar: React.FC<Props> = ({
  onSearch,
  onLocateMe,
  onSelectIntervention,
  onSimulate,
  onClearBuildings,
  onViewAnalytics,
  selectedIntervention,
  selectedBuildings,
  simulationSummary,
  isSimulating = false,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedCount = selectedBuildings.length;

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const query = e.target.value;
    setSearchQuery(query);
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (query.length > 2) {
      debounceRef.current = setTimeout(async () => {
        try {
          const envBase = import.meta.env.VITE_API_BASE ? String(import.meta.env.VITE_API_BASE).replace(/\/$/, "") : "";
          const isLocal = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
          const apiBase = envBase || (isLocal ? "http://localhost:5000/api" : "");
          let data: any[] = [];
          if (apiBase) {
            const res = await fetch(`${apiBase}/geocode?q=${encodeURIComponent(query)}`);
            data = await res.json();
          } else {
            const nom = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`);
            data = await nom.json();
          }
          if (Array.isArray(data) && data.length > 0) {
            setSuggestions(data);
            setShowSuggestions(true);
          } else {
            setShowSuggestions(false);
          }
        } catch {
          setShowSuggestions(false);
        }
      }, 280);
    } else {
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const handleSuggestionClick = (s: any) => {
    setSearchQuery(s.display_name);
    setShowSuggestions(false);
    onSearch(s.display_name, Number(s.lat), Number(s.lon));
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => onLocateMe(pos.coords.latitude, pos.coords.longitude),
      () => alert("Unable to retrieve your location"),
      { enableHighAccuracy: true }
    );
  };

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          zIndex: 30,
          pointerEvents: "auto",
          background: "rgba(11,18,32,0.92)",
          color: "#f8fafc",
          border: "1px solid #334155",
          borderRadius: 10,
          padding: "8px 14px",
          fontWeight: 700,
          fontSize: "0.78rem",
          cursor: "pointer",
        }}
      >
        🌍 EcoBlocks Controls
      </button>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        top: 12,
        left: 12,
        bottom: 12,
        width: 280,
        zIndex: 30,
        pointerEvents: "auto",
        background: "rgba(11, 18, 32, 0.91)",
        backdropFilter: "blur(14px)",
        border: "1px solid rgba(71, 85, 105, 0.6)",
        borderRadius: 14,
        color: "#f1f5f9",
        display: "flex",
        flexDirection: "column",
        padding: "12px",
        gap: 10,
        boxShadow: "0 14px 40px rgba(0,0,0,0.5)",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div style={{ fontSize: "0.98rem", fontWeight: 800 }}>🌍 EcoBlocks</div>
          <div style={{ fontSize: "0.66rem", color: "#94a3b8" }}>Click buildings to simulate</div>
        </div>
        <button
          onClick={() => setCollapsed(true)}
          title="Collapse sidebar"
          style={{ background: "#1e293b", color: "#94a3b8", border: "1px solid #334155", borderRadius: 6, padding: "3px 7px", cursor: "pointer", fontSize: "0.72rem" }}
        >
          —
        </button>
      </div>

      {/* Search + Locate */}
      <div style={{ position: "relative", display: "flex", gap: 6 }}>
        <input
          type="text"
          placeholder="Search city or place..."
          value={searchQuery}
          onChange={handleInputChange}
          onKeyDown={(e) => {
            if (e.key === "Enter" && searchQuery.trim()) {
              onSearch(searchQuery);
              setShowSuggestions(false);
            }
          }}
          onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
          style={{
            flex: 1,
            background: "#0f172a",
            color: "#f8fafc",
            border: "1px solid #334155",
            borderRadius: 8,
            padding: "7px 10px",
            fontSize: "0.76rem",
            outline: "none",
          }}
        />
        <button
          onClick={handleLocateMe}
          title="Use my location"
          style={{
            background: "#1e293b",
            color: "#f8fafc",
            border: "1px solid #334155",
            borderRadius: 8,
            padding: "0 9px",
            cursor: "pointer",
            fontSize: "0.82rem",
          }}
        >
          📍
        </button>

        {showSuggestions && suggestions.length > 0 && (
          <div
            style={{
              position: "absolute",
              top: "100%",
              left: 0,
              right: 0,
              marginTop: 4,
              background: "#0f172a",
              border: "1px solid #334155",
              borderRadius: 8,
              zIndex: 100,
              maxHeight: 200,
              overflowY: "auto",
            }}
          >
            {suggestions.map((s, idx) => (
              <div
                key={idx}
                onMouseDown={() => handleSuggestionClick(s)}
                style={{
                  padding: "8px 10px",
                  fontSize: "0.73rem",
                  color: "#e2e8f0",
                  borderBottom: idx < suggestions.length - 1 ? "1px solid #1e293b" : "none",
                  cursor: "pointer",
                }}
              >
                📍 {s.display_name}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Selected Buildings Counter */}
      <div
        style={{
          background: selectedCount > 0 ? "rgba(56,189,248,0.14)" : "rgba(30,41,59,0.65)",
          border: `1px solid ${selectedCount > 0 ? "#38bdf8" : "#334155"}`,
          borderRadius: 10,
          padding: "8px 10px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <div>
          <div style={{ fontSize: "0.72rem", fontWeight: 700, color: selectedCount > 0 ? "#38bdf8" : "#cbd5e1" }}>
            {selectedCount === 0
              ? "No buildings selected"
              : `${selectedCount} building${selectedCount > 1 ? "s" : ""} selected`}
          </div>
          <div style={{ fontSize: "0.63rem", color: "#94a3b8" }}>
            {selectedCount === 0
              ? "Click 3D buildings on the globe to toggle"
              : "Simulation applies ONLY to these"}
          </div>
        </div>
        {selectedCount > 0 && (
          <button
            onClick={onClearBuildings}
            style={{
              background: "rgba(239,68,68,0.18)",
              color: "#fca5a5",
              border: "1px solid rgba(239,68,68,0.4)",
              borderRadius: 6,
              padding: "3px 7px",
              fontSize: "0.66rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Clear
          </button>
        )}
      </div>

      {/* Interventions List */}
      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6, paddingRight: 2 }}>
        <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.4px" }}>
          Select Intervention
        </div>
        {INTERVENTIONS.map((item) => {
          const isSel = selectedIntervention === item.name;
          const totalCost = selectedCount > 0 ? item.cost * selectedCount : null;
          return (
            <button
              key={item.id}
              onClick={() => onSelectIntervention(item.name)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                textAlign: "left",
                padding: "8px 10px",
                borderRadius: 9,
                cursor: "pointer",
                border: isSel ? "1px solid #10b981" : "1px solid #334155",
                background: isSel ? "rgba(16,185,129,0.18)" : "rgba(30,41,59,0.65)",
                color: "#f1f5f9",
              }}
            >
              <span style={{ fontSize: "1.1rem" }}>{item.emoji}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "0.76rem", fontWeight: 700 }}>{item.name}</div>
                <div style={{ fontSize: "0.64rem", color: "#94a3b8" }}>{item.description}</div>
                <div style={{ fontSize: "0.64rem", color: totalCost ? "#34d399" : "#64748b", fontWeight: totalCost ? 700 : 400, marginTop: 2 }}>
                  {totalCost ? `Est. (${selectedCount}×): ${formatINR(totalCost)}` : item.rate}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Simulation Summary Card (if just simulated) */}
      {simulationSummary && (
        <div
          style={{
            background: "rgba(16,185,129,0.12)",
            border: "1px solid rgba(16,185,129,0.5)",
            borderRadius: 10,
            padding: "8px 10px",
            fontSize: "0.71rem",
          }}
        >
          <div style={{ fontWeight: 800, color: "#34d399", marginBottom: 3 }}>
            {simulationSummary.intervention} · {simulationSummary.buildingCount} bldg{simulationSummary.buildingCount > 1 ? "s" : ""}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#e2e8f0" }}>
            <span>AQI: {simulationSummary.initialAQI} → <strong>{simulationSummary.newAQI}</strong></span>
            <span>CO₂: <strong>{simulationSummary.reductionAmount.toFixed(1)}t</strong></span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#94a3b8", fontSize: "0.65rem", marginTop: 2 }}>
            <span>Est. {formatINR(simulationSummary.estimatedCost)}</span>
            <span>{simulationSummary.estimatedDays} days</span>
          </div>
          {onViewAnalytics && (
            <button
              onClick={onViewAnalytics}
              style={{
                width: "100%",
                marginTop: 6,
                padding: "5px 8px",
                borderRadius: 6,
                border: "1px solid #34d399",
                background: "#0f172a",
                color: "#6ee7b7",
                fontSize: "0.69rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              📊 View Detailed Report
            </button>
          )}
        </div>
      )}

      {/* Primary Action Button */}
      <button
        onClick={onSimulate}
        disabled={!selectedIntervention || selectedCount === 0 || isSimulating}
        style={{
          width: "100%",
          padding: "10px 12px",
          borderRadius: 9,
          border: "none",
          cursor: !selectedIntervention || selectedCount === 0 || isSimulating ? "not-allowed" : "pointer",
          background:
            !selectedIntervention || selectedCount === 0
              ? "#334155"
              : "linear-gradient(90deg, #10b981, #0ea5e9)",
          color: !selectedIntervention || selectedCount === 0 ? "#94a3b8" : "#ffffff",
          fontWeight: 800,
          fontSize: "0.78rem",
        }}
      >
        {isSimulating
          ? "Simulating..."
          : selectedCount === 0
          ? "Click Building(s) to Simulate"
          : `▶ Simulate on ${selectedCount} Building${selectedCount > 1 ? "s" : ""}`}
      </button>
    </div>
  );
};
