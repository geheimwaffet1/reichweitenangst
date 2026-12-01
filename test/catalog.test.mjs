import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseVehicles } from "../js/domain.js";
import {
  CATALOG_PRESETS,
  CATALOG_SORT_OPTIONS,
  DEFAULT_CATALOG_FILTERS,
  estimateChargeMinutes,
  getBrandCounts,
  getBodyStyleCounts,
  filterAndSortCatalog,
  paginateItems,
} from "../js/catalog-domain.js";

const SAMPLE_PAYLOAD = {
  fields: [
    "make",
    "model",
    "year_min",
    "year_max",
    "battery_net_kwh",
    "wltp_range_km",
    "wltp_consumption_kwh_100km",
    "dc_max_kw",
    "ac_max_kw",
    "is_800v",
    "body_style",
    "drivetrain",
    "power_kw",
    "heat_pump",
  ],
  data: [
    ["Audi", "A6 e-tron Avant", 2024, 2025, 94.9, 700, 13.6, 270, 11, true, "Kombi", "RWD", 350, true],
    ["Audi", "Q6 e-tron quattro", 2024, 2025, 94.9, 625, 15.2, 270, 11, true, "SUV / Crossover", "AWD", 285, true],
    ["Volkswagen", "ID.3 PRO S", 2023, 2025, 77, 559, 13.8, 135, 11, false, "Kompakt / Kleinwagen", "RWD", 150, null],
    ["Hyundai", "IONIQ 6 Long Range", 2023, 2025, 72.6, 614, 11.8, 220, 11, true, "Limousine", "RWD", 168, null],
    ["Škoda", "Enyaq 85", 2024, 2025, 77, 565, 14.8, 135, 11, false, "SUV / Crossover", "RWD", 210, true],
    ["Citroën", "ë-Berlingo", 2023, 2025, 46, 275, 16.7, 100, 11, false, "Van / Bus", "FWD", 100, null],
    ["Opel", "Corsa Electric", 2026, 2026, 46, 357, 12.9, null, 11, false, "Sonstige", null, null, null],
  ],
};

const SAMPLE_VEHICLES = parseVehicles(SAMPLE_PAYLOAD);

describe("catalog constants and estimateChargeMinutes", () => {
  it("exports canonical presets, sort options, and default filters", () => {
    assert.deepEqual(
      CATALOG_PRESETS.map((p) => p.id),
      ["all", "longrange", "fastcharge", "v800", "efficient", "compact", "family"]
    );
    assert.deepEqual(
      CATALOG_SORT_OPTIONS.map((s) => s.id),
      ["real-desc", "wltp-desc", "dc-desc", "cons-asc", "bat-desc", "name-asc"]
    );
    assert.equal(DEFAULT_CATALOG_FILTERS.preset, "all");
    assert.equal(DEFAULT_CATALOG_FILTERS.search, "");
    assert.equal(DEFAULT_CATALOG_FILTERS.brand, "");
    assert.deepEqual(DEFAULT_CATALOG_FILTERS.bodyStyles, []);
    assert.equal(DEFAULT_CATALOG_FILTERS.drivetrain, "");
    assert.equal(DEFAULT_CATALOG_FILTERS.minRange, 0);
    assert.equal(DEFAULT_CATALOG_FILTERS.minDc, 0);
    assert.equal(DEFAULT_CATALOG_FILTERS.minBat, 0);
    assert.equal(DEFAULT_CATALOG_FILTERS.sort, "real-desc");
    assert.equal(DEFAULT_CATALOG_FILTERS.page, 1);
  });

  it("estimates 10-80% DC fast-charging duration with 25 kW floor and 14..60 min clamp", () => {
    // ID.3 Pro S: 77 * 0.7 = 53.9 kWh / (135 * 0.66 = 89.1 kW) * 60 = 36.296 -> 36 min
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 77, dcMaxKw: 135 }), 36);

    // Audi A6 e-tron: 94.9 * 0.7 = 66.43 kWh / (270 * 0.66 = 178.2 kW) * 60 = 22.367 -> 22 min
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 94.9, dcMaxKw: 270 }), 22);

    // Dacia Spring: 26.8 * 0.7 = 18.76 kWh / max(25, 30 * 0.66 = 19.8) * 60 = 45.024 -> 45 min
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 26.8, dcMaxKw: 30 }), 45);

    // Clamps lower bound to 14 min
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 40, dcMaxKw: 350 }), 14);

    // Clamps upper bound to 60 min
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 120, dcMaxKw: 50 }), 60);

    // Missing or zero DC power returns null
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 60, dcMaxKw: null }), null);
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 60, dcMaxKw: 0 }), null);
    assert.equal(estimateChargeMinutes(null), null);
  });
});

