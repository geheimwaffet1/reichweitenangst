import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DETOUR_FACTOR,
  SLOT_COLORS,
  WEATHER_SCENARIOS,
  PROFILE_FACTORS,
  getProfileLabel,
  formatWeatherStatus,
  formatHeaderConditions,
  formatConditionsSummary,
  estimateChargeMinutes,
  matchesVehicleQuery,
  temperatureFactor,
  calculateMetrics,
  parseVehicles,
  pickDefaultVehicle,
  getQuickStartVehicles,
  createCustomVehicle,
  haversineKm,
  findNearestCity,
  searchCities,
  searchVehicles,
} from "../js/domain.js";
import { DACH_CITIES, DEFAULT_START_POINT } from "../js/cities.js";

describe("domain constants and temperatureFactor", () => {
  it("exports canonical constants for detour factor, slot colors, weather scenarios, and driving profiles", () => {
    assert.equal(DETOUR_FACTOR, 1.25);
    assert.deepEqual(SLOT_COLORS, ["#059669", "#2563eb", "#d97706"]);
    assert.equal(WEATHER_SCENARIOS.mild.temp, 18);
    assert.equal(WEATHER_SCENARIOS.summer.temp, 32);
    assert.equal(WEATHER_SCENARIOS.winter.temp, 0);
    assert.equal(WEATHER_SCENARIOS.frost.temp, -10);
    assert.equal(PROFILE_FACTORS.city.value, 1.0);
    assert.equal(PROFILE_FACTORS.country.value, 1.1);
    assert.equal(PROFILE_FACTORS.highway120.value, 1.3);
    assert.equal(PROFILE_FACTORS.highway150.value, 1.6);
  });

  it("maps driving profile factors to canonical German labels via getProfileLabel", () => {
    assert.equal(getProfileLabel(1.0), "Stadt");
    assert.equal(getProfileLabel(1.1), "Landstraße");
    assert.equal(getProfileLabel(1.3), "Autobahn 120 km/h");
    assert.equal(getProfileLabel(1.6), "Autobahn 150 km/h");
    assert.equal(getProfileLabel(9.9), "Autobahn");
  });

  it("formats weather status, header conditions, and catalog condition summaries from WEATHER_SCENARIOS", () => {
    assert.equal(formatWeatherStatus("live", 14), "Aktuell, 14 °C");
    assert.equal(formatWeatherStatus("winter", 0), "Winter, 0 °C");
    assert.equal(formatWeatherStatus("custom", 7), "Manuell, 7 °C");

    assert.equal(
      formatHeaderConditions({ profile: 1.3, temp: 14, rain: false, soc: 100 }),
      "Autobahn 120 km/h · 14 °C · 100 %"
    );
    assert.equal(
      formatHeaderConditions({ profile: 1.6, temp: 0, rain: true, soc: 80 }),
      "Autobahn 150 km/h · 0 °C · Regen · 80 %"
    );

    assert.equal(
      formatConditionsSummary({
        profile: 1.3,
        weatherScenario: "live",
        temp: 14,
        rain: false,
        soc: 100,
        reserve: true,
      }),
      "Autobahn 120 km/h, Aktuell 14 °C, 100 % Ladestand (inkl. 10 % Reserve)"
    );
    assert.equal(
      formatConditionsSummary({
        profile: 1.0,
        weatherScenario: "winter",
        temp: 0,
        rain: true,
        soc: 80,
        reserve: false,
      }),
      "Stadt, Winter 0 °C, Regen/Gegenwind, 80 % Ladestand (ohne Reserve)"
    );
    assert.equal(
      formatConditionsSummary({
        profile: 1.1,
        weatherScenario: "custom",
        temp: 5,
        rain: false,
        soc: 90,
        reserve: true,
      }),
      "Landstraße, 5 °C, 90 % Ladestand (inkl. 10 % Reserve)"
    );
  });

  it("estimates 10-80% DC charge duration via estimateChargeMinutes", () => {
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 77, dcMaxKw: 135 }), 36);
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 94.9, dcMaxKw: 270 }), 22);
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 26.8, dcMaxKw: 30 }), 45);
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 40, dcMaxKw: 350 }), 14);
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 120, dcMaxKw: 50 }), 60);
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 65, dcMaxKw: null }), null);
    assert.equal(estimateChargeMinutes({ batteryNetKwh: 65, dcMaxKw: 0 }), null);
    assert.equal(estimateChargeMinutes(null), null);
  });

  it("returns 1.0 in the neutral temperature band (20..25 °C)", () => {
    assert.equal(temperatureFactor(20), 1);
    assert.equal(temperatureFactor(22.5), 1);
    assert.equal(temperatureFactor(25), 1);
  });

  it("increases consumption by 1.2% per degree below 20 °C", () => {
    assert.ok(Math.abs(temperatureFactor(18) - 1.024) < 1e-9);
    assert.ok(Math.abs(temperatureFactor(0) - 1.24) < 1e-9);
    assert.ok(Math.abs(temperatureFactor(-10) - 1.36) < 1e-9);
  });

  it("increases consumption by 0.8% per degree above 25 °C", () => {
    assert.ok(Math.abs(temperatureFactor(30) - 1.04) < 1e-9);
    assert.ok(Math.abs(temperatureFactor(32) - 1.056) < 1e-9);
  });
});

