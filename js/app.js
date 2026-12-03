import { DACH_CITIES, DEFAULT_START_POINT } from "./cities.js";
import {
  SLOT_COLORS,
  WEATHER_SCENARIOS,
  PROFILE_FACTORS,
  parseVehicles,
  pickDefaultVehicle,
  createCustomVehicle,
  calculateMetrics,
  findNearestCity,
  searchCities,
  searchVehicles,
} from "./domain.js";
import { esc, fmt0, fmt1 } from "./format.js";
import { createRangeMap } from "./map.js";
import { initInsights } from "./insights.js";
import { initCatalog } from "./catalog.js";
import {
  MAX_COMPARE_VEHICLES,
  addVehicleToCompare,
  removeVehicleFromCompare,
  focusCompareVehicle,
} from "./compare-domain.js";
import { initCompare } from "./compare.js";

let vehicles = [];
let customVehicle = createCustomVehicle();
let mapApi = null;
let weatherReqId = 0;
let toastTimer = null;
let suppressSearchDropdownOnFocus = false;

const weatherScenarios = Object.fromEntries(
  Object.entries(WEATHER_SCENARIOS).map(([key, val]) => [key, { ...val }])
);

const state = {
  view: "map",
  selectedIds: [],
  focusedId: null,
  start: { ...DEFAULT_START_POINT },
  weatherScenario: "live",
  liveTemp: weatherScenarios.live.temp,
  temp: weatherScenarios.live.temp,
  rain: false,
  profile: PROFILE_FACTORS.highway120.value,
  soc: 100,
  reserve: true,
  ringMode: "both",
};

const renderListeners = new Set();
const viewChangeListeners = new Set();

export function onRender(listener) {
  renderListeners.add(listener);
  return () => renderListeners.delete(listener);
}

export function onViewChange(listener) {
  viewChangeListeners.add(listener);
  return () => viewChangeListeners.delete(listener);
}

export function getConditions() {
  return {
    temp: state.temp,
    profile: state.profile,
    soc: state.soc,
    reserve: state.reserve,
    rain: state.rain,
  };
}

export function getVehicleById(id) {
  if (id === "custom") return customVehicle;
  return vehicles.find((v) => v.id === id) || null;
}

export function getActiveEntries() {
  const conditions = getConditions();
  return state.selectedIds
    .map((id, idx) => {
      const vehicle = getVehicleById(id);
      if (!vehicle) return null;
      return {
        vehicle,
        color: SLOT_COLORS[idx % SLOT_COLORS.length],
        metrics: calculateMetrics(vehicle, conditions),
      };
    })
    .filter(Boolean);
}

export function getFocusedVehicle() {
  return getVehicleById(state.focusedId) || getVehicleById(state.selectedIds[0]) || null;
}

export function getAppContext() {
  return {
    state,
    get vehicles() {
      return vehicles;
    },
    get customVehicle() {
      return customVehicle;
    },
    get mapApi() {
      return mapApi;
    },
    cities: DACH_CITIES,
    getConditions,
    getVehicleById,
    getActiveEntries,
    getFocusedVehicle,
    setStartPoint,
    selectVehicle,
    addToCompare,
    removeFromCompare,
    focusVehicle,
    focusVehicleSearch,
    activateCustomVehicle,
    applyWeatherScenario,
    switchView,
    renderAll,
    showToast,
  };
}

export function showToast(message) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

export function setStartPoint(point, fit = true) {
  if (!point) return;
  state.start = { name: point.name, lat: point.lat, lng: point.lng };
  const cityInput = document.getElementById("city-search");
  if (cityInput) cityInput.value = point.name;
  if (mapApi) mapApi.setStartPoint(state.start);
  fetchLiveWeather(state.start.lat, state.start.lng, state.start.name);
  renderAll(fit);
}

