import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const CANONICAL_DOMAIN = "reichweitenangst.app";
const CANONICAL_URL = `https://${CANONICAL_DOMAIN}/`;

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

describe("Canonical domain, crawler files & JSON-LD contract (#23)", () => {
  it("configures CNAME for reichweitenangst.app and sets the canonical link on index.html", () => {
    const cnamePath = resolve(ROOT, "CNAME");
    assert.ok(existsSync(cnamePath), "Expected CNAME file in repository root");
    assert.equal(readFileSync(cnamePath, "utf8").trim(), CANONICAL_DOMAIN);

    const canonicalMatch = indexHtml.match(/<link\b[^>]*rel=["']canonical["'][^>]*>/i);
    assert.ok(canonicalMatch, "Expected <link rel=\"canonical\"> in index.html");
    const hrefMatch = canonicalMatch[0].match(/\bhref=["']([^"']+)["']/i);
    assert.equal(hrefMatch?.[1], CANONICAL_URL);
  });

  it("allows search and AI search crawlers in robots.txt and references the canonical sitemap", () => {
    const robotsPath = resolve(ROOT, "robots.txt");
    assert.ok(existsSync(robotsPath), "Expected robots.txt in repository root");
    const robots = readFileSync(robotsPath, "utf8");

    const requiredAgents = [
      "*",
      "Googlebot",
      "Bingbot",
      "OAI-SearchBot",
      "PerplexityBot",
      "Claude-SearchBot",
    ];

    for (const agent of requiredAgents) {
      const escaped = agent.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const blockRegex = new RegExp(
        `User-agent:\\s*${escaped}\\s*\\r?\\nAllow:\\s*/(?:\\r?\\n|$)`,
        "i"
      );
      assert.match(robots, blockRegex, `Expected Allow: / rule for User-agent: ${agent}`);
    }

    assert.doesNotMatch(robots, /^Disallow:\s*\/\s*$/im, "robots.txt must not disallow /");
    assert.match(
      robots,
      new RegExp(`^Sitemap:\\s*${CANONICAL_URL}sitemap\\.xml\\s*$`, "m"),
      `Expected Sitemap: ${CANONICAL_URL}sitemap.xml`
    );
  });

  it("provides a well-formed sitemap.xml listing only the canonical homepage with lastmod and keeps legal pages noindex", () => {
    const sitemapPath = resolve(ROOT, "sitemap.xml");
    assert.ok(existsSync(sitemapPath), "Expected sitemap.xml in repository root");
    const sitemap = readFileSync(sitemapPath, "utf8").trim();

    assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(
      sitemap,
      /<urlset\s+xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">[\s\S]*<\/urlset>$/
    );

    // Verify balanced XML tags (well-formedness)
    const bodyWithoutDecl = sitemap.replace(/^<\?xml[^>]*\?>\s*/, "");
    const tagMatches = [...bodyWithoutDecl.matchAll(/<\/?([a-zA-Z_][\w.-]*)(?:\s[^>]*)?(\/?)>/g)];
    const stack = [];
    for (const [fullTag, tagName, selfClosing] of tagMatches) {
      if (selfClosing === "/") continue;
      if (fullTag.startsWith("</")) {
        assert.equal(stack.pop(), tagName, `Mismatched XML closing tag </${tagName}>`);
      } else {
        stack.push(tagName);
      }
    }
    assert.equal(stack.length, 0, `Unclosed XML tags in sitemap.xml: ${stack.join(", ")}`);

    const locs = extractElements(sitemap, "loc");
    assert.deepEqual(locs, [CANONICAL_URL], "sitemap.xml should list only the canonical homepage");

    const lastmods = extractElements(sitemap, "lastmod");
    assert.equal(lastmods.length, 1, "Expected one <lastmod> entry in sitemap.xml");
    assert.match(lastmods[0], /^\d{4}-\d{2}-\d{2}$/, "Expected ISO date YYYY-MM-DD in <lastmod>");

    assert.doesNotMatch(sitemap, /impressum/i, "sitemap.xml must exclude impressum.html");
    assert.doesNotMatch(sitemap, /datenschutz/i, "sitemap.xml must exclude datenschutz.html");

    for (const legalFile of ["impressum.html", "datenschutz.html"]) {
      const legalHtml = readFileSync(resolve(ROOT, legalFile), "utf8");
      assert.match(
        legalHtml,
        /<meta\b[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex[^"']*["'][^>]*>/i,
        `Expected noindex meta robots tag on ${legalFile}`
      );
    }
  });

  it("provides llms.txt with canonical URL, glossary feature vocabulary, methodology, and data sources", () => {
    const llmsPath = resolve(ROOT, "llms.txt");
    assert.ok(existsSync(llmsPath), "Expected llms.txt in repository root");
    const llms = readFileSync(llmsPath, "utf8");

    assert.match(llms, /^#\s+Reichweitenangst/m, "llms.txt should start with H1 heading");
    assert.ok(llms.includes(CANONICAL_URL), `llms.txt must reference ${CANONICAL_URL}`);
    assert.doesNotMatch(llms, /github\.io/i, "llms.txt must not reference github.io URLs");

    const requiredTerms = [
      "Reichweiten-Karte",
      "Fahrzeugkatalog",
      "Vergleichsliste",
      "Eigenes Fahrzeug",
      "Wetterszenario",
      "Fahrprofil",
      "Erreichbare Ziele",
      "Alltags-Check",
      "Schnelllade-Kontext",
      "Reale Reichweite",
      "Startpunkt",
      "OpenEV Data",
      "Open-Meteo",
      "OpenStreetMap",
    ];

    for (const term of requiredTerms) {
      assert.ok(llms.includes(term), `llms.txt missing canonical term or source: ${term}`);
    }

    assert.match(llms, /Umwegfaktor\s+1,25/, "llms.txt must document Umwegfaktor 1,25");
    assert.ok(
      llms.includes(`${evModelsData.data.length} Fahrzeugvarianten`),
      `llms.txt should reflect current catalog count (${evModelsData.data.length} Fahrzeugvarianten)`
    );
  });

  it("embeds valid JSON-LD for WebApplication and FAQPage matching the visible static FAQs", () => {
    const jsonLdMatches = [
      ...indexHtml.matchAll(
        /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
      ),
    ];
    assert.ok(jsonLdMatches.length >= 1, "Expected at least one JSON-LD script block in index.html");

    const entities = [];
    for (const match of jsonLdMatches) {
      const parsed = JSON.parse(match[1]);
      assert.equal(parsed["@context"], "https://schema.org", "JSON-LD @context must be https://schema.org");
      if (Array.isArray(parsed["@graph"])) {
        entities.push(...parsed["@graph"]);
      } else {
        entities.push(parsed);
      }
    }

    const webApp = entities.find((item) => item["@type"] === "WebApplication");
    assert.ok(webApp, "Expected WebApplication JSON-LD entity");
    assert.equal(webApp.url, CANONICAL_URL);
    assert.equal(webApp.inLanguage, "de");
    assert.equal(webApp.isAccessibleForFree, true);
    assert.equal(webApp.offers?.["@type"], "Offer");
    assert.equal(String(webApp.offers?.price), "0");
    assert.equal(webApp.offers?.priceCurrency, "EUR");

    const servedText = JSON.stringify(webApp.areaServed ?? "");
    for (const region of ["Deutschland", "Österreich", "Schweiz"]) {
      assert.ok(
        servedText.includes(region),
        `WebApplication areaServed should cover DACH region (${region})`
      );
    }

    const featureText = Array.isArray(webApp.featureList)
      ? webApp.featureList.join(" ")
      : String(webApp.featureList ?? "");
    const requiredFeatures = [
      "Fahrzeugkatalog",
      "Vergleichsliste",
      "Eigenes Fahrzeug",
      "Wetterszenario",
      "Fahrprofil",
      "Erreichbare Ziele",
      "Alltags-Check",
      "Schnelllade-Kontext",
    ];
    for (const feature of requiredFeatures) {
      assert.ok(
        featureText.includes(feature),
        `WebApplication featureList missing canonical glossary feature: ${feature}`
      );
    }

    const faqPage = entities.find((item) => item["@type"] === "FAQPage");
    assert.ok(faqPage, "Expected FAQPage JSON-LD entity");
    assert.ok(Array.isArray(faqPage.mainEntity), "FAQPage must have mainEntity array");

    const visibleFaqs = [...indexHtml.matchAll(/<details\b[^>]*>([\s\S]*?)<\/details>/gi)]
      .map((match) => ({
        question: extractElements(match[1], "summary")[0] || "",
        answer: extractElements(match[1], "p").join(" "),
      }))
      .filter((entry) => entry.question.endsWith("?"));

    const jsonLdFaqs = faqPage.mainEntity.map((item) => {
      assert.equal(item["@type"], "Question");
      assert.equal(item.acceptedAnswer?.["@type"], "Answer");
      return {
        question: String(item.name || "").trim(),
        answer: String(item.acceptedAnswer?.text || "").trim(),
      };
    });

    assert.deepEqual(
      jsonLdFaqs,
      visibleFaqs,
      "FAQPage JSON-LD entries must match the visible static FAQ questions and answers exactly"
    );
  });
});

function getMetaContent(html, attrName, attrValue) {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tags = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
  const match = tags.find((tag) =>
    new RegExp(`\\b${attrName}=["']${escaped}["']`, "i").test(tag)
  );
  if (!match) return null;
  const contentMatch = match.match(/\bcontent=["']([^"']*)["']/i);
  return contentMatch ? contentMatch[1] : null;
}

describe("Open Graph, Twitter Cards, local assets & load polish contract (#24)", () => {
  it("declares complete Open Graph and Twitter Card metadata with canonical reichweitenangst.app URLs", () => {
    assert.equal(getMetaContent(indexHtml, "property", "og:type"), "website");
    assert.equal(getMetaContent(indexHtml, "property", "og:locale"), "de_DE");
    assert.equal(getMetaContent(indexHtml, "property", "og:site_name"), "Reichweitenangst");
    assert.equal(getMetaContent(indexHtml, "property", "og:url"), CANONICAL_URL);

    const ogTitle = getMetaContent(indexHtml, "property", "og:title");
    assert.ok(ogTitle && ogTitle.length >= 15, "Expected descriptive og:title");
    assert.match(ogTitle, /Reichweitenangst/);

    const ogDescription = getMetaContent(indexHtml, "property", "og:description");
    assert.ok(ogDescription && ogDescription.length >= 40, "Expected descriptive og:description");

    const ogImage = getMetaContent(indexHtml, "property", "og:image");
    assert.ok(ogImage, "Expected og:image meta tag");
    assert.ok(
      ogImage.startsWith(CANONICAL_URL) && ogImage.endsWith(".png"),
      `Expected og:image to be a canonical PNG URL under ${CANONICAL_URL}, got: ${ogImage}`
    );
    assert.equal(getMetaContent(indexHtml, "property", "og:image:width"), "1200");
    assert.equal(getMetaContent(indexHtml, "property", "og:image:height"), "630");

    const ogImageAlt = getMetaContent(indexHtml, "property", "og:image:alt");
    assert.ok(ogImageAlt && ogImageAlt.length >= 20, "Expected descriptive og:image:alt");

    assert.equal(getMetaContent(indexHtml, "name", "twitter:card"), "summary_large_image");
    assert.equal(getMetaContent(indexHtml, "name", "twitter:title"), ogTitle);
    assert.equal(getMetaContent(indexHtml, "name", "twitter:description"), ogDescription);
    assert.equal(getMetaContent(indexHtml, "name", "twitter:image"), ogImage);
  });

  it("includes a local SVG favicon and theme-color meta tag on index, impressum, and datenschutz", () => {
    for (const page of ["index.html", "impressum.html", "datenschutz.html"]) {
      const html = readFileSync(resolve(ROOT, page), "utf8");

      const iconLinks = [...html.matchAll(/<link\b[^>]*>/gi)]
        .map((m) => m[0])
        .filter((tag) => /\brel=["']icon["']/i.test(tag));
      assert.ok(iconLinks.length >= 1, `Expected <link rel="icon"> on ${page}`);

      const svgIcon = iconLinks.find((tag) => /\btype=["']image\/svg\+xml["']/i.test(tag));
      assert.ok(svgIcon, `Expected SVG favicon (type="image/svg+xml") on ${page}`);

      const hrefMatch = svgIcon.match(/\bhref=["']([^"']+)["']/i);
      assert.ok(hrefMatch?.[1], `Expected href on SVG favicon in ${page}`);
      assert.doesNotMatch(hrefMatch[1], /^https?:\/\//i, `Favicon on ${page} must be local`);

      const faviconPath = resolve(ROOT, hrefMatch[1]);
      assert.ok(existsSync(faviconPath), `Referenced favicon file does not exist: ${hrefMatch[1]}`);
      const svgContent = readFileSync(faviconPath, "utf8");
      assert.match(svgContent, /<svg\b[^>]*>[\s\S]*<\/svg>/i, `Invalid SVG content in ${hrefMatch[1]}`);

      const themeColor = getMetaContent(html, "name", "theme-color");
      assert.ok(themeColor, `Expected <meta name="theme-color"> on ${page}`);
      assert.match(themeColor, /^#[0-9a-f]{6}$/i, `Expected hex color in theme-color on ${page}`);
    }
  });

  it("provides the referenced Open Graph image locally as a valid 1200x630 PNG", () => {
    const ogImage = getMetaContent(indexHtml, "property", "og:image");
    assert.ok(ogImage && ogImage.startsWith(CANONICAL_URL), "Expected canonical og:image URL");

    const relativePath = ogImage.slice(CANONICAL_URL.length);
    const imagePath = resolve(ROOT, relativePath);
    assert.ok(existsSync(imagePath), `Referenced OG image does not exist locally: ${relativePath}`);

    const buf = readFileSync(imagePath);
    const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    assert.ok(buf.length >= 24, "OG image PNG buffer is too small");
    assert.ok(buf.subarray(0, 8).equals(pngSignature), "OG image must have a valid PNG signature");
    assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", "Expected IHDR chunk in PNG");

    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.equal(width, 1200, `Expected OG image width 1200, got ${width}`);
    assert.equal(height, 630, `Expected OG image height 630, got ${height}`);
  });

  it("defers the local Leaflet script before js/app.js and preconnects to OpenStreetMap and Open-Meteo", () => {
    const leafletMatch = indexHtml.match(
      /<script\b[^>]*\bsrc=["']vendor\/leaflet\/leaflet\.js["'][^>]*>/i
    );
    assert.ok(leafletMatch, "Expected local vendor/leaflet/leaflet.js script tag");
    assert.match(
      leafletMatch[0],
      /\bdefer(?:\s|=|>)/i,
      "Expected defer attribute on vendor/leaflet/leaflet.js"
    );

    const appMatch = indexHtml.match(
      /<script\b[^>]*\bsrc=["']js\/app\.js["'][^>]*>/i
    );
    assert.ok(appMatch, "Expected js/app.js module script tag");
    assert.match(appMatch[0], /\btype=["']module["']/i, "Expected type=\"module\" on js/app.js");
    assert.ok(
      leafletMatch.index < appMatch.index,
      "Deferred Leaflet script must appear before js/app.js to guarantee execution order"
    );

    const preconnectHrefs = [...indexHtml.matchAll(/<link\b[^>]*>/gi)]
      .map((m) => m[0])
      .filter((tag) => /\brel=["']preconnect["']/i.test(tag))
      .map((tag) => tag.match(/\bhref=["']([^"']+)["']/i)?.[1])
      .filter(Boolean);

    assert.ok(
      preconnectHrefs.includes("https://tile.openstreetmap.org"),
      `Expected preconnect for https://tile.openstreetmap.org, found: ${JSON.stringify(preconnectHrefs)}`
    );
    assert.ok(
      preconnectHrefs.includes("https://api.open-meteo.com"),
      `Expected preconnect for https://api.open-meteo.com, found: ${JSON.stringify(preconnectHrefs)}`
    );
  });
});




