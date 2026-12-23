import * as Cesium from "cesium";

const HAS_ION_TOKEN = Boolean(
  import.meta.env.VITE_CESIUM_ION_TOKEN &&
    String(import.meta.env.VITE_CESIUM_ION_TOKEN).trim().length > 10
);

export function initViewer(containerId: HTMLElement) {
  if (HAS_ION_TOKEN) {
    Cesium.Ion.defaultAccessToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
  }

  const baseOptions: Cesium.Viewer.ConstructorOptions = {
    animation: false,
    timeline: false,
    geocoder: false,
    baseLayerPicker: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    shouldAnimate: true,
    baseLayer: HAS_ION_TOKEN
      ? undefined
      : new Cesium.ImageryLayer(
          new Cesium.UrlTemplateImageryProvider({
            url: "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png",
            credit: "CARTO / OpenStreetMap",
          })
        ),
  };

  if (HAS_ION_TOKEN) {
    baseOptions.terrain = Cesium.Terrain.fromWorldTerrain();
  }

  const viewer = new Cesium.Viewer(containerId, baseOptions);

  viewer.scene.globe.depthTestAgainstTerrain = HAS_ION_TOKEN;
  viewer.scene.highDynamicRange = false;
  viewer.scene.postProcessStages.fxaa.enabled = true;
  viewer.scene.globe.baseColor = Cesium.Color.fromCssColorString("#0b1220");

  // Start immediately focused on India so all 12 CPCB stations pop on frame 1
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(78.9629, 20.5937, 3_600_000),
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-86),
      roll: 0,
    },
  });

  // Load 3D OSM Buildings when Ion token is available
  if (HAS_ION_TOKEN) {
    Cesium.createOsmBuildingsAsync()
      .then((tileset) => {
        tileset.style = new Cesium.Cesium3DTileStyle({
          color: { conditions: [["true", "color('#cbd5e1', 0.9)"]] },
        });
        viewer.scene.primitives.add(tileset);
      })
      .catch((error) => {
        console.warn("OSM 3D Buildings skipped (Ion token issue):", error);
      });
  }

  return viewer;
}