describe("getBrandCounts and getBodyStyleCounts", () => {
  it("counts brands sorted with German collation", () => {
    const brands = getBrandCounts(SAMPLE_VEHICLES);
    assert.deepEqual(brands, [
      { name: "Audi", count: 2 },
      { name: "Citroën", count: 1 },
      { name: "Hyundai", count: 1 },
      { name: "Opel", count: 1 },
      { name: "Škoda", count: 1 },
      { name: "Volkswagen", count: 1 },
    ]);
    assert.deepEqual(getBrandCounts([]), []);
  });

  it("counts body styles in canonical German category order and omits zero-count categories", () => {
    const bodies = getBodyStyleCounts(SAMPLE_VEHICLES);
    assert.deepEqual(bodies, [
      { name: "SUV / Crossover", count: 2 },
      { name: "Limousine", count: 1 },
      { name: "Kompakt / Kleinwagen", count: 1 },
      { name: "Kombi", count: 1 },
      { name: "Van / Bus", count: 1 },
      { name: "Sonstige", count: 1 },
    ]);
    assert.deepEqual(getBodyStyleCounts([]), []);
  });
});

describe("filterAndSortCatalog — enrichment and filters", () => {
  const mildHighway = { temp: 18, profile: 1.3, soc: 100, reserve: true, rain: false };
  const winterHighway = { temp: 0, profile: 1.3, soc: 100, reserve: true, rain: false };

  it("enriches items with live metrics, winter 0 °C metrics preserving other conditions, and chargeMin", () => {
    const res = filterAndSortCatalog(SAMPLE_VEHICLES, {
      temp: 18,
      profile: 1.3,
      soc: 100,
      reserve: true,
      rain: true,
    });
    const a6 = res.find((item) => item.vehicle.model === "A6 e-tron Avant");
    assert.ok(a6);
    // Rain +8% applies to both live and winter metrics
    assert.equal(a6.metrics.range, 437);
    assert.equal(a6.winterMetrics.range, 361);
    assert.equal(a6.chargeMin, 22);

    const corsa = res.find((item) => item.vehicle.model === "Corsa Electric");
    assert.equal(corsa.chargeMin, null);
  });

  it("filters by multi-token search text, brand, bodyStyles (Set and Array), and drivetrain", () => {
    const bySearch = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { search: "audi quattro" });
    assert.deepEqual(bySearch.map((i) => i.vehicle.model), ["Q6 e-tron quattro"]);

    const byBrand = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { brand: "Audi" });
    assert.deepEqual(byBrand.map((i) => i.vehicle.model), ["A6 e-tron Avant", "Q6 e-tron quattro"]);

    const byBodySet = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, {
      bodyStyles: new Set(["Kombi", "Van / Bus"]),
    });
    assert.deepEqual(byBodySet.map((i) => i.vehicle.model), ["A6 e-tron Avant", "ë-Berlingo"]);

    const byBodyArray = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, {
      bodyStyles: ["Limousine"],
    });
    assert.deepEqual(byBodyArray.map((i) => i.vehicle.model), ["IONIQ 6 Long Range"]);

    const byDrive = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { drivetrain: "FWD" });
    assert.deepEqual(byDrive.map((i) => i.vehicle.model), ["ë-Berlingo"]);
  });

  it("filters by live minRange, minDc, and minBat reacting to current weather conditions", () => {
    const mild400 = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { minRange: 400 });
    assert.deepEqual(
      mild400.map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Q6 e-tron quattro", "IONIQ 6 Long Range"]
    );

    const winter400 = filterAndSortCatalog(SAMPLE_VEHICLES, winterHighway, { minRange: 400 });
    assert.deepEqual(winter400, []);

    const fastDc = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { minDc: 200 });
    assert.deepEqual(
      fastDc.map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Q6 e-tron quattro", "IONIQ 6 Long Range"]
    );

    const bigBat = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { minBat: 80 });
    assert.deepEqual(
      bigBat.map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Q6 e-tron quattro"]
    );
  });
});

describe("filterAndSortCatalog — quick presets and combined filters", () => {
  const mildHighway = { temp: 18, profile: 1.3, soc: 100, reserve: true, rain: false };
  const winterHighway = { temp: 0, profile: 1.3, soc: 100, reserve: true, rain: false };

  it("applies every quick preset correctly", () => {
    assert.equal(filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { preset: "all" }).length, 7);

    // longrange: >= 400 km real range under current conditions
    assert.deepEqual(
      filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { preset: "longrange" }).map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Q6 e-tron quattro", "IONIQ 6 Long Range"]
    );
    assert.deepEqual(
      filterAndSortCatalog(SAMPLE_VEHICLES, winterHighway, { preset: "longrange" }),
      []
    );

    // fastcharge: >= 200 kW DC
    assert.deepEqual(
      filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { preset: "fastcharge" }).map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Q6 e-tron quattro", "IONIQ 6 Long Range"]
    );

    // v800: 800-Volt technology
    assert.deepEqual(
      filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { preset: "v800" }).map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Q6 e-tron quattro", "IONIQ 6 Long Range"]
    );

    // efficient: WLTP consumption <= 14.5 kWh/100 km
    assert.deepEqual(
      filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { preset: "efficient" }).map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "IONIQ 6 Long Range", "ID.3 PRO S", "Corsa Electric"]
    );

    // compact: Kompakt / Kleinwagen
    assert.deepEqual(
      filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { preset: "compact" }).map((i) => i.vehicle.model),
      ["ID.3 PRO S"]
    );

    // family: SUV / Crossover, Kombi, or Van / Bus
    assert.deepEqual(
      filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { preset: "family" }).map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Q6 e-tron quattro", "Enyaq 85", "ë-Berlingo"]
    );
  });

  it("combines presets with brand, drivetrain, body style, and threshold filters", () => {
    const combined = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, {
      preset: "family",
      drivetrain: "RWD",
      minBat: 75,
      minDc: 130,
    });
    assert.deepEqual(
      combined.map((i) => i.vehicle.model),
      ["A6 e-tron Avant", "Enyaq 85"]
    );

    const impossible = filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, {
      preset: "compact",
      brand: "Audi",
    });
    assert.deepEqual(impossible, []);
  });
});

