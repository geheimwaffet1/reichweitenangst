import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createCustomVehicle } from "../js/domain.js";
import {
  calculateReachableCities,
  calculateCommuteCheck,
  calculateFastChargeContext,
} from "../js/insights-domain.js";
import { DACH_CITIES, DEFAULT_START_POINT } from "../js/cities.js";

describe("calculateReachableCities", () => {
  it("returns empty collections when range is 0 km or start/cities are missing", () => {
    const zeroRange = calculateReachableCities({
      start: DEFAULT_START_POINT,
      rangeKm: 0,
      returnRangeKm: 0,
      cities: DACH_CITIES,
    });
    assert.deepEqual(zeroRange, {
      allReachable: [],
      highlighted: [],
      mapMarkers: [],
    });

    const missingStart = calculateReachableCities({
      start: null,
      rangeKm: 300,
      returnRangeKm: 150,
      cities: DACH_CITIES,
    });
    assert.deepEqual(missingStart, {
      allReachable: [],
      highlighted: [],
      mapMarkers: [],
    });
  });

  it("classifies cities into return-trip vs one-way using detour factor 1.25 and filters by minRoadKm", () => {
    const sampleCities = [
      { name: "Frankfurt am Main", lat: 50.1109, lng: 8.6821 },
      { name: "Darmstadt", lat: 49.8728, lng: 8.6512 }, // ~33 km road (< 35)
      { name: "Mainz", lat: 50.0012, lng: 8.2763 }, // ~39 km road (>= 35)
      { name: "Mannheim", lat: 49.4875, lng: 8.466 }, // ~89 km road (returnOk for 150)
      { name: "Köln", lat: 50.9375, lng: 6.9603 }, // ~191 km road (oneWayOk for 300, not returnOk)
      { name: "Berlin", lat: 52.52, lng: 13.405 }, // ~530 km road (unreachable for 300)
    ];

    const res = calculateReachableCities({
      start: DEFAULT_START_POINT,
      rangeKm: 300,
      returnRangeKm: 150,
      cities: sampleCities,
    });

    assert.deepEqual(
      res.allReachable.map((c) => c.name),
      ["Köln", "Mannheim", "Mainz"]
    );

    const koeln = res.allReachable.find((c) => c.name === "Köln");
    assert.equal(koeln.oneWayOk, true);
    assert.equal(koeln.returnOk, false);
    assert.ok(koeln.roadKm >= 188 && koeln.roadKm <= 194, `expected ~191 km, got ${koeln.roadKm}`);

    const mannheim = res.allReachable.find((c) => c.name === "Mannheim");
    assert.equal(mannheim.oneWayOk, true);
    assert.equal(mannheim.returnOk, true);
    assert.ok(mannheim.roadKm >= 86 && mannheim.roadKm <= 92, `expected ~89 km, got ${mannheim.roadKm}`);

    const stricter = calculateReachableCities({
      start: DEFAULT_START_POINT,
      rangeKm: 300,
      returnRangeKm: 150,
      cities: sampleCities,
      minRoadKm: 50,
    });
    assert.deepEqual(
      stricter.allReachable.map((c) => c.name),
      ["Köln", "Mannheim"]
    );
  });

  it("caps highlighted chips with a mix of return-trip and one-way destinations and caps map markers", () => {
    const res = calculateReachableCities({
      start: DEFAULT_START_POINT,
      rangeKm: 380,
      returnRangeKm: 190,
      cities: DACH_CITIES,
      maxHighlightChips: 8,
      maxMapMarkers: 22,
    });

    assert.ok(res.allReachable.length > 22);
    assert.equal(res.highlighted.length, 8);
    assert.equal(res.mapMarkers.length, 22);

    assert.ok(res.highlighted.some((c) => c.returnOk), "expected return-trip cities in highlights");
    assert.ok(res.highlighted.some((c) => !c.returnOk), "expected far one-way cities in highlights");

    const markerNames = new Set(res.mapMarkers.map((c) => c.name));
    for (const chip of res.highlighted) {
      assert.ok(markerNames.has(chip.name), `highlighted city ${chip.name} should have a map marker`);
    }
  });

  it("derives returnRangeKm as half rangeKm when omitted and fills highlight chips even if all cities are return-trip", () => {
    const res = calculateReachableCities({
      start: DEFAULT_START_POINT,
      rangeKm: 200,
      cities: DACH_CITIES,
      maxHighlightChips: 6,
    });
    assert.ok(res.allReachable.length > 0);
    for (const city of res.allReachable) {
      assert.equal(city.returnOk, city.roadKm <= 100);
    }

    const allReturn = calculateReachableCities({
      start: DEFAULT_START_POINT,
      rangeKm: 200,
      returnRangeKm: 200,
      cities: DACH_CITIES,
      maxHighlightChips: 6,
    });
    assert.equal(allReturn.highlighted.length, Math.min(6, allReturn.allReachable.length));
    assert.ok(allReturn.highlighted.every((c) => c.returnOk));
  });
});