describe("calculateMetrics", () => {
  const id3ProS = {
    batteryNetKwh: 77,
    wltpConsumptionKwh100km: 13.8,
  };

  it("computes baseline range and return range in neutral conditions without reserve", () => {
    const m = calculateMetrics(id3ProS, {
      temp: 20,
      profile: 1.0,
      soc: 100,
      reserve: false,
      rain: false,
    });
    assert.equal(m.range, 558);
    assert.equal(m.returnRange, 279);
    assert.ok(Math.abs(m.realConsumption - 13.8) < 1e-6);
    assert.ok(Math.abs(m.usableEnergy - 77) < 1e-6);
  });

  it("applies driving profile, winter temperature factor, and 10% reserve", () => {
    const m = calculateMetrics(id3ProS, {
      temp: 0,
      profile: 1.3,
      soc: 100,
      reserve: true,
      rain: false,
    });
    assert.equal(m.range, 312);
    assert.equal(m.returnRange, 156);
    assert.ok(Math.abs(m.realConsumption - 22.2456) < 1e-4);
    assert.ok(Math.abs(m.usableEnergy - 69.3) < 1e-6);
  });

  it("applies +8% rain/headwind consumption surcharge", () => {
    const m = calculateMetrics(id3ProS, {
      temp: 0,
      profile: 1.3,
      soc: 100,
      reserve: true,
      rain: true,
    });
    assert.equal(m.range, 288);
    assert.equal(m.returnRange, 144);
    assert.ok(Math.abs(m.realConsumption - 24.025248) < 1e-4);
  });

  it("handles Autobahn 150, frost, and partial state of charge", () => {
    const m = calculateMetrics(id3ProS, {
      temp: -10,
      profile: 1.6,
      soc: 80,
      reserve: true,
      rain: false,
    });
    assert.equal(m.range, 179);
    assert.equal(m.returnRange, 90);
    assert.ok(Math.abs(m.usableEnergy - 53.9) < 1e-6);
  });

  it("returns 0 km and 0 kWh when state of charge is at or below reserve", () => {
    const atReserve = calculateMetrics(id3ProS, { temp: 18, profile: 1.3, soc: 10, reserve: true });
    assert.equal(atReserve.range, 0);
    assert.equal(atReserve.returnRange, 0);
    assert.equal(atReserve.usableEnergy, 0);

    const belowReserve = calculateMetrics(id3ProS, { temp: 18, profile: 1.3, soc: 5, reserve: 10 });
    assert.equal(belowReserve.range, 0);
    assert.equal(belowReserve.returnRange, 0);
    assert.equal(belowReserve.usableEnergy, 0);
  });
});

