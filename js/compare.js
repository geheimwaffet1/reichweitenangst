import { PROFILE_FACTORS, SLOT_COLORS } from "./domain.js";
import {
  MAX_COMPARE_VEHICLES,
  computeRangeDelta,
  buildComparisonRows,
} from "./compare-domain.js";
import { registerCatalogCardAction } from "./catalog.js";

const fmt0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

const PROFILE_LABELS = {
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

function buildDockMarkup() {
  return `
    <div class="dock-slots" id="dock-slots"></div>
    <div class="dock-actions">
      <button type="button" class="dock-btn" id="dock-to-map">Auf Karte</button>
      <button type="button" class="dock-btn primary" id="dock-open-compare">Kennzahlen vergleichen</button>
    </div>
  `;
}

function buildModalMarkup() {
  return `
    <div class="modal" role="document">
      <div class="modal-head">
        <div>
          <h2 id="cmp-modal-title">Kennzahlen-Vergleich</h2>
          <p class="fine-note cmp-modal-sub" id="cmp-modal-sub"></p>
        </div>
        <button type="button" class="icon-btn" id="close-compare-modal" aria-label="Vergleich schließen">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
      <div class="modal-body" id="cmp-modal-body"></div>
    </div>
  `;
}

export function initCompare({ getAppContext, onRender }) {
  const dockEl = document.getElementById("compare-dock");
  const modalEl = document.getElementById("compare-modal");
  const deltaEl = document.getElementById("compare-delta-slot");

  let lastFocusedBeforeModal = null;

  // Register "+ Vergleichen" / "✓ Im Vergleich" action on catalog cards
  registerCatalogCardAction((vehicle, ctx) => {
    const inCompare =
      Array.isArray(ctx.state.selectedIds) && ctx.state.selectedIds.includes(vehicle.id);
    return `
      <button
        type="button"
        class="btn-outline${inCompare ? " active" : ""}"
        data-toggle-compare="${esc(vehicle.id)}"
        aria-pressed="${inCompare ? "true" : "false"}"
      >${inCompare ? "✓ Im Vergleich" : "+ Vergleichen"}</button>
    `;
  });

  if (dockEl) {
    dockEl.innerHTML = buildDockMarkup();
    document.body.classList.add("has-compare-dock");
  }

  if (modalEl) {
    modalEl.innerHTML = buildModalMarkup();
  }

  const dockSlotsEl = document.getElementById("dock-slots");
  const dockToMapBtn = document.getElementById("dock-to-map");
  const dockOpenCompareBtn = document.getElementById("dock-open-compare");
  const closeModalBtn = document.getElementById("close-compare-modal");
  const modalSubEl = document.getElementById("cmp-modal-sub");
  const modalBodyEl = document.getElementById("cmp-modal-body");

  function renderDeltaBanner(ctx) {
    if (!deltaEl) return;
    const entries = ctx.getActiveEntries();
    const delta = computeRangeDelta(entries);

    if (!delta) {
      deltaEl.innerHTML = "";
      return;
    }

    const leaderName = `${delta.leader.vehicle.make} ${delta.leader.vehicle.model}`;
    const summaryHtml =
      delta.diffKm > 0
        ? `<span><strong>${esc(leaderName)}</strong> liegt <strong class="tabular">+${fmt0.format(delta.diffKm)} km</strong> vorn</span>`
        : `<span>Aktive Fahrzeuge liegen bei der <strong>Realen Reichweite</strong> gleichauf</span>`;

    deltaEl.innerHTML = `
      <div class="delta-banner">
        ${summaryHtml}
        <button type="button" class="text-btn" data-open-compare="1">Details →</button>
      </div>
    `;
  }

  function renderDock(ctx) {
    if (!dockSlotsEl) return;
    const active = ctx.getActiveEntries();
    const canRemove = active.length > 1;

    const slotsHtml = Array.from({ length: MAX_COMPARE_VEHICLES }, (_, slotIdx) => {
      const entry = active[slotIdx];
      if (!entry) {
        return `<button type="button" class="dock-slot empty" data-add-slot="${slotIdx + 1}">+ Fahrzeug ${slotIdx + 1} vergleichen</button>`;
      }

      const { vehicle: v, color, metrics } = entry;
      const isFocused = v.id === ctx.state.focusedId;
      const slotColor = color || SLOT_COLORS[slotIdx % SLOT_COLORS.length];
      const dcPart = v.dcMaxKw ? ` · ${fmt0.format(v.dcMaxKw)} kW` : "";

      return `
        <div class="dock-slot${isFocused ? " focused" : ""}" data-dock-focus="${esc(v.id)}">
          <button type="button" class="dock-info-btn" data-dock-focus="${esc(v.id)}" aria-pressed="${isFocused}">
            <i class="legend-dot" style="background:${slotColor}" aria-hidden="true"></i>
            <span class="dock-text">
              <span class="dock-name">${esc(v.make)} ${esc(v.model)}</span>
              <span class="dock-km tabular">${fmt0.format(metrics.range)} km real${esc(dcPart)}</span>
            </span>
          </button>
          ${
            canRemove
              ? `<button type="button" class="dock-remove" data-remove-id="${esc(v.id)}" aria-label="${esc(v.make)} ${esc(v.model)} aus Vergleich entfernen" title="Aus Vergleich entfernen">×</button>`
              : ""
          }
        </div>
      `;
    }).join("");

    dockSlotsEl.innerHTML = slotsHtml;
  }

  function renderModalContent(ctx) {
    if (!modalEl || !modalBodyEl) return;
    const entries = ctx.getActiveEntries();
    if (entries.length === 0) return;

    const conditions = ctx.getConditions();
    const profileLabel = PROFILE_LABELS[String(conditions.profile)] || "Autobahn";
    const rainPart = conditions.rain ? " · Regen/Gegenwind" : "";
    const reservePart = conditions.reserve ? " · 10 % Reserve" : " · ohne Reserve";

    if (modalSubEl) {
      modalSubEl.textContent = `Bedingungen: ${profileLabel} · ${conditions.temp} °C${rainPart} · ${conditions.soc} % Ladestand${reservePart}`;
    }

    const rows = buildComparisonRows(
      entries.map((entry) => entry.vehicle),
      conditions
    );

    const headerCells = entries
      .map(
        ({ vehicle: v, color }) => `
        <th scope="col">
          <div class="cmp-car-head">
            <i class="legend-dot" style="background:${color}" aria-hidden="true"></i>
            <span>${esc(v.make)} ${esc(v.model)}</span>
          </div>
          ${v.years ? `<div class="cmp-car-years">${esc(v.years)}</div>` : ""}
        </th>`
      )
      .join("");

    const bodyRows = rows
      .map((row) => {
        const tds = row.cells
          .map((cell) => {
            const inner = cell.isBest
              ? `<span class="cmp-best">${esc(cell.formatted)}</span>`
              : esc(cell.formatted);
            return `<td class="tabular">${inner}</td>`;
          })
          .join("");
        return `<tr><th scope="row">${esc(row.label)}</th>${tds}</tr>`;
      })
      .join("");

    modalBodyEl.innerHTML = `
      <div class="cmp-table-wrap" tabindex="0" role="region" aria-label="Kennzahlen-Vergleichstabelle">
        <table class="cmp-table">
          <thead>
            <tr>
              <th scope="col">Kennzahl</th>
              ${headerCells}
            </tr>
          </thead>
          <tbody>
            ${bodyRows}
          </tbody>
        </table>
      </div>
    `;
  }

  function getModalFocusableElements() {
    if (!modalEl) return [];
    return [...modalEl.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  }

  function openCompareModal() {
    if (!modalEl) return;
    const ctx = getAppContext();
    renderModalContent(ctx);
    lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    modalEl.classList.add("open");
    modalEl.setAttribute("aria-hidden", "false");
    document.body.classList.add("modal-open");
    closeModalBtn?.focus();
  }

  function closeCompareModal() {
    if (!modalEl || !modalEl.classList.contains("open")) return;
    modalEl.classList.remove("open");
    modalEl.setAttribute("aria-hidden", "true");
    document.body.classList.remove("modal-open");
    if (lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal)) {
      lastFocusedBeforeModal.focus();
    }
    lastFocusedBeforeModal = null;
  }

  // Catalog card "+ Vergleichen" / "✓ Im Vergleich" click delegation
  document.getElementById("view-catalog")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-toggle-compare]");
    if (!btn) return;
    const ctx = getAppContext();
    const id = btn.dataset.toggleCompare;
    if (ctx.state.selectedIds.includes(id)) {
      ctx.removeFromCompare(id);
    } else {
      ctx.addToCompare(id, { replaceFirstIfFull: false, fitMap: false });
    }
  });

  // Sidebar delta banner "Details →"
  deltaEl?.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-compare]")) {
      openCompareModal();
    }
  });

  // Dock interactions
  dockSlotsEl?.addEventListener("click", (e) => {
    const rem = e.target.closest("[data-remove-id]");
    if (rem) {
      e.stopPropagation();
      getAppContext().removeFromCompare(rem.dataset.removeId);
      return;
    }

    if (e.target.closest("[data-add-slot]")) {
      getAppContext().switchView("catalog");
      return;
    }

    const slot = e.target.closest("[data-dock-focus]");
    if (slot) {
      getAppContext().focusVehicle(slot.dataset.dockFocus);
    }
  });

  dockToMapBtn?.addEventListener("click", () => {
    getAppContext().switchView("map", true);
  });

  dockOpenCompareBtn?.addEventListener("click", openCompareModal);

  // Modal close handlers (button, backdrop click, Escape key) & Tab focus trap
  closeModalBtn?.addEventListener("click", closeCompareModal);
  modalEl?.addEventListener("click", (e) => {
    if (e.target === modalEl) closeCompareModal();
  });
  document.addEventListener("keydown", (e) => {
    if (!modalEl?.classList.contains("open")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeCompareModal();
      return;
    }
    if (e.key === "Tab") {
      const focusables = getModalFocusableElements();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !modalEl.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !modalEl.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Sync with master render cycle
  onRender((ctx) => {
    renderDeltaBanner(ctx);
    renderDock(ctx);
    if (modalEl?.classList.contains("open")) {
      renderModalContent(ctx);
    }
  });

  return {
    openCompareModal,
    closeCompareModal,
  };
}
