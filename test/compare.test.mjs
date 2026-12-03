import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createCustomVehicle } from "../js/domain.js";
import {
  MAX_COMPARE_VEHICLES,
  addVehicleToCompare,
  removeVehicleFromCompare,
  focusCompareVehicle,
  computeRangeDelta,
  buildComparisonRows,
} from "../js/compare-domain.js";

describe("addVehicleToCompare", () => {
  it("adds up to MAX_COMPARE_VEHICLES (3) distinct Fahrzeugvarianten and focuses each newly added entry", () => {
    assert.equal(MAX_COMPARE_VEHICLES, 3);

    const initial = { selectedIds: ["v-1"], focusedId: "v-1" };
    const step2 = addVehicleToCompare(initial, "v-2");
    assert.equal(step2.status, "added");
    assert.deepEqual(step2.selectedIds, ["v-1", "v-2"]);
    assert.equal(step2.focusedId, "v-2");
    // Input state must not be mutated
    assert.deepEqual(initial.selectedIds, ["v-1"]);

    const step3 = addVehicleToCompare(step2, "v-3");
    assert.equal(step3.status, "added");
    assert.deepEqual(step3.selectedIds, ["v-1", "v-2", "v-3"]);
    assert.equal(step3.focusedId, "v-3");
  });

  it("adds a Fahrzeugvariante into an empty Vergleichsliste and sets focusedId to the new entry", () => {
    const empty = { selectedIds: [], focusedId: null };
    const res = addVehicleToCompare(empty, "v-1");
    assert.equal(res.status, "added");
    assert.deepEqual(res.selectedIds, ["v-1"]);
    assert.equal(res.focusedId, "v-1");
    assert.deepEqual(empty.selectedIds, []);
  });

  it("focuses an already-selected Fahrzeugvariante without creating duplicates", () => {
    const state = { selectedIds: ["v-1", "v-2"], focusedId: "v-2" };
    const res = addVehicleToCompare(state, "v-1");
    assert.equal(res.status, "already-selected");
    assert.deepEqual(res.selectedIds, ["v-1", "v-2"]);
    assert.equal(res.focusedId, "v-1");
  });

  it("rejects a 4th vehicle with status 'full' by default and replaces the first slot when replaceFirstIfFull is true", () => {
    const fullState = { selectedIds: ["v-1", "v-2", "v-3"], focusedId: "v-2" };

    const rejected = addVehicleToCompare(fullState, "v-4");
    assert.equal(rejected.status, "full");
    assert.deepEqual(rejected.selectedIds, ["v-1", "v-2", "v-3"]);
    assert.equal(rejected.focusedId, "v-2");

    const replaced = addVehicleToCompare(fullState, "v-4", { replaceFirstIfFull: true });
    assert.equal(replaced.status, "replaced");
    assert.equal(replaced.replacedId, "v-1");
    assert.deepEqual(replaced.selectedIds, ["v-4", "v-2", "v-3"]);
    assert.equal(replaced.focusedId, "v-4");
    assert.deepEqual(fullState.selectedIds, ["v-1", "v-2", "v-3"]);
  });
});

