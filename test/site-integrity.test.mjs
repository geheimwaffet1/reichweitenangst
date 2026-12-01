import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function extractLocalRefs(html) {
  const refs = [];
  const pattern = /(?:href|src)="([^"]+)"/g;
  for (const match of html.matchAll(pattern)) {
    const ref = match[1];
    if (
      ref.startsWith("http://") ||
      ref.startsWith("https://") ||
      ref.startsWith("#") ||
      ref.startsWith("mailto:")
    ) {
      continue;
    }
    refs.push(ref.split("#")[0].split("?")[0]);
  }
  return refs;
}

describe("legal pages (datenschutz.html & impressum.html)", () => {
  it("documents all external services in datenschutz.html while preserving placeholder hints", () => {
    const html = readRepoFile("datenschutz.html");

    // External services transparency
    assert.match(html, /CARTO/i);
    assert.match(html, /basemaps\.cartocdn\.com/);
    assert.match(html, /OpenStreetMap/);
    assert.match(html, /tile\.openstreetmap\.org/);
    assert.match(html, /Open-Meteo/);
    assert.match(html, /Geolocation|Standortbestimmung/i);

    // Preserved template/placeholder hints
    assert.match(html, /class="draft-note"/);
    assert.match(html, /<mark>Vorname Nachname<\/mark>/);
    assert.match(html, /<mark>adresse@beispiel\.de<\/mark>/);
    assert.match(html, /<mark>Datum<\/mark>/);
  });

  it("aligns impressum.html and datenschutz.html with the redesigned light header, SVG brand icon, and footer", () => {
    for (const file of ["impressum.html", "datenschutz.html"]) {
      const html = readRepoFile(file);

      assert.match(html, /class="skip-link"/, `${file} should provide a skip link`);
      assert.match(html, /class="brand"/, `${file} should use the redesigned .brand link`);
      assert.match(html, /class="brand-icon"/, `${file} should use the redesigned .brand-icon SVG`);
      assert.doesNotMatch(html, /class="logo-mark"/, `${file} should not use the legacy emoji logo-mark`);
      assert.match(html, /class="footer-inner"/, `${file} should use the redesigned .footer-inner layout`);
      assert.match(html, /href="index\.html"/, `${file} should link back to index.html`);
      assert.match(html, /href="impressum\.html"/, `${file} should link to impressum.html`);
      assert.match(html, /href="datenschutz\.html"/, `${file} should link to datenschutz.html`);

      for (const ref of extractLocalRefs(html)) {
        assert.ok(
          fs.existsSync(path.join(ROOT, ref)),
          `${file} references missing local file: ${ref}`
        );
      }
    }

    const impressum = readRepoFile("impressum.html");
    assert.match(impressum, /class="draft-note"/);
    assert.match(impressum, /<mark>Vorname Nachname<\/mark>/);
    assert.match(impressum, /<mark>adresse@beispiel\.de<\/mark>/);
    assert.match(impressum, /CARTO/i);
    assert.match(impressum, /OpenStreetMap/);
    assert.match(impressum, /Open-Meteo/);
  });
});

describe("index.html accessibility & local asset integrity", () => {
  it("provides landmarks, skip link, combobox ARIA, live regions, and modal semantics", () => {
    const html = readRepoFile("index.html");

    assert.match(html, /class="skip-link"/);
    assert.match(html, /<main[^>]+id="top"[^>]+tabindex="-1"/);
    assert.match(html, /<aside[^>]+class="sidebar"[^>]+aria-label="/);

    // Quick vehicle search combobox
    assert.match(html, /id="quick-search"[\s\S]*?role="combobox"/);
    assert.match(html, /id="quick-search"[\s\S]*?aria-controls="quick-results"/);
    assert.match(html, /id="quick-search"[\s\S]*?aria-expanded="false"/);

    // City search combobox
    assert.match(html, /id="city-search"[\s\S]*?role="combobox"/);
    assert.match(html, /id="city-search"[\s\S]*?aria-controls="city-results"/);
    assert.match(html, /id="city-search"[\s\S]*?aria-expanded="false"/);

    // Live regions & dialog
    assert.match(html, /id="active-vehicles"[^>]*aria-live="polite"/);
    assert.match(html, /id="compare-delta-slot"[^>]*aria-live="polite"/);
    assert.match(html, /id="live-weather-status"[^>]*aria-live="polite"/);
    assert.match(html, /id="toast"[^>]*aria-live="polite"/);
    assert.match(html, /id="compare-modal"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-hidden="true"/);

    // All local assets exist and Leaflet is loaded locally (no CDN stylesheets/scripts)
    assert.match(html, /href="vendor\/leaflet\/leaflet\.css"/);
    assert.match(html, /src="vendor\/leaflet\/leaflet\.js"/);
    assert.doesNotMatch(html, /<(?:script|link)[^>]+https?:\/\//);

    for (const ref of extractLocalRefs(html)) {
      assert.ok(
        fs.existsSync(path.join(ROOT, ref)),
        `index.html references missing local file: ${ref}`
      );
    }
  });

  it("ensures keyboard-accessible vehicle cards, dock slots, modal focus trap, and live commute updates", () => {
    const appJs = readRepoFile("js/app.js");
    const compareJs = readRepoFile("js/compare.js");
    const insightsJs = readRepoFile("js/insights.js");

    assert.match(appJs, /class="v-card-select"/);
    assert.match(appJs, /aria-expanded/);
    assert.match(compareJs, /class="dock-info-btn"/);
    assert.match(compareJs, /e\.key === "Tab"/);
    assert.match(insightsJs, /id="commute-text"[^>]*aria-live="polite"/);
  });
});

describe("documentation (README.md & data/README.md)", () => {
  it("documents the redesigned architecture, external services, and test commands in README.md", () => {
    const readme = readRepoFile("README.md");

    assert.match(readme, /js\/app\.js/);
    assert.match(readme, /js\/domain\.js/);
    assert.match(readme, /js\/cities\.js/);
    assert.match(readme, /data\/ev-models\.json/);
    assert.match(readme, /GLOSSARY\.md/);
    assert.match(readme, /docs\/adr\//);
    assert.match(readme, /CARTO/i);
    assert.match(readme, /OpenStreetMap/);
    assert.match(readme, /Open-Meteo/);
    assert.match(readme, /node --test test\/\*\.test\.mjs/);
    assert.match(readme, /ruby test\/build_data_test\.rb/);
    assert.doesNotMatch(readme, /`script\.js`/);
  });

  it("documents all 14 Fahrzeugvariante schema fields and preserves eigene.csv instructions & copyright warning in data/README.md", () => {
    const dataReadme = readRepoFile("data/README.md");
    const dataset = JSON.parse(readRepoFile("data/ev-models.json"));

    assert.equal(dataset.fields.length, 14);
    for (const field of dataset.fields) {
      assert.match(
        dataReadme,
        new RegExp(`\`${field}\``),
        `data/README.md should document field \`${field}\``
      );
    }

    assert.match(dataReadme, /eigene\.csv/);
    assert.match(dataReadme, /Semikolon/);
    assert.match(dataReadme, /EV Database/);
    assert.match(dataReadme, /ADAC/);
    assert.match(dataReadme, /ruby test\/build_data_test\.rb/);
  });
});