describe("parseVehicles and pickDefaultVehicle", () => {
  const samplePayload = {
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
      ["Audi", "A6 e-tron Avant", 2024, 2025, 94.9, 700, 13.6, 270, 11, true, "Limousine", "RWD", 350, true],
      ["Volkswagen", "ID.3 PRO S", 2023, 2025, 77, 559, 13.8, 135, 11, false, "Kompakt / Kleinwagen", "RWD", 150, null],
      ["Opel", "Corsa Electric", 2026, 2026, 46, 357, 12.9, null, 11, false, "Sonstige", null, null, null],
    ],
  };

  it("parses ev-models.json rows into normalized Fahrzeugvariante objects", () => {
    const vehicles = parseVehicles(samplePayload);
    assert.equal(vehicles.length, 3);

    assert.equal(vehicles[0].id, "v-0");
    assert.equal(vehicles[0].make, "Audi");
    assert.equal(vehicles[0].model, "A6 e-tron Avant");
    assert.equal(vehicles[0].yearMin, 2024);
    assert.equal(vehicles[0].yearMax, 2025);
    assert.equal(vehicles[0].years, "2024–2025");
    assert.equal(vehicles[0].batteryNetKwh, 94.9);
    assert.equal(vehicles[0].wltpRangeKm, 700);
    assert.equal(vehicles[0].wltpConsumptionKwh100km, 13.6);
    assert.equal(vehicles[0].dcMaxKw, 270);
    assert.equal(vehicles[0].acMaxKw, 11);
    assert.equal(vehicles[0].is800v, true);
    assert.equal(vehicles[0].bodyStyle, "Limousine");
    assert.equal(vehicles[0].drivetrain, "RWD");
    assert.equal(vehicles[0].powerKw, 350);
    assert.equal(vehicles[0].heatPump, true);
    assert.equal(vehicles[0].isCustom, false);

    assert.equal(vehicles[2].years, "2026");
    assert.equal(vehicles[2].dcMaxKw, null);
    assert.equal(vehicles[2].drivetrain, null);
    assert.equal(vehicles[2].powerKw, null);
    assert.equal(vehicles[2].heatPump, null);
  });

  it("picks VW ID.3 PRO S as default vehicle, with VW and first-entry fallbacks", () => {
    const vehicles = parseVehicles(samplePayload);
    assert.equal(pickDefaultVehicle(vehicles).model, "ID.3 PRO S");

    const withoutId3 = [vehicles[0], { ...vehicles[1], model: "ID.7 Pro" }];
    assert.equal(pickDefaultVehicle(withoutId3).model, "ID.7 Pro");

    const withoutVw = [vehicles[0], vehicles[2]];
    assert.equal(pickDefaultVehicle(withoutVw).make, "Audi");

    assert.equal(pickDefaultVehicle([]), null);
  });

  it("picks curated quick-start vehicles with deduplicated fallback entries", () => {
    const vehicles = [
      { id: "v-1", make: "Audi", model: "Q6 e-tron", bodyStyle: "SUV" },
      { id: "v-2", make: "Volkswagen", model: "ID.3 PRO S", bodyStyle: "Kompakt" },
      { id: "v-3", make: "Tesla", model: "Model Y Long Range", bodyStyle: "SUV" },
      { id: "v-4", make: "Fiat", model: "500e", bodyStyle: "Kleinwagen" },
    ];
    assert.deepEqual(
      getQuickStartVehicles(vehicles).map(({ vehicle, tag }) => [vehicle.id, tag]),
      [
        ["v-2", "Kompakt"],
        ["v-3", "SUV"],
        ["v-4", "Stadt"],
      ]
    );

    const partial = [
      { id: "v-1", make: "Audi", model: "Q6 e-tron", bodyStyle: "SUV" },
      { id: "v-2", make: "Volkswagen", model: "ID.3 PRO S", bodyStyle: "Kompakt" },
      { id: "v-5", make: "Opel", model: "Corsa Electric", bodyStyle: "" },
    ];
    assert.deepEqual(
      getQuickStartVehicles(partial).map(({ vehicle, tag }) => [vehicle.id, tag]),
      [
        ["v-2", "Kompakt"],
        ["v-1", "SUV"],
        ["v-5", "Beispiel"],
      ]
    );

    assert.deepEqual(getQuickStartVehicles([]), []);
  });
});

describe("createCustomVehicle", () => {
  it("creates an Eigenes Fahrzeug with defaults, null DC/AC, and derived WLTP range", () => {
    const custom = createCustomVehicle();
    assert.equal(custom.id, "custom");
    assert.equal(custom.make, "Eigenes Fahrzeug");
    assert.equal(custom.isCustom, true);
    assert.equal(custom.batteryNetKwh, 65);
    assert.equal(custom.wltpConsumptionKwh100km, 15.5);
    assert.equal(custom.wltpRangeKm, 419);
    assert.equal(custom.dcMaxKw, null);
    assert.equal(custom.acMaxKw, null);
  });

  it("applies custom battery, consumption, and optional DC/AC values and works with calculateMetrics", () => {
    const custom = createCustomVehicle({
      batteryNetKwh: 80,
      wltpConsumptionKwh100km: 16,
      dcMaxKw: 175,
      acMaxKw: 22,
    });
    assert.equal(custom.wltpRangeKm, 500);
    assert.equal(custom.dcMaxKw, 175);
    assert.equal(custom.acMaxKw, 22);
    const m = calculateMetrics(custom, { temp: 22, profile: 1.0, soc: 100, reserve: false });
    assert.equal(m.range, 500);
    assert.equal(m.returnRange, 250);
  });
});