describe("removeVehicleFromCompare and focusCompareVehicle", () => {
  it("removes a vehicle while preserving focus on another active vehicle, and falls back to the first slot when removing the focused one", () => {
    const state = { selectedIds: ["v-1", "v-2", "v-3"], focusedId: "v-2" };

    const keepFocus = removeVehicleFromCompare(state, "v-3");
    assert.equal(keepFocus.status, "removed");
    assert.deepEqual(keepFocus.selectedIds, ["v-1", "v-2"]);
    assert.equal(keepFocus.focusedId, "v-2");

    const fallbackFocus = removeVehicleFromCompare(keepFocus, "v-2");
    assert.equal(fallbackFocus.status, "removed");
    assert.deepEqual(fallbackFocus.selectedIds, ["v-1"]);
    assert.equal(fallbackFocus.focusedId, "v-1");
  });

  it("removes the last active vehicle to an empty Vergleichsliste and reports 'not-found' for unknown IDs", () => {
    const single = { selectedIds: ["v-1"], focusedId: "v-1" };
    const emptied = removeVehicleFromCompare(single, "v-1");
    assert.equal(emptied.status, "removed");
    assert.deepEqual(emptied.selectedIds, []);
    assert.equal(emptied.focusedId, null);
    // Input state must not be mutated
    assert.deepEqual(single.selectedIds, ["v-1"]);

    const missingFromEmpty = removeVehicleFromCompare(emptied, "v-1");
    assert.equal(missingFromEmpty.status, "not-found");
    assert.deepEqual(missingFromEmpty.selectedIds, []);
    assert.equal(missingFromEmpty.focusedId, null);

    const missing = removeVehicleFromCompare({ selectedIds: ["v-1", "v-2"], focusedId: "v-2" }, "v-99");
    assert.equal(missing.status, "not-found");
    assert.deepEqual(missing.selectedIds, ["v-1", "v-2"]);
    assert.equal(missing.focusedId, "v-2");
  });

  it("switches focusedId only to an active vehicle in the Vergleichsliste", () => {
    const state = { selectedIds: ["v-1", "v-2"], focusedId: "v-1" };

    const focused = focusCompareVehicle(state, "v-2");
    assert.equal(focused.focusedId, "v-2");
    assert.deepEqual(focused.selectedIds, ["v-1", "v-2"]);

    const ignored = focusCompareVehicle(focused, "v-99");
    assert.equal(ignored.focusedId, "v-2");
    assert.deepEqual(ignored.selectedIds, ["v-1", "v-2"]);
  });
});

describe("computeRangeDelta", () => {
  it("returns null when fewer than 2 entries are provided", () => {
    assert.equal(computeRangeDelta([]), null);
    assert.equal(
      computeRangeDelta([{ vehicle: { id: "v-1" }, metrics: { range: 350 } }]),
      null
    );
  });

  it("identifies leader, trailer, and range difference in km without mutating input", () => {
    const entries = [
      { vehicle: { id: "v-1", make: "VW", model: "ID.3" }, metrics: { range: 340 } },
      { vehicle: { id: "v-2", make: "Tesla", model: "Model 3" }, metrics: { range: 465 } },
      { vehicle: { id: "v-3", make: "Fiat", model: "500e" }, metrics: { range: 210 } },
    ];

    const delta = computeRangeDelta(entries);
    assert.equal(delta.leader.vehicle.id, "v-2");
    assert.equal(delta.trailer.vehicle.id, "v-3");
    assert.equal(delta.diffKm, 255);
    assert.equal(entries[0].vehicle.id, "v-1");

    const tied = computeRangeDelta([
      { vehicle: { id: "a" }, metrics: { range: 300 } },
      { vehicle: { id: "b" }, metrics: { range: 300 } },
    ]);
    assert.equal(tied.diffKm, 0);
    assert.equal(tied.leader.vehicle.id, "a");
    assert.equal(tied.trailer.vehicle.id, "b");
  });
});

