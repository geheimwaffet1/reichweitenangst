import { DETOUR_FACTOR, haversineKm } from "./domain.js";

export function calculateReachableCities({
  start,
  rangeKm,
  returnRangeKm,
  cities = [],
  minRoadKm = 35,
  maxMapMarkers = 22,
  maxHighlightChips = 8,
} = {}) {
  if (!start || !Array.isArray(cities) || !Number.isFinite(rangeKm) || rangeKm <= 0) {
    return { allReachable: [], highlighted: [], mapMarkers: [] };
  }

  const effectiveReturnKm = Number.isFinite(returnRangeKm)
    ? returnRangeKm
    : Math.round(rangeKm / 2);

  const inInputOrder = [];
  for (const city of cities) {
    const airKm = haversineKm(start.lat, start.lng, city.lat, city.lng);
    const roadKm = Math.round(airKm * DETOUR_FACTOR);
    const oneWayOk = roadKm <= rangeKm;
    const returnOk = oneWayOk && roadKm <= effectiveReturnKm;
    if (roadKm >= minRoadKm && oneWayOk) {
      inInputOrder.push({
        name: city.name,
        lat: city.lat,
        lng: city.lng,
        roadKm,
        returnOk,
        oneWayOk,
      });
    }
  }

  const allReachable = [...inInputOrder].sort(
    (a, b) => b.roadKm - a.roadKm || a.name.localeCompare(b.name, "de")
  );

  const farOnes = allReachable.filter((c) => !c.returnOk);
  const returnOnes = allReachable.filter((c) => c.returnOk);

  const chipCap = Math.max(0, maxHighlightChips);
  const farQuota = Math.ceil(chipCap / 2);
  const returnQuota = chipCap - farQuota;

  const pickedFar = farOnes.slice(0, farQuota);
  const pickedReturn = returnOnes.slice(0, returnQuota);

  let remaining = chipCap - pickedFar.length - pickedReturn.length;
  if (remaining > 0 && farOnes.length > pickedFar.length) {
    const extraFar = farOnes.slice(pickedFar.length, pickedFar.length + remaining);
    pickedFar.push(...extraFar);
    remaining -= extraFar.length;
  }
  if (remaining > 0 && returnOnes.length > pickedReturn.length) {
    const extraReturn = returnOnes.slice(pickedReturn.length, pickedReturn.length + remaining);
    pickedReturn.push(...extraReturn);
  }

  const highlighted = [...pickedFar, ...pickedReturn];

  const markerCap = Math.max(0, maxMapMarkers);
  const mapMarkers = [];
  const seen = new Set();

  for (const city of highlighted) {
    if (mapMarkers.length >= markerCap) break;
    const key = `${city.name}|${city.lat}|${city.lng}`;
    if (!seen.has(key)) {
      seen.add(key);
      mapMarkers.push(city);
    }
  }
  for (const city of inInputOrder) {
    if (mapMarkers.length >= markerCap) break;
    const key = `${city.name}|${city.lat}|${city.lng}`;
    if (!seen.has(key)) {
      seen.add(key);
      mapMarkers.push(city);
    }
  }

  return { allReachable, highlighted, mapMarkers };
}

export function calculateCommuteCheck(rangeKm, dailyKm) {
  if (
    !Number.isFinite(rangeKm) ||
    !Number.isFinite(dailyKm) ||
    rangeKm <= 0 ||
    dailyKm <= 0
  ) {
    return { days: 0, fullDays: 0, hasPartialDay: false, percentOfDay: 0 };
  }

  const days = rangeKm / dailyKm;
  const fullDays = Math.floor(days);
  const hasPartialDay = days - fullDays >= 0.35;
  const percentOfDay = Math.round(days * 100);

  return { days, fullDays, hasPartialDay, percentOfDay };
}

export function calculateFastChargeContext(vehicle, metrics = {}) {
  const dcRaw = vehicle?.dcMaxKw;
  const dcMaxKw = Number.isFinite(dcRaw) && dcRaw > 0 ? Number(dcRaw) : null;
  const acRaw = vehicle?.acMaxKw;
  const acMaxKw = Number.isFinite(acRaw) && acRaw > 0 ? Number(acRaw) : null;
  const is800v = Boolean(vehicle?.is800v);

  if (dcMaxKw === null) {
    return {
      hasDc: false,
      dcMaxKw: null,
      is800v,
      acMaxKw,
      chargeMin: null,
      addedKm: null,
      oneStopKm: null,
    };
  }

  const batteryNetKwh = Number(vehicle?.batteryNetKwh) || 0;
  const energy70 = batteryNetKwh * 0.7;
  const avgDcKw = Math.max(25, dcMaxKw * 0.66);
  const chargeMin = Math.max(14, Math.min(60, Math.round((energy70 / avgDcKw) * 60)));

  const range = Number.isFinite(metrics?.range) ? metrics.range : 0;
  const realConsumption = Number(metrics?.realConsumption) || 0;
  const addedKm = realConsumption > 0 ? Math.round((energy70 / realConsumption) * 100) : 0;
  const oneStopKm = range + addedKm;

  return {
    hasDc: true,
    dcMaxKw,
    is800v,
    acMaxKw,
    chargeMin,
    addedKm,
    oneStopKm,
  };
}
