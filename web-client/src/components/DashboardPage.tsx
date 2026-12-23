/* eslint-disable @typescript-eslint/no-explicit-any */
import React, { useEffect, useRef, useState } from "react";
import * as Cesium from "cesium";
import { Toaster, toast } from "react-hot-toast";

/* ───────────── CESIUM CORE ───────────── */
import { initViewer } from "../cesium/initViewer";
import {
  enableMultiBuildingSelection,
  type SelectedBuilding,
} from "../cesium/cityMode";
import {
  findNearestStation,
  showSelectedStationPin,
  flyToStation,
  flyToIndiaOverview,
  type NearestStationMatch,
} from "../cesium/indianStations";

/* ───────────── ECOBLOCKS 3D INTERVENTIONS ───────────── */
import { addGreenWall } from "../cesium/interventions/greenWall";
import { addAlgaePanels } from "../cesium/interventions/algae";
import { addDirectAirCapture } from "../cesium/interventions/dac";
import { addRetrofit } from "../cesium/interventions/retrofit";
import { addBiochar } from "../cesium/interventions/biochar";
import { addCoolRoofSolar } from "../cesium/interventions/coolRoof";

/* ───────────── API & UI ───────────── */
import { fetchAQIData, type BlockData } from "../api/aqi";
import { runSimulation } from "../api/simulate";
import {
  fetchStations,
  fetchAnalytics,
  fetchForensics,
  fetchModelParams,
  type StationInfo,
} from "../api/india";
import { Sidebar } from "./Sidebar";
import { EcoTwinPanel } from "./EcoTwinPanel";
import { AnalyticsView } from "./AnalyticsView";

const ENV_API_BASE = import.meta.env.VITE_API_BASE
  ? String(import.meta.env.VITE_API_BASE).replace(/\/$/, "")
  : "";
