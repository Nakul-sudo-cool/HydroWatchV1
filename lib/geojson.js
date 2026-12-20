'use strict';

/**
 * lib/geojson.js
 * RFC 7946 Open GeoJSON Navigation & Hazard Feed Generator (Spec #10)
 */

const fs = require('node:fs');
const path = require('node:path');
const { calibrateDepth } = require('./depth-calibration');
const { getAllSamples } = require('./sample-data');
const { haversineMeters, evaluateTerrainPhysics } = require('./terrain');

const MAX_LIVE_INCIDENTS = 50;
const CLUSTER_RADIUS_M = 150;
const DEFAULT_DB_PATH = path.resolve(__dirname, '..', 'data', 'hydrowatch_db.json');

const SEVERITY_RANK = {
  minimal: 1,
  moderate: 2,
  severe: 3,
  critical: 4
};

const BENGALURU_CORRIDORS = [
  {
    id: 'bengaluru-central',
    name: 'Central Bengaluru',
    location: 'MG Road / Vidhana Soudha',
    ward: 'Ward 110 — Sampangirama Nagar',
    lat: 12.9716,
    lng: 77.5946
  },
  {
    id: 'koramangala',
    name: 'Koramangala',
    location: 'Koramangala 4th Block / Inner Ring Road',
    ward: 'Ward 151 — Koramangala',
    lat: 12.9352,
    lng: 77.6245
  },
  {
    id: 'silk-board',
    name: 'Silk Board',
    location: 'Silk Board Junction / Outer Ring Road',
    ward: 'Ward 174 — HSR Layout / Madivala',
    lat: 12.9177,
    lng: 77.6238
  },
  {
    id: 'hebbal-underpass',
    name: 'Hebbal Underpass',
    location: 'Hebbal Flyover Underpass / Bellary Road',
    ward: 'Ward 21 — Hebbal',
    lat: 13.0358,
    lng: 77.597
  },
  {
    id: 'bellandur',
    name: 'Bellandur',
    location: 'Bellandur Lake / Ecospace Outer Ring Road',
    ward: 'Ward 150 — Bellandur',
    lat: 12.926,
    lng: 77.6762
  },
  {
    id: 'kr-market',
    name: 'KR Market',
    location: 'KR Market / Mysore Road Flyover',
    ward: 'Ward 139 — KR Market',
    lat: 12.9655,
    lng: 77.5764
  },
  {
    id: 'indiranagar',
    name: 'Indiranagar',
    location: 'Indiranagar 100 Feet Road / Domlur Flyover',
    ward: 'Ward 80 — Hoysala Nagar / Indiranagar',
    lat: 12.9784,
    lng: 77.6408
  }
];

function getCorridorById(id) {
  if (typeof id !== 'string') return null;
  const key = id.trim().toLowerCase();
  if (!key) return null;
  return BENGALURU_CORRIDORS.find((c) => c.id === key) || null;
}

function parseCoordinates(coords) {
  if (!coords || typeof coords !== 'object' || Array.isArray(coords)) return null;
  const lat = Number(coords.lat);
  const lng = Number(coords.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6))
  };
}

function parseSeverityRank(level) {
  if (typeof level !== 'string') return null;
  const rank = SEVERITY_RANK[level.trim().toLowerCase()];
  return typeof rank === 'number' ? rank : null;
}

function summarizeVehicleClearance(vehicleClearance) {
  const list = Array.isArray(vehicleClearance) ? vehicleClearance : [];
  const passableFor = [];
  const cautionFor = [];
  const impassableFor = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const label = item.label || item.category || item.type || 'Vehicle';
    const status = String(item.status || '').toLowerCase();
    if (status === 'passable') {
      passableFor.push(label);
    } else if (status === 'caution') {
      cautionFor.push(label);
    } else if (status === 'impassable') {
      impassableFor.push(label);
    }
  }

  return { passableFor, cautionFor, impassableFor };
}