describe("buildComparisonRows", () => {
  const carA = {
    id: "v-a",
    make: "Hyundai",
    model: "IONIQ 6",
    years: "2023–2025",
    batteryNetKwh: 80,
    wltpRangeKm: 560,
    wltpConsumptionKwh100km: 14.0,
    dcMaxKw: 240,
    acMaxKw: 11,
    is800v: true,
    bodyStyle: "Limousine",
    drivetrain: "RWD",
    powerKw: 210,
  };

  const carB = {
    id: "v-b",
    make: "Peugeot",
    model: "e-208",
    years: "2024–2025",
    batteryNetKwh: 50,
    wltpRangeKm: 350,
    wltpConsumptionKwh100km: 14.0,
    dcMaxKw: 100,
    acMaxKw: 11,
    is800v: false,
    bodyStyle: "Kompakt / Kleinwagen",
    drivetrain: "FWD",
    powerKw: 115,
  };

  const carC = {
    id: "v-c",
    make: "Test",
    model: "Big SUV",
    years: "2025",
    batteryNetKwh: 100,
    wltpRangeKm: 500,
    wltpConsumptionKwh100km: 20.0,
    dcMaxKw: null,
    acMaxKw: 11,
    is800v: false,
    bodyStyle: "SUV / Crossover",
    drivetrain: "AWD",
    powerKw: null,
  };

  const conditions = { temp: 18, profile: 1.3, soc: 100, reserve: true, rain: false };

  it("builds all 13 comparison rows with accurate metrics and bestIndices for max, min, ties, and unavailable values", () => {
    const rows = buildComparisonRows([carA, carB, carC], conditions);
    assert.equal(rows.length, 13);

    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));

    // Reale Reichweite (aktuell): 386, 241, 338 -> max is index 0
    assert.deepEqual(byId.rangeNow.cells.map((c) => c.value), [386, 241, 338]);
    assert.deepEqual([...byId.rangeNow.bestIndices], [0]);
    assert.equal(byId.rangeNow.cells[0].isBest, true);
    assert.equal(byId.rangeNow.cells[1].isBest, false);

    // Hin & Zurück: 193, 121, 169 -> max is index 0
    assert.deepEqual(byId.returnRange.cells.map((c) => c.value), [193, 121, 169]);
    assert.deepEqual([...byId.returnRange.bestIndices], [0]);

    // 1-Stopp-Reichweite: 686, 429, null -> max is index 0, null formatted as "k. A."
    assert.deepEqual(byId.oneStopRange.cells.map((c) => c.value), [686, 429, null]);
    assert.equal(byId.oneStopRange.cells[2].formatted, "k. A.");
    assert.deepEqual([...byId.oneStopRange.bestIndices], [0]);

    // Autobahn 120 · Mild / Winter / Frost
    assert.deepEqual(byId.highwayMild.cells.map((c) => c.value), [386, 241, 338]);
    assert.deepEqual(byId.highwayWinter.cells.map((c) => c.value), [319, 199, 279]);
    assert.deepEqual(byId.highwayFrost.cells.map((c) => c.value), [291, 182, 255]);
    assert.deepEqual([...byId.highwayWinter.bestIndices], [0]);
    assert.deepEqual([...byId.highwayFrost.bestIndices], [0]);

    // Realer Verbrauch (aktuell): carA & carB tie at 18.6368 < carC 26.624 -> min bestIndices = [0, 1]
    assert.deepEqual([...byId.realConsumption.bestIndices], [0, 1]);
    assert.equal(byId.realConsumption.cells[0].isBest, true);
    assert.equal(byId.realConsumption.cells[1].isBest, true);
    assert.equal(byId.realConsumption.cells[2].isBest, false);

    // WLTP-Reichweite: 560, 350, 500 -> max is index 0
    assert.deepEqual([...byId.wltpRange.bestIndices], [0]);

    // Akku netto: 80, 50, 100 -> max is index 2
    assert.deepEqual([...byId.batteryNet.bestIndices], [2]);

    // DC-Peak: 240, 100, null -> max is index 0
    assert.deepEqual([...byId.dcMax.bestIndices], [0]);
    assert.equal(byId.dcMax.cells[2].formatted, "k. A.");

    // Ca. Ladezeit 10 -> 80 %: 21, 32, null -> min is index 0
    assert.deepEqual(byId.chargeTime.cells.map((c) => c.value), [21, 32, null]);
    assert.equal(byId.chargeTime.cells[0].formatted, "ca. 21 Min.");
    assert.equal(byId.chargeTime.cells[2].formatted, "k. A.");
    assert.deepEqual([...byId.chargeTime.bestIndices], [0]);

    // Karosserie / Antrieb has no best highlighting; Systemleistung highlights max powerKw
    assert.equal(byId.bodyDrivetrain.bestIndices.size, 0);
    assert.equal(byId.bodyDrivetrain.cells[0].formatted, "Limousine · RWD");
    assert.equal(byId.power.direction, "max");
    assert.deepEqual([...byId.power.bestIndices], [0]);
    assert.equal(byId.power.cells[0].isBest, true);
    assert.equal(byId.power.cells[1].isBest, false);
    assert.equal(byId.power.cells[2].isBest, false);
    assert.equal(byId.power.cells[0].formatted, "210 kW (286 PS)");
    assert.equal(byId.power.cells[2].formatted, "k. A.");
  });

  it("does not highlight any best cell when only 1 vehicle is present, all valid values are equal, or fewer than 2 valid values exist", () => {
    const singleRows = buildComparisonRows([carA], conditions);
    for (const row of singleRows) {
      assert.equal(row.bestIndices.size, 0, `single-vehicle row ${row.id} should have no best highlight`);
    }

    // Two identical cars: all values tie -> no row has >= 2 distinct valid values
    const tieRows = buildComparisonRows([carA, { ...carA, id: "v-a2" }], conditions);
    for (const row of tieRows) {
      assert.equal(row.bestIndices.size, 0, `identical-vehicle row ${row.id} should have no best highlight`);
    }

    // One vehicle with DC/power and one with null DC/power -> only 1 valid value -> no best highlight
    const partialDcRows = buildComparisonRows([carA, carC], conditions);
    const partialById = Object.fromEntries(partialDcRows.map((r) => [r.id, r]));
    assert.equal(partialById.dcMax.bestIndices.size, 0);
    assert.equal(partialById.chargeTime.bestIndices.size, 0);
    assert.equal(partialById.oneStopRange.bestIndices.size, 0);
    assert.equal(partialById.power.bestIndices.size, 0);
    // Meanwhile batteryNet still highlights carC (100 vs 80)
    assert.deepEqual([...partialById.batteryNet.bestIndices], [1]);
  });

  it("treats Eigenes Fahrzeug as having no DC or power specs so it never beats real cars with fabricated values", () => {
    const custom = createCustomVehicle();
    const rows = buildComparisonRows([carB, custom], conditions);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));

    assert.equal(byId.dcMax.cells[1].value, null);
    assert.equal(byId.dcMax.cells[1].formatted, "k. A.");
    assert.equal(byId.dcMax.bestIndices.size, 0);

    assert.equal(byId.chargeTime.cells[1].value, null);
    assert.equal(byId.chargeTime.cells[1].formatted, "k. A.");
    assert.equal(byId.chargeTime.bestIndices.size, 0);

    assert.equal(byId.oneStopRange.cells[1].value, null);
    assert.equal(byId.oneStopRange.cells[1].formatted, "k. A.");
    assert.equal(byId.oneStopRange.bestIndices.size, 0);

    assert.equal(byId.power.cells[1].value, null);
    assert.equal(byId.power.cells[1].formatted, "k. A.");
    assert.equal(byId.power.bestIndices.size, 0);
  });

  it("applies rain and driving profile to current range while keeping Mild/Winter/Frost at Autobahn 120 dry, and handles empty input", () => {
    assert.deepEqual(buildComparisonRows([], conditions), []);

    const harshCond = { temp: 18, profile: 1.6, soc: 80, reserve: true, rain: true };
    const rows = buildComparisonRows([carA, carB], harshCond);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));

    // At 80% SoC with 10% reserve -> 70% usable: carA usable = 56 kWh
    // Autobahn 150 + rain: cons = 14 * 1.6 * 1.024 * 1.08 = 24.7726 -> range = round(56 / 24.7726 * 100) = 226 km
    // Autobahn 120 Mild dry at 70% usable: cons = 14 * 1.3 * 1.024 = 18.6368 -> range = round(56 / 18.6368 * 100) = 300 km
    assert.equal(byId.rangeNow.cells[0].value, 226);
    assert.equal(byId.highwayMild.cells[0].value, 300);
  });
});
