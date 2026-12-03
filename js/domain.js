export const DETOUR_FACTOR = 1.25;

export const SLOT_COLORS = ["#059669", "#2563eb", "#d97706"];

export const WEATHER_SCENARIOS = {
  live: { id: "live", label: "Aktuell", shortLabel: "Aktuell", temp: 14 },
  mild: { id: "mild", label: "Mild 18 °C", shortLabel: "Mild", temp: 18 },
  summer: { id: "summer", label: "Sommer 32 °C", shortLabel: "Sommer", temp: 32 },
  winter: { id: "winter", label: "Winter 0 °C", shortLabel: "Winter", temp: 0 },
  frost: { id: "frost", label: "Frost -10 °C", shortLabel: "Frost", temp: -10 },
};

export const PROFILE_FACTORS = {
  city: { id: "city", value: 1.0, label: "Stadt" },
  country: { id: "country", value: 1.1, label: "Landstraße" },
  highway120: { id: "highway120", value: 1.3, label: "Autobahn 120 km/h" },
  highway150: { id: "highway150", value: 1.6, label: "Autobahn 150 km/h" },
};

export function getProfileLabel(factor) {
  const num = Number(factor);
  const match = Object.values(PROFILE_FACTORS).find((p) => p.value === num);
  return match ? match.label : "Autobahn";
}

export function formatWeatherStatus(weatherScenario, temp) {
  const scenario = WEATHER_SCENARIOS[weatherScenario];
  const label = scenario ? scenario.shortLabel : "Manuell";
  return `${label}, ${temp} °C`;
}

export function formatHeaderConditions(state) {
  const profileLabel = getProfileLabel(state.profile);
  const rainSuffix = state.rain ? " · Regen" : "";
  return `${profileLabel} · ${state.temp} °C${rainSuffix} · ${state.soc} %`;
}

export function formatConditionsSummary(state) {
  const profLabel = getProfileLabel(state.profile);
  const scenario = WEATHER_SCENARIOS[state.weatherScenario];
  let weatherLabel;
  if (state.weatherScenario === "custom" || !scenario) {
    weatherLabel = `${state.temp} °C`;
  } else if (state.weatherScenario === "live") {
    weatherLabel = `${scenario.label} ${state.temp} °C`;
  } else {
    weatherLabel = scenario.label;
  }

  const rainPart = state.rain ? ", Regen/Gegenwind" : "";
  const reservePart = state.reserve ? " (inkl. 10 % Reserve)" : " (ohne Reserve)";
  return `${profLabel}, ${weatherLabel}${rainPart}, ${state.soc} % Ladestand${reservePart}`;
}

export function estimateChargeMinutes(vehicle) {
  if (
    !vehicle ||
    !Number.isFinite(vehicle.dcMaxKw) ||
    !(vehicle.dcMaxKw > 0) ||
    !Number.isFinite(vehicle.batteryNetKwh) ||
    !(vehicle.batteryNetKwh > 0)
  ) {
    return null;
  }
  const energy70 = vehicle.batteryNetKwh * 0.7;
  const avgDcKw = Math.max(25, vehicle.dcMaxKw * 0.66);
  return Math.max(14, Math.min(60, Math.round((energy70 / avgDcKw) * 60)));
}

export function temperatureFactor(celsius) {
  if (celsius < 20) return 1 + (20 - celsius) * 0.012;
  if (celsius > 25) return 1 + (celsius - 25) * 0.008;
  return 1;
}

export function calculateMetrics(vehicle, conditions = {}) {
  const {
    temp = 18,
    profile = PROFILE_FACTORS.highway120.value,
    soc = 100,
    reserve = true,
    rain = false,
  } = conditions;

  const reservePct = typeof reserve === "number" ? reserve : reserve ? 10 : 0;
  const usableSoc = Math.max(0, soc - reservePct);
  const usableEnergy = (vehicle.batteryNetKwh * usableSoc) / 100;
  const rainFactor = rain ? 1.08 : 1;
  const realConsumption =
    vehicle.wltpConsumptionKwh100km * profile * temperatureFactor(temp) * rainFactor;
  const range =
    usableEnergy <= 0 || realConsumption <= 0
      ? 0
      : Math.round((usableEnergy / realConsumption) * 100);

  return {
    range,
    returnRange: Math.round(range / 2),
    realConsumption,
    usableEnergy,
  };
}

const DEFAULT_FIELDS = [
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
];

export function parseVehicles(payload) {
  if (!payload || !Array.isArray(payload.data)) return [];
  const fields = Array.isArray(payload.fields) ? payload.fields : DEFAULT_FIELDS;
  const idx = Object.fromEntries(fields.map((f, i) => [f, i]));
  const get = (row, name) => (idx[name] !== undefined ? row[idx[name]] : null);

  return payload.data.map((row, i) => {
    const make = String(get(row, "make") ?? "");
    const model = String(get(row, "model") ?? "");
    const yearMin = get(row, "year_min");
    const yearMax = get(row, "year_max");
    const years =
      yearMin != null && yearMax != null
        ? yearMin === yearMax
          ? String(yearMin)
          : `${yearMin}–${yearMax}`
        : "";
    const batteryNetKwh = Number(get(row, "battery_net_kwh"));
    const wltpRangeKm = Number(get(row, "wltp_range_km"));
    const wltpConsumptionKwh100km = Number(get(row, "wltp_consumption_kwh_100km"));
    const dcRaw = get(row, "dc_max_kw");
    const acRaw = get(row, "ac_max_kw");
    const powerRaw = get(row, "power_kw");
    const bodyStyle = get(row, "body_style") || "Sonstige";
    const drivetrain = get(row, "drivetrain") || null;
    const heatPumpRaw = get(row, "heat_pump");

    return {
      id: `v-${i}`,
      make,
      model,
      yearMin,
      yearMax,
      years,
      batteryNetKwh,
      wltpRangeKm,
      wltpConsumptionKwh100km,
      dcMaxKw: dcRaw != null && dcRaw > 0 ? Number(dcRaw) : null,
      acMaxKw: acRaw != null && acRaw > 0 ? Number(acRaw) : null,
      is800v: Boolean(get(row, "is_800v")),
      bodyStyle,
      drivetrain,
      powerKw: powerRaw != null && powerRaw > 0 ? Number(powerRaw) : null,
      heatPump: heatPumpRaw === true ? true : heatPumpRaw === false ? false : null,
      searchText: `${make} ${model} ${bodyStyle} ${drivetrain || ""}`.toLowerCase(),
      isCustom: false,
    };
  });
}