const IS_LOCALHOST =
  typeof window !== "undefined" &&
  (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
const API_BASE: string | null = ENV_API_BASE || (IS_LOCALHOST ? "http://localhost:5000/api" : null);

const USD_TO_INR = 85;
const INTERVENTION_COSTS: Record<string, number> = {
  "Green Wall": 12000 * USD_TO_INR,
  "Algae Panel": 25000 * USD_TO_INR,
  "Direct Air Capture": 80000 * USD_TO_INR,
  "Building Retrofit": 45000 * USD_TO_INR,
  "Biochar": 8000 * USD_TO_INR,
  "Cool Roof + Solar": 35000 * USD_TO_INR,
};

const DashboardPage: React.FC = () => {
  const viewerRef = useRef<HTMLDivElement | null>(null);
  const viewer = useRef<Cesium.Viewer | null>(null);
  const pickerRef = useRef<ReturnType<typeof enableMultiBuildingSelection> | null>(null);
  const deployedInterventionsRef = useRef<any[]>([]);

  // EcoBlocks original building/location state
  const [clickedCoords, setClickedCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [selectedBuildings, setSelectedBuildings] = useState<SelectedBuilding[]>([]);
  const [liveData, setLiveData] = useState<BlockData | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);

  // Simulation state (scoped ONLY to selected buildings!)
  const [selectedIntervention, setSelectedIntervention] = useState<string | null>(null);
  const [simulationResult, setSimulationResult] = useState<any>(null);
  const [simulating, setSimulating] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);

  // EcoTwin India CPCB data state
  const [stations, setStations] = useState<StationInfo[]>([]);
  const [stationsRef, setStationsRef] = useState<StationInfo[]>([]);
  const stationsLiveRef = useRef<StationInfo[]>([]);
  const [cityOrder, setCityOrder] = useState<string[]>(["Delhi", "Bengaluru", "Chennai", "Kolkata", "Mumbai"]);
  const [selectedStation, setSelectedStation] = useState<StationInfo | null>(null);
  const [nearestMatch, setNearestMatch] = useState<NearestStationMatch | null>(null);
  const [analytics, setAnalytics] = useState<any>(null);
  const [forensics, setForensics] = useState<any>(null);
  const [modelParams, setModelParams] = useState<any>(null);
  const [backendError, setBackendError] = useState<string | null>(null);

  useEffect(() => {
    stationsLiveRef.current = stationsRef;
  }, [stationsRef]);

  /* 1. INIT CLEAN 3D GLOBE + MULTI-BUILDING PICKER */
  useEffect(() => {
    if (!viewerRef.current) return;
    const v = initViewer(viewerRef.current);
    viewer.current = v;

    pickerRef.current = enableMultiBuildingSelection(v, {
      onBuildingsChange: (bldgs) => {
        setSelectedBuildings(bldgs);
        setSimulationResult(null);
      },
      onLocationClick: (lat, lon) => {
        setClickedCoords({ lat, lon });
        const list = stationsLiveRef.current;
        if (list.length > 0) {
          const match = findNearestStation(lat, lon, list);
          setNearestMatch(match);
          // Auto-open CPCB station side-by-side ONLY when clicked building is within 15 km!
          if (match && match.withinCatchment) {
            setSelectedStation(match.station);
          }
        }
      },
    });

    return () => {
      deployedInterventionsRef.current.forEach((h) => {
        try { h?.remove(); } catch { /* ignore */ }
      });
      deployedInterventionsRef.current = [];
      pickerRef.current?.destroy();
      v.destroy();
    };
  }, []);

  /* 2. LOAD ECOTWIN INDIA VERIFIED DATA PACK */
  useEffect(() => {
    Promise.all([fetchStations(), fetchAnalytics(), fetchForensics(), fetchModelParams()])
      .then(([stData, anData, frData, mpData]) => {
        setStations(stData.stations);
        setStationsRef(stData.stations);
        setCityOrder(stData.cityOrder);
        setAnalytics(anData);
        setForensics(frData);
        setModelParams(mpData);
        setBackendError(null);
      })
      .catch(() => {
        setBackendError("Could not load air-quality dataset. Verify /data/*.json files or VITE_API_BASE.");
      });
  }, []);

  /* 3. LIVE OPEN-METEO FETCH WHEN ANY BUILDING/LOCATION IS CLICKED */
  useEffect(() => {
    if (!clickedCoords) return;
    setLiveLoading(true);
    fetchAQIData(clickedCoords.lat, clickedCoords.lon)
      .then((data) => setLiveData(data))
      .catch(() => setLiveData(null))
      .finally(() => setLiveLoading(false));
  }, [clickedCoords]);

  /* 4. SHOW ONLY ONE SUBTLE PIN WHEN A STATION IS SELECTED FROM DASHBOARD */
  useEffect(() => {
    if (!viewer.current) return;
    showSelectedStationPin(viewer.current, selectedStation);
  }, [selectedStation]);

  const handleClearInterventions = () => {
    deployedInterventionsRef.current.forEach((h) => {
      try { h?.remove(); } catch { /* ignore */ }
    });
    deployedInterventionsRef.current = [];
  };

  const handleSelectStation = (station: StationInfo) => {
    setSelectedStation(station);
    setNearestMatch({
      station,
      distanceKm: 0,
      withinCatchment: true,
      withinNearby: true,
    });
    setClickedCoords({ lat: station.lat, lon: station.lon });
    if (viewer.current) flyToStation(viewer.current, station);
  };

  const handleResetOverview = () => {
    handleClearInterventions();
    pickerRef.current?.clearSelection();
    setSelectedStation(null);
    setSimulationResult(null);
    if (viewer.current) flyToIndiaOverview(viewer.current);
  };

  const handleCitySearch = async (query: string, lat?: number, lon?: number) => {
    if (!viewer.current) return;
    let targetLat = lat;
    let targetLon = lon;
    if (targetLat === undefined || targetLon === undefined) {
      try {
        let data: any[] = [];
        if (API_BASE) {
          const res = await fetch(`${API_BASE}/geocode?q=${encodeURIComponent(query)}`);
          data = await res.json();
        }
        if (!data[0]) {
          // Direct browser fallback to Nominatim (zero backend required!)
          const nom = await fetch(
            `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`
          );
          data = await nom.json();
        }
        if (!data[0]) {
          toast.error("Location not found");
          return;
        }
        targetLat = Number(data[0].lat);
        targetLon = Number(data[0].lon);
      } catch {
        toast.error("Search unavailable");
        return;
      }
    }
    viewer.current.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(targetLon, targetLat - 0.01, 1_500),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(-45), roll: 0 },
      duration: 2.0,
    });
    setClickedCoords({ lat: targetLat, lon: targetLon });
    const match = findNearestStation(targetLat, targetLon, stations);
    setNearestMatch(match);
    if (match && match.withinCatchment) setSelectedStation(match.station);
  };

  /* 5. SIMULATE ONLY ON THE EXACT SELECTED BUILDING(S) */
  const handleSimulate = async () => {
    if (!viewer.current || !selectedIntervention || selectedBuildings.length === 0) {
      toast.error("Click one or more buildings on the globe first!");
      return;
    }

    setSimulating(true);
    handleClearInterventions();

    try {
      // Deploy chosen 3D intervention strictly at each selected building coordinate
      for (const b of selectedBuildings) {
        let handle: any = null;
        switch (selectedIntervention) {
          case "Green Wall":
            handle = addGreenWall(viewer.current, b.lat, b.lon);
            break;
          case "Algae Panel":
            handle = addAlgaePanels(viewer.current, b.lat, b.lon);
            break;
          case "Direct Air Capture":
            handle = addDirectAirCapture(viewer.current, b.lat, b.lon);
            break;
          case "Building Retrofit":
            handle = addRetrofit(viewer.current, b.lat, b.lon);
            break;
          case "Biochar":
            handle = addBiochar(viewer.current, b.lat, b.lon);
            break;
          case "Cool Roof + Solar":
            handle = addCoolRoofSolar(viewer.current, b.lat, b.lon);
            break;
        }
        if (handle) deployedInterventionsRef.current.push(handle);
      }

      const first = selectedBuildings[0];
      const baseAQI = liveData?.aqi || (selectedStation ? Math.round(selectedStation.meanPM25 * 1.8) : 120);
      const count = selectedBuildings.length;

      const res = await runSimulation({
        blockId: count,
        intervention: selectedIntervention,
        currentAQI: baseAQI,
        buildingDensity: liveData?.buildingDensity || "High",
        areaType: liveData?.areaType || "urban",
        treeDensity: liveData?.treeDensity || "Moderate",
        treeCount: liveData?.treeCount || 0,
        traffic: liveData?.traffic || "Unknown",
        userId: "guest",
        lat: first.lat,
        lon: first.lon,
      });

      // Scale cost (INR) & CO2 reduction transparently by exact number of selected buildings
      const unitCost = res.estimatedCost || INTERVENTION_COSTS[selectedIntervention] || 12000 * USD_TO_INR;
      const scaled = {
        ...res,
        initialAQI: baseAQI,
        buildingCount: count,
        reductionAmount: Number((res.reductionAmount * count).toFixed(1)),
        estimatedCost: unitCost * count,
      };
      setSimulationResult(scaled);
      toast.success(`Simulated ${selectedIntervention} on ${count} selected building${count > 1 ? "s" : ""}`);
    } catch {
      toast.error("Simulation failed — check backend connection.");
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div style={{ width: "100vw", height: "100vh", position: "relative", background: "#0b1220", overflow: "hidden" }}>
      {/* Clean 3D Globe — zero pillars, zero globe-wide PM2.5 color coding, zero legend bar */}
      <div ref={viewerRef} style={{ position: "absolute", inset: 0, zIndex: 0 }} />

      {backendError && (
        <div style={{ position: "absolute", top: 14, left: "50%", transform: "translateX(-50%)", zIndex: 45, background: "rgba(185,28,28,0.92)", color: "#fff", padding: "8px 14px", borderRadius: 9, fontSize: "0.76rem" }}>
          {backendError}
        </div>
      )}

      {/* Detailed Simulation Analytics Overlay */}
      {showAnalytics && simulationResult && (
        <AnalyticsView
          initialAQI={simulationResult.initialAQI}
          newAQI={simulationResult.newAQI}
          intervention={selectedIntervention || "Green Wall"}
          reductionAmount={simulationResult.reductionAmount}
          estimatedCost={simulationResult.estimatedCost}
          traffic={liveData?.traffic || "Unknown"}
          buildingDensity={liveData?.buildingDensity || "High"}
          result={simulationResult}
          onClose={() => setShowAnalytics(false)}
        />
      )}

      {/* LEFT: Original EcoBlocks Sidebar (building-scoped selection & simulation) */}
      {!showAnalytics && (
        <Sidebar
          onSearch={handleCitySearch}
          onLocateMe={(lat, lon) => handleCitySearch("Current Location", lat, lon)}
          onSelectIntervention={setSelectedIntervention}
          onSimulate={handleSimulate}
          onClearBuildings={() => {
            pickerRef.current?.clearSelection();
            handleClearInterventions();
            setSimulationResult(null);
          }}
          onViewAnalytics={() => setShowAnalytics(true)}
          selectedIntervention={selectedIntervention}
          selectedBuildings={selectedBuildings}
          simulationSummary={
            simulationResult
              ? {
                  intervention: selectedIntervention || "",
                  buildingCount: simulationResult.buildingCount,
                  newAQI: simulationResult.newAQI,
                  initialAQI: simulationResult.initialAQI,
                  reductionAmount: simulationResult.reductionAmount,
                  estimatedCost: simulationResult.estimatedCost,
                  estimatedDays: simulationResult.estimatedDays,
                }
              : null
          }
          isSimulating={simulating}
        />
      )}

      {/* RIGHT: Collapsible EcoTwin India Dashboard (side-by-side Live + Matched CPCB Station) */}
      {!showAnalytics && stations.length > 0 && (
        <EcoTwinPanel
          stations={stations}
          cityOrder={cityOrder}
          selectedStation={selectedStation}
          onSelectStation={handleSelectStation}
          onResetOverview={handleResetOverview}
          clickedCoords={clickedCoords}
          liveBuildingData={liveData}
          liveLoading={liveLoading}
          nearestMatch={nearestMatch}
          selectedBuildingCount={selectedBuildings.length}
          analytics={analytics}
          forensics={forensics}
          modelParams={modelParams}
        />
      )}

      <Toaster position="top-center" />
    </div>
  );
};

export default DashboardPage;
