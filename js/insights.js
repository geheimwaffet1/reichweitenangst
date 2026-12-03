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
    return `<button type="button" class="mini-pill${active ? " active" : ""}" data-km="${km}" aria-pressed="${active}">${km} km/Tag</button>`;
  }).join("");

  return `
    <div class="insight-card">
      <div class="insight-head">
        <span class="insight-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
          <span id="cities-title">Erreichbare Ziele</span>
        </span>
        <span class="fine-note insight-focus-car" id="cities-focus-car"></span>
      </div>
      <div class="city-chips" id="reachable-cities"></div>
      <p class="fine-note">Grün markierte Städte liegen sogar <strong>hin und zurück</strong> ohne Ladestopp in Reichweite (inkl. Umwegfaktor 1,25). Klick zentriert die Stadt auf der Karte.</p>
    </div>

    <div class="insight-card">
      <div class="insight-head">
        <span class="insight-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          Alltags-Check
        </span>
        <div class="mini-pills mini-pills-inline" id="commute-pills" role="group" aria-label="Tägliche Fahrstrecke">
          ${commuteButtons}
        </div>
      </div>
      <p class="commute-result" id="commute-text" aria-live="polite"></p>
      <div class="day-dots" id="day-dots" aria-hidden="true"></div>
    </div>

    <div class="insight-card">
      <div class="insight-head">
        <span class="insight-title">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
          Schnelllade-Kontext (Langstrecke)
        </span>
      </div>
      <div class="charge-grid" id="charge-grid"></div>
      <p class="fine-note">Orientierungswert für 10 → 80 % am DC-Schnelllader. 1-Stopp-Reichweite = Reale Reichweite + eine typische Kaffeepause.</p>
    </div>
  `;
}

function buildEditorialMarkup() {
  return `
    <div class="editorial-head">
      <h2>Fakten statt Reichweitenangst</h2>
      <p>Die Sorge vor dem leeren Akku ist fast immer größer als die Realität. Drei Zahlen und ein paar einfache Gewohnheiten nehmen den Druck raus.</p>
    </div>

    <div class="facts-grid">
      <article class="fact-card">
        <div class="fact-num tabular">&lt; 40 km</div>
        <h3>Typische Tagesstrecke</h3>
        <p>Über 85 % aller Autofahrten in Deutschland sind kürzer als 50 km. Selbst ein kompaktes E-Auto schafft eine ganze Arbeitswoche ohne Zwischenladen.</p>
      </article>
      <article class="fact-card">
        <div class="fact-num tabular">20–30 Min.</div>
        <h3>Nachladen im Sweet Spot</h3>
        <p>Zwischen 10 und 80 % laden moderne E-Autos am Schnelllader am zügigsten – etwa so lang wie eine entspannte Pause auf der Langstrecke.</p>
      </article>
      <article class="fact-card">
        <div class="fact-num tabular">20–30 %</div>
        <h3>Ehrlicher Winter-Puffer</h3>
        <p>Kälte erhöht den Verbrauch vor allem auf Kurzstrecken. Wer das vorher im Winter-Szenario einplant, erlebt auf der Straße keine Überraschung.</p>
      </article>
    </div>

    <div class="tips-faq-grid">
      <div>
        <h3 class="editorial-subhead">Sechs einfache Tipps für entspannte Kilometer</h3>
        <div class="tips-list">
          <article class="tip-item">
            <h4>Am Kabel vorkonditionieren</h4>
            <p>Innenraum und Akku vorheizen, solange das Auto noch an der Wallbox hängt – die Wärme kostet dann keinen Kilometer Reichweite.</p>
          </article>
          <article class="tip-item">
            <h4>120 statt 150 km/h</h4>
            <p>Luftwiderstand wächst quadratisch. Auf der Autobahn bringt ruhiges Mitschwimmen oft 20–25 % mehr Reichweite bei minimaler Fahrzeitdifferenz.</p>
          </article>
          <article class="tip-item">
            <h4>Lieber kurz &amp; früh laden</h4>
            <p>Zwei kurze Stopps zwischen 10 und 75 % sind auf Langstrecken meist deutlich schneller als einmal mühsam bis 100 % vollzutanken.</p>
          </article>
          <article class="tip-item">
            <h4>Rekuperation nutzen</h4>
            <p>Vorausschauend ausrollen lassen statt spät zu bremsen speist Bremsenergie direkt zurück in den Akku.</p>
          </article>
          <article class="tip-item">
            <h4>Sitzheizung vor Innenraum</h4>
            <p>Sitz- und Lenkradheizung brauchen nur einen Bruchteil der Leistung einer voll aufgedrehten Kabinenheizung.</p>
          </article>
          <article class="tip-item">
            <h4>Reifendruck im Blick</h4>
            <p>Korrekter Luftdruck senkt den Rollwiderstand spürbar – besonders bei Temperaturstürzen im Herbst.</p>
          </article>
        </div>
      </div>

      <div>
        <h3 class="editorial-subhead">Häufige Fragen</h3>
        <div class="faq-box">
          <details open>
            <summary>Warum weicht die reale Reichweite vom WLTP-Wert ab?</summary>
            <p>WLTP ist ein genormter Labortest bei milden Temperaturen und moderatem Tempo. Hohes Autobahntempo, Kälte und Regen erhöhen den Verbrauch im Alltag – genau das bilden unsere Wetterszenarien transparent ab.</p>
          </details>
          <details>
            <summary>Warum zeigt die Karte Kreise mit Umwegfaktor 1,25?</summary>
            <p>Straßen verlaufen nicht schnurgerade. Im Schnitt sind reale Strecken rund 25 % länger als die Luftlinie. Durch den Umwegfaktor reagieren die Ringe sofort beim Ziehen der Regler – ohne Wartezeit oder API-Limits.</p>
          </details>
          <details>
            <summary>Was passiert, wenn der Akku wirklich Richtung 0 % geht?</summary>
            <p>Das Fahrzeug warnt lange vorher, schlägt Schnelllader vor und drosselt erst ganz am Ende die Leistung. Mit unserer standardmäßigen 10-%-Reserve landest du aber ohnehin entspannt an der Säule.</p>
          </details>
          <details>
            <summary>Woher stammen die Fahrzeugdaten im Katalog?</summary>
            <p>Aus unserer statischen Datenpipeline auf Basis von OpenEV Data (CDLA-Permissive-2.0) sowie eigenen kuratierten Hersteller-Einträgen für den deutschen Markt.</p>
          </details>
        </div>
      </div>
    </div>
  `;
}