export function addToCompare(id, { replaceFirstIfFull = false, fitMap = true } = {}) {
  const vehicle = getVehicleById(id);
  if (!vehicle) return { selectedIds: [...state.selectedIds], focusedId: state.focusedId, status: "not-found" };

  const res = addVehicleToCompare(state, vehicle.id, { replaceFirstIfFull });
  state.selectedIds = res.selectedIds;
  state.focusedId = res.focusedId;

  if (res.status === "added") {
    renderAll(fitMap);
    showToast(`${vehicle.make} ${vehicle.model} zur Vergleichsliste hinzugefügt.`);
  } else if (res.status === "replaced") {
    const replaced = res.replacedId ? getVehicleById(res.replacedId) : null;
    renderAll(fitMap);
    showToast(
      replaced
        ? `${replaced.make} ${replaced.model} wurde auf der Karte durch ${vehicle.make} ${vehicle.model} ersetzt (max. ${MAX_COMPARE_VEHICLES} im Vergleich).`
        : `${vehicle.make} ${vehicle.model} ersetzt das erste Fahrzeug (max. ${MAX_COMPARE_VEHICLES} im Vergleich).`
    );
  } else if (res.status === "already-selected") {
    renderAll(false);
    showToast(`${vehicle.make} ${vehicle.model} ist bereits im Vergleich.`);
  } else if (res.status === "full") {
    showToast(`Maximal ${MAX_COMPARE_VEHICLES} Fahrzeugvarianten gleichzeitig im Vergleich.`);
  }

  return res;
}

export function focusVehicleSearch({ openDropdown = false } = {}) {
  if (state.view !== "map") switchView("map", false);
  const planTab = document.querySelector('#sidebar-tabs [data-panel="plan"]');
  if (planTab) planTab.click();
  const qInput = document.getElementById("quick-search");
  if (!qInput) return;
  if (!openDropdown) suppressSearchDropdownOnFocus = true;
  qInput.focus();
  qInput.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
}

export function removeFromCompare(id) {
  const res = removeVehicleFromCompare(state, id);
  if (res.status === "removed") {
    state.selectedIds = res.selectedIds;
    state.focusedId = res.focusedId;
    renderAll(false);
    if (state.selectedIds.length === 0 && state.view === "map") {
      focusVehicleSearch({ openDropdown: false });
    }
  }
  return res;
}

export function focusVehicle(id) {
  const res = focusCompareVehicle(state, id);
  state.selectedIds = res.selectedIds;
  state.focusedId = res.focusedId;
  renderAll(false);
  return res;
}

export function selectVehicle(id, { fitMap = true } = {}) {
  return addToCompare(id, { replaceFirstIfFull: true, fitMap });
}

export function activateCustomVehicle() {
  const res = addVehicleToCompare(state, "custom", { replaceFirstIfFull: false });
  if (res.status === "full") {
    showToast(
      `Maximal ${MAX_COMPARE_VEHICLES} Fahrzeuge in der Vergleichsliste – entferne erst eines für ein Eigenes Fahrzeug.`
    );
    return res;
  }
  state.selectedIds = res.selectedIds;
  state.focusedId = res.focusedId;
  const fineTune = document.getElementById("fine-tune");
  if (fineTune) fineTune.open = true;
  renderAll(res.status === "added");
  showToast("Eigenes Fahrzeug aktiv – Werte in den Feineinstellungen anpassbar.");
  return res;
}

export function applyWeatherScenario(scenarioKey) {
  const scenario = weatherScenarios[scenarioKey];
  if (!scenario) return;
  state.weatherScenario = scenarioKey;
  state.temp = scenario.temp;
  const tempSlider = document.getElementById("temp-slider");
  if (tempSlider) tempSlider.value = String(state.temp);
  renderAll(false);
}

export function switchView(view, fitMap = false) {
  state.view = view;
  document.querySelectorAll(".view-tab").forEach((tab) => {
    const active = tab.dataset.view === view;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-pressed", String(active));
  });
  const mapView = document.getElementById("view-map");
  const catalogView = document.getElementById("view-catalog");
  if (mapView) mapView.classList.toggle("active", view === "map");
  if (catalogView) catalogView.classList.toggle("active", view === "catalog");

  window.scrollTo({ top: 0, behavior: "instant" });

  if (view === "map" && mapApi) {
    setTimeout(() => {
      mapApi.invalidateSize();
      renderMap(fitMap);
    }, 40);
  }

  for (const listener of viewChangeListeners) {
    listener(view, getAppContext());
  }
}

