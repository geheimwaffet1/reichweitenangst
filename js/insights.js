import { calculateMetrics } from "./domain.js";
import { esc, fmt0, fmt1 } from "./format.js";
import {
  calculateReachableCities,
  calculateCommuteCheck,
  calculateFastChargeContext,
} from "./insights-domain.js";

const COMMUTE_OPTIONS = [30, 45, 75];

function buildInsightsShell(commuteKm) {
  const commuteButtons = COMMUTE_OPTIONS.map((km) => {
    const active = km === commuteKm;
    return `<button type="button" class="seg-btn${active ? " active" : ""}" data-km="${km}" aria-pressed="${active}">${km} km/Tag</button>`;
  }).join("");

  return `
    <div class="panel-section insight-section">
      <div class="section-row">
        <h2 class="section-title" id="cities-title">Erreichbare Ziele</h2>
        <span class="section-note" id="cities-focus-car"></span>
      </div>
      <div class="city-list" id="reachable-cities"></div>
      <p class="section-note insight-footnote">Grüner Punkt: Hin und zurück ohne Ladestopp (Umwegfaktor 1,25). Klick zentriert die Stadt auf der Karte.</p>
    </div>

    <div class="panel-section insight-section">
      <div class="section-row">
        <h2 class="section-title">Alltags-Check</h2>
      </div>
      <div class="seg-control" id="commute-pills" role="group" aria-label="Tägliche Fahrstrecke">
        ${commuteButtons}
      </div>
      <p class="commute-headline" id="commute-text" aria-live="polite"></p>
      <div class="commute-bar" id="day-dots" aria-hidden="true"></div>
    </div>

    <div class="panel-section insight-section">
      <div class="section-row">
        <h2 class="section-title">Schnelllade-Kontext</h2>
      </div>
      <div class="metric-pair" id="charge-grid"></div>
      <p class="section-note insight-footnote">Orientierungswert für 10 auf 80 % am DC-Schnelllader plus eine typische Kaffeepause.</p>
    </div>
  `;
}