function buildFeatureFromAnalysis(analysis, meta = {}) {
  const severityObj = analysis && analysis.severity ? analysis.severity : {};
  const severityLevel = severityObj.level || 'Minimal';
  const severityTier =
    Number.isFinite(Number(severityObj.tier)) && Number(severityObj.tier) >= 1
      ? Number(severityObj.tier)
      : parseSeverityRank(severityLevel) || 1;
  const clearanceSummary = summarizeVehicleClearance(analysis && analysis.vehicleClearance);
  const lng = Number(meta.lng);
  const lat = Number(meta.lat);

  return {
    type: 'Feature',
    id: String(meta.id || `incident-${Date.now()}`),
    geometry: {
      type: 'Point',
      coordinates: [lng, lat]
    },
    properties: {
      id: String(meta.id || `incident-${Date.now()}`),
      sampleId: meta.sampleId || (analysis && analysis.sampleId) || null,
      corridorId: meta.corridorId || null,
      name: meta.name || 'Bengaluru Flood Report',
      location: meta.location || 'Bengaluru Urban Corridor',
      ward: meta.ward || 'BBMP Jurisdiction',
      source: meta.source === 'preset' ? 'preset' : 'live',
      analysisSource: (analysis && analysis.analysisSource) || 'gemini-vision',
      model: (analysis && analysis.model) || 'gemini-4-hydrogen',
      depthCm: Number(analysis && analysis.depthCm) || 0,
      depthInches: Number(analysis && analysis.depthInches) || 0,
      severity: severityLevel,
      severityTier,
      referenceAnchor:
        (analysis && analysis.detectedAnchor && analysis.detectedAnchor.name) || 'Curb / Sidewalk',
      passableFor: clearanceSummary.passableFor,
      cautionFor: clearanceSummary.cautionFor,
      impassableFor: clearanceSummary.impassableFor,
      vehicleClearance: Array.isArray(analysis && analysis.vehicleClearance)
        ? analysis.vehicleClearance
        : [],
      secondaryHazards: Array.isArray(analysis && analysis.secondaryHazards)
        ? analysis.secondaryHazards
        : [],
      advisories: Array.isArray(analysis && analysis.advisories) ? analysis.advisories : [],
      privacyRedacted: Boolean(meta.privacyRedacted),
      rulerCalibrated: Boolean(meta.rulerCalibrated),
      twoPassApplied: Boolean(analysis && analysis.twoPassApplied),
      confidenceScore:
        analysis && analysis.confidence && Number.isFinite(Number(analysis.confidence.score))
          ? Number(analysis.confidence.score)
          : 75,
      confidenceLabel: (analysis && analysis.confidence && analysis.confidence.label) || 'Medium',
      depthRange: (analysis && analysis.depthRange) || {
        minCm: Number(analysis && analysis.depthCm) || 0,
        maxCm: Number(analysis && analysis.depthCm) || 0
      },
      verificationStatus: meta.verificationStatus || 'AI-Verified',
      outlierReason: meta.outlierReason || null,
      terrain: meta.terrain || null,
      clusterStats: meta.clusterStats || null,
      timestamp: (analysis && analysis.timestamp) || new Date().toISOString()
    }
  };
}

function buildBaselinePresetFeatures() {
  const samples = getAllSamples();
  return samples.map((sample) => {
    const calibrated = calibrateDepth(
      sample.defaultAnchor,
      sample.defaultSubmersionRatio,
      sample.defaultHazards,
      {
        sampleId: sample.id,
        location: sample.location,
        ward: sample.ward,
        waterLineYPercent: sample.defaultWaterLineYPercent,
        boundingBoxes: sample.defaultBoundingBoxes
      }
    );

    const coords = parseCoordinates(sample.coordinates) || { lat: 12.9716, lng: 77.5946 };

    return buildFeatureFromAnalysis(
      {
        sampleId: sample.id,
        analysisSource: 'preset-baseline',
        model: 'gemini-4-hydrogen',
        ...calibrated
      },
      {
        id: `preset-${sample.id}`,
        sampleId: sample.id,
        corridorId: sample.id,
        name: sample.name,
        location: sample.location,
        ward: sample.ward,
        lat: coords.lat,
        lng: coords.lng,
        source: 'preset',
        privacyRedacted: false
      }
    );
  });
}

