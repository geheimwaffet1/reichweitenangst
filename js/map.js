import { DETOUR_FACTOR } from "./domain.js";

const TILE_CONFIG = {
  light: {
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OSM</a> &copy; <a href="https://carto.com/" target="_blank" rel="noopener">CARTO</a>',
  },
  osm: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  },
};

export function createRangeMap(
  containerId,
  { start = { lat: 50.1109, lng: 8.6821 }, mapStyle = "light", onMapClick = null } = {}
) {
  const container = document.getElementById(containerId);
  const L = typeof window !== "undefined" ? window.L : null;

  if (!container || !L) {
    if (container) {
      container.innerHTML =
        '<div class="map-fallback">Karte konnte offline nicht geladen werden – alle Reichweiten-Berechnungen funktionieren dennoch vollständig.</div>';
    }
    return {
      isAvailable: false,
      setTileStyle() {},
      setStartPoint() {},
      renderRanges() {},
      renderCityMarkers() {},
      panTo() {},
      invalidateSize() {},
      onMapClick() {},
    };
  }

  const map = L.map(containerId, {
    zoomControl: false,
    scrollWheelZoom: true,
  }).setView([start.lat, start.lng], 7);

  L.control.zoom({ position: "bottomright" }).addTo(map);

  let tileLayer = null;
  let clickHandler = onMapClick;

  function setTileStyle(style) {
    const cfg = TILE_CONFIG[style] || TILE_CONFIG.light;
    if (tileLayer) map.removeLayer(tileLayer);
    tileLayer = L.tileLayer(cfg.url, {
      maxZoom: 19,
      attribution: cfg.attribution,
    }).addTo(map);
    tileLayer.bringToBack();
  }

  setTileStyle(mapStyle);

  const circlesLayer = L.layerGroup().addTo(map);
  const citiesLayer = L.layerGroup().addTo(map);

  const startIcon = L.divIcon({
    className: "",
    html: '<div class="start-pin"></div>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
  const startMarker = L.marker([start.lat, start.lng], {
    icon: startIcon,
    zIndexOffset: 500,
  }).addTo(map);

  map.on("click", (event) => {
    if (typeof clickHandler === "function") {
      clickHandler({ lat: event.latlng.lat, lng: event.latlng.lng });
    }
  });

  function setStartPoint(point) {
    if (!point) return;
    startMarker.setLatLng([point.lat, point.lng]);
  }

  function renderRanges({ start: center, entries = [], ringMode = "both", fit = false }) {
    circlesLayer.clearLayers();
    if (!center || entries.length === 0) return;

    let largestCircle = null;
    let maxRadius = 0;

    // Draw largest rings first so smaller rings stay crisp and visible inside
    const sorted = [...entries].sort((a, b) => b.metrics.range - a.metrics.range);

    for (const { color, metrics } of sorted) {
      const rOne = (metrics.range / DETOUR_FACTOR) * 1000;
      const rRet = (metrics.returnRange / DETOUR_FACTOR) * 1000;

      if ((ringMode === "both" || ringMode === "oneway") && rOne > 0) {
        const circle = L.circle([center.lat, center.lng], {
          radius: rOne,
          color,
          weight: 2.2,
          fillColor: color,
          fillOpacity: entries.length === 1 ? 0.1 : 0.06,
        }).addTo(circlesLayer);

        if (rOne > maxRadius) {
          maxRadius = rOne;
          largestCircle = circle;
        }
      }

      if ((ringMode === "both" || ringMode === "return") && rRet > 0) {
        const retCircle = L.circle([center.lat, center.lng], {
          radius: rRet,
          color,
          weight: 1.8,
          dashArray: "6 6",
          fillColor: color,
          fillOpacity: entries.length === 1 ? 0.12 : 0.05,
        }).addTo(circlesLayer);

        if (ringMode === "return" && rRet > maxRadius) {
          maxRadius = rRet;
          largestCircle = retCircle;
        }
      }
    }

    if (fit && largestCircle) {
      map.fitBounds(largestCircle.getBounds(), { padding: [36, 36], maxZoom: 9 });
    }
  }

  function renderCityMarkers(cities = []) {
    citiesLayer.clearLayers();
    for (const city of cities) {
      const km = city.roadKm ?? city.road ?? 0;
      const icon = L.divIcon({
        className: "",
        html: `<div class="city-pin ${city.returnOk ? "return" : ""}"></div>`,
        iconSize: [9, 9],
        iconAnchor: [4.5, 4.5],
      });
      L.marker([city.lat, city.lng], { icon })
        .bindTooltip(
          `${city.name} (~${km} km${city.returnOk ? " · Hin & Zurück" : ""})`,
          {
            direction: "top",
            offset: [0, -6],
            className: "clean-tip",
          }
        )
        .addTo(citiesLayer);
    }
  }

  function panTo(lat, lng) {
    map.panTo([lat, lng], { animate: true });
  }

  function invalidateSize() {
    map.invalidateSize();
  }

  function setOnMapClick(fn) {
    clickHandler = fn;
  }

  return {
    isAvailable: true,
    setTileStyle,
    setStartPoint,
    renderRanges,
    renderCityMarkers,
    panTo,
    invalidateSize,
    onMapClick: setOnMapClick,
  };
}
