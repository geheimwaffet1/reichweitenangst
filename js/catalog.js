import { WEATHER_SCENARIOS, getProfileLabel } from "./domain.js";
import { esc, fmt0, fmt1 } from "./format.js";
import {
  CATALOG_SORT_OPTIONS,
  DEFAULT_CATALOG_FILTERS,
  getBrandCounts,
  getBodyStyleCounts,
  filterAndSortCatalog,
  paginateItems,
} from "./catalog-domain.js";

const PER_PAGE = 18;

function formatConditionsSummary(state) {
  const profLabel = getProfileLabel(state.profile);
  let weatherLabel;
  if (state.weatherScenario === "custom") {
    weatherLabel = `${state.temp} °C`;
  } else if (state.weatherScenario === "live") {
    weatherLabel = `Aktuell ${state.temp} °C`;
  } else {
    weatherLabel = WEATHER_SCENARIOS[state.weatherScenario]?.label || `${state.temp} °C`;
  }

  const rainPart = state.rain ? ", Regen/Gegenwind" : "";
  const reservePart = state.reserve ? " (inkl. 10 % Reserve)" : " (ohne Reserve)";
  return `${profLabel}, ${weatherLabel}${rainPart}, ${state.soc} % Ladestand${reservePart}`;
}

function hasActiveFilters(filters) {
  return (
    String(filters.search || "").trim() !== "" ||
    filters.brand !== "" ||
    filters.bodyStyles.size > 0 ||
    filters.drivetrain !== "" ||
    filters.sort !== DEFAULT_CATALOG_FILTERS.sort
  );
}

function buildShellMarkup() {
  const sortOptions = CATALOG_SORT_OPTIONS.map(
    (opt) => `<option value="${esc(opt.id)}">${esc(opt.label)}</option>`
  ).join("");

  return `
    <div class="catalog-shell">
      <div class="catalog-head">
        <div>
          <h1>Fahrzeugkatalog</h1>
          <p>Alle Reichweiten werden live für deine aktuellen Bedingungen berechnet (<span id="cat-cond-inline"></span>).</p>
        </div>
        <button type="button" class="primary-btn" id="cat-to-map">Zur Karte (<span class="tabular" id="cat-sel-count">0</span> aktiv)</button>
      </div>

      <div class="filter-bar" role="region" aria-label="Katalogfilter">
        <input
          type="search"
          class="input-clean"
          id="f-search"
          placeholder="Marke oder Modell suchen"
          aria-label="Marke oder Modell suchen"
          autocomplete="off"
        >
        <select class="select-clean" id="f-brand" aria-label="Marke">
          <option value="">Alle Marken</option>
        </select>
        <select class="select-clean" id="f-body" aria-label="Karosserieform">
          <option value="">Alle Karosserien</option>
        </select>
        <div class="seg-control" id="f-drive-bar" role="group" aria-label="Antrieb">
          <button type="button" class="seg-btn active" data-drive="" aria-pressed="true">Alle</button>
          <button type="button" class="seg-btn" data-drive="FWD" aria-pressed="false">FWD</button>
          <button type="button" class="seg-btn" data-drive="RWD" aria-pressed="false">RWD</button>
          <button type="button" class="seg-btn" data-drive="AWD" aria-pressed="false">AWD</button>
        </div>
        <select class="select-clean" id="f-sort" aria-label="Sortierung">
          ${sortOptions}
        </select>
      </div>

      <div class="catalog-meta-row">
        <div class="catalog-count tabular" id="catalog-count" aria-live="polite">0 Fahrzeugvarianten</div>
        <button type="button" class="text-btn" id="btn-reset-filters" hidden>Zurücksetzen</button>
      </div>

      <div class="catalog-table-wrap" id="catalog-table-wrap">
        <table class="catalog-table">
          <thead>
            <tr>
              <th scope="col">Modell</th>
              <th scope="col">Reale Reichweite</th>
              <th scope="col">Akku &amp; Verbrauch</th>
              <th scope="col">DC-Laden</th>
              <th scope="col" class="catalog-action-col">Vergleich</th>
            </tr>
          </thead>
          <tbody id="catalog-tbody"></tbody>
        </table>
      </div>

      <div class="catalog-empty" id="catalog-empty" hidden>
        <p>Keine Fahrzeugvariante passt zu den aktuellen Filtern.</p>
        <button type="button" class="subtle-btn" id="empty-reset">Filter zurücksetzen</button>
      </div>

      <nav class="pagination" id="catalog-pagination" aria-label="Seitennavigation"></nav>
    </div>
  `;
}