function resolveIncidentLocation(context = {}) {
  const customCoords = parseCoordinates(context.coordinates);
  const corridor = getCorridorById(context.corridorId);
  const sampleMeta = context.sampleMeta || null;
  const fallbackCorridor = getCorridorById('bengaluru-central');

  if (customCoords) {
    return {
      corridorId: corridor ? corridor.id : 'gps-custom',
      name:
        typeof context.locationLabel === 'string' && context.locationLabel.trim()
          ? context.locationLabel.trim()
          : corridor
          ? corridor.name
          : 'Citizen GPS Report',
      location:
        typeof context.locationLabel === 'string' && context.locationLabel.trim()
          ? context.locationLabel.trim()
          : corridor
          ? corridor.location
          : `GPS (${customCoords.lat}, ${customCoords.lng})`,
      ward: corridor ? corridor.ward : 'BBMP Field Coordinates',
      lat: customCoords.lat,
      lng: customCoords.lng
    };
  }

  if (corridor) {
    return {
      corridorId: corridor.id,
      name: corridor.name,
      location: corridor.location,
      ward: corridor.ward,
      lat: corridor.lat,
      lng: corridor.lng
    };
  }

  if (sampleMeta && parseCoordinates(sampleMeta.coordinates)) {
    const sc = parseCoordinates(sampleMeta.coordinates);
    return {
      corridorId: sampleMeta.id,
      name: sampleMeta.name || sampleMeta.id,
      location: sampleMeta.location || sampleMeta.name || 'Bengaluru Corridor',
      ward: sampleMeta.ward || 'BBMP Jurisdiction',
      lat: sc.lat,
      lng: sc.lng
    };
  }

  return {
    corridorId: fallbackCorridor.id,
    name:
      typeof context.locationLabel === 'string' && context.locationLabel.trim()
        ? context.locationLabel.trim()
        : fallbackCorridor.name,
    location:
      typeof context.locationLabel === 'string' && context.locationLabel.trim()
        ? context.locationLabel.trim()
        : fallbackCorridor.location,
    ward: fallbackCorridor.ward,
    lat: fallbackCorridor.lat,
    lng: fallbackCorridor.lng
  };
}

/**
 * Create an isolated per-server GeoJSON feed store with optional local JSON persistence
 * and 150m Haversine spatial clustering + DEM slope physics checks.
 */