describe("DACH_CITIES, haversineKm, findNearestCity, and searchCities", () => {
  it("provides the curated DACH cities list with Frankfurt am Main as default startpoint", () => {
    assert.ok(DACH_CITIES.length >= 65);
    assert.equal(DEFAULT_START_POINT.name, "Frankfurt am Main");
    assert.equal(typeof DEFAULT_START_POINT.lat, "number");
    assert.equal(typeof DEFAULT_START_POINT.lng, "number");
  });

  it("computes accurate great-circle distance with haversineKm", () => {
    assert.equal(haversineKm(50.1109, 8.6821, 50.1109, 8.6821), 0);
    const ffmToBerlin = haversineKm(50.1109, 8.6821, 52.52, 13.405);
    assert.ok(ffmToBerlin > 420 && ffmToBerlin < 428, `expected ~424 km, got ${ffmToBerlin}`);
  });

  it("finds nearest city directly within 22 km, prefixes 'Bei ' further out, and falls back to coords when empty", () => {
    const nearFfm = findNearestCity(50.12, 8.68, DACH_CITIES);
    assert.equal(nearFfm.city.name, "Frankfurt am Main");
    assert.equal(nearFfm.label, "Frankfurt am Main");
    assert.ok(nearFfm.distanceKm < 2);

    const ruralFulda = findNearestCity(50.5558, 9.6808, DACH_CITIES);
    assert.ok(ruralFulda.distanceKm >= 22);
    assert.ok(ruralFulda.label.startsWith("Bei "));

    const emptyFallback = findNearestCity(50.1109, 8.6821, []);
    assert.equal(emptyFallback.city, null);
    assert.equal(emptyFallback.label, "50.11, 8.68");
  });

  it("searches DACH cities case-insensitively, prioritizes prefix matches, and enforces limit", () => {
    const defaultList = searchCities(DACH_CITIES, "", 5);
    assert.equal(defaultList.length, 5);
    assert.equal(defaultList[0].name, "Frankfurt am Main");

    const muen = searchCities(DACH_CITIES, "  MÜN  ", 10);
    assert.deepEqual(
      muen.map((c) => c.name),
      ["München", "Münster"]
    );

    const ham = searchCities(DACH_CITIES, "ham", 5);
    assert.equal(ham[0].name, "Hamburg");

    const burgLimited = searchCities(DACH_CITIES, "burg", 4);
    assert.equal(burgLimited.length, 4);
  });
});

describe("searchVehicles and real catalog smoke check", () => {
  const sampleVehicles = parseVehicles({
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
      ["Audi", "Q6 e-tron quattro", 2024, 2025, 94.9, 625, 15.2, 270, 11, true, "SUV / Crossover", "AWD", 285, true],
      ["Volkswagen", "ID.3 PRO S", 2023, 2025, 77, 559, 13.8, 135, 11, false, "Kompakt / Kleinwagen", "RWD", 150, null],
      ["Tesla", "Model Y Long Range", 2023, 2025, 75, 533, 14.1, 250, 11, false, "SUV / Crossover", "AWD", 378, true],
      ["Maserati", "GranCabrio Folgore", 2025, 2025, 83, 450, 18.4, 270, 11, true, "Coupé / Cabrio", "AWD", 900, true],
    ],
  });

  it("matches multi-token queries case-insensitively via matchesVehicleQuery and searchVehicles", () => {
    assert.equal(matchesVehicleQuery(sampleVehicles[1], "volkswagen pro s"), true);
    assert.equal(matchesVehicleQuery(sampleVehicles[1], "audi"), false);
    assert.equal(matchesVehicleQuery(sampleVehicles[0], ""), true);
    assert.equal(matchesVehicleQuery(null, "audi"), false);

    const id3 = searchVehicles(sampleVehicles, "volkswagen pro s", 10);
    assert.deepEqual(
      id3.map((v) => v.model),
      ["ID.3 PRO S"]
    );

    const suvAwd = searchVehicles(sampleVehicles, "suv awd", 10);
    assert.deepEqual(
      suvAwd.map((v) => v.make),
      ["Audi", "Tesla"]
    );

    assert.deepEqual(searchVehicles(sampleVehicles, "nonexistent", 10), []);
  });

  it("prioritizes popular German-market makes when query is empty and respects limit", () => {
    const defaults = searchVehicles(sampleVehicles, "", 2);
    assert.equal(defaults.length, 2);
    assert.ok(!defaults.some((v) => v.make === "Maserati"));
  });

  it("parses data/ev-models.json cleanly and calculates valid metrics for default vehicle", () => {
    const raw = JSON.parse(readFileSync(new URL("../data/ev-models.json", import.meta.url), "utf8"));
    const vehicles = parseVehicles(raw);
    assert.ok(vehicles.length > 300);

    const def = pickDefaultVehicle(vehicles);
    assert.ok(def);
    assert.equal(def.make, "Volkswagen");
    assert.ok(def.model.toLowerCase().includes("id.3 pro s"));

    const m = calculateMetrics(def, { temp: 18, profile: 1.3, soc: 100, reserve: true, rain: false });
    assert.ok(Number.isFinite(m.range) && m.range > 200);
    assert.equal(m.returnRange, Math.round(m.range / 2));
  });
});