describe("filterAndSortCatalog — sorting orders", () => {
  const mildHighway = { temp: 18, profile: 1.3, soc: 100, reserve: true, rain: false };

  it("supports all 6 sort orders with clean null DC handling and German collation", () => {
    const models = (sort) =>
      filterAndSortCatalog(SAMPLE_VEHICLES, mildHighway, { sort }).map((i) => i.vehicle.model);

    assert.deepEqual(models("real-desc"), [
      "A6 e-tron Avant",
      "Q6 e-tron quattro",
      "IONIQ 6 Long Range",
      "ID.3 PRO S",
      "Enyaq 85",
      "Corsa Electric",
      "ë-Berlingo",
    ]);

    assert.deepEqual(models("wltp-desc"), [
      "A6 e-tron Avant",
      "Q6 e-tron quattro",
      "IONIQ 6 Long Range",
      "Enyaq 85",
      "ID.3 PRO S",
      "Corsa Electric",
      "ë-Berlingo",
    ]);

    assert.deepEqual(models("dc-desc"), [
      "A6 e-tron Avant",
      "Q6 e-tron quattro",
      "IONIQ 6 Long Range",
      "ID.3 PRO S",
      "Enyaq 85",
      "ë-Berlingo",
      "Corsa Electric",
    ]);

    assert.deepEqual(models("cons-asc"), [
      "IONIQ 6 Long Range",
      "Corsa Electric",
      "A6 e-tron Avant",
      "ID.3 PRO S",
      "Enyaq 85",
      "Q6 e-tron quattro",
      "ë-Berlingo",
    ]);

    assert.deepEqual(models("bat-desc"), [
      "A6 e-tron Avant",
      "Q6 e-tron quattro",
      "ID.3 PRO S",
      "Enyaq 85",
      "IONIQ 6 Long Range",
      "Corsa Electric",
      "ë-Berlingo",
    ]);

    assert.deepEqual(models("name-asc"), [
      "A6 e-tron Avant",
      "Q6 e-tron quattro",
      "ë-Berlingo",
      "IONIQ 6 Long Range",
      "Corsa Electric",
      "Enyaq 85",
      "ID.3 PRO S",
    ]);
  });
});

describe("paginateItems and full DE catalog smoke test", () => {
  it("paginates slices accurately with default perPage=18 and clamps out-of-range pages", () => {
    const items = Array.from({ length: 40 }, (_, i) => i + 1);

    const p1 = paginateItems(items, 1);
    assert.equal(p1.page, 1);
    assert.equal(p1.totalPages, 3);
    assert.equal(p1.totalItems, 40);
    assert.equal(p1.items.length, 18);
    assert.equal(p1.items[0], 1);
    assert.equal(p1.items[17], 18);

    const p3 = paginateItems(items, 3, 18);
    assert.equal(p3.page, 3);
    assert.deepEqual(p3.items, [37, 38, 39, 40]);

    // Clamps below 1 and above totalPages
    assert.equal(paginateItems(items, 0, 18).page, 1);
    assert.equal(paginateItems(items, -5, 18).page, 1);
    assert.equal(paginateItems(items, Number.NaN, 18).page, 1);
    assert.equal(paginateItems(items, 99, 18).page, 3);
    assert.deepEqual(paginateItems(items, 99, 18).items, [37, 38, 39, 40]);

    // Empty input returns 1 empty page
    assert.deepEqual(paginateItems([], 2, 18), {
      items: [],
      page: 1,
      totalPages: 1,
      totalItems: 0,
    });
  });

  it("filters, sorts, and paginates the real data/ev-models.json dataset cleanly", () => {
    const raw = JSON.parse(readFileSync(new URL("../data/ev-models.json", import.meta.url), "utf8"));
    const vehicles = parseVehicles(raw);
    const mild = { temp: 18, profile: 1.3, soc: 100, reserve: true, rain: false };

    for (const preset of CATALOG_PRESETS) {
      const list = filterAndSortCatalog(vehicles, mild, { preset: preset.id });
      assert.ok(list.length > 0, `expected preset "${preset.id}" to match at least 1 vehicle`);
    }

    const all = filterAndSortCatalog(vehicles, mild);
    const page1 = paginateItems(all, 1, 18);
    assert.equal(page1.items.length, 18);
    assert.equal(page1.totalItems, vehicles.length);
    assert.ok(page1.totalPages > 1);
    assert.ok(page1.items[0].metrics.range >= page1.items[17].metrics.range);
  });
});