/**
 * Extension hook for rendering the "+ Vergleichen" / "Im Vergleich" toggle
 * in each catalog row's action cell.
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
    condInline: root.querySelector("#cat-cond-inline"),
    selCount: root.querySelector("#cat-sel-count"),
    toMapBtn: root.querySelector("#cat-to-map"),
    resetBtn: root.querySelector("#btn-reset-filters"),
    emptyResetBtn: root.querySelector("#empty-reset"),
    search: root.querySelector("#f-search"),
    brand: root.querySelector("#f-brand"),
    body: root.querySelector("#f-body"),
    driveBar: root.querySelector("#f-drive-bar"),
    sort: root.querySelector("#f-sort"),
    count: root.querySelector("#catalog-count"),
    tableWrap: root.querySelector("#catalog-table-wrap"),
    tbody: root.querySelector("#catalog-tbody"),
    empty: root.querySelector("#catalog-empty"),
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

    const currentBody = filters.bodyStyles.size === 1 ? [...filters.bodyStyles][0] : "";
    const bodyCounts = getBodyStyleCounts(vehicles);
    els.body.innerHTML =
      '<option value="">Alle Karosserien</option>' +
      bodyCounts
        .map(({ name, count }) => `<option value="${esc(name)}">${esc(name)} (${count})</option>`)
        .join("");
    els.body.value = currentBody;
  }

  function renderHeaderMeta(ctx) {
    if (els.condInline) {
      els.condInline.textContent = formatConditionsSummary(ctx.state);
    }
    if (els.selCount) {
      const count = Array.isArray(ctx.state.selectedIds) ? ctx.state.selectedIds.length : 0;
      els.selCount.textContent = String(count);
    }
  }

  function renderRow(entry, ctx) {
    const { vehicle: v, metrics, chargeMin } = entry;
    const inCompare = Array.isArray(ctx.state.selectedIds) && ctx.state.selectedIds.includes(v.id);
    const metaParts = [v.bodyStyle, v.drivetrain, v.years].filter(Boolean).map(esc).join(" · ");
    const dcHtml = v.dcMaxKw
      ? `<div>${fmt0.format(v.dcMaxKw)} kW</div><div class="model-meta">${chargeMin ? `ca. ${chargeMin} Min. (10–80 %)` : "–"}</div>`
      : "<div>–</div>";
    const actionHtml = cardActionRenderer ? cardActionRenderer(v, ctx) : "";

    return `
      <tr data-vehicle-id="${esc(v.id)}"${inCompare ? ' class="in-compare"' : ""}>
        <td>
          <div class="model-title">${esc(v.make)} ${esc(v.model)}</div>
          ${metaParts ? `<div class="model-meta">${metaParts}</div>` : ""}
        </td>
        <td class="tabular">
          <div class="model-title">${fmt0.format(metrics.range)} km</div>
          <div class="model-meta">${fmt0.format(metrics.returnRange)} km Hin &amp; Zurück</div>
        </td>
        <td class="tabular">
          <div>${fmt1.format(v.batteryNetKwh)} kWh netto</div>
          <div class="model-meta">${fmt1.format(metrics.realConsumption)} kWh/100 km real</div>
        </td>
        <td class="tabular">
          ${dcHtml}
        </td>
        <td class="catalog-action-cell">
          ${actionHtml}
        </td>
      </tr>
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
    renderHeaderMeta(ctx);

    const conditions = ctx.getConditions();
    const filtered = filterAndSortCatalog(ctx.vehicles, conditions, filters);
    const paged = paginateItems(filtered, filters.page, PER_PAGE);
    filters.page = paged.page;

    els.count.textContent =
      paged.totalItems === ctx.vehicles.length
        ? `${fmt0.format(paged.totalItems)} Fahrzeugvarianten`
        : `${fmt0.format(paged.totalItems)} von ${fmt0.format(ctx.vehicles.length)} Fahrzeugvarianten`;

    els.resetBtn.hidden = !hasActiveFilters(filters);

    if (paged.items.length === 0) {
      els.tableWrap.hidden = true;
      els.empty.hidden = false;
      els.tbody.innerHTML = "";
    } else {
      els.tableWrap.hidden = false;
      els.empty.hidden = true;
      els.tbody.innerHTML = paged.items.map((entry) => renderRow(entry, ctx)).join("");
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
    els.body.value = "";
    els.sort.value = DEFAULT_CATALOG_FILTERS.sort;

    els.driveBar.querySelectorAll(".seg-btn").forEach((btn) => {
      const active = btn.dataset.drive === "";
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    render();
  }

  // Event wiring
  els.toMapBtn.addEventListener("click", () => {
    getAppContext().switchView("map", true);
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

  els.body.addEventListener("change", (e) => {
    filters.bodyStyles.clear();
    if (e.target.value) {
      filters.bodyStyles.add(e.target.value);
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

  els.sort.addEventListener("change", (e) => {
    filters.sort = e.target.value;
    filters.page = 1;
    render();
  });

  els.resetBtn.addEventListener("click", resetFilters);
  els.emptyResetBtn.addEventListener("click", resetFilters);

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
      renderHeaderMeta(ctx);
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
