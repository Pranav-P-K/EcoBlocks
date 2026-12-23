/* eslint-disable @typescript-eslint/no-explicit-any */
import * as Cesium from "cesium";

export interface SelectedBuilding {
  id: string;
  lat: number;
  lon: number;
  name: string;
}

// Neutral selection tint ONLY on explicitly clicked building(s) — zero globe-wide PM2.5 color coding
const SELECTED_TINT = Cesium.Color.fromCssColorString("#38bdf8").withAlpha(0.82);

export function enterCityMode(viewer: Cesium.Viewer, lat?: number, lon?: number) {
  viewer.scene.globe.enableLighting = false;
  if (lat !== undefined && lon !== undefined) {
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(lon, lat, 1_600),
      duration: 1.5,
    });
  }
}

/**
 * Multi-building click-toggle selection + location fallback.
 * - Clicking a 3D OSM building toggles it in/out of the selected buildings list and highlights ONLY that building.
 * - Clicking open ground updates the clicked location for live weather/AQI & 15 km CPCB proximity matching.
 */
export function enableMultiBuildingSelection(
  viewer: Cesium.Viewer,
  callbacks: {
    onBuildingsChange: (buildings: SelectedBuilding[]) => void;
    onLocationClick: (lat: number, lon: number) => void;
  }
) {
  const scene = viewer.scene;
  const handler = new Cesium.ScreenSpaceEventHandler(scene.canvas);

  const selected = new Map<
    Cesium.Cesium3DTileFeature,
    { info: SelectedBuilding; originalColor: Cesium.Color }
  >();

  let seq = 0;

  const emitBuildings = () => {
    callbacks.onBuildingsChange(Array.from(selected.values()).map((entry) => entry.info));
  };

  const restoreFeatureColor = (feature: Cesium.Cesium3DTileFeature, color: Cesium.Color) => {
    try {
      const f = feature as any;
      if (f && f.content && !f.content.isDestroyed()) {
        feature.color = color;
      }
    } catch {
      // Tile may have unloaded while camera moved
    }
  };

  handler.setInputAction((movement: { position: Cesium.Cartesian2 }) => {
    // 1. Resolve click coordinates (3D surface first, ellipsoid fallback)
    let cartesian: Cesium.Cartesian3 | undefined;
    try {
      if (scene.pickPositionSupported) {
        cartesian = scene.pickPosition(movement.position);
      }
    } catch {
      cartesian = undefined;
    }
    if (!cartesian || !Cesium.defined(cartesian)) {
      cartesian = viewer.camera.pickEllipsoid(movement.position, scene.globe.ellipsoid);
    }

    if (cartesian && Cesium.defined(cartesian)) {
      const carto = Cesium.Cartographic.fromCartesian(cartesian);
      const lat = Cesium.Math.toDegrees(carto.latitude);
      const lon = Cesium.Math.toDegrees(carto.longitude);
      callbacks.onLocationClick(lat, lon);

      // 2. Check if user clicked a 3D OSM building
      const picked = scene.pick(movement.position);
      if (Cesium.defined(picked) && picked instanceof Cesium.Cesium3DTileFeature) {
        if (selected.has(picked)) {
          const entry = selected.get(picked)!;
          restoreFeatureColor(picked, entry.originalColor);
          selected.delete(picked);
        } else {
          let originalColor = Cesium.Color.WHITE.clone();
          try {
            if (picked.color) originalColor = picked.color.clone();
          } catch {
            originalColor = Cesium.Color.WHITE.clone();
          }

          let rawName: string | undefined;
          try {
            rawName = picked.getProperty("name") || picked.getProperty("elementId")?.toString();
          } catch {
            rawName = undefined;
          }

          seq += 1;
          const info: SelectedBuilding = {
            id: `bldg-${seq}`,
            lat,
            lon,
            name: rawName && rawName !== "undefined" ? String(rawName) : `Building #${seq}`,
          };

          try {
            picked.color = SELECTED_TINT;
          } catch {
            // ignore tile setter error
          }
          selected.set(picked, { info, originalColor });
        }
        emitBuildings();
      }
    }
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  return {
    clearSelection() {
      selected.forEach((entry, feature) => {
        restoreFeatureColor(feature, entry.originalColor);
      });
      selected.clear();
      emitBuildings();
    },
    destroy() {
      selected.forEach((entry, feature) => {
        restoreFeatureColor(feature, entry.originalColor);
      });
      selected.clear();
      handler.destroy();
    },
  };
}
