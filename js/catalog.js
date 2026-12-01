import { PROFILE_FACTORS, WEATHER_PRESETS } from "./domain.js";
import {
  CATALOG_PRESETS,
  CATALOG_SORT_OPTIONS,
  DEFAULT_CATALOG_FILTERS,
  getBrandCounts,
  getBodyStyleCounts,
  filterAndSortCatalog,
  paginateItems,
} from "./catalog-domain.js";

const fmt0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const fmt1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const PER_PAGE = 18;

const PROFILE_BANNER_LABELS = {
  [String(PROFILE_FACTORS.city.value)]: "Stadt",
  [String(PROFILE_FACTORS.country.value)]: "Landstraße",
  [String(PROFILE_FACTORS.highway120.value)]: "Autobahn 120 km/h",
  [String(PROFILE_FACTORS.highway150.value)]: "Autobahn 150 km/h",
};

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function formatConditionsSummary(state) {
  const profLabel = PROFILE_BANNER_LABELS[String(state.profile)] || "Autobahn";
  let weatherLabel;
  if (state.weatherPreset === "custom") {
    weatherLabel = `${state.temp} °C`;
  } else if (state.weatherPreset === "live") {
    weatherLabel = `Aktuell (${state.temp} °C)`;
  } else {
    weatherLabel = WEATHER_PRESETS[state.weatherPreset]?.label || `${state.temp} °C`;
  }

  const rainPart = state.rain ? " · Regen/Gegenwind" : "";
  const reservePart = state.reserve ? " (inkl. 10 % Reserve)" : " (ohne Reserve)";
  return `${profLabel} · ${weatherLabel}${rainPart} · ${state.soc} % Ladestand${reservePart}`;
}

function buildShellMarkup() {
  const presetButtons = CATALOG_PRESETS.map(
    (p) =>
      `<button type="button" class="chip${p.id === "all" ? " active" : ""}" data-cpreset="${esc(p.id)}" aria-pressed="${p.id === "all" ? "true" : "false"}">${esc(p.label)}</button>`
  ).join("");

  const sortOptions = CATALOG_SORT_OPTIONS.map(
    (opt) => `<option value="${esc(opt.id)}">${esc(opt.label)}</option>`
  ).join("");

  return `
    <div class="catalog-shell">
      <div class="catalog-hero">
        <div>
          <h1>Fahrzeugkatalog Deutschland</h1>
          <p>Alle erfassten reinen E-Auto-Fahrzeugvarianten auf dem deutschen Markt – direkt filterbar nach realer Reichweite, Ladeleistung &amp; Karosserie.</p>
        </div>
      </div>

      <div class="cond-banner">
        <div>
          <strong>Live-Bedingungen für alle Reichweitenwerte:</strong>
          <span id="cat-cond-summary">Autobahn 120 km/h · Aktuell · 100 % Ladestand (inkl. 10 % Reserve)</span>
        </div>
        <div class="chip-grid" id="cat-quick-weather" role="group" aria-label="Wetterszenario schnell wählen">
          <button type="button" class="chip" data-preset="mild" aria-pressed="false">Mild 18 °C</button>
          <button type="button" class="chip" data-preset="winter" aria-pressed="false">Winter 0 °C</button>
          <button type="button" class="chip" data-preset="frost" aria-pressed="false">Frost -10 °C</button>
        </div>
      </div>

      <div class="preset-strip" id="catalog-presets" role="group" aria-label="Schnellfilter">
        ${presetButtons}
      </div>

      <div class="catalog-layout">
        <aside class="filter-panel" aria-label="Katalogfilter">
          <div class="section-head filter-panel-head">
            <span class="section-label">Filter</span>
            <button type="button" class="text-btn" id="btn-reset-filters">Zurücksetzen</button>
          </div>

          <div class="filter-group">
            <label class="fg-title" for="f-search">Suche</label>
            <input type="search" class="search-input filter-search-input" id="f-search" placeholder="Marke oder Modell …" autocomplete="off">
          </div>

          <div class="filter-group">
            <label class="fg-title" for="f-brand">Marke</label>
            <select class="select-input" id="f-brand">
              <option value="">Alle Marken</option>
            </select>
          </div>

          <div class="filter-group">
            <span class="fg-title">Karosserieform</span>
            <div class="chip-grid" id="f-body-chips" role="group" aria-label="Karosserieform"></div>
          </div>

          <div class="filter-group">
            <span class="fg-title">Antrieb</span>
            <div class="seg-bar" id="f-drive-bar" role="group" aria-label="Antrieb">
              <button type="button" class="seg-btn active" data-drive="" aria-pressed="true">Alle</button>
              <button type="button" class="seg-btn" data-drive="FWD" aria-pressed="false">FWD</button>
              <button type="button" class="seg-btn" data-drive="RWD" aria-pressed="false">RWD</button>
              <button type="button" class="seg-btn" data-drive="AWD" aria-pressed="false">AWD</button>
            </div>
          </div>

          <div class="filter-group slider-field">
            <label for="f-min-range">
              <span>Min. Reale Reichweite</span>
              <output id="f-min-range-out" class="tabular">0 km</output>
            </label>
            <input type="range" id="f-min-range" min="0" max="550" step="25" value="0">
          </div>

          <div class="filter-group slider-field">
            <label for="f-min-dc">
              <span>Min. DC-Schnellladen</span>
              <output id="f-min-dc-out" class="tabular">0 kW</output>
            </label>
            <input type="range" id="f-min-dc" min="0" max="300" step="25" value="0">
          </div>

          <div class="filter-group slider-field">
            <label for="f-min-bat">
              <span>Min. Akku netto</span>
              <output id="f-min-bat-out" class="tabular">0 kWh</output>
            </label>
            <input type="range" id="f-min-bat" min="0" max="110" step="5" value="0">
          </div>
        </aside>

        <div>
          <div class="catalog-toolbar">
            <div class="result-count tabular" id="catalog-count" aria-live="polite">0 Fahrzeugvarianten</div>
            <div class="sort-wrap">
              <label for="f-sort">Sortieren:</label>
              <select class="select-input" id="f-sort">
                ${sortOptions}
              </select>
            </div>
          </div>

          <div class="catalog-list" id="catalog-list"></div>
          <nav class="pagination" id="catalog-pagination" aria-label="Seitennavigation"></nav>
        </div>
      </div>
    </div>
  `;
}