export function initInsights({ onRender, getAppContext }) {
  const stackEl = document.getElementById("insights-stack");

  let commuteKm = 45;

  if (stackEl) {
    stackEl.innerHTML = buildInsightsShell(commuteKm);
  }

  function ensureEmptyStateEl() {
    if (!stackEl) return null;
    let emptyEl = stackEl.querySelector("#insights-empty");
    if (!emptyEl) {
      emptyEl = document.createElement("div");
      emptyEl.id = "insights-empty";
      emptyEl.className = "empty-insights";
      emptyEl.hidden = true;
      emptyEl.innerHTML = `
        <p>Wähle zuerst eine Fahrzeugvariante, um Erreichbare Ziele, Alltags-Check und Schnelllade-Kontext zu berechnen.</p>
        <button type="button" class="btn-primary" data-focus-search="1">Fahrzeugvariante auswählen</button>
      `;
      stackEl.appendChild(emptyEl);
    }
    return emptyEl;
  }

  function render(ctx) {
    if (!ctx) return;
    const focused = ctx.getFocusedVehicle();
    if (!focused) {
      ctx.mapApi?.renderCityMarkers([]);
      if (stackEl) {
        stackEl.querySelectorAll(".insight-section").forEach((section) => {
          section.hidden = true;
        });
        const emptyEl = ensureEmptyStateEl();
        if (emptyEl) emptyEl.hidden = false;
      }
      return;
    }

    if (stackEl) {
      stackEl.querySelectorAll(".insight-section").forEach((section) => {
        section.hidden = false;
      });
      const emptyEl = stackEl.querySelector("#insights-empty");
      if (emptyEl) emptyEl.hidden = true;
    }

    const conditions = ctx.getConditions();
    const metrics = calculateMetrics(focused, conditions);

    // 1. Erreichbare Ziele (2-column clickable city list + live map markers)
    const reachable = calculateReachableCities({
      start: ctx.state.start,
      rangeKm: metrics.range,
      returnRangeKm: metrics.returnRange,
      cities: ctx.cities,
      maxHighlightChips: 10,
    });

    ctx.mapApi?.renderCityMarkers(reachable.mapMarkers);

    if (!stackEl) return;

    const titleEl = document.getElementById("cities-title");
    if (titleEl) {
      titleEl.textContent = `Erreichbare Ziele ab ${ctx.state.start.name}`;
    }

    const focusCarEl = document.getElementById("cities-focus-car");
    if (focusCarEl) {
      focusCarEl.textContent =
        ctx.state.selectedIds.length > 1 ? `${focused.make} ${focused.model}` : "";
    }

    const citiesEl = document.getElementById("reachable-cities");
    if (citiesEl) {
      if (reachable.highlighted.length === 0) {
        citiesEl.innerHTML = `<p class="section-note city-list-empty">Mit ${fmt0.format(metrics.range)} km Reichweite bist du im lokalen Umfeld unterwegs – ideal für Stadtfahrten oder den nächsten Schnelllader.</p>`;
      } else {
        citiesEl.innerHTML = reachable.highlighted
          .map(
            (city) => `
            <button type="button" class="city-row" data-city-lat="${city.lat}" data-city-lng="${city.lng}" data-city-name="${esc(city.name)}" aria-label="${esc(city.name)}, ca. ${fmt0.format(city.roadKm)} km${city.returnOk ? ", hin und zurück erreichbar" : ""} – auf der Karte zentrieren">
              <span class="city-name-wrap">
                <i class="city-status-dot${city.returnOk ? " return" : ""}" aria-hidden="true"></i>
                <span>${esc(city.name)}</span>
              </span>
              <span class="city-dist tabular">${fmt0.format(city.roadKm)} km</span>
            </button>`
          )
          .join("");
      }
    }

    // 2. Alltags-Check (connected segmented control + 7-day progress bar)
    const commute = calculateCommuteCheck(metrics.range, commuteKm);
    const commuteTextEl = document.getElementById("commute-text");
    if (commuteTextEl) {
      if (metrics.range <= 0) {
        commuteTextEl.textContent = "Reserve erreicht – jetzt erst einmal nachladen.";
      } else if (commute.fullDays >= 7) {
        commuteTextEl.innerHTML = `Eine Ladung reicht für <strong class="tabular">${fmt1.format(commute.days)} Tage</strong> (mehr als eine volle Woche).`;
      } else if (commute.days >= 1) {
        commuteTextEl.innerHTML = `Eine Ladung reicht für <strong class="tabular">${fmt1.format(commute.days)} Tage</strong> Alltag (${commuteKm} km/Tag) ohne Zwischenladen.`;
      } else {
        commuteTextEl.innerHTML = `Deckt ca. <strong class="tabular">${commute.percentOfDay} %</strong> deiner Tagesstrecke von ${commuteKm} km.`;
      }
    }

    const barEl = document.getElementById("day-dots");
    if (barEl) {
      const filledDays = Math.min(7, Math.max(0, commute.fullDays));
      barEl.innerHTML = Array.from({ length: 7 }, (_, i) => {
        if (i < filledDays) return '<span class="commute-day filled"></span>';
        if (i === filledDays && commute.hasPartialDay && filledDays < 7) {
          return '<span class="commute-day partial"></span>';
        }
        return '<span class="commute-day"></span>';
      }).join("");
    }

    // 3. Schnelllade-Kontext (2-metric pair with honest null fallback)
    const chargeGridEl = document.getElementById("charge-grid");
    if (chargeGridEl) {
      const fc = calculateFastChargeContext(focused, metrics);
      if (fc.hasDc) {
        const voltNote = fc.is800v ? " · 800 V" : "";
        chargeGridEl.innerHTML = `
          <div>
            <div class="metric-val tabular">~${fc.chargeMin} Min.</div>
            <div class="metric-lbl">10 auf 80 % (${fmt0.format(fc.dcMaxKw)} kW${voltNote})</div>
          </div>
          <div>
            <div class="metric-val tabular">${fmt0.format(fc.oneStopKm)} km</div>
            <div class="metric-lbl">Reichweite mit 1 Stopp</div>
          </div>
        `;
      } else {
        const acNote = fc.acMaxKw
          ? ` (AC: ${fmt1.format(fc.acMaxKw)} kW)`
          : "";
        chargeGridEl.innerHTML = `
          <div class="metric-fallback">
            <div class="metric-lbl">DC-Ladeleistung</div>
            <p class="metric-fallback-text">Für diese Fahrzeugvariante liegen keine DC-Daten vor${esc(acNote)}.</p>
          </div>
        `;
      }
    }
  }

  // Event delegation on mounted insight controls
  stackEl?.addEventListener("click", (e) => {
    if (e.target.closest("[data-focus-search]")) {
      const ctx = getAppContext();
      ctx.focusVehicleSearch?.();
      return;
    }

    const cityBtn = e.target.closest("[data-city-lat]");
    if (cityBtn) {
      const ctx = getAppContext();
      const lat = Number(cityBtn.dataset.cityLat);
      const lng = Number(cityBtn.dataset.cityLng);
      const name = cityBtn.dataset.cityName;
      ctx.mapApi?.panTo(lat, lng);
      ctx.showToast(`${name} auf der Karte zentriert.`);
      return;
    }

    const commuteBtn = e.target.closest("#commute-pills [data-km]");
    if (commuteBtn) {
      commuteKm = Number(commuteBtn.dataset.km);
      stackEl.querySelectorAll("#commute-pills [data-km]").forEach((btn) => {
        const active = Number(btn.dataset.km) === commuteKm;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });
      render(getAppContext());
    }
  });

  const unsubscribe = onRender((ctx) => render(ctx));
  return { render, unsubscribe };
}
