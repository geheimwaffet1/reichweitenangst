import { PROFILE_FACTORS, calculateMetrics } from "./domain.js";
import { calculateFastChargeContext } from "./insights-domain.js";

export const MAX_COMPARE_VEHICLES = 3;

const fmt0 = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });
const fmt1 = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function normalizeFocus(selectedIds, focusedId) {
  if (focusedId && selectedIds.includes(focusedId)) return focusedId;
  return selectedIds[0] ?? null;
}

export function addVehicleToCompare(state = {}, id, { replaceFirstIfFull = false } = {}) {
  const current = Array.isArray(state?.selectedIds) ? [...state.selectedIds] : [];
  const currentFocus = normalizeFocus(current, state?.focusedId);

  if (id == null || id === "") {
    return { selectedIds: current, focusedId: currentFocus, status: "full" };
  }

  if (current.includes(id)) {
    return {
      selectedIds: current,
      focusedId: id,
      status: "already-selected",
    };
  }

  if (current.length >= MAX_COMPARE_VEHICLES) {
    if (replaceFirstIfFull) {
      const next = [...current];
      next[0] = id;
      return {
        selectedIds: next,
        focusedId: id,
        status: "replaced",
      };
    }
    return {
      selectedIds: current,
      focusedId: currentFocus,
      status: "full",
    };
  }

  return {
    selectedIds: [...current, id],
    focusedId: id,
    status: "added",
  };
}

export function removeVehicleFromCompare(state = {}, id) {
  const current = Array.isArray(state?.selectedIds) ? [...state.selectedIds] : [];
  const currentFocus = normalizeFocus(current, state?.focusedId);

  if (!current.includes(id)) {
    return {
      selectedIds: current,
      focusedId: currentFocus,
      status: "not-found",
    };
  }

  if (current.length <= 1) {
    return {
      selectedIds: current,
      focusedId: current[0] ?? null,
      status: "min-one",
    };
  }

  const next = current.filter((item) => item !== id);
  const nextFocus = normalizeFocus(next, currentFocus);
  return {
    selectedIds: next,
    focusedId: nextFocus,
    status: "removed",
  };
}

export function focusCompareVehicle(state = {}, id) {
  const current = Array.isArray(state?.selectedIds) ? [...state.selectedIds] : [];
  const currentFocus = normalizeFocus(current, state?.focusedId);

  if (!current.includes(id)) {
    return {
      selectedIds: current,
      focusedId: currentFocus,
    };
  }

  return {
    selectedIds: current,
    focusedId: id,
  };
}

export function computeRangeDelta(entries) {
  if (!Array.isArray(entries) || entries.length < 2) return null;
  const sorted = [...entries].sort(
    (a, b) => (b?.metrics?.range ?? 0) - (a?.metrics?.range ?? 0)
  );
  const leader = sorted[0];
  const trailer = sorted[sorted.length - 1];
  const diffKm = (leader?.metrics?.range ?? 0) - (trailer?.metrics?.range ?? 0);
  return { leader, trailer, diffKm };
}

function normalizeNumeric(val) {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return null;
  return Math.round(val * 1e6) / 1e6;
}

function findBestIndices(values, direction) {
  const bestIndices = new Set();
  if (!direction || values.length < 2) return bestIndices;

  const normalized = values.map(normalizeNumeric);
  const valid = normalized.filter((v) => v !== null);
  const distinct = new Set(valid);
  if (distinct.size < 2) return bestIndices;

  const target = direction === "min" ? Math.min(...valid) : Math.max(...valid);
  normalized.forEach((v, idx) => {
    if (v === target) bestIndices.add(idx);
  });
  return bestIndices;
}

function buildRow(id, label, values, format, direction) {
  const bestIndices = findBestIndices(values, direction);
  const cells = values.map((value, idx) => ({
    value,
    formatted: format(value),
    isBest: bestIndices.has(idx),
  }));
  return { id, label, direction, bestIndices, cells };
}

