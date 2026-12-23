import * as Cesium from "cesium";
import type { StationInfo } from "../api/india";

/**
 * Compute great-circle distance (km) between two WGS84 coordinates using Haversine formula.
 */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface NearestStationMatch {
  station: StationInfo;
  distanceKm: number;
  withinCatchment: boolean; // <= 15 km: auto-display side-by-side
  withinNearby: boolean;    // <= 50 km: show subtle "nearest station" badge
}

export function findNearestStation(
  lat: number,
  lon: number,
  stations: StationInfo[]
): NearestStationMatch | null {
  if (!stations.length) return null;
  let best: StationInfo = stations[0];
  let bestDist = Infinity;
  for (const s of stations) {
    const d = haversineKm(lat, lon, s.lat, s.lon);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return {
    station: best,
    distanceKm: Number(bestDist.toFixed(1)),
    withinCatchment: bestDist <= 15,
    withinNearby: bestDist <= 50,
  };
}

/**
 * Render ONLY one subtle neutral pin for the currently selected CPCB station (no tall pillars,
 * no globe-wide PM2.5 color coding, no overlapping labels).
 */
export function showSelectedStationPin(viewer: Cesium.Viewer, station: StationInfo | null) {
  const existing = viewer.dataSources.getByName("selected-station-pin");
  existing.forEach((ds) => viewer.dataSources.remove(ds, true));

  if (!station) return;

  const ds = new Cesium.CustomDataSource("selected-station-pin");
  ds.entities.add({
    id: `active-station-${station.stationId}`,
    position: Cesium.Cartesian3.fromDegrees(station.lon, station.lat, 12),
    point: {
      pixelSize: 10,
      color: Cesium.Color.fromCssColorString("#f8fafc"),
      outlineColor: Cesium.Color.fromCssColorString("#0ea5e9"),
      outlineWidth: 3,
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: {
      text: `${station.name} (#${station.stationId})`,
      font: "600 11px system-ui, sans-serif",
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.fromCssColorString("#0f172a"),
      outlineWidth: 3,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(0, -14),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
      showBackground: true,
      backgroundColor: Cesium.Color.fromCssColorString("#0f172a").withAlpha(0.75),
      backgroundPadding: new Cesium.Cartesian2(6, 4),
    },
  });
  viewer.dataSources.add(ds);
}

/**
 * Fly smoothly to a station's neighborhood at district/street altitude so users can click
 * individual 3D OSM buildings directly.
 */
export function flyToStation(viewer: Cesium.Viewer, station: StationInfo) {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(station.lon, station.lat - 0.012, 1_450),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-42),
      roll: 0,
    },
    duration: 1.6,
  });
}

export function flyToIndiaOverview(viewer: Cesium.Viewer) {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(78.9629, 20.5937, 3_600_000),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-86),
      roll: 0,
    },
    duration: 1.4,
  });
}