async function fetchLiveWeather(lat, lng, place) {
  const reqId = ++weatherReqId;
  const statusEl = document.getElementById("live-weather-status");
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(1)}&longitude=${lng.toFixed(1)}&current=temperature_2m`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    const temp = json?.current?.temperature_2m;
    if (typeof temp !== "number" || reqId !== weatherReqId) return;

    state.liveTemp = Math.round(temp);
    weatherScenarios.live.temp = state.liveTemp;
    const liveBtn = document.querySelector('#weather-scenarios [data-scenario="live"]');
    if (liveBtn) liveBtn.textContent = `Aktuell ${state.liveTemp} °C`;
    if (statusEl) statusEl.textContent = `Open-Meteo: ${state.liveTemp} °C (${place})`;

    if (state.weatherScenario === "live") {
      state.temp = state.liveTemp;
      const tempSlider = document.getElementById("temp-slider");
      if (tempSlider) tempSlider.value = String(state.temp);
      renderAll(false);
    }
  } catch {
    if (reqId !== weatherReqId) return;
    if (statusEl) statusEl.textContent = `Standardwert ${state.liveTemp} °C (offline)`;
  }
}

function renderControlReadouts() {
  const socOut = document.getElementById("soc-out");
  const tempOut = document.getElementById("temp-out");
  const fineSummary = document.getElementById("fine-summary");
  const customBatOut = document.getElementById("custom-bat-out");
  const customConsOut = document.getElementById("custom-cons-out");
  const ownVehicleSliders = document.getElementById("own-vehicle-sliders");

  if (socOut) socOut.textContent = `${state.soc} %`;
  if (tempOut) tempOut.textContent = `${state.temp} °C`;
  if (fineSummary) {
    fineSummary.textContent = `${state.soc} % · ${state.reserve ? "10 % Res." : "ohne Res."} · ${state.temp} °C`;
  }
  if (customBatOut) customBatOut.textContent = `${fmt1.format(customVehicle.batteryNetKwh)} kWh`;
  if (customConsOut) {
    customConsOut.textContent = `${fmt1.format(customVehicle.wltpConsumptionKwh100km)} kWh/100 km`;
  }
  if (ownVehicleSliders) {
    ownVehicleSliders.hidden = !state.selectedIds.includes("custom");
  }

  document.querySelectorAll("#weather-scenarios .chip").forEach((btn) => {
    const active = btn.dataset.scenario === state.weatherScenario;
    btn.classList.toggle("weather-active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  document.querySelectorAll("#profile-bar .seg-btn").forEach((btn) => {
    const active = Number(btn.dataset.profile) === state.profile;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });

  document.querySelectorAll("[data-soc]").forEach((btn) => {
    const active = Number(btn.dataset.soc) === state.soc;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", String(active));
  });
}

function getQuickStartVehicles() {
  const specs = [
    {
      tag: "Kompakt",
      match: (v) => v.make === "Volkswagen" && /id\.3/i.test(v.model),
    },
    {
      tag: "SUV",
      match: (v) => v.make === "Tesla" && /model y/i.test(v.model),
    },
    {
      tag: "Stadt",
      match: (v) => v.make === "Fiat" && /500/i.test(v.model),
    },
  ];
  const picked = [];
  const seen = new Set();

  for (const spec of specs) {
    const found = vehicles.find((v) => !seen.has(v.id) && spec.match(v));
    if (found) {
      seen.add(found.id);
      picked.push({ vehicle: found, tag: spec.tag });
    }
  }

  for (const v of vehicles) {
    if (picked.length >= 3) break;
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    picked.push({ vehicle: v, tag: v.bodyStyle || "Beispiel" });
  }

  return picked;
}

function renderActiveVehicles() {
  const wrap = document.getElementById("active-vehicles");
  if (!wrap) return;
  const active = getActiveEntries();

  if (active.length === 0) {
    const starters = getQuickStartVehicles();
    const rowsHtml =
      starters.length > 0
        ? starters
            .map(
              ({ vehicle: sv, tag }) => `
            <button type="button" class="quick-pick-row" data-quick-add="${esc(sv.id)}">
              <strong>+ ${esc(sv.make)} ${esc(sv.model)}</strong>
              <span>${esc(tag)}</span>
            </button>`
            )
            .join("")
        : `
            <button type="button" class="quick-pick-row" data-quick-add="custom">
              <strong>+ Eigenes Fahrzeug</strong>
              <span>Individuell</span>
            </button>`;

    wrap.innerHTML = `
      <div class="empty-vehicles">
        <p>Keine Fahrzeugvariante aktiv. Nutze die Suche oder starte mit einem Beispiel:</p>
        <div class="quick-pick-list">
          ${rowsHtml}
        </div>
      </div>
    `;
    return;
  }

  wrap.innerHTML = active
    .map(({ vehicle: v, color, metrics }) => {
      const isFocused = v.id === state.focusedId;
      const dcText = v.dcMaxKw ? `${v.dcMaxKw} kW DC` : "DC k. A.";
      const metaParts = [v.years, `${fmt1.format(v.batteryNetKwh)} kWh netto`, v.bodyStyle].filter(Boolean);
      const removeButton = `<button type="button" class="icon-btn" data-remove-id="${esc(v.id)}" aria-label="${esc(v.make)} ${esc(v.model)} entfernen" title="Aus Vergleich entfernen">
               <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
             </button>`;

      return `
        <div class="v-card ${isFocused ? "focused" : ""}" style="--slot-color:${color}" data-focus-id="${esc(v.id)}">
          <div class="v-card-top">
            <button type="button" class="v-card-select" data-focus-id="${esc(v.id)}" aria-pressed="${isFocused}">
              <span class="v-name">${esc(v.make)} ${esc(v.model)}</span>
              <span class="v-meta">${esc(metaParts.join(" · "))}</span>
            </button>
            ${removeButton}
          </div>
          <div class="v-card-metrics">
            <div class="v-range tabular">
              <span class="v-range-num">${fmt0.format(metrics.range)}</span>
              <span class="v-range-unit">km real</span>
            </div>
            <div class="v-submetrics tabular">
              <span>${fmt1.format(metrics.realConsumption)} kWh/100</span>
              <span>·</span>
              <span>${esc(dcText)}</span>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderMap(fit = false) {
  const active = getActiveEntries();
  const legendRows = document.getElementById("map-legend-rows");

  if (legendRows) {
    legendRows.innerHTML =
      active.length === 0
        ? '<div class="legend-empty">Keine Fahrzeugvariante aktiv – wähle ein Fahrzeug, um Reichweitenringe anzuzeigen.</div>'
        : active
            .map(
              ({ vehicle: v, color, metrics }) => `
        <div class="legend-row">
          <span class="legend-name"><i class="legend-dot" style="background:${color}"></i>${esc(v.make)} ${esc(v.model)}</span>
          <span class="legend-vals tabular">${fmt0.format(metrics.range)} km · H&amp;Z ${fmt0.format(metrics.returnRange)} km</span>
        </div>`
            )
            .join("");
  }

  if (mapApi) {
    mapApi.renderRanges({
      start: state.start,
      entries: active,
      ringMode: state.ringMode,
      fit,
    });
  }
}