export function buildComparisonRows(vehicles = [], conditions = {}) {
  if (!Array.isArray(vehicles) || vehicles.length === 0) return [];

  const highwayProfile = PROFILE_FACTORS.highway120.value;
  const baseCond = { ...conditions };

  const computed = vehicles.map((vehicle) => {
    const now = calculateMetrics(vehicle, baseCond);
    const fastCharge = calculateFastChargeContext(vehicle, now);
    const mild = calculateMetrics(vehicle, {
      ...baseCond,
      temp: 18,
      profile: highwayProfile,
      rain: false,
    });
    const winter = calculateMetrics(vehicle, {
      ...baseCond,
      temp: 0,
      profile: highwayProfile,
      rain: false,
    });
    const frost = calculateMetrics(vehicle, {
      ...baseCond,
      temp: -10,
      profile: highwayProfile,
      rain: false,
    });
    return { vehicle, now, fastCharge, mild, winter, frost };
  });

  const kmFmt = (x) => (x != null && Number.isFinite(x) ? `${fmt0.format(x)} km` : "k. A.");

  return [
    buildRow(
      "rangeNow",
      "Reale Reichweite (aktuell)",
      computed.map((c) => c.now.range),
      kmFmt,
      "max"
    ),
    buildRow(
      "returnRange",
      "Hin & Zurück ohne Laden",
      computed.map((c) => c.now.returnRange),
      kmFmt,
      "max"
    ),
    buildRow(
      "oneStopRange",
      "1-Stopp-Reichweite (10–80 %)",
      computed.map((c) => (c.fastCharge.hasDc ? c.fastCharge.oneStopKm : null)),
      (x) => (x != null && x > 0 ? `${fmt0.format(x)} km` : "k. A."),
      "max"
    ),
    buildRow(
      "highwayMild",
      "Autobahn 120 · Mild (18 °C)",
      computed.map((c) => c.mild.range),
      kmFmt,
      "max"
    ),
    buildRow(
      "highwayWinter",
      "Autobahn 120 · Winter (0 °C)",
      computed.map((c) => c.winter.range),
      kmFmt,
      "max"
    ),
    buildRow(
      "highwayFrost",
      "Autobahn 120 · Frost (-10 °C)",
      computed.map((c) => c.frost.range),
      kmFmt,
      "max"
    ),
    buildRow(
      "realConsumption",
      "Realer Verbrauch (aktuell)",
      computed.map((c) => c.now.realConsumption),
      (x) => (x != null && x > 0 ? `${fmt1.format(x)} kWh/100 km` : "k. A."),
      "min"
    ),
    buildRow(
      "wltpRange",
      "WLTP-Reichweite",
      computed.map((c) => (c.vehicle.wltpRangeKm > 0 ? c.vehicle.wltpRangeKm : null)),
      kmFmt,
      "max"
    ),
    buildRow(
      "batteryNet",
      "Akku netto",
      computed.map((c) => (c.vehicle.batteryNetKwh > 0 ? c.vehicle.batteryNetKwh : null)),
      (x) => (x != null ? `${fmt1.format(x)} kWh` : "k. A."),
      "max"
    ),
    buildRow(
      "dcMax",
      "DC-Schnellladen (Peak)",
      computed.map((c) => (c.vehicle.dcMaxKw > 0 ? c.vehicle.dcMaxKw : null)),
      (x) => (x != null ? `${fmt0.format(x)} kW` : "k. A."),
      "max"
    ),
    buildRow(
      "chargeTime",
      "Ca. Ladezeit 10 → 80 %",
      computed.map((c) => (c.fastCharge.hasDc ? c.fastCharge.chargeMin : null)),
      (x) => (x != null ? `ca. ${fmt0.format(x)} Min.` : "k. A."),
      "min"
    ),
    buildRow(
      "bodyDrivetrain",
      "Karosserie / Antrieb",
      computed.map(
        (c) =>
          `${c.vehicle.bodyStyle || "Sonstige"}${c.vehicle.drivetrain ? ` · ${c.vehicle.drivetrain}` : ""}`
      ),
      (x) => String(x || "k. A."),
      null
    ),
    buildRow(
      "power",
      "Systemleistung",
      computed.map((c) => (c.vehicle.powerKw > 0 ? c.vehicle.powerKw : null)),
      (x) => (x != null ? `${fmt0.format(x)} kW (${fmt0.format(Math.round(x * 1.3596))} PS)` : "k. A."),
      null
    ),
  ];
}