describe("calculateCommuteCheck", () => {
  it("returns zeros when range or daily distance is zero or negative", () => {
    assert.deepEqual(calculateCommuteCheck(0, 45), {
      days: 0,
      fullDays: 0,
      hasPartialDay: false,
      percentOfDay: 0,
    });
    assert.deepEqual(calculateCommuteCheck(250, 0), {
      days: 0,
      fullDays: 0,
      hasPartialDay: false,
      percentOfDay: 0,
    });
  });

  it("computes fractional coverage for ranges shorter than one daily commute", () => {
    const partial = calculateCommuteCheck(20, 45);
    assert.ok(Math.abs(partial.days - 20 / 45) < 1e-9);
    assert.equal(partial.fullDays, 0);
    assert.equal(partial.hasPartialDay, true);
    assert.equal(partial.percentOfDay, 44);

    const tiny = calculateCommuteCheck(10, 45);
    assert.equal(tiny.fullDays, 0);
    assert.equal(tiny.hasPartialDay, false);
    assert.equal(tiny.percentOfDay, 22);
  });

  it("computes multi-day commute totals and partial-day indicator", () => {
    const exact = calculateCommuteCheck(225, 45);
    assert.equal(exact.days, 5);
    assert.equal(exact.fullDays, 5);
    assert.equal(exact.hasPartialDay, false);
    assert.equal(exact.percentOfDay, 500);

    const withPartial = calculateCommuteCheck(312, 45);
    assert.ok(Math.abs(withPartial.days - 312 / 45) < 1e-9);
    assert.equal(withPartial.fullDays, 6);
    assert.equal(withPartial.hasPartialDay, true);
    assert.equal(withPartial.percentOfDay, 693);

    const belowPartialThreshold = calculateCommuteCheck(235, 45);
    assert.equal(belowPartialThreshold.fullDays, 5);
    assert.equal(belowPartialThreshold.hasPartialDay, false);
    assert.equal(belowPartialThreshold.percentOfDay, 522);
  });
});

describe("calculateFastChargeContext", () => {
  it("computes 10->80% charging duration, added range, and 1-stop range for DC vehicles", () => {
    const id3 = {
      batteryNetKwh: 77,
      dcMaxKw: 135,
      acMaxKw: 11,
      is800v: false,
    };
    const res = calculateFastChargeContext(id3, {
      range: 312,
      realConsumption: 22.2456,
    });

    assert.deepEqual(res, {
      hasDc: true,
      dcMaxKw: 135,
      is800v: false,
      acMaxKw: 11,
      chargeMin: 36,
      addedKm: 242,
      oneStopKm: 554,
    });
  });

  it("clamps charge duration to 14..60 minutes and enforces the 25 kW average DC floor", () => {
    const ultraFast = calculateFastChargeContext(
      { batteryNetKwh: 50, dcMaxKw: 350, acMaxKw: 22, is800v: true },
      { range: 260, realConsumption: 17.5 }
    );
    assert.equal(ultraFast.hasDc, true);
    assert.equal(ultraFast.is800v, true);
    assert.equal(ultraFast.chargeMin, 14);
    assert.equal(ultraFast.addedKm, 200);
    assert.equal(ultraFast.oneStopKm, 460);

    const slowSmall = calculateFastChargeContext(
      { batteryNetKwh: 26.8, dcMaxKw: 30, acMaxKw: 7.4, is800v: false },
      { range: 180, realConsumption: 13.4 }
    );
    assert.equal(slowSmall.chargeMin, 45);
    assert.equal(slowSmall.addedKm, 140);
    assert.equal(slowSmall.oneStopKm, 320);

    const slowLarge = calculateFastChargeContext(
      { batteryNetKwh: 100, dcMaxKw: 50, acMaxKw: 11, is800v: false },
      { range: 350, realConsumption: 20 }
    );
    assert.equal(slowLarge.chargeMin, 60);
    assert.equal(slowLarge.addedKm, 350);
    assert.equal(slowLarge.oneStopKm, 700);
  });

  it("returns a clean fallback when dcMaxKw is missing or zero", () => {
    const noDc = calculateFastChargeContext(
      { batteryNetKwh: 46, dcMaxKw: null, acMaxKw: 11, is800v: false },
      { range: 240, realConsumption: 16.5 }
    );
    assert.deepEqual(noDc, {
      hasDc: false,
      dcMaxKw: null,
      is800v: false,
      acMaxKw: 11,
      chargeMin: null,
      addedKm: null,
      oneStopKm: null,
    });

    const zeroDc = calculateFastChargeContext(
      { batteryNetKwh: 46, dcMaxKw: 0, acMaxKw: null, is800v: false },
      { range: 240, realConsumption: 16.5 }
    );
    assert.equal(zeroDc.hasDc, false);
    assert.equal(zeroDc.dcMaxKw, null);
    assert.equal(zeroDc.acMaxKw, null);
    assert.equal(zeroDc.chargeMin, null);
    assert.equal(zeroDc.oneStopKm, null);

    const customFallback = calculateFastChargeContext(createCustomVehicle(), {
      range: 280,
      realConsumption: 20.5,
    });
    assert.deepEqual(customFallback, {
      hasDc: false,
      dcMaxKw: null,
      is800v: false,
      acMaxKw: null,
      chargeMin: null,
      addedKm: null,
      oneStopKm: null,
    });
  });
});
