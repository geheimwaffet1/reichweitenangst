import { calculateMetrics } from "./domain.js";

export const CATALOG_PRESETS = Object.freeze([
  Object.freeze({ id: "all", label: "Alle Fahrzeuge" }),
  Object.freeze({ id: "longrange", label: "Höchste Reichweite (≥ 400 km real)" }),
  Object.freeze({ id: "fastcharge", label: "Schnellste Lader (≥ 200 kW DC)" }),
  Object.freeze({ id: "v800", label: "800-Volt-Technik" }),
  Object.freeze({ id: "efficient", label: "Effizienz-Champions (≤ 14,5 kWh)" }),
  Object.freeze({ id: "compact", label: "Kompakt & Stadt" }),
  Object.freeze({ id: "family", label: "Familien-SUV & Van" }),
]);

export const CATALOG_SORT_OPTIONS = Object.freeze([
  Object.freeze({ id: "real-desc", label: "Reale Reichweite (höchste)" }),
  Object.freeze({ id: "wltp-desc", label: "WLTP-Reichweite (höchste)" }),
  Object.freeze({ id: "dc-desc", label: "DC-Schnellladen (höchste)" }),
  Object.freeze({ id: "cons-asc", label: "Verbrauch (niedrigster)" }),
  Object.freeze({ id: "bat-desc", label: "Akku netto (größter)" }),
  Object.freeze({ id: "name-asc", label: "Marke & Modell (A–Z)" }),
]);

export const DEFAULT_CATALOG_FILTERS = Object.freeze({
  preset: "all",
  search: "",
  brand: "",
  bodyStyles: Object.freeze([]),
  drivetrain: "",
  minRange: 0,
  minDc: 0,
  minBat: 0,
  sort: "real-desc",
  page: 1,
});

export function estimateChargeMinutes(vehicle) {
  if (!vehicle || !(vehicle.dcMaxKw > 0) || !(vehicle.batteryNetKwh > 0)) {
    return null;
  }
  const energy70 = vehicle.batteryNetKwh * 0.7;
  const avgDc = Math.max(25, vehicle.dcMaxKw * 0.66);
  return Math.max(14, Math.min(60, Math.round((energy70 / avgDc) * 60)));
}

const BODY_STYLE_ORDER = [
  "SUV / Crossover",
  "Limousine",
  "Kompakt / Kleinwagen",
  "Kombi",
  "Van / Bus",
  "Coupé / Cabrio",
  "Sonstige",
];

export function getBrandCounts(vehicles = []) {
  const counts = new Map();
  for (const v of vehicles) {
    if (!v?.make) continue;
    counts.set(v.make, (counts.get(v.make) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0].localeCompare(b[0], "de"))
    .map(([name, count]) => ({ name, count }));
}

export function getBodyStyleCounts(vehicles = []) {
  const counts = new Map();
  for (const v of vehicles) {
    const style = v?.bodyStyle || "Sonstige";
    counts.set(style, (counts.get(style) || 0) + 1);
  }
  const result = [];
  for (const style of BODY_STYLE_ORDER) {
    if (counts.has(style)) {
      result.push({ name: style, count: counts.get(style) });
      counts.delete(style);
    }
  }
  for (const [name, count] of Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0], "de"))) {
    result.push({ name, count });
  }
  return result;
}

const FAMILY_BODY_STYLES = new Set(["SUV / Crossover", "Kombi", "Van / Bus"]);

function matchesPreset(preset, vehicle, metrics) {
  switch (preset) {
    case "longrange":
      return metrics.range >= 400;
    case "fastcharge":
      return (vehicle.dcMaxKw || 0) >= 200;
    case "v800":
      return vehicle.is800v === true;
    case "efficient":
      return vehicle.wltpConsumptionKwh100km <= 14.5;
    case "compact":
      return vehicle.bodyStyle === "Kompakt / Kleinwagen";
    case "family":
      return FAMILY_BODY_STYLES.has(vehicle.bodyStyle);
    case "all":
    default:
      return true;
  }
}

export function filterAndSortCatalog(vehicles = [], conditions = {}, filters = {}) {
  const f = { ...DEFAULT_CATALOG_FILTERS, ...filters };
  const tokens = String(f.search ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const bodySet =
    f.bodyStyles instanceof Set
      ? f.bodyStyles
      : Array.isArray(f.bodyStyles)
        ? new Set(f.bodyStyles)
        : new Set();
  const minRange = Number(f.minRange) || 0;
  const minDc = Number(f.minDc) || 0;
  const minBat = Number(f.minBat) || 0;
  const winterConditions = { ...conditions, temp: 0 };

  const enriched = [];
  for (const vehicle of vehicles) {
    const metrics = calculateMetrics(vehicle, conditions);
    const winterMetrics = calculateMetrics(vehicle, winterConditions);
    const chargeMin = estimateChargeMinutes(vehicle);

    if (tokens.length > 0) {
      const hay =
        vehicle.searchText ||
        `${vehicle.make} ${vehicle.model} ${vehicle.bodyStyle || ""} ${vehicle.drivetrain || ""}`.toLowerCase();
      if (!tokens.every((tok) => hay.includes(tok))) continue;
    }
    if (f.brand && vehicle.make !== f.brand) continue;
    if (bodySet.size > 0 && !bodySet.has(vehicle.bodyStyle)) continue;
    if (f.drivetrain && vehicle.drivetrain !== f.drivetrain) continue;
    if (metrics.range < minRange) continue;
    if (minDc > 0 && (vehicle.dcMaxKw || 0) < minDc) continue;
    if (minBat > 0 && vehicle.batteryNetKwh < minBat) continue;
    if (!matchesPreset(f.preset, vehicle, metrics)) continue;

    enriched.push({ vehicle, metrics, winterMetrics, chargeMin });
  }

  enriched.sort((a, b) => {
    switch (f.sort) {
      case "wltp-desc":
        return b.vehicle.wltpRangeKm - a.vehicle.wltpRangeKm || b.metrics.range - a.metrics.range;
      case "dc-desc":
        return (b.vehicle.dcMaxKw || 0) - (a.vehicle.dcMaxKw || 0) || b.metrics.range - a.metrics.range;
      case "cons-asc":
        return (
          a.vehicle.wltpConsumptionKwh100km - b.vehicle.wltpConsumptionKwh100km ||
          b.metrics.range - a.metrics.range
        );
      case "bat-desc":
        return b.vehicle.batteryNetKwh - a.vehicle.batteryNetKwh || b.metrics.range - a.metrics.range;
      case "name-asc":
        return (
          a.vehicle.make.localeCompare(b.vehicle.make, "de") ||
          a.vehicle.model.localeCompare(b.vehicle.model, "de")
        );
      case "real-desc":
      default:
        return (
          b.metrics.range - a.metrics.range ||
          (b.vehicle.dcMaxKw || 0) - (a.vehicle.dcMaxKw || 0) ||
          a.vehicle.make.localeCompare(b.vehicle.make, "de")
        );
    }
  });

  return enriched;
}

export function paginateItems(items = [], page = 1, perPage = 18) {
  const safePerPage = Math.max(1, Number.isFinite(Number(perPage)) ? Math.floor(Number(perPage)) : 18);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePerPage));
  const rawPage = Number.isFinite(Number(page)) ? Math.floor(Number(page)) : 1;
  const safePage = Math.min(totalPages, Math.max(1, rawPage));
  const start = (safePage - 1) * safePerPage;

  return {
    items: items.slice(start, start + safePerPage),
    page: safePage,
    totalPages,
    totalItems,
  };
}