export function pickDefaultVehicle(vehicles) {
  if (!Array.isArray(vehicles) || vehicles.length === 0) return null;
  return (
    vehicles.find(
      (v) => v.make === "Volkswagen" && v.model.toLowerCase().includes("id.3 pro s")
    ) ||
    vehicles.find((v) => v.make === "Volkswagen") ||
    vehicles[0]
  );
}

const QUICK_START_SPECS = [
  {
    tag: "Kompakt",
    match: (v) => v.make === "Volkswagen" && /id\.3/i.test(v.model),
  },
  {
    tag: "SUV",
    match: (v) => v.make === "Tesla" && /model y/i.test(v.model),
  },
  {
    tag: "Stadt",
    match: (v) => v.make === "Fiat" && /500/i.test(v.model),
  },
];

export function getQuickStartVehicles(vehicles = []) {
  if (!Array.isArray(vehicles) || vehicles.length === 0) return [];
  const picked = [];
  const seen = new Set();

  for (const spec of QUICK_START_SPECS) {
    const found = vehicles.find((v) => !seen.has(v.id) && spec.match(v));
    if (found) {
      seen.add(found.id);
      picked.push({ vehicle: found, tag: spec.tag });
    }
  }

  for (const v of vehicles) {
    if (picked.length >= 3) break;
    if (seen.has(v.id)) continue;
    seen.add(v.id);
    picked.push({ vehicle: v, tag: v.bodyStyle || "Beispiel" });
  }

  return picked;
}

export function createCustomVehicle({
  batteryNetKwh = 65,
  wltpConsumptionKwh100km = 15.5,
  dcMaxKw = null,
  acMaxKw = null,
} = {}) {
  const bat = Number(batteryNetKwh);
  const cons = Number(wltpConsumptionKwh100km);
  const wltpRangeKm = cons > 0 ? Math.round((bat / cons) * 100) : 0;

  return {
    id: "custom",
    make: "Eigenes Fahrzeug",
    model: "Individuell",
    yearMin: null,
    yearMax: null,
    years: "individuell",
    batteryNetKwh: bat,
    wltpRangeKm,
    wltpConsumptionKwh100km: cons,
    dcMaxKw,
    acMaxKw,
    is800v: false,
    bodyStyle: "Sonstige",
    drivetrain: null,
    powerKw: null,
    heatPump: null,
    searchText: "eigenes fahrzeug individuell",
    isCustom: true,
  };
}

export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function findNearestCity(lat, lng, cities = []) {
  let best = null;
  let bestDist = Infinity;
  for (const city of cities) {
    const d = haversineKm(lat, lng, city.lat, city.lng);
    if (d < bestDist) {
      bestDist = d;
      best = city;
    }
  }
  if (!best) {
    return {
      city: null,
      distanceKm: Infinity,
      label: `${lat.toFixed(2)}, ${lng.toFixed(2)}`,
    };
  }
  return {
    city: best,
    distanceKm: bestDist,
    label: bestDist < 22 ? best.name : `Bei ${best.name}`,
  };
}

export function searchCities(cities = [], query = "", limit = 10) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return cities.slice(0, limit);

  const prefix = [];
  const contains = [];
  for (const city of cities) {
    const lower = city.name.toLowerCase();
    if (lower.startsWith(q)) prefix.push(city);
    else if (lower.includes(q)) contains.push(city);
  }
  return [...prefix, ...contains].slice(0, limit);
}

const POPULAR_DE_MAKES = new Set([
  "Tesla",
  "Volkswagen",
  "BMW",
  "Hyundai",
  "Škoda",
  "Audi",
  "Mercedes-Benz",
  "Kia",
  "Renault",
  "BYD",
]);

export function matchesVehicleQuery(vehicle, query) {
  if (!vehicle) return false;
  const tokens = Array.isArray(query)
    ? query
    : String(query ?? "")
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean);
  if (tokens.length === 0) return true;
  const hay =
    vehicle.searchText ||
    `${vehicle.make ?? ""} ${vehicle.model ?? ""} ${vehicle.bodyStyle ?? ""} ${vehicle.drivetrain ?? ""}`.toLowerCase();
  return tokens.every((tok) => hay.includes(tok));
}

export function searchVehicles(vehicles = [], query = "", limit = 10) {
  const tokens = String(query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) {
    const popular = vehicles.filter((v) => POPULAR_DE_MAKES.has(v.make));
    return (popular.length > 0 ? popular : vehicles).slice(0, limit);
  }

  return vehicles.filter((v) => matchesVehicleQuery(v, tokens)).slice(0, limit);
}
