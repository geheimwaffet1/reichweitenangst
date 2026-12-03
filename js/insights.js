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
        const sortedCities = [...reachable.highlighted].sort(
          (a, b) => Number(b.returnOk) - Number(a.returnOk) || b.roadKm - a.roadKm
        );
        citiesEl.innerHTML = sortedCities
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