export function renderAll(fitMap = false) {
  renderControlReadouts();
  renderActiveVehicles();
  renderMap(fitMap);

  const ctx = getAppContext();
  for (const listener of renderListeners) {
    listener(ctx, { fitMap });
  }
}

function wireEvents() {
  // Header view tabs & navigation
  document.querySelectorAll(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view, false));
  });

  document.getElementById("brand-home")?.addEventListener("click", (e) => {
    e.preventDefault();
    switchView("map", false);
  });

  document.getElementById("btn-open-catalog")?.addEventListener("click", () => switchView("catalog"));
  document.getElementById("btn-own-vehicle")?.addEventListener("click", activateCustomVehicle);

  document.getElementById("nav-wissen")?.addEventListener("click", (e) => {
    const target = document.getElementById("wissen");
    if (!target || target.children.length === 0) {
      e.preventDefault();
      if (state.view !== "map") switchView("map");
      return;
    }
    if (state.view !== "map") {
      e.preventDefault();
      switchView("map");
      setTimeout(() => target.scrollIntoView({ behavior: "smooth" }), 80);
    }
  });

  function setDropdownOpen(input, list, isOpen) {
    if (!list) return;
    list.classList.toggle("open", isOpen);
    input?.setAttribute("aria-expanded", String(isOpen));
  }

  function handleAutocompleteListKeydown(e, input, list) {
    if (e.key === "Escape") {
      e.preventDefault();
      setDropdownOpen(input, list, false);
      input?.focus();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const options = [...list.querySelectorAll('[role="option"]')];
      if (options.length === 0) return;
      e.preventDefault();
      const idx = options.indexOf(document.activeElement);
      const nextIdx =
        e.key === "ArrowDown"
          ? (idx + 1) % options.length
          : (idx - 1 + options.length) % options.length;
      options[nextIdx]?.focus();
    }
  }

  // Quick vehicle search autocomplete
  const qInput = document.getElementById("quick-search");
  const qList = document.getElementById("quick-results");

  function renderQuickSearchResults() {
    if (!qInput || !qList) return;
    const matches = searchVehicles(vehicles, qInput.value, 10);
    const conditions = getConditions();

    if (matches.length === 0) {
      qList.innerHTML = '<div class="ac-empty">Keine passende Fahrzeugvariante gefunden.</div>';
    } else {
      qList.innerHTML = matches
        .map((v) => {
          const metrics = calculateMetrics(v, conditions);
          const isActive = state.selectedIds.includes(v.id);
          const detail = v.dcMaxKw ? `${v.dcMaxKw} kW DC` : v.bodyStyle;
          return `
            <button type="button" class="ac-item" role="option" data-pick-id="${esc(v.id)}">
              <div>
                <div class="ac-title">${esc(v.make)} ${esc(v.model)}</div>
                <div class="ac-sub">${esc(v.years)} · ${fmt1.format(v.batteryNetKwh)} kWh · ${esc(detail)}</div>
              </div>
              <span class="ac-badge tabular">${isActive ? "✓ Aktiv" : `${fmt0.format(metrics.range)} km`}</span>
            </button>`;
        })
        .join("");
    }
    setDropdownOpen(qInput, qList, true);
  }

  qInput?.addEventListener("focus", () => {
    if (suppressSearchDropdownOnFocus) {
      suppressSearchDropdownOnFocus = false;
      return;
    }
    renderQuickSearchResults();
  });
  qInput?.addEventListener("input", renderQuickSearchResults);
  qInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setDropdownOpen(qInput, qList, false);
    } else if (e.key === "ArrowDown") {
      if (!qList?.classList.contains("open")) renderQuickSearchResults();
      const first = qList?.querySelector('[role="option"]');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === "Enter") {
      const first = qList?.querySelector("[data-pick-id]");
      if (first) {
        e.preventDefault();
        addToCompare(first.dataset.pickId, { replaceFirstIfFull: false, fitMap: true });
        qInput.value = "";
        setDropdownOpen(qInput, qList, false);
      }
    }
  });

  qList?.addEventListener("keydown", (e) => handleAutocompleteListKeydown(e, qInput, qList));

  qList?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pick-id]");
    if (!btn) return;
    addToCompare(btn.dataset.pickId, { replaceFirstIfFull: false, fitMap: true });
    if (qInput) qInput.value = "";
    setDropdownOpen(qInput, qList, false);
    qInput?.focus();
  });

  // Active vehicle card click (quick-start / focus / remove in Vergleichsliste)
  document.getElementById("active-vehicles")?.addEventListener("click", (e) => {
    const quickAdd = e.target.closest("[data-quick-add]");
    if (quickAdd) {
      const id = quickAdd.dataset.quickAdd;
      if (id === "custom") {
        activateCustomVehicle();
      } else {
        addToCompare(id, { replaceFirstIfFull: false, fitMap: true });
      }
      return;
    }
    const rem = e.target.closest("[data-remove-id]");
    if (rem) {
      e.stopPropagation();
      removeFromCompare(rem.dataset.removeId);
      return;
    }
    const card = e.target.closest("[data-focus-id]");
    if (card) {
      focusVehicle(card.dataset.focusId);
    }
  });

  // Startpoint DACH city search
  const cInput = document.getElementById("city-search");
  const cList = document.getElementById("city-results");

  function renderCityResults() {
    if (!cInput || !cList) return;
    const matches = searchCities(DACH_CITIES, cInput.value, 10);
    cList.innerHTML = matches
      .map(
        (city) => `
        <button type="button" class="ac-item" role="option" data-clat="${city.lat}" data-clng="${city.lng}" data-cname="${esc(city.name)}">
          <div class="ac-title">${esc(city.name)}</div>
          <span class="ac-sub">Als Startpunkt</span>
        </button>`
      )
      .join("");
    setDropdownOpen(cInput, cList, matches.length > 0);
  }

  cInput?.addEventListener("focus", () => {
    cInput.select();
    renderCityResults();
  });
  cInput?.addEventListener("input", renderCityResults);
  cInput?.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setDropdownOpen(cInput, cList, false);
    } else if (e.key === "ArrowDown") {
      if (!cList?.classList.contains("open")) renderCityResults();
      const first = cList?.querySelector('[role="option"]');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    } else if (e.key === "Enter") {
      const first = cList?.querySelector("[data-cname]");
      if (first) {
        e.preventDefault();
        setStartPoint(
          {
            name: first.dataset.cname,
            lat: Number(first.dataset.clat),
            lng: Number(first.dataset.clng),
          },
          true
        );
        setDropdownOpen(cInput, cList, false);
      }
    }
  });

  cList?.addEventListener("keydown", (e) => handleAutocompleteListKeydown(e, cInput, cList));

  cList?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cname]");
    if (!btn) return;
    setStartPoint(
      {
        name: btn.dataset.cname,
        lat: Number(btn.dataset.clat),
        lng: Number(btn.dataset.clng),
      },
      true
    );
    setDropdownOpen(cInput, cList, false);
    cInput?.focus();
  });

  // Dismiss dropdowns on outside click
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) setDropdownOpen(qInput, qList, false);
    if (!e.target.closest(".start-control")) setDropdownOpen(cInput, cList, false);
  });

  // GPS geolocation button
  document.getElementById("btn-locate")?.addEventListener("click", () => {
    if (!navigator.geolocation) {
      showToast("GPS-Ermittlung im Browser nicht verfügbar.");
      return;
    }
    showToast("Startpunkt wird per GPS ermittelt …");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lng } = pos.coords;
        const nearest = findNearestCity(lat, lng, DACH_CITIES);
        setStartPoint({ name: nearest.label, lat, lng }, true);
      },
      () => showToast("GPS nicht freigegeben – nutze Ortssuche oder Kartenklick.")
    );
  });

  // Weather scenarios
  document.getElementById("weather-scenarios")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-scenario]");
    if (btn) applyWeatherScenario(btn.dataset.scenario);
  });

  // Rain / headwind toggle
  document.getElementById("rain-toggle")?.addEventListener("change", (e) => {
    state.rain = e.target.checked;
    renderAll(false);
  });

  // Driving profile bar
  document.getElementById("profile-bar")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-profile]");
    if (!btn) return;
    state.profile = Number(btn.dataset.profile);
    renderAll(false);
  });

  // Fine-tune sliders & reserve
  document.getElementById("soc-slider")?.addEventListener("input", (e) => {
    state.soc = Number(e.target.value);
    renderAll(false);
  });

  document.querySelectorAll("[data-soc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.soc = Number(btn.dataset.soc);
      const socSlider = document.getElementById("soc-slider");
      if (socSlider) socSlider.value = String(state.soc);
      renderAll(false);
    });
  });

  document.getElementById("temp-slider")?.addEventListener("input", (e) => {
    state.temp = Number(e.target.value);
    state.weatherScenario = "custom";
    renderAll(false);
  });

  document.getElementById("reserve-toggle")?.addEventListener("change", (e) => {
    state.reserve = e.target.checked;
    renderAll(false);
  });

  document.getElementById("custom-bat")?.addEventListener("input", (e) => {
    customVehicle = createCustomVehicle({
      batteryNetKwh: Number(e.target.value),
      wltpConsumptionKwh100km: customVehicle.wltpConsumptionKwh100km,
    });
    renderAll(false);
  });

  document.getElementById("custom-cons")?.addEventListener("input", (e) => {
    customVehicle = createCustomVehicle({
      batteryNetKwh: customVehicle.batteryNetKwh,
      wltpConsumptionKwh100km: Number(e.target.value),
    });
    renderAll(false);
  });

  // Ring toggle
  document.getElementById("ring-toggle")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-ring]");
    if (!btn) return;
    state.ringMode = btn.dataset.ring;
    document.querySelectorAll("#ring-toggle .ring-btn").forEach((b) => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    renderMap(false);
  });
}

async function loadCatalog() {
  try {
    const res = await fetch("data/ev-models.json");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = await res.json();
    vehicles = parseVehicles(payload);
  } catch {
    vehicles = [];
    showToast("Fahrzeugkatalog konnte nicht geladen werden – Eigenes Fahrzeug ist aktiv.");
  }

  const headerCount = document.getElementById("header-count");
  if (headerCount) headerCount.textContent = vehicles.length > 0 ? String(vehicles.length) : "0";

  const defaultVehicle = pickDefaultVehicle(vehicles) || customVehicle;
  state.selectedIds = [defaultVehicle.id];
  state.focusedId = defaultVehicle.id;
}

async function boot() {
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  mapApi = createRangeMap("map", {
    start: state.start,
    onMapClick: ({ lat, lng }) => {
      const nearest = findNearestCity(lat, lng, DACH_CITIES);
      setStartPoint({ name: nearest.label, lat, lng }, false);
    },
  });

  wireEvents();
  initInsights({ onRender, getAppContext });
  initCompare({ getAppContext, onRender });
  initCatalog({ getAppContext, onRender, onViewChange });
  await loadCatalog();
  renderAll(true);
  fetchLiveWeather(state.start.lat, state.start.lng, state.start.name);
}

boot();