function createGeoJsonStore(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const dbPath =
    typeof opts.dbPath === 'string' && opts.dbPath.trim()
      ? opts.dbPath.trim()
      : opts.persist === true
      ? DEFAULT_DB_PATH
      : null;
  const enableLiveElevation = opts.enableLiveElevation !== false;

  const baselinePresets = buildBaselinePresetFeatures();
  const presetOverrides = new Map();
  const liveIncidents = [];
  let liveSeq = 0;

  if (dbPath && fs.existsSync(dbPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
      if (parsed && Array.isArray(parsed.liveIncidents)) {
        for (const item of parsed.liveIncidents.slice(0, MAX_LIVE_INCIDENTS)) {
          if (item && item.type === 'Feature' && item.geometry && item.properties) {
            liveIncidents.push(item);
            const m = /^live-(\d+)$/.exec(String(item.id || ''));
            if (m) liveSeq = Math.max(liveSeq, Number(m[1]));
          }
        }
      }
    } catch {
      // Ignore corrupt DB file and start clean
    }
  }

  function persistDb() {
    if (!dbPath) return;
    try {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const tmpPath = `${dbPath}.tmp`;
      fs.writeFileSync(
        tmpPath,
        JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), liveIncidents }, null, 2),
        'utf8'
      );
      fs.renameSync(tmpPath, dbPath);
    } catch {
      // Best-effort persistence
    }
  }

  function computeClusterConsensus(lat, lng, depthCm, excludeId) {
    const allCurrent = [
      ...liveIncidents,
      ...baselinePresets.map((p) =>
        presetOverrides.has(p.properties.sampleId) ? presetOverrides.get(p.properties.sampleId) : p
      )
    ];

    const neighbors = [];
    for (const feat of allCurrent) {
      if (!feat || feat.id === excludeId) continue;
      const coords = feat.geometry && Array.isArray(feat.geometry.coordinates) ? feat.geometry.coordinates : null;
      if (!coords || coords.length < 2) continue;
      const dist = haversineMeters(lat, lng, Number(coords[1]), Number(coords[0]));
      if (dist <= CLUSTER_RADIUS_M) {
        const nd = Number(feat.properties && feat.properties.depthCm);
        if (Number.isFinite(nd) && nd > 0) {
          neighbors.push({ id: feat.id, depthCm: nd, distanceM: Math.round(dist) });
        }
      }
    }

    if (neighbors.length === 0) {
      return {
        radiusM: CLUSTER_RADIUS_M,
        neighborCount: 0,
        medianDepthCm: null,
        isOutlier: false,
        outlierReason: null
      };
    }

    const sorted = neighbors.map((n) => n.depthCm).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const medianDepthCm =
      sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);

    const diff = Math.abs(depthCm - medianDepthCm);
    const ratio = medianDepthCm > 0 ? depthCm / medianDepthCm : 1;
    const isOutlier = diff >= 25 && (ratio >= 2.2 || ratio <= 0.45);
    const outlierReason = isOutlier
      ? `Reading (${depthCm} cm) diverges by ${diff} cm from ${neighbors.length} nearby report(s) within ${CLUSTER_RADIUS_M} m (median ~${medianDepthCm} cm).`
      : null;

    return {
      radiusM: CLUSTER_RADIUS_M,
      neighborCount: neighbors.length,
      medianDepthCm,
      isOutlier,
      outlierReason
    };
  }

  async function recordAnalysis(analysis, context = {}) {
    if (!analysis || typeof analysis !== 'object') return null;

    const sampleMeta = context.sampleMeta || null;
    const loc = resolveIncidentLocation(context);
    const hasCustomCoords = Boolean(parseCoordinates(context.coordinates));
    const hasCustomCorridor =
      Boolean(context.corridorId) &&
      (!sampleMeta || String(context.corridorId).toLowerCase() !== String(sampleMeta.id).toLowerCase());
    const rulerCalibrated = Boolean(context.rulerCalibrated);
    const isLiveUpload =
      !sampleMeta ||
      Boolean(context.hasCustomImage) ||
      Boolean(context.privacyRedacted) ||
      rulerCalibrated ||
      hasCustomCoords ||
      hasCustomCorridor;

    const depthCm = Number(analysis.depthCm) || 0;
    const terrain = await evaluateTerrainPhysics({
      lat: loc.lat,
      lng: loc.lng,
      corridorId: loc.corridorId,
      depthCm,
      enableLiveElevation
    });

    const targetPresetId = !isLiveUpload && sampleMeta ? `preset-${sampleMeta.id}` : null;
    const clusterStats = computeClusterConsensus(loc.lat, loc.lng, depthCm, targetPresetId);

    const outlierReasons = [];
    if (!rulerCalibrated) {
      if (terrain.slopeWarning) outlierReasons.push(terrain.slopeReason);
      if (clusterStats.isOutlier && clusterStats.outlierReason) outlierReasons.push(clusterStats.outlierReason);
    }

    let verificationStatus;
    let confidenceDelta = 0;
    if (rulerCalibrated) {
      verificationStatus = 'Manually Measured';
    } else if (outlierReasons.length > 0) {
      verificationStatus = 'Needs Double-Check';
      confidenceDelta = -25;
    } else if (analysis.twoPassApplied) {
      verificationStatus = 'Close-Up Checked';
    } else if (clusterStats.neighborCount > 0) {
      verificationStatus = 'Matches Nearby Reports';
      confidenceDelta = 4;
    } else {
      verificationStatus = 'Verified';
    }

    if (analysis.confidence && Number.isFinite(Number(analysis.confidence.score)) && confidenceDelta !== 0) {
      const nextScore = Math.max(15, Math.min(99, Math.round(Number(analysis.confidence.score) + confidenceDelta)));
      analysis.confidence.score = nextScore;
      analysis.confidence.label = nextScore >= 80 ? 'High' : nextScore >= 60 ? 'Medium' : 'Low';
      if (outlierReasons.length > 0 && Array.isArray(analysis.confidence.reasons)) {
        analysis.confidence.reasons.push(...outlierReasons);
      } else if (clusterStats.neighborCount > 0 && Array.isArray(analysis.confidence.reasons)) {
        analysis.confidence.reasons.push(
          `Corroborated by ${clusterStats.neighborCount} report(s) within ${CLUSTER_RADIUS_M} m`
        );
      }
    }

    const metaExtras = {
      verificationStatus,
      outlierReason: outlierReasons.length > 0 ? outlierReasons.join(' ') : null,
      terrain,
      clusterStats,
      rulerCalibrated
    };

    if (!isLiveUpload && sampleMeta) {
      const updated = buildFeatureFromAnalysis(analysis, {
        id: `preset-${sampleMeta.id}`,
        sampleId: sampleMeta.id,
        corridorId: loc.corridorId,
        name: loc.name,
        location: loc.location,
        ward: loc.ward,
        lat: loc.lat,
        lng: loc.lng,
        source: 'preset',
        privacyRedacted: false,
        ...metaExtras
      });
      presetOverrides.set(sampleMeta.id, updated);
      return updated;
    }

    liveSeq += 1;
    const feature = buildFeatureFromAnalysis(analysis, {
      id: `live-${liveSeq}`,
      sampleId: sampleMeta ? sampleMeta.id : null,
      corridorId: loc.corridorId,
      name: loc.name,
      location: loc.location,
      ward: loc.ward,
      lat: loc.lat,
      lng: loc.lng,
      source: 'live',
      privacyRedacted: Boolean(context.privacyRedacted),
      ...metaExtras
    });

    liveIncidents.unshift(feature);
    if (liveIncidents.length > MAX_LIVE_INCIDENTS) {
      liveIncidents.length = MAX_LIVE_INCIDENTS;
    }
    persistDb();
    return feature;
  }

  function resetLiveIncidents() {
    const clearedCount = liveIncidents.length;
    liveIncidents.length = 0;
    liveSeq = 0;
    persistDb();
    return { clearedCount };
  }

  function getFeatureCollection(query = {}) {
    const rawSource = typeof query.source === 'string' ? query.source.trim().toLowerCase() : 'all';
    const sourceFilter =
      rawSource === 'presets' || rawSource === 'live' ? rawSource : 'all';
    const minSeverityRank = parseSeverityRank(query.minSeverity);

    const presets = baselinePresets.map((preset) => {
      const sid = preset.properties.sampleId;
      return presetOverrides.has(sid) ? presetOverrides.get(sid) : preset;
    });

    let features;
    if (sourceFilter === 'presets') {
      features = presets;
    } else if (sourceFilter === 'live') {
      features = liveIncidents.slice();
    } else {
      features = [...liveIncidents, ...presets];
    }

    if (minSeverityRank !== null) {
      features = features.filter(
        (f) => Number(f.properties && f.properties.severityTier) >= minSeverityRank
      );
    }

    return {
      type: 'FeatureCollection',
      generatedAt: new Date().toISOString(),
      count: features.length,
      metadata: {
        city: 'Bengaluru',
        spec: 'RFC 7946',
        crs: 'urn:ogc:def:crs:OGC:1.3:CRS84',
        liveCount: liveIncidents.length,
        presetCount: presets.length,
        filters: {
          source: sourceFilter,
          minSeverity: minSeverityRank !== null ? query.minSeverity.trim() : null
        }
      },
      features
    };
  }

  return {
    recordAnalysis,
    resetLiveIncidents,
    getFeatureCollection,
    getDbPath: () => dbPath
  };
}

module.exports = {
  BENGALURU_CORRIDORS,
  MAX_LIVE_INCIDENTS,
  CLUSTER_RADIUS_M,
  DEFAULT_DB_PATH,
  getCorridorById,
  parseCoordinates,
  parseSeverityRank,
  createGeoJsonStore
};