export function initInsights({ onRender, getAppContext }) {
  const stackEl = document.getElementById("insights-stack");
  const editorialEl = document.getElementById("wissen");

  let commuteKm = 45;

  if (editorialEl) {
    editorialEl.innerHTML = buildEditorialMarkup();
  }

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
        <button type="button" class="btn-empty-pick" data-focus-search="1">Fahrzeugvariante auswählen</button>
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
        stackEl.querySelectorAll(".insight-card").forEach((card) => {
          card.hidden = true;
        });
        const emptyEl = ensureEmptyStateEl();
        if (emptyEl) emptyEl.hidden = false;
      }
      return;
    }

    if (stackEl) {
      stackEl.querySelectorAll(".insight-card").forEach((card) => {
        card.hidden = false;
      });
      const emptyEl = stackEl.querySelector("#insights-empty");
      if (emptyEl) emptyEl.hidden = true;
    }

    const conditions = ctx.getConditions();
    const metrics = calculateMetrics(focused, conditions);

    // 1. Erreichbare Ziele (Sidebar chips + live map markers)
    const reachable = calculateReachableCities({
      start: ctx.state.start,
      rangeKm: metrics.range,
      returnRangeKm: metrics.returnRange,
      cities: ctx.cities,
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
        citiesEl.innerHTML = `<span class="fine-note insight-empty-note">Mit ${fmt0.format(metrics.range)} km Reichweite bist du im lokalen Umfeld unterwegs – ideal für Stadtfahrten oder den nächsten Schnelllader.</span>`;
      } else {
        citiesEl.innerHTML = reachable.highlighted
          .map(
            (city) => `
            <button type="button" class="city-chip${city.returnOk ? " return-ok" : ""}" data-city-lat="${city.lat}" data-city-lng="${city.lng}" data-city-name="${esc(city.name)}" aria-label="${esc(city.name)}, ca. ${fmt0.format(city.roadKm)} km${city.returnOk ? ", hin und zurück erreichbar" : ""} – auf der Karte zentrieren">
              <strong>${esc(city.name)}</strong>
              <span class="tabular">~${fmt0.format(city.roadKm)} km${city.returnOk ? " · H&amp;Z" : ""}</span>
            </button>`
          )
          .join("");
      }
    }

    // 2. Alltags-Check
    const commute = calculateCommuteCheck(metrics.range, commuteKm);
    const commuteTextEl = document.getElementById("commute-text");
    if (commuteTextEl) {
      if (metrics.range <= 0) {
        commuteTextEl.textContent = "Reserve erreicht – jetzt erst einmal nachladen.";
      } else if (commute.days >= 1) {
        commuteTextEl.innerHTML = `Eine Ladung deckt <strong class="tabular">${fmt1.format(commute.days)} Tage</strong> Alltag (${commuteKm} km/Tag) – komplett ohne Zwischenladen.`;
      } else {
        commuteTextEl.innerHTML = `Deckt ca. <strong class="tabular">${commute.percentOfDay} %</strong> deiner Tagesstrecke von ${commuteKm} km.`;
      }
    }

    const dotsEl = document.getElementById("day-dots");
    if (dotsEl) {
      const dotsCount = Math.min(14, Math.max(0, commute.fullDays));
      const extraDot = commute.hasPartialDay && dotsCount < 14;
      dotsEl.innerHTML =
        Array.from({ length: dotsCount }, () => '<span class="day-dot"></span>').join("") +
        (extraDot ? '<span class="day-dot extra"></span>' : "");
    }

    // 3. Schnelllade-Kontext
    const chargeGridEl = document.getElementById("charge-grid");
    if (chargeGridEl) {
      const fc = calculateFastChargeContext(focused, metrics);
      if (fc.hasDc) {
        chargeGridEl.innerHTML = `
          <div class="charge-stat">
            <div class="k">DC-Peak</div>
            <div class="v tabular">${fmt0.format(fc.dcMaxKw)} kW${fc.is800v ? " · 800V" : ""}</div>
          </div>
          <div class="charge-stat">
            <div class="k">10 → 80 %</div>
            <div class="v tabular">ca. ${fc.chargeMin} Min.</div>
          </div>
          <div class="charge-stat">
            <div class="k">1-Stopp-Tour</div>
            <div class="v tabular">${fmt0.format(fc.oneStopKm)} km</div>
          </div>
        `;
      } else {
        const acNote = fc.acMaxKw
          ? ` (AC: ${fmt1.format(fc.acMaxKw)} kW)`
          : "";
        chargeGridEl.innerHTML = `
          <div class="charge-stat charge-stat-fallback">
            <div class="k">DC-Ladeleistung</div>
            <div class="v">Für diese Fahrzeugvariante liegen noch keine DC-Daten vor${esc(acNote)}.</div>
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