/**
 * Optional extension hook for Ticket #8 (e.g. rendering a "+ Vergleichen" button
 * into each catalog card's action column without duplicating catalog markup).
 */
let cardActionRenderer = null;

export function registerCatalogCardAction(renderer) {
  cardActionRenderer = typeof renderer === "function" ? renderer : null;
}

export function initCatalog({ getAppContext, onRender, onViewChange }) {
  const root = document.getElementById("view-catalog");
  if (!root) return null;

  root.innerHTML = buildShellMarkup();

  const filters = {
    ...DEFAULT_CATALOG_FILTERS,
    bodyStyles: new Set(),
  };

  let facetsVehicleCount = -1;

  const els = {
    condSummary: root.querySelector("#cat-cond-summary"),
    quickWeather: root.querySelector("#cat-quick-weather"),
    presets: root.querySelector("#catalog-presets"),
    resetBtn: root.querySelector("#btn-reset-filters"),
    search: root.querySelector("#f-search"),
    brand: root.querySelector("#f-brand"),
    bodyChips: root.querySelector("#f-body-chips"),
    driveBar: root.querySelector("#f-drive-bar"),
    minRange: root.querySelector("#f-min-range"),
    minRangeOut: root.querySelector("#f-min-range-out"),
    minDc: root.querySelector("#f-min-dc"),
    minDcOut: root.querySelector("#f-min-dc-out"),
    minBat: root.querySelector("#f-min-bat"),
    minBatOut: root.querySelector("#f-min-bat-out"),
    count: root.querySelector("#catalog-count"),
    sort: root.querySelector("#f-sort"),
    list: root.querySelector("#catalog-list"),
    pagination: root.querySelector("#catalog-pagination"),
  };

  function populateFacets(vehicles) {
    if (vehicles.length === facetsVehicleCount) return;
    facetsVehicleCount = vehicles.length;

    const currentBrand = filters.brand;
    const brandCounts = getBrandCounts(vehicles);
    els.brand.innerHTML =
      '<option value="">Alle Marken</option>' +
      brandCounts
        .map(({ name, count }) => `<option value="${esc(name)}">${esc(name)} (${count})</option>`)
        .join("");
    els.brand.value = currentBrand;

    const bodyCounts = getBodyStyleCounts(vehicles);
    els.bodyChips.innerHTML = bodyCounts
      .map(({ name, count }) => {
        const active = filters.bodyStyles.has(name);
        return `<button type="button" class="chip${active ? " active" : ""}" data-body="${esc(name)}" aria-pressed="${active ? "true" : "false"}">${esc(name)} (${count})</button>`;
      })
      .join("");
  }

  function renderBanner(ctx) {
    if (els.condSummary) {
      els.condSummary.textContent = formatConditionsSummary(ctx.state);
    }
    els.quickWeather?.querySelectorAll("[data-preset]").forEach((btn) => {
      const active = btn.dataset.preset === ctx.state.weatherPreset;
      btn.classList.toggle("weather-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function renderCard(entry, ctx) {
    const { vehicle: v, metrics, winterMetrics, chargeMin } = entry;
    const inCompare = Array.isArray(ctx.state.selectedIds) && ctx.state.selectedIds.includes(v.id);
    const ps = v.powerKw ? `${Math.round(v.powerKw * 1.3596)} PS` : "";
    const extraActionHtml = cardActionRenderer ? cardActionRenderer(v, ctx) : "";

    return `
      <article class="cat-card${inCompare ? " in-compare" : ""}" data-vehicle-id="${esc(v.id)}">
        <div>
          <div class="cat-make">${esc(v.make)}${v.years ? ` · ${esc(v.years)}` : ""}</div>
          <div class="cat-title">${esc(v.model)}</div>
          <div class="cat-tags">
            <span class="tag">${esc(v.bodyStyle)}</span>
            ${v.drivetrain ? `<span class="tag">${esc(v.drivetrain)}</span>` : ""}
            ${ps ? `<span class="tag tabular">${ps}</span>` : ""}
            ${v.is800v ? '<span class="tag accent">800V</span>' : ""}
            ${v.heatPump === true ? '<span class="tag accent">Wärmepumpe</span>' : ""}
          </div>
        </div>

        <div class="cat-metrics tabular">
          <div class="cm-box">
            <div class="cm-label">Reale Reichweite</div>
            <div class="cm-val hi">${fmt0.format(metrics.range)} km</div>
            <div class="cm-sub">Winter 0 °C: ${fmt0.format(winterMetrics.range)} km</div>
          </div>
          <div class="cm-box">
            <div class="cm-label">Verbrauch / WLTP</div>
            <div class="cm-val">${fmt1.format(metrics.realConsumption)} kWh</div>
            <div class="cm-sub">${fmt0.format(v.wltpRangeKm)} km WLTP</div>
          </div>
          <div class="cm-box">
            <div class="cm-label">Akku netto</div>
            <div class="cm-val">${fmt1.format(v.batteryNetKwh)} kWh</div>
            <div class="cm-sub">AC: ${v.acMaxKw ? `${fmt1.format(v.acMaxKw)} kW` : "k. A."}</div>
          </div>
          <div class="cm-box">
            <div class="cm-label">Schnellladen DC</div>
            <div class="cm-val">${v.dcMaxKw ? `${fmt0.format(v.dcMaxKw)} kW` : "k. A."}</div>
            <div class="cm-sub">${chargeMin ? `ca. ${chargeMin} Min. (10–80 %)` : "keine DC-Angabe"}</div>
          </div>
        </div>

        <div class="cat-actions" data-card-actions="${esc(v.id)}">
          <button type="button" class="btn-primary" data-map-id="${esc(v.id)}">Auf Karte zeigen</button>
          ${extraActionHtml}
        </div>
      </article>
    `;
  }

  function renderPagination(curPage, totalPages) {
    if (totalPages <= 1) {
      els.pagination.innerHTML = "";
      return;
    }

    const pages = [];
    for (let p = 1; p <= totalPages; p++) {
      if (p === 1 || p === totalPages || Math.abs(p - curPage) <= 2) {
        pages.push(p);
      } else if (pages[pages.length - 1] !== "...") {
        pages.push("...");
      }
    }

    let html = `<button type="button" class="page-btn" data-page="${curPage - 1}" ${curPage === 1 ? "disabled" : ""}>← Zurück</button>`;
    for (const p of pages) {
      if (p === "...") {
        html += '<span class="page-ellipsis" aria-hidden="true">…</span>';
      } else {
        html += `<button type="button" class="page-btn${p === curPage ? " active" : ""}" data-page="${p}" ${p === curPage ? 'aria-current="page"' : ""}>${p}</button>`;
      }
    }
    html += `<button type="button" class="page-btn" data-page="${curPage + 1}" ${curPage === totalPages ? "disabled" : ""}>Weiter →</button>`;
    els.pagination.innerHTML = html;
  }

  function render(ctx = getAppContext()) {
    populateFacets(ctx.vehicles);
    renderBanner(ctx);

    const conditions = ctx.getConditions();
    const filtered = filterAndSortCatalog(ctx.vehicles, conditions, filters);
    const paged = paginateItems(filtered, filters.page, PER_PAGE);
    filters.page = paged.page;

    els.count.textContent = `${fmt0.format(paged.totalItems)} von ${fmt0.format(ctx.vehicles.length)} Fahrzeugvarianten`;

    if (paged.items.length === 0) {
      els.list.innerHTML = `
        <div class="insight-card catalog-empty">
          <p>Keine Fahrzeugvariante passt zu den aktuellen Filtern.</p>
          <button type="button" class="btn-outline" id="empty-reset">Filter zurücksetzen</button>
        </div>
      `;
    } else {
      els.list.innerHTML = paged.items.map((entry) => renderCard(entry, ctx)).join("");
    }

    renderPagination(paged.page, paged.totalPages);
  }

  function resetFilters() {
    filters.preset = DEFAULT_CATALOG_FILTERS.preset;
    filters.search = DEFAULT_CATALOG_FILTERS.search;
    filters.brand = DEFAULT_CATALOG_FILTERS.brand;
    filters.bodyStyles.clear();
    filters.drivetrain = DEFAULT_CATALOG_FILTERS.drivetrain;
    filters.minRange = DEFAULT_CATALOG_FILTERS.minRange;
    filters.minDc = DEFAULT_CATALOG_FILTERS.minDc;
    filters.minBat = DEFAULT_CATALOG_FILTERS.minBat;
    filters.sort = DEFAULT_CATALOG_FILTERS.sort;
    filters.page = 1;

    els.search.value = "";
    els.brand.value = "";
    els.minRange.value = "0";
    els.minRangeOut.textContent = "0 km";
    els.minDc.value = "0";
    els.minDcOut.textContent = "0 kW";
    els.minBat.value = "0";
    els.minBatOut.textContent = "0 kWh";
    els.sort.value = DEFAULT_CATALOG_FILTERS.sort;

    els.bodyChips.querySelectorAll(".chip").forEach((chip) => {
      chip.classList.remove("active");
      chip.setAttribute("aria-pressed", "false");
    });
    els.driveBar.querySelectorAll(".seg-btn").forEach((btn) => {
      const active = btn.dataset.drive === "";
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
    els.presets.querySelectorAll(".chip").forEach((chip) => {
      const active = chip.dataset.cpreset === "all";
      chip.classList.toggle("active", active);
      chip.setAttribute("aria-pressed", String(active));
    });

    render();
  }

  // Event wiring
  els.quickWeather.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-preset]");
    if (!btn) return;
    getAppContext().applyWeatherPreset(btn.dataset.preset);
  });

  els.presets.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cpreset]");
    if (!btn) return;
    filters.preset = btn.dataset.cpreset;
    filters.page = 1;
    els.presets.querySelectorAll(".chip").forEach((chip) => {
      const active = chip === btn;
      chip.classList.toggle("active", active);
      chip.setAttribute("aria-pressed", String(active));
    });
    render();
  });

  els.search.addEventListener("input", (e) => {
    filters.search = e.target.value;
    filters.page = 1;
    render();
  });

  els.brand.addEventListener("change", (e) => {
    filters.brand = e.target.value;
    filters.page = 1;
    render();
  });

  els.bodyChips.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-body]");
    if (!btn) return;
    const style = btn.dataset.body;
    if (filters.bodyStyles.has(style)) {
      filters.bodyStyles.delete(style);
      btn.classList.remove("active");
      btn.setAttribute("aria-pressed", "false");
    } else {
      filters.bodyStyles.add(style);
      btn.classList.add("active");
      btn.setAttribute("aria-pressed", "true");
    }
    filters.page = 1;
    render();
  });

  els.driveBar.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-drive]");
    if (!btn) return;
    filters.drivetrain = btn.dataset.drive;
    els.driveBar.querySelectorAll(".seg-btn").forEach((b) => {
      const active = b === btn;
      b.classList.toggle("active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    filters.page = 1;
    render();
  });

  els.minRange.addEventListener("input", (e) => {
    filters.minRange = Number(e.target.value);
    els.minRangeOut.textContent = `${filters.minRange} km`;
    filters.page = 1;
    render();
  });

  els.minDc.addEventListener("input", (e) => {
    filters.minDc = Number(e.target.value);
    els.minDcOut.textContent = `${filters.minDc} kW`;
    filters.page = 1;
    render();
  });

  els.minBat.addEventListener("input", (e) => {
    filters.minBat = Number(e.target.value);
    els.minBatOut.textContent = `${filters.minBat} kWh`;
    filters.page = 1;
    render();
  });

  els.sort.addEventListener("change", (e) => {
    filters.sort = e.target.value;
    filters.page = 1;
    render();
  });

  els.resetBtn.addEventListener("click", resetFilters);

  els.list.addEventListener("click", (e) => {
    const emptyReset = e.target.closest("#empty-reset");
    if (emptyReset) {
      resetFilters();
      return;
    }

    const mapBtn = e.target.closest("[data-map-id]");
    if (mapBtn) {
      const ctx = getAppContext();
      ctx.selectVehicle(mapBtn.dataset.mapId, { fitMap: true });
      ctx.switchView("map", true);
    }
  });

  els.pagination.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    filters.page = Number(btn.dataset.page);
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Sync with global app state
  onRender((ctx) => {
    if (ctx.state.view === "catalog") {
      render(ctx);
    } else {
      populateFacets(ctx.vehicles);
      renderBanner(ctx);
    }
  });

  onViewChange((view, ctx) => {
    if (view === "catalog") {
      render(ctx);
    }
  });

  return {
    render,
    resetFilters,
    filters,
  };
}
