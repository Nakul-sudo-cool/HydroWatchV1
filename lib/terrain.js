'use strict';

/**
 * lib/terrain.js
 * Bengaluru DEM Terrain & Slope Physics Validation + Optional Open-Elevation Lookup (Spec #13)
 */

const EARTH_RADIUS_M = 6371000;
const ELEVATION_CACHE = new Map();
const CACHE_TTL_MS = 15 * 60 * 1000;

const TERRAIN_PROFILES = {
  'bengaluru-central': {
    corridorId: 'bengaluru-central',
    name: 'Central Bengaluru (MG Road)',
    elevationM: 920,
    slopePercent: 1.8,
    terrainType: 'flat_arterial',
    isBowl: false,
    lat: 12.9716,
    lng: 77.5946
  },
  koramangala: {
    corridorId: 'koramangala',
    name: 'Koramangala 4th Block / IRR',
    elevationM: 886,
    slopePercent: 1.1,
    terrainType: 'lake_catchment',
    isBowl: true,
    lat: 12.9352,
    lng: 77.6245
  },
  'silk-board': {
    corridorId: 'silk-board',
    name: 'Silk Board Junction / ORR',
    elevationM: 892,
    slopePercent: 1.5,
    terrainType: 'flat_arterial',
    isBowl: true,
    lat: 12.9177,
    lng: 77.6238
  },
  'hebbal-underpass': {
    corridorId: 'hebbal-underpass',
    name: 'Hebbal Flyover Underpass',
    elevationM: 882,
    slopePercent: 3.5,
    terrainType: 'underpass_bowl',
    isBowl: true,
    lat: 13.0358,
    lng: 77.597
  },
  bellandur: {
    corridorId: 'bellandur',
    name: 'Bellandur Lake / Ecospace ORR',
    elevationM: 874,
    slopePercent: 0.8,
    terrainType: 'lake_catchment',
    isBowl: true,
    lat: 12.926,
    lng: 77.6762
  },
  'kr-market': {
    corridorId: 'kr-market',
    name: 'KR Market / Mysore Rd Flyover',
    elevationM: 904,
    slopePercent: 4.2,
    terrainType: 'sloped_ramp',
    isBowl: false,
    lat: 12.9655,
    lng: 77.5764
  },
  indiranagar: {
    corridorId: 'indiranagar',
    name: 'Indiranagar 100ft Rd / Domlur',
    elevationM: 901,
    slopePercent: 2.1,
    terrainType: 'flat_arterial',
    isBowl: false,
    lat: 12.9784,
    lng: 77.6408
  },
  'nandi-hills-steep-test': {
    corridorId: 'nandi-hills-steep-test',
    name: 'Steep Flyover Ramp / Escarpment',
    elevationM: 938,
    slopePercent: 7.4,
    terrainType: 'steep_slope',
    isBowl: false,
    lat: 13.058,
    lng: 77.592
  }
};

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

function findNearestTerrainProfile(lat, lng, corridorId) {
  if (typeof corridorId === 'string') {
    const key = corridorId.trim().toLowerCase();
    if (key && TERRAIN_PROFILES[key]) {
      return TERRAIN_PROFILES[key];
    }
  }

  if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
    let best = null;
    let bestDist = Infinity;
    for (const profile of Object.values(TERRAIN_PROFILES)) {
      const dist = haversineMeters(Number(lat), Number(lng), profile.lat, profile.lng);
      if (dist < bestDist) {
        bestDist = dist;
        best = profile;
      }
    }
    if (best && bestDist <= 3000) {
      return best;
    }
  }

  return TERRAIN_PROFILES['bengaluru-central'];
}

async function fetchLiveElevationProfile(lat, lng, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  if (opts.enableLiveElevation === false) return null;
  if (!Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return null;

  const latNum = Number(lat);
  const lngNum = Number(lng);
  const cacheKey = `${latNum.toFixed(3)},${lngNum.toFixed(3)}`;
  const cached = ELEVATION_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : globalThis.fetch;
  if (typeof fetchImpl !== 'function') return null;

  const deltaLat = 0.0005; // ~55.6 m north offset for local slope estimate
  const endpoint = `https://api.open-elevation.com/api/v1/lookup?locations=${latNum.toFixed(5)},${lngNum.toFixed(5)}|${(latNum + deltaLat).toFixed(5)},${lngNum.toFixed(5)}`;

  try {
    const res = await fetchImpl(endpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(opts.timeoutMs || 1500)
    });
    if (!res.ok) return null;
    const json = await res.json();
    const results = json && Array.isArray(json.results) ? json.results : [];
    if (results.length < 2) return null;

    const e1 = Number(results[0].elevation);
    const e2 = Number(results[1].elevation);
    if (!Number.isFinite(e1) || !Number.isFinite(e2)) return null;

    const distM = haversineMeters(latNum, lngNum, latNum + deltaLat, lngNum) || 55.6;
    const slopePercent = Number(((Math.abs(e2 - e1) / distM) * 100).toFixed(1));
    const data = {
      elevationM: Math.round(e1),
      slopePercent,
      source: 'open-elevation-api'
    };
    ELEVATION_CACHE.set(cacheKey, { ts: Date.now(), data });
    return data;
  } catch {
    return null;
  }
}

/**
 * Evaluate DEM slope & terrain physics against reported flood depth.
 */
async function evaluateTerrainPhysics({
  lat,
  lng,
  corridorId,
  depthCm,
  enableLiveElevation = true,
  fetchImpl
} = {}) {
  const baseline = findNearestTerrainProfile(lat, lng, corridorId);
  const liveDem = await fetchLiveElevationProfile(lat, lng, { enableLiveElevation, fetchImpl });

  const elevationM = liveDem ? liveDem.elevationM : baseline.elevationM;
  const slopePercent =
    liveDem && !baseline.isBowl ? liveDem.slopePercent : baseline.slopePercent;
  const demSource = liveDem ? liveDem.source : 'bengaluru-dem-table';
  const d = Number(depthCm) || 0;

  const slopeWarning = !baseline.isBowl && slopePercent >= 5.5 && d >= 20;
  const slopeReason = slopeWarning
    ? `This road is on a noticeable slope (~${slopePercent}% grade), so deep standing water is unusual unless a drain is blocked. Try measuring manually to double-check.`
    : baseline.isBowl
    ? `This is a low-lying ${baseline.terrainType.replace('_', ' ')} where rainwater naturally collects and pools.`
    : `This street has a gentle slope (~${slopePercent}% grade) where rainwater can pool during heavy downpours.`;

  return {
    corridorId: baseline.corridorId,
    elevationM,
    slopePercent,
    terrainType: slopeWarning ? 'steep_slope' : baseline.terrainType,
    isBowl: baseline.isBowl,
    demSource,
    slopeWarning,
    slopeReason
  };
}

module.exports = {
  TERRAIN_PROFILES,
  haversineMeters,
  findNearestTerrainProfile,
  fetchLiveElevationProfile,
  evaluateTerrainPhysics
};
