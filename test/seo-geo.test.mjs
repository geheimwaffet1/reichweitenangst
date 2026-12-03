import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

const indexHtml = readFileSync(resolve(ROOT, "index.html"), "utf8");
const evModelsData = JSON.parse(
  readFileSync(resolve(ROOT, "data/ev-models.json"), "utf8")
);

function stripTags(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractElements(html, tagName) {
  const pattern = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  return [...html.matchAll(pattern)].map((match) => stripTags(match[1]));
}

describe("Static HTML crawler contract (SEO & GEO)", () => {
  it("contains exactly one h1 heading with E-Auto-Reichweite focus", () => {
    const h1s = extractElements(indexHtml, "h1");
    assert.equal(h1s.length, 1, `Expected exactly 1 <h1>, found ${h1s.length}: ${JSON.stringify(h1s)}`);
    assert.match(h1s[0], /e-auto/i, "Primary h1 should mention E-Auto");
    assert.match(h1s[0], /reichweite/i, "Primary h1 should mention Reichweite");
  });

  it("delivers all editorial facts in raw HTML without JavaScript", () => {
    const text = stripTags(indexHtml);
    assert.match(text, /Fakten statt Reichweitenangst/);
    assert.match(text, /< 40 km/);
    assert.match(text, /Typische Tagesstrecke/);
    assert.match(text, /20–30 Min\./);
    assert.match(text, /Nachladen im Sweet Spot/);
    assert.match(text, /20–30 %/);
    assert.match(text, /Ehrlicher Winter-Puffer/);
  });

  it("delivers all six editorial tips in raw HTML without JavaScript", () => {
    const text = stripTags(indexHtml);
    const expectedTips = [
      "Am Kabel vorkonditionieren",
      "120 statt 150 km/h",
      "Lieber kurz und früh laden",
      "Rekuperation nutzen",
      "Sitzheizung vor Innenraum",
      "Reifendruck im Blick",
    ];

    for (const tip of expectedTips) {
      assert.ok(text.includes(tip), `Missing editorial tip in raw HTML: ${tip}`);
    }
  });

  it("delivers all FAQ questions and answers as native details elements in raw HTML", () => {
    const detailsMatches = [...indexHtml.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi)];
    const faqEntries = detailsMatches
      .map((match) => {
        const summary = extractElements(match[1], "summary")[0] || "";
        const answer = extractElements(match[1], "p").join(" ");
        return { summary, answer };
      })
      .filter((entry) => entry.summary.endsWith("?"));

    const expectedQuestions = [
      "Warum weicht die Reale Reichweite vom WLTP-Wert ab?",
      "Warum zeigt die Karte Kreise mit Umwegfaktor 1,25?",
      "Was passiert, wenn der Akku Richtung 0 % geht?",
      "Woher stammen die Daten im Fahrzeugkatalog?",
    ];

    assert.equal(
      faqEntries.length,
      expectedQuestions.length,
      `Expected ${expectedQuestions.length} FAQ items, found ${faqEntries.length}`
    );

    for (const question of expectedQuestions) {
      const entry = faqEntries.find((item) => item.summary === question);
      assert.ok(entry, `Missing FAQ question in raw HTML: ${question}`);
      assert.ok(entry.answer.length >= 40, `FAQ answer too short for: ${question}`);
    }
  });

  it("delivers a compact citable methodology section with Umwegfaktor 1,25, factors, sources, and catalog freshness", () => {
    const text = stripTags(indexHtml);
    assert.match(text, /Methodik/);
    assert.match(text, /Umwegfaktor\s+1,25/);
    assert.match(text, /Fahrprofil/);
    assert.match(text, /Wetterszenario/);
    assert.match(text, /Sicherheitsreserve/);
    assert.match(text, /OpenEV Data/);
    assert.match(text, /Open-Meteo/);
    assert.match(text, /OpenStreetMap/);
    assert.ok(
      text.includes(`${evModelsData.data.length} Fahrzeugvarianten`),
      `Methodology should state the current catalog size (${evModelsData.data.length} Fahrzeugvarianten)`
    );
    assert.match(text, /Datenstand:\s*\d{2}\.\d{2}\.\d{4}/);
  });
});
