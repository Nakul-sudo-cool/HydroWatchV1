/**
 * public/app.js
 * HydroWatch — Emergency Command Center Frontend
 * Dual-mode classic script: runs natively in browsers and exports testable
 * normalizers, API client, and canvas overlay helpers in Node CommonJS.
 */
(function (root) {
  'use strict';

  const MAX_JSON_PAYLOAD_BYTES = 15 * 1024 * 1024;
  const SAFE_IMAGE_PAYLOAD_BYTES = Math.floor(14.5 * 1024 * 1024);
  const DOWNSCALE_THRESHOLD_BYTES = 8 * 1024 * 1024;
  const ANALYZE_TIMEOUT_MS = 95000;
  const DEFAULT_API_TIMEOUT_MS = 10000;
  const COLD_START_NOTICE_MS = 3000;
  const HEALTH_POLL_MS = 15000;

  const BOX_TYPE_COLORS = {
    reference: '#38bdf8',
    hazard: '#f97316',
    vehicle: '#a78bfa'
  };

  const SEVERITY_TIERS = {
    1: {
      level: 'Minimal',
      tier: 1,
      color: '#10b981',
      bgBadge: 'rgba(16, 185, 129, 0.15)',
      statusText: 'Low Risk — Safe to Drive',
      description: 'Shallow ankle-deep puddles under 10 cm. Safe to drive with normal care.'
    },
    2: {
      level: 'Moderate',
      tier: 2,
      color: '#f59e0b',
      bgBadge: 'rgba(245, 158, 11, 0.15)',
      statusText: 'Moderate Water — Risky for Two-Wheelers',
      description: 'Shin-deep water covering street curbs (10–30 cm). Risky for scooters and low cars.'
    },
    3: {
      level: 'Severe',
      tier: 3,
      color: '#ef4444',
      bgBadge: 'rgba(239, 68, 68, 0.15)',
      statusText: 'Deep Water — Unsafe for Cars',
      description: 'Knee-deep flooding (30–60 cm). Regular cars can stall or get stuck; avoid underpasses.'
    },
    4: {
      level: 'Critical',
      tier: 4,
      color: '#dc2626',
      bgBadge: 'rgba(220, 38, 38, 0.22)',
      statusText: 'Dangerous Flooding — Stay Out',
      description: 'Waist-deep or deeper water (60+ cm). Dangerous for all vehicles and people — turn around.'
    }
  };

  function getI18n() {
    return root && root.HydroWatchI18n ? root.HydroWatchI18n : null;
  }

  function getActiveLang() {
    const i18n = getI18n();
    return i18n ? i18n.getLang() : 'en';
  }

  function getEverydayDepthLabel(depthCm) {
    const i18n = getI18n();
    if (i18n) return i18n.getEverydayDepthLabel(depthCm);
    const rawD = toFiniteNumber(depthCm);
    const d = rawD !== null ? Math.max(0, rawD) : 0;
    if (d < 10) return 'Ankle-deep puddle';
    if (d < 25) return 'Shin-deep water';
    if (d < 45) return 'Knee-deep water';
    if (d < 65) return 'Thigh-deep flooding';
    return 'Waist-deep or deeper';
  }

  function formatFeetInches(depthCm, depthInches) {
    const rawD = toFiniteNumber(depthCm);
    const d = rawD !== null ? Math.max(0, rawD) : 0;
    const feet = (d / 30.48).toFixed(1);
    const inches = toFiniteNumber(depthInches) !== null
      ? Number(depthInches).toFixed(0)
      : Math.round(d / 2.54);
    if (getActiveLang() === 'kn') {
      return `~${feet} ಅಡಿ (${inches} ಇಂಚು)`;
    }
    return `~${feet} ft (${inches} in)`;
  }

  function formatVehicleStatusLabel(status) {
    const i18n = getI18n();
    if (i18n) return i18n.getVehicleStatusLabel(status);
    const norm = String(status || '').toUpperCase();
    if (norm === 'PASSABLE') return 'Safe to Pass';
    if (norm === 'CAUTION') return 'Drive Slowly';
    return 'Do Not Enter';
  }

  function formatSeveritySimpleLabel(level) {
    const i18n = getI18n();
    if (i18n) return i18n.getSeveritySimpleLabel(level);
    const norm = String(level || '').trim().toLowerCase();
    if (norm === 'minimal' || norm === '1') return 'Low Risk';
    if (norm === 'moderate' || norm === '2') return 'Moderate Risk';
    if (norm === 'severe' || norm === '3') return 'High Risk';
    if (norm === 'critical' || norm === '4') return 'Extreme Risk';
    return 'Moderate Risk';
  }

  function formatPriorityLabel(priority) {
    const i18n = getI18n();
    if (i18n) return i18n.getPriorityLabel(priority);
    const norm = String(priority || '').trim().toUpperCase();
    if (norm === 'CRITICAL') return 'Urgent';
    if (norm === 'HIGH') return 'Important';
    if (norm === 'MEDIUM') return 'Caution';
    return 'Info';
  }

  function formatSubmersionWords(ratio) {
    const r = toFiniteNumber(ratio);
    if (r === null) return '';
    if (r < 0.35) return 'lightly touching water';
    if (r < 0.65) return 'about half underwater';
    if (r < 0.9) return 'mostly underwater';
    return 'almost fully underwater';
  }

  function formatBoxTypeLabel(type) {
    if (type === 'reference') return 'Measured Object';
    if (type === 'hazard') return 'Road Danger';
    if (type === 'vehicle') return 'Vehicle';
    return 'Marker';
  }

  function formatTerrainLayman(terrain, clusterStats) {
    const parts = [];
    if (terrain && typeof terrain === 'object') {
      const slope = toFiniteNumber(terrain.slopePercent);
      if (slope !== null) {
        if (slope < 2) parts.push('Flat street area (water pools easily)');
        else if (slope < 5) parts.push('Gentle road slope');
        else parts.push('Steeper road slope');
      }
    }
    if (clusterStats && typeof clusterStats === 'object') {
      const count = toFiniteNumber(clusterStats.neighborCount) || 0;
      if (count > 0 && toFiniteNumber(clusterStats.medianDepthCm) !== null) {
        parts.push(`Matches ${count} nearby report${count === 1 ? '' : 's'} (around ${clusterStats.medianDepthCm} cm)`);
      } else {
        parts.push('First report in this spot');
      }
    }
    return parts.join(' · ');
  }

  const FALLBACK_ANCHORS = [
    { key: 'pedestrian_ankle', name: 'Pedestrian Ankle Level', typicalHeightCm: 10, description: 'Water reaching human ankle' },
    { key: 'curb_sidewalk', name: 'Standard Sidewalk Curb', typicalHeightCm: 15, description: 'Road curb / pedestrian walkway edge' },
    { key: 'car_wheel_rim', name: 'Car Wheel Rim Bottom', typicalHeightCm: 15, description: 'Lower rim edge of passenger car wheel' },
    { key: 'pedestrian_shin', name: 'Pedestrian Shin Level', typicalHeightCm: 22, description: 'Water reaching mid-shin' },
    { key: 'car_door_sill', name: 'Passenger Car Door Sill', typicalHeightCm: 38, description: 'Bottom of passenger car door threshold' },
    { key: 'car_wheel_half', name: 'Car Wheel Center Hub', typicalHeightCm: 31, description: 'Submerged up to car wheel axle hub' },
    { key: 'pedestrian_knee', name: 'Pedestrian Knee Level', typicalHeightCm: 45, description: 'Water reaching human knee' },
    { key: 'car_bumper', name: 'Passenger Car Bumper', typicalHeightCm: 50, description: 'Front/rear passenger car bumper' },
    { key: 'car_tire_full', name: 'Standard Car Tire Top', typicalHeightCm: 63, description: 'Entire car tire submerged to wheel arch' },
    { key: 'car_hood_grille', name: 'Car Hood / Headlight Grille', typicalHeightCm: 75, description: 'Water at front grille / air intake' },
    { key: 'pedestrian_waist', name: 'Pedestrian Waist Level', typicalHeightCm: 95, description: 'Waist-deep dangerous torrent' },
    { key: 'suv_hood', name: 'SUV / Bus Threshold', typicalHeightCm: 105, description: 'Water reaching high SUV hood level' }
  ];

  const VEHICLE_ORDER = ['two-wheelers', 'sedans', 'SUVs', 'buses/trucks'];

  function clamp(value, min, max) {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
  }

  function toFiniteNumber(value) {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string') {
      if (value.trim() === '') return null;
      const num = Number(value);
      return Number.isFinite(num) ? num : null;
    }
    return null;
  }

  function toNonEmptyString(val, fallback = '') {
    return typeof val === 'string' && val.trim() ? val.trim() : fallback;
  }

  function formatSampleAttribution(attr) {
    if (typeof attr === 'string') {
      return attr.trim();
    }
    if (attr && typeof attr === 'object' && !Array.isArray(attr)) {
      const parts = [attr.source, attr.title, attr.author, attr.license]
        .map((v) => toNonEmptyString(v, ''))
        .filter(Boolean);
      return parts.join(' — ');
    }
    return '';
  }

  function estimatePayloadBytes(obj) {
    try {
      const json = typeof obj === 'string' ? obj : JSON.stringify(obj);
      if (typeof TextEncoder !== 'undefined') {
        return new TextEncoder().encode(json).length;
      }
      return Buffer.byteLength(json, 'utf8');
    } catch (_err) {
      return 0;
    }
  }

  function getSeverityFromDepth(depthCm) {
    const rawD = toFiniteNumber(depthCm);
    const d = rawD !== null ? Math.max(0, rawD) : 0;
    if (d < 10) return Object.assign({}, SEVERITY_TIERS[1]);
    if (d < 30) return Object.assign({}, SEVERITY_TIERS[2]);
    if (d < 60) return Object.assign({}, SEVERITY_TIERS[3]);
    return Object.assign({}, SEVERITY_TIERS[4]);
  }

  function resolveSeverityTier(level, fallbackDepthCm) {
    const norm = String(level || '').trim().toLowerCase();
    if (norm === 'minimal') return 1;
    if (norm === 'moderate') return 2;
    if (norm === 'severe') return 3;
    if (norm === 'critical') return 4;
    return getSeverityFromDepth(fallbackDepthCm).tier;
  }

  function synthesizeVehicleClearance(depthCm) {
    const rawD = toFiniteNumber(depthCm);
    const d = rawD !== null ? Math.max(0, rawD) : 0;

    const twoWheelerStatus = d <= 15 ? 'PASSABLE' : d <= 20 ? 'CAUTION' : 'IMPASSABLE';
    const sedanStatus = d <= 20 ? 'PASSABLE' : d <= 30 ? 'CAUTION' : 'IMPASSABLE';
    const suvStatus = d <= 40 ? 'PASSABLE' : d <= 60 ? 'CAUTION' : 'IMPASSABLE';
    const busStatus = d <= 50 ? 'PASSABLE' : d <= 80 ? 'CAUTION' : 'IMPASSABLE';

    const statusToColor = (status) => (
      status === 'PASSABLE' ? '#10b981' : status === 'CAUTION' ? '#f59e0b' : '#ef4444'
    );

    let busAdvisory;
    if (d <= 25) {
      busAdvisory = 'Safe to pass for buses and large trucks.';
    } else if (d <= 50) {
      busAdvisory = 'High-floor buses and trucks can pass. Low-floor AC buses should stay out to avoid water damage.';
    } else if (d <= 80) {
      busAdvisory = 'Drive slowly in high-floor buses or trucks so you do not create waves. Low-floor AC buses must not enter.';
    } else {
      busAdvisory = 'Do not enter. Water is too deep even for buses and heavy trucks.';
    }

    return [
      {
        id: 'two-wheelers',
        category: 'two-wheelers',
        vehicle: 'Scooters & Motorcycles',
        intakeLimitCm: 15,
        cautionLimitCm: 20,
        status: twoWheelerStatus,
        passable: twoWheelerStatus === 'PASSABLE',
        statusColor: statusToColor(twoWheelerStatus),
        advisory: twoWheelerStatus === 'PASSABLE'
          ? 'Safe to ride slowly. Watch for slippery patches and hidden potholes.'
          : twoWheelerStatus === 'CAUTION'
          ? 'Drive slowly. Water may reach the exhaust pipe and hide deep potholes.'
          : 'Do not enter. Water is too deep — your engine can stall and the current can knock a bike over.'
      },
      {
        id: 'sedans',
        category: 'sedans',
        vehicle: 'Cars & Hatchbacks',
        intakeLimitCm: 20,
        cautionLimitCm: 30,
        status: sedanStatus,
        passable: sedanStatus === 'PASSABLE',
        statusColor: statusToColor(sedanStatus),
        advisory: sedanStatus === 'PASSABLE'
          ? 'Safe to drive. Keep a steady, slow speed so water does not splash into the engine.'
          : sedanStatus === 'CAUTION'
          ? 'Drive slowly. Water is close to the door sill — avoid deeper dips in the road.'
          : 'Do not enter. Water can flood the engine, short-circuit electronics, or lift the car.'
      },
      {
        id: 'SUVs',
        category: 'SUVs',
        vehicle: 'SUVs & Tall Cars',
        intakeLimitCm: 40,
        cautionLimitCm: 60,
        status: suvStatus,
        passable: suvStatus === 'PASSABLE',
        statusColor: statusToColor(suvStatus),
        advisory: suvStatus === 'PASSABLE'
          ? 'Safe to drive with plenty of ground clearance.'
          : suvStatus === 'CAUTION'
          ? 'Drive slowly in a low gear and avoid deep underpasses.'
          : 'Do not enter. Even tall SUVs can lose traction or float at this depth.'
      },
      {
        id: 'buses/trucks',
        category: 'buses/trucks',
        vehicle: 'Buses & Large Trucks',
        intakeLimitCm: 50,
        cautionLimitCm: 80,
        status: busStatus,
        passable: busStatus === 'PASSABLE',
        statusColor: statusToColor(busStatus),
        advisory: busAdvisory
      }
    ];
  }

  function getVehicleDisplayMeta(item) {
    const raw = item && typeof item === 'object' ? item : {};
    const probe = `${raw.id || ''} ${raw.category || ''} ${raw.vehicle || ''}`.toLowerCase();

    let canonicalId = 'sedans';
    let defaultLabel = 'Sedans & Hatchbacks';
    let defaultIntake = 20;
    let defaultCaution = 30;

    if (probe.includes('two-wheel') || probe.includes('2-wheel') || probe.includes('scooter') || probe.includes('bike')) {
      canonicalId = 'two-wheelers';
      defaultLabel = 'Two-Wheelers (Scooters/Motorcycles)';
      defaultIntake = 15;
      defaultCaution = 20;
    } else if (probe.includes('suv') || probe.includes('crossover')) {
      canonicalId = 'SUVs';
      defaultLabel = 'SUVs & High-Clearance Crossovers';
      defaultIntake = 40;
      defaultCaution = 60;
    } else if (probe.includes('bus') || probe.includes('truck') || probe.includes('heavy')) {
      canonicalId = 'buses/trucks';
      defaultLabel = 'Buses & Heavy Commercial Trucks';
      defaultIntake = 50;
      defaultCaution = 80;
    }

    const rawStatus = toNonEmptyString(raw.status, 'CAUTION').toUpperCase();
    const status = rawStatus === 'PASSABLE' || rawStatus === 'CAUTION' || rawStatus === 'IMPASSABLE'
      ? rawStatus
      : (raw.passable === true ? 'PASSABLE' : 'CAUTION');

    const statusColor = toNonEmptyString(raw.statusColor, (
      status === 'PASSABLE' ? '#10b981' : status === 'CAUTION' ? '#f59e0b' : '#ef4444'
    ));

    const parsedIntake = toFiniteNumber(raw.intakeLimitCm);
    const intakeLimitCm = parsedIntake !== null && parsedIntake > 0 ? parsedIntake : defaultIntake;
    const parsedCaution = toFiniteNumber(raw.cautionLimitCm);
    const cautionLimitCm = parsedCaution !== null
      ? Math.max(0, parsedCaution)
      : (raw.cautionLimitCm === null ? null : defaultCaution);

    return {
      id: canonicalId,
      category: toNonEmptyString(raw.category, canonicalId),
      vehicle: toNonEmptyString(raw.vehicle, defaultLabel),
      intakeLimitCm,
      cautionLimitCm,
      status,
      passable: typeof raw.passable === 'boolean' ? raw.passable : status === 'PASSABLE',
      statusColor,
      advisory: toNonEmptyString(raw.advisory, '')
    };
  }

  function normalizeHealthResponse(raw) {
    const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const parsedPort = toFiniteNumber(data.port);
    const gemini = data.gemini && typeof data.gemini === 'object' ? data.gemini : {};

    return {
      status: toNonEmptyString(data.status, 'ok'),
      service: toNonEmptyString(data.service, 'hydrowatch-analyzer'),
      port: parsedPort !== null && parsedPort >= 0 ? parsedPort : 3000,
      gemini: {
        configured: Boolean(gemini.configured),
        model: toNonEmptyString(gemini.model, 'gemini-4-hydrogen')
      },
      timestamp: toNonEmptyString(data.timestamp, new Date().toISOString())
    };
  }

  function normalizeModelsResponse(raw) {
    const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const installedModels = Array.isArray(data.installedModels)
      ? data.installedModels
        .map((m) => (typeof m === 'string' ? m.trim() : toNonEmptyString(m && (m.name || m.model), '')))
        .filter(Boolean)
      : [];

    const anchorsInput = data.referenceAnchors;
    const referenceAnchors = [];

    if (Array.isArray(anchorsInput)) {
      for (const item of anchorsInput) {
        if (!item || typeof item !== 'object') continue;
        const key = toNonEmptyString(item.key, toNonEmptyString(item.id, ''));
        if (!key) continue;
        const rawHeight = toFiniteNumber(item.typicalHeightCm ?? item.typicalBaselineCm ?? item.heightCm ?? item.cm);
        const height = rawHeight !== null ? Math.max(0, rawHeight) : null;
        referenceAnchors.push({
          key,
          name: toNonEmptyString(item.name, key),
          typicalHeightCm: height,
          description: toNonEmptyString(item.description, '')
        });
      }
    } else if (anchorsInput && typeof anchorsInput === 'object') {
      for (const [key, item] of Object.entries(anchorsInput)) {
        if (!item || typeof item !== 'object') continue;
        const rawHeight = toFiniteNumber(item.typicalHeightCm ?? item.typicalBaselineCm ?? item.heightCm ?? item.cm);
        const height = rawHeight !== null ? Math.max(0, rawHeight) : null;
        referenceAnchors.push({
          key,
          name: toNonEmptyString(item.name, key),
          typicalHeightCm: height,
          description: toNonEmptyString(item.description, '')
        });
      }
    }

    return {
      defaultVisionModel: toNonEmptyString(data.defaultVisionModel, 'gemini-4-hydrogen'),
      geminiConfigured: Boolean(data.geminiConfigured),
      availableEngines: Array.isArray(data.availableEngines) ? data.availableEngines : ['gemini'],
      referenceAnchors: referenceAnchors.length > 0 ? referenceAnchors : FALLBACK_ANCHORS.slice()
    };
  }

  function normalizeSamplesResponse(raw) {
    const list = Array.isArray(raw)
      ? raw
      : (raw && Array.isArray(raw.samples) ? raw.samples : []);

    return list
      .filter((s) => s && typeof s === 'object' && typeof s.id === 'string' && s.id.trim())
      .map((s) => {
        const id = s.id.trim();
        return {
          id,
          name: toNonEmptyString(s.name, id),
          location: toNonEmptyString(s.location, ''),
          ward: toNonEmptyString(s.ward, ''),
          coordinates: s.coordinates && typeof s.coordinates === 'object' ? s.coordinates : null,
          imageUrl: toNonEmptyString(s.imageUrl, `/samples/${id}.jpg`),
          expectedSeverity: toNonEmptyString(s.expectedSeverity, 'Moderate'),
          defaultAnchor: toNonEmptyString(s.defaultAnchor, null),
          summary: toNonEmptyString(s.summary, ''),
          attribution: formatSampleAttribution(s.attribution)
        };
      });
  }

  function normalizeAnalysisResponse(raw) {
    const data = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const rawDepthNum = toFiniteNumber(data.depthCm);
    const rawDepthCm = rawDepthNum !== null && rawDepthNum >= 0 ? rawDepthNum : 0;
    const depthCm = Math.round(rawDepthCm * 10) / 10;

    const rawInchesNum = toFiniteNumber(data.depthInches);
    const depthInches = rawInchesNum !== null && rawInchesNum >= 0
      ? Number(rawInchesNum.toFixed(1))
      : Number((rawDepthCm / 2.54).toFixed(1));

    const fallbackSev = getSeverityFromDepth(rawDepthCm);
    const rawSev = data.severity && typeof data.severity === 'object' && !Array.isArray(data.severity)
      ? data.severity
      : {};
    const parsedTier = toFiniteNumber(rawSev.tier);
    const tier = parsedTier !== null
      ? clamp(Math.round(parsedTier), 1, 4)
      : resolveSeverityTier(typeof rawSev.level === 'string' ? rawSev.level : '', rawDepthCm);
    const tierPreset = SEVERITY_TIERS[tier] || fallbackSev;
    const rawSevLevel = toNonEmptyString(rawSev.level, '');

    const severity = {
      level: rawSevLevel || tierPreset.level,
      tier,
      color: toNonEmptyString(rawSev.color, tierPreset.color),
      bgBadge: toNonEmptyString(rawSev.bgBadge, tierPreset.bgBadge),
      statusText: toNonEmptyString(rawSev.statusText, tierPreset.statusText),
      description: toNonEmptyString(rawSev.description, tierPreset.description)
    };

    const rawVehicles = Array.isArray(data.vehicleClearance) ? data.vehicleClearance : [];
    const normalizedVehicles = rawVehicles.length > 0
      ? rawVehicles.map(getVehicleDisplayMeta)
      : synthesizeVehicleClearance(rawDepthCm);
    normalizedVehicles.sort((a, b) => {
      const ia = VEHICLE_ORDER.indexOf(a.id);
      const ib = VEHICLE_ORDER.indexOf(b.id);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });

    const rawHazards = Array.isArray(data.secondaryHazards) ? data.secondaryHazards : [];
    const secondaryHazards = rawHazards
      .map((h) => {
        if (typeof h === 'string') return h.trim();
        if (h && typeof h === 'object' && !Array.isArray(h)) {
          return toNonEmptyString(h.label, toNonEmptyString(h.name, toNonEmptyString(h.description, toNonEmptyString(h.type, ''))));
        }
        return '';
      })
      .filter(Boolean);

    let detectedAnchor = null;
    if (data.detectedAnchor && typeof data.detectedAnchor === 'object' && !Array.isArray(data.detectedAnchor)) {
      const baselineNum = toFiniteNumber(
        data.detectedAnchor.typicalBaselineCm ?? data.detectedAnchor.typicalHeightCm
      );
      const ratioNum = toFiniteNumber(data.detectedAnchor.submersionRatio);
      const anchorKey = toNonEmptyString(data.detectedAnchor.key, 'unknown');
      detectedAnchor = {
        key: anchorKey,
        name: toNonEmptyString(data.detectedAnchor.name, anchorKey === 'unknown' ? 'Reference Anchor' : anchorKey),
        typicalBaselineCm: baselineNum !== null && baselineNum > 0 ? baselineNum : null,
        submersionRatio: ratioNum !== null ? clamp(ratioNum, 0.1, 1.5) : 1.0
      };
    }

    let referenceObjects = Array.isArray(data.referenceObjects)
      ? data.referenceObjects
        .filter((r) => r && typeof r === 'object' && !Array.isArray(r))
        .map((r, idx) => {
          const estDepthNum = toFiniteNumber(r.estimatedDepthCm ?? r.depthCm);
          const refSubmersionNum = toFiniteNumber(r.submersionRatio);
          const refConfNum = toFiniteNumber(r.confidence);
          const refKey = toNonEmptyString(r.key, 'reference');
          return {
            id: toNonEmptyString(r.id, toNonEmptyString(r.boxId, `ref-${idx + 1}`)),
            key: refKey,
            name: toNonEmptyString(r.name, toNonEmptyString(r.label, refKey === 'reference' ? 'Reference Object' : refKey)),
            estimatedDepthCm: estDepthNum !== null ? Math.max(0, estDepthNum) : depthCm,
            submersionRatio: refSubmersionNum !== null ? clamp(refSubmersionNum, 0.1, 1.5) : null,
            confidence: refConfNum !== null ? clamp(refConfNum, 0, 1) : null,
            bbox: r.bbox && typeof r.bbox === 'object' && !Array.isArray(r.bbox) ? r.bbox : null
          };
        })
      : [];

    if (referenceObjects.length === 0 && detectedAnchor) {
      referenceObjects = [{
        id: 'ref-1',
        key: detectedAnchor.key,
        name: detectedAnchor.name,
        estimatedDepthCm: depthCm,
        submersionRatio: detectedAnchor.submersionRatio,
        confidence: null,
        bbox: null
      }];
    }

    const rawAdvisories = Array.isArray(data.advisories) ? data.advisories : [];
    let advisories = rawAdvisories
      .map((a) => {
        if (typeof a === 'string') {
          const text = a.trim();
          return text ? { audience: 'Commuters & Ops', priority: tier >= 3 ? 'HIGH' : 'MEDIUM', text } : null;
        }
        if (a && typeof a === 'object' && !Array.isArray(a)) {
          const text = toNonEmptyString(a.text, '');
          if (!text) return null;
          return {
            audience: toNonEmptyString(a.audience, 'General Public'),
            priority: toNonEmptyString(a.priority, tier >= 4 ? 'CRITICAL' : tier === 3 ? 'HIGH' : 'MEDIUM').toUpperCase(),
            text
          };
        }
        return null;
      })
      .filter(Boolean);

    if (advisories.length === 0) {
      advisories = [
        {
          audience: 'Commuters',
          priority: tier >= 4 ? 'CRITICAL' : tier === 3 ? 'HIGH' : tier === 2 ? 'MEDIUM' : 'LOW',
          text: severity.description
        }
      ];
      if (secondaryHazards.length > 0) {
        advisories.push({
          audience: 'BBMP Field Ops',
          priority: tier >= 3 ? 'HIGH' : 'MEDIUM',
          text: `Monitor secondary hazards: ${secondaryHazards.slice(0, 2).join('; ')}.`
        });
      }
    }

    const rawOverlay = data.overlayMarkers && typeof data.overlayMarkers === 'object' && !Array.isArray(data.overlayMarkers)
      ? data.overlayMarkers
      : null;

    const rawWaterLine = rawOverlay ? toFiniteNumber(rawOverlay.waterLineYPercent) : null;
    const waterLineYPercent = rawWaterLine !== null ? clamp(rawWaterLine, 0, 100) : null;

    const defaultWaterLineLabel = waterLineYPercent !== null
      ? `Est. Water Surface (~${depthCm} cm / ${depthInches} in)`
      : null;
    const waterLineLabel = rawOverlay
      ? toNonEmptyString(rawOverlay.waterLineLabel, defaultWaterLineLabel)
      : defaultWaterLineLabel;

    const rawBoxes = rawOverlay && Array.isArray(rawOverlay.boundingBoxes)
      ? rawOverlay.boundingBoxes
      : [];

    const boundingBoxes = rawBoxes
      .filter((b) => b && typeof b === 'object' && !Array.isArray(b))
      .map((b, idx) => {
        const rawType = toNonEmptyString(b.type, 'reference').toLowerCase();
        const type = rawType === 'hazard' || rawType === 'vehicle' || rawType === 'reference'
          ? rawType
          : 'reference';
        const rawX = toFiniteNumber(b.xPercent);
        const rawY = toFiniteNumber(b.yPercent);
        const rawW = toFiniteNumber(b.widthPercent);
        const rawH = toFiniteNumber(b.heightPercent);
        const rawConf = toFiniteNumber(b.confidence);
        const xPercent = clamp(rawX !== null ? rawX : 10, 0, 98);
        const yPercent = clamp(rawY !== null ? rawY : 10, 0, 98);
        const widthPercent = clamp(rawW !== null ? rawW : 15, 2, Math.max(2, 100 - xPercent));
        const heightPercent = clamp(rawH !== null ? rawH : 15, 2, Math.max(2, 100 - yPercent));

        return {
          id: toNonEmptyString(b.id, `${type}-${idx + 1}`),
          type,
          label: toNonEmptyString(b.label, toNonEmptyString(b.name, type.toUpperCase())),
          xPercent,
          yPercent,
          widthPercent,
          heightPercent,
          color: toNonEmptyString(b.color, BOX_TYPE_COLORS[type] || BOX_TYPE_COLORS.reference),
          confidence: rawConf !== null ? clamp(rawConf, 0, 1) : null
        };
      });

    const fallbackUsed = Boolean(data.fallbackUsed);
    const analysisSource = toNonEmptyString(
      data.analysisSource,
      'gemini-gemini-4-hydrogen'
    );

    const rawRange = data.depthRange && typeof data.depthRange === 'object' ? data.depthRange : null;
    const rawConf = data.confidence && typeof data.confidence === 'object' ? data.confidence : null;
    const confScore = rawConf && toFiniteNumber(rawConf.score) !== null ? clamp(Math.round(rawConf.score), 0, 100) : null;
    const confLabel = rawConf ? toNonEmptyString(rawConf.label, confScore >= 80 ? 'High' : confScore >= 60 ? 'Medium' : 'Low') : null;

    return {
      ok: data.ok !== false,
      analysisSource,
      fallbackUsed,
      fallbackReason: toNonEmptyString(data.fallbackReason, null),
      model: toNonEmptyString(data.model, 'gemini-4-hydrogen'),
      sampleId: toNonEmptyString(data.sampleId, null),
      location: toNonEmptyString(data.location, null),
      ward: toNonEmptyString(data.ward, null),
      coordinates:
        data.coordinates &&
        typeof data.coordinates === 'object' &&
        toFiniteNumber(data.coordinates.lat) !== null &&
        toFiniteNumber(data.coordinates.lng) !== null
          ? {
              lat: Number(toFiniteNumber(data.coordinates.lat).toFixed(6)),
              lng: Number(toFiniteNumber(data.coordinates.lng).toFixed(6))
            }
          : null,
      depthCm,
      depthInches,
      depthRange: rawRange
        ? {
            minCm: toFiniteNumber(rawRange.minCm) ?? depthCm,
            maxCm: toFiniteNumber(rawRange.maxCm) ?? depthCm
          }
        : { minCm: depthCm, maxCm: depthCm },
      confidence: rawConf
        ? {
            score: confScore !== null ? confScore : 75,
            label: confLabel || 'Medium',
            method: toNonEmptyString(rawConf.method, 'ai-single-pass'),
            reasons: Array.isArray(rawConf.reasons) ? rawConf.reasons : []
          }
        : null,
      terrain: data.terrain && typeof data.terrain === 'object' ? data.terrain : null,
      clusterStats: data.clusterStats && typeof data.clusterStats === 'object' ? data.clusterStats : null,
      verificationStatus: toNonEmptyString(data.verificationStatus, null),
      outlierReason: toNonEmptyString(data.outlierReason, null),
      twoPassApplied: Boolean(data.twoPassApplied),
      rulerCalibrated: Boolean(data.rulerCalibrated),
      severity,
      detectedAnchor,
      referenceObjects,
      vehicleClearance: normalizedVehicles,
      secondaryHazards,
      advisories,
      overlayMarkers: {
        waterLineYPercent,
        waterLineLabel,
        boundingBoxes
      },
      visualObservations: toNonEmptyString(data.visualObservations, ''),
      timestamp: toNonEmptyString(data.timestamp, new Date().toISOString())
    };
  }

  // --- API Client ---
  async function requestJson(url, options, fetchImpl) {
    const fetchFn = fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) {
      return { ok: false, status: 0, error: 'Fetch API is unavailable in this environment.' };
    }

    const opts = options || {};
    const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : DEFAULT_API_TIMEOUT_MS;
    const controller = new AbortController();
    let timedOut = false;

    const externalSignal = opts.signal;
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        return { ok: false, status: 0, aborted: true, error: 'Request aborted.' };
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const response = await fetchFn(url, {
        method: opts.method || 'GET',
        headers: opts.headers,
        body: opts.body,
        signal: controller.signal
      });

      let parsed = null;
      let jsonInvalid = false;
      const text = await response.text();
      const trimmed = typeof text === 'string' ? text.trim() : '';
      if (trimmed) {
        try {
          parsed = JSON.parse(trimmed);
        } catch (_parseErr) {
          jsonInvalid = true;
          parsed = { rawText: text };
        }
      } else {
        jsonInvalid = true;
      }

      if (!response.ok) {
        const msg = (parsed && (parsed.error || parsed.message)) || `HTTP ${response.status} error`;
        return { ok: false, status: response.status, error: msg, data: parsed };
      }

      if (jsonInvalid || parsed === null || typeof parsed !== 'object') {
        return {
          ok: false,
          status: response.status || 500,
          error: 'The server returned an unexpected response while checking the photo. Please wait a moment and try again.',
          data: parsed
        };
      }

      return { ok: true, status: response.status, data: parsed };
    } catch (err) {
      if (err && err.name === 'AbortError' && !timedOut) {
        return { ok: false, status: 0, aborted: true, error: 'Request aborted.' };
      }
      if (timedOut) {
        return {
          ok: false,
          status: 408,
          error: `Request timed out after ${Math.round(timeoutMs / 1000)}s.`
        };
      }
      return {
        ok: false,
        status: 0,
        error: err && err.message ? err.message : 'Network error connecting to HydroWatch server.'
      };
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  async function fetchHealth(opts) {
    const o = opts || {};
    const res = await requestJson('/api/health', { signal: o.signal, timeoutMs: o.timeoutMs || 6000 }, o.fetchImpl);
    if (!res.ok) return res;
    return { ok: true, status: res.status, data: normalizeHealthResponse(res.data) };
  }

  async function fetchModels(opts) {
    const o = opts || {};
    const res = await requestJson('/api/models', { signal: o.signal, timeoutMs: o.timeoutMs || 6000 }, o.fetchImpl);
    if (!res.ok) return res;
    return { ok: true, status: res.status, data: normalizeModelsResponse(res.data) };
  }

  async function fetchSamples(opts) {
    const o = opts || {};
    const res = await requestJson('/api/samples', { signal: o.signal, timeoutMs: o.timeoutMs || 8000 }, o.fetchImpl);
    if (!res.ok) return res;
    return { ok: true, status: res.status, data: normalizeSamplesResponse(res.data) };
  }

  function buildGeoJsonUrl(opts) {
    const o = opts || {};
    const params = [];
    if (typeof o.minSeverity === 'string' && o.minSeverity.trim()) {
      params.push(`minSeverity=${encodeURIComponent(o.minSeverity.trim())}`);
    }
    if (typeof o.source === 'string' && o.source.trim()) {
      params.push(`source=${encodeURIComponent(o.source.trim())}`);
    }
    if (o.download) {
      params.push('download=1');
    }
    return params.length ? `/api/hazards.geojson?${params.join('&')}` : '/api/hazards.geojson';
  }

  async function fetchCorridors(opts) {
    const o = opts || {};
    const res = await requestJson('/api/corridors', { signal: o.signal, timeoutMs: o.timeoutMs || 6000 }, o.fetchImpl);
    if (!res.ok) return res;
    const list = res.data && Array.isArray(res.data.corridors) ? res.data.corridors : [];
    return { ok: true, status: res.status, data: list };
  }

  async function fetchBbmpStatus(opts) {
    const o = opts || {};
    return requestJson('/api/bbmp/check', { signal: o.signal, timeoutMs: o.timeoutMs || 8000 }, o.fetchImpl);
  }

  function buildBbmpTicketDraft(analysis, options) {
    const opts = options || {};
    const corridor = opts.corridor && typeof opts.corridor === 'object' ? opts.corridor : null;
    const coords =
      (analysis && analysis.coordinates) ||
      opts.customCoordinates ||
      (corridor && Number.isFinite(corridor.lat) && Number.isFinite(corridor.lng)
        ? { lat: corridor.lat, lng: corridor.lng }
        : null);

    const location =
      toNonEmptyString(analysis && analysis.location, '') ||
      toNonEmptyString(corridor && corridor.location, '') ||
      toNonEmptyString(opts.areaLabel, 'Bengaluru');
    const ward =
      toNonEmptyString(analysis && analysis.ward, '') ||
      toNonEmptyString(corridor && corridor.ward, '');
    const landmark = toNonEmptyString(opts.landmark, '');

    const areaParts = [location];
    if (ward) areaParts.push(ward);
    if (coords) areaParts.push(`GPS ${coords.lat}, ${coords.lng}`);
    const areaLine = areaParts.join(' · ');

    if (!analysis) {
      return {
        category: 'Storm Water Drain — Road Waterlogging & Flooding',
        areaLine,
        subject: `Road waterlogging complaint at ${location}`,
        description: [
          `Location: ${location}`,
          ward ? `BBMP Ward: ${ward}` : null,
          landmark ? `Nearest Landmark: ${landmark}` : null,
          coords ? `GPS Coordinates: ${coords.lat}, ${coords.lng}` : null,
          '',
          'Issue: Severe rainwater logging on the road. Requesting urgent BBMP storm water drain clearing and pumping.'
        ]
          .filter((line) => line !== null)
          .join('\n')
      };
    }

    const depthCm = Number.isFinite(Number(analysis.depthCm)) ? Math.round(Number(analysis.depthCm)) : 0;
    const depthInches = Number.isFinite(Number(analysis.depthInches))
      ? Number(analysis.depthInches).toFixed(1)
      : (depthCm / 2.54).toFixed(1);
    const everydayDepth = getEverydayDepthLabel(depthCm);
    const riskLabel = formatSeveritySimpleLabel(analysis.severity && analysis.severity.tier);

    const hazards = Array.isArray(analysis.secondaryHazards) ? analysis.secondaryHazards : [];
    const hazardProbe = `${location} ${hazards.join(' ')} ${analysis.visualObservations || ''}`.toLowerCase();

    let category = 'Storm Water Drain — Road Waterlogging & Flooding';
    if (hazardProbe.includes('electric') || hazardProbe.includes('wire') || hazardProbe.includes('transformer')) {
      category = 'Storm Water Drain — Road Waterlogging & Electrical Hazard';
    } else if (hazardProbe.includes('underpass')) {
      category = 'Storm Water Drain — Underpass Flooding & Drainage Blockage';
    }

    const vehicles = Array.isArray(analysis.vehicleClearance) ? analysis.vehicleClearance : [];
    const blockedVehicles = vehicles
      .filter((v) => v.status === 'IMPASSABLE')
      .map((v) => v.vehicle);
    const cautionVehicles = vehicles
      .filter((v) => v.status === 'CAUTION')
      .map((v) => v.vehicle);

    const subject =
      blockedVehicles.length > 0
        ? `${everydayDepth} (~${depthCm} cm) at ${location} — unsafe for ${blockedVehicles.slice(0, 2).join(' & ')}`
        : `${everydayDepth} (~${depthCm} cm) reported at ${location}`;

    const scanTime = analysis.timestamp
      ? new Date(analysis.timestamp).toLocaleString([], {
          dateStyle: 'medium',
          timeStyle: 'short'
        })
      : new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

    const lines = [
      `Location: ${location}`,
      ward ? `BBMP Ward: ${ward}` : null,
      landmark ? `Nearest Landmark: ${landmark}` : null,
      coords ? `GPS Coordinates: ${coords.lat}, ${coords.lng}` : null,
      `Observed At: ${scanTime}`,
      '',
      `Estimated Water Depth: ~${depthCm} cm (${depthInches} inches) — ${everydayDepth}`,
      `Road Risk Level: ${riskLabel}`,
      blockedVehicles.length > 0
        ? `Vehicles Unable to Pass: ${blockedVehicles.join(', ')}`
        : cautionVehicles.length > 0
        ? `Vehicles Requiring Caution: ${cautionVehicles.join(', ')}`
        : 'Vehicle Impact: Passable slowly with caution',
      analysis.visualObservations ? `Photo Summary: ${analysis.visualObservations}` : null,
      hazards.length > 0 ? `Spotted Dangers: ${hazards.join('; ')}` : null,
      '',
      'Request: Please inspect and clear blocked storm water drains / pump out standing water at this location.'
    ];

    return {
      category,
      areaLine,
      subject,
      description: lines.filter((l) => l !== null).join('\n')
    };
  }

  async function fetchGeoJsonFeed(opts) {
    const o = opts || {};
    const url = buildGeoJsonUrl({ minSeverity: o.minSeverity, source: o.source });
    const res = await requestJson(url, { signal: o.signal, timeoutMs: o.timeoutMs || 8000 }, o.fetchImpl);
    if (!res.ok) return res;
    const raw = res.data && typeof res.data === 'object' ? res.data : {};
    if (raw.type !== 'FeatureCollection' || !Array.isArray(raw.features)) {
      return {
        ok: false,
        status: res.status || 502,
        error: 'Invalid RFC 7946 FeatureCollection received from /api/hazards.geojson.'
      };
    }
    return { ok: true, status: res.status, data: raw };
  }

  function extractBoxCropDataUrl(imageEl, box) {
    if (
      !imageEl ||
      !box ||
      typeof document === 'undefined' ||
      typeof document.createElement !== 'function'
    ) {
      return null;
    }
    const natW = imageEl.naturalWidth || imageEl.width || 800;
    const natH = imageEl.naturalHeight || imageEl.height || 600;
    const padX = Math.max(4, box.widthPercent * 0.18);
    const padY = Math.max(4, box.heightPercent * 0.18);
    const xPct = clamp(box.xPercent - padX, 0, 96);
    const yPct = clamp(box.yPercent - padY, 0, 96);
    const wPct = clamp(box.widthPercent + padX * 2, 4, 100 - xPct);
    const hPct = clamp(box.heightPercent + padY * 2, 4, 100 - yPct);

    const sx = Math.max(0, Math.round((xPct / 100) * natW));
    const sy = Math.max(0, Math.round((yPct / 100) * natH));
    const sw = Math.max(16, Math.min(natW - sx, Math.round((wPct / 100) * natW)));
    const sh = Math.max(16, Math.min(natH - sy, Math.round((hPct / 100) * natH)));

    const maxCropDim = 640;
    const scale = Math.min(1, maxCropDim / Math.max(sw, sh));
    const outW = Math.max(16, Math.round(sw * scale));
    const outH = Math.max(16, Math.round(sh * scale));

    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const octx = offscreen.getContext('2d');
    if (!octx) return null;
    octx.drawImage(imageEl, sx, sy, sw, sh, 0, 0, outW, outH);
    return offscreen.toDataURL('image/jpeg', 0.9);
  }

  async function analyzeCrops(payload, opts) {
    const o = opts || {};
    const res = await requestJson(
      '/api/analyze-crops',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
        signal: o.signal,
        timeoutMs: o.timeoutMs || ANALYZE_TIMEOUT_MS
      },
      o.fetchImpl
    );
    if (!res.ok) return res;
    if (!res.data || typeof res.data !== 'object' || Array.isArray(res.data)) {
      return { ok: false, status: res.status || 502, error: 'Invalid crop refinement payload.' };
    }
    return { ok: true, status: res.status, data: normalizeAnalysisResponse(res.data) };
  }

  async function resetLocalDb(opts) {
    const o = opts || {};
    return requestJson(
      '/api/reports/reset',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: o.signal,
        timeoutMs: o.timeoutMs || 6000
      },
      o.fetchImpl
    );
  }

  async function analyzeImage(payload, opts) {
    const o = opts || {};
    const bodyObj = payload && typeof payload === 'object' ? payload : {};
    if (!bodyObj.sampleId && !bodyObj.image) {
      return {
        ok: false,
        status: 400,
        error: 'Either a Bengaluru sampleId or an uploaded image is required.'
      };
    }

    const bodyStr = JSON.stringify(bodyObj);
    const payloadBytes = estimatePayloadBytes(bodyStr);
    if (payloadBytes > SAFE_IMAGE_PAYLOAD_BYTES) {
      const mb = (payloadBytes / (1024 * 1024)).toFixed(1);
      return {
        ok: false,
        status: 413,
        error: `Encoded image payload (${mb} MB) exceeds the 15 MB server JSON limit. Please use a smaller image.`
      };
    }

    const res = await requestJson(
      '/api/analyze-image',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyStr,
        signal: o.signal,
        timeoutMs: o.timeoutMs || ANALYZE_TIMEOUT_MS
      },
      o.fetchImpl
    );

    if (!res.ok) return res;
    if (!res.data || typeof res.data !== 'object' || Array.isArray(res.data)) {
      return {
        ok: false,
        status: res.status || 502,
        error: 'Invalid JSON analysis response from server.',
        data: res.data
      };
    }
    if (res.data.ok === false) {
      return {
        ok: false,
        status: res.status || 500,
        error: res.data.error || res.data.message || 'Analysis failed.',
        data: res.data
      };
    }
    return { ok: true, status: res.status, data: normalizeAnalysisResponse(res.data) };
  }

  async function analyzeImageStream(payload, opts) {
    const o = opts || {};
    const bodyObj = payload && typeof payload === 'object' ? payload : {};
    if (!bodyObj.sampleId && !bodyObj.image) {
      return {
        ok: false,
        status: 400,
        error: 'Either a Bengaluru sampleId or an uploaded image is required.'
      };
    }

    const bodyStr = JSON.stringify(bodyObj);
    const payloadBytes = estimatePayloadBytes(bodyStr);
    if (payloadBytes > SAFE_IMAGE_PAYLOAD_BYTES) {
      const mb = (payloadBytes / (1024 * 1024)).toFixed(1);
      return {
        ok: false,
        status: 413,
        error: `Encoded image payload (${mb} MB) exceeds the 15 MB server JSON limit. Please use a smaller image.`
      };
    }

    const fetchFn = o.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) {
      return analyzeImage(payload, opts);
    }

    const timeoutMs = o.timeoutMs || ANALYZE_TIMEOUT_MS;
    const ctrl = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, timeoutMs);

    const onExternalAbort = () => ctrl.abort();
    if (o.signal) {
      if (o.signal.aborted) {
        clearTimeout(timer);
        return { ok: false, aborted: true, status: 0, error: 'Request aborted' };
      }
      o.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const resp = await fetchFn('/api/analyze-image-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: bodyStr,
        signal: ctrl.signal
      });

      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || !contentType.includes('text/event-stream') || !resp.body || typeof resp.body.getReader !== 'function') {
        if (!resp.ok) {
          let errMsg = `Server returned HTTP ${resp.status}`;
          try {
            const j = await resp.json();
            if (j && j.error) errMsg = j.error;
          } catch {
            // keep default status message
          }
          return { ok: false, status: resp.status, error: errMsg };
        }
        return analyzeImage(payload, opts);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalData = null;
      let streamError = null;

      const processBlock = (block) => {
        const lines = block.split('\n');
        let eventName = 'message';
        const dataLines = [];
        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).trim());
          }
        }
        if (dataLines.length === 0) return;
        let parsed;
        try {
          parsed = JSON.parse(dataLines.join('\n'));
        } catch {
          return;
        }

        if (eventName === 'partial' && parsed && parsed.data && typeof o.onPartial === 'function') {
          o.onPartial(normalizeAnalysisResponse(parsed.data), parsed.agent || 'partial');
        } else if (eventName === 'done' && parsed && typeof parsed === 'object') {
          finalData = normalizeAnalysisResponse(parsed);
        } else if (eventName === 'error') {
          streamError = {
            status: (parsed && parsed.statusCode) || 500,
            error: (parsed && parsed.error) || 'Flood analysis failed.'
          };
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let sepIdx = buffer.indexOf('\n\n');
        while (sepIdx !== -1) {
          const block = buffer.slice(0, sepIdx);
          buffer = buffer.slice(sepIdx + 2);
          if (block.trim()) processBlock(block);
          sepIdx = buffer.indexOf('\n\n');
        }
      }
      if (buffer.trim()) {
        processBlock(buffer);
      }

      if (streamError) {
        return { ok: false, status: streamError.status, error: streamError.error };
      }
      if (!finalData) {
        return { ok: false, status: 500, error: 'Analysis stream ended before completing. Please try again.' };
      }
      return { ok: true, status: 200, data: finalData };
    } catch (err) {
      if (o.signal && o.signal.aborted) {
        return { ok: false, aborted: true, status: 0, error: 'Request aborted' };
      }
      if (timedOut) {
        return { ok: false, status: 408, error: 'The photo check timed out. Please try again.' };
      }
      return {
        ok: false,
        status: 0,
        error: err && err.message ? err.message : 'Network error while analyzing flood photo.'
      };
    } finally {
      clearTimeout(timer);
      if (o.signal) o.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  // --- File Validation ---
  function validateImageFile(file) {
    if (!file) {
      return { valid: false, error: 'No file selected.' };
    }
    const name = String(file.name || '');
    const type = String(file.type || '').toLowerCase();

    if (type === 'image/svg+xml' || /\.svg$/i.test(name)) {
      return {
        valid: false,
        error: 'Unsupported file type (SVG). Please upload a JPEG, PNG, or WebP flood photo.'
      };
    }

    const isAllowedMime = type.startsWith('image/');
    const isAllowedExt = /\.(jpe?g|png|webp|gif|bmp)$/i.test(name);

    if (!isAllowedMime && !isAllowedExt) {
      return {
        valid: false,
        error: 'Unsupported file type. Please upload a JPEG, PNG, or WebP flood photo.'
      };
    }

    if (Number.isFinite(file.size) && file.size > 25 * 1024 * 1024) {
      return {
        valid: false,
        error: 'File exceeds 25 MB maximum upload size. Please choose a smaller photo.'
      };
    }

    return { valid: true };
  }

  // --- Canvas Geometry, Overlay & Hit-Testing ---
  function fitCanvasDimensions(imgWidth, imgHeight, availWidth, maxHeight) {
    const parsedW = toFiniteNumber(imgWidth);
    const parsedH = toFiniteNumber(imgHeight);
    const parsedAvailW = toFiniteNumber(availWidth);
    const parsedMaxH = toFiniteNumber(maxHeight);

    const safeW = parsedW !== null && parsedW > 0 ? parsedW : 800;
    const safeH = parsedH !== null && parsedH > 0 ? parsedH : 600;
    const aspect = safeW / safeH;

    const boundW = Math.max(240, parsedAvailW !== null && parsedAvailW > 0 ? parsedAvailW : 640);
    const boundH = Math.max(180, parsedMaxH !== null && parsedMaxH > 0 ? parsedMaxH : 520);

    let displayW = boundW;
    let displayH = displayW / aspect;
    if (displayH > boundH) {
      displayH = boundH;
      displayW = displayH * aspect;
    }

    return {
      displayW: Math.max(1, Math.round(displayW)),
      displayH: Math.max(1, Math.round(displayH))
    };
  }

  function clientPointToPercent(rect, clientX, clientY) {
    if (!rect || !rect.width || !rect.height) {
      return { xPercent: 0, yPercent: 0, px: 0, py: 0 };
    }
    const px = clamp(clientX - rect.left, 0, rect.width);
    const py = clamp(clientY - rect.top, 0, rect.height);
    return {
      xPercent: (px / rect.width) * 100,
      yPercent: (py / rect.height) * 100,
      px,
      py
    };
  }

  function hitTestBoundingBox(xPercent, yPercent, boxes, layers) {
    if (!Array.isArray(boxes) || boxes.length === 0) return null;
    const activeLayers = layers || { reference: true, hazard: true, vehicle: true };
    const candidates = boxes
      .filter((box) => box && activeLayers[box.type] !== false)
      .filter((box) => (
        xPercent >= box.xPercent &&
        xPercent <= box.xPercent + box.widthPercent &&
        yPercent >= box.yPercent &&
        yPercent <= box.yPercent + box.heightPercent
      ));

    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (a.widthPercent * a.heightPercent) - (b.widthPercent * b.heightPercent));
    return candidates[0];
  }

  function hexToRgba(hex, alpha) {
    if (typeof hex !== 'string' || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) {
      return `rgba(56, 189, 248, ${alpha})`;
    }
    let clean = hex.slice(1);
    if (clean.length === 3) {
      clean = clean.split('').map((c) => c + c).join('');
    }
    const num = parseInt(clean, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function rectsOverlap(a, b) {
    return !(
      a.x + a.w <= b.x ||
      b.x + b.w <= a.x ||
      a.y + a.h <= b.y ||
      b.y + b.h <= a.y
    );
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    if (!ctx || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      return false;
    }
    const rawR = toFiniteNumber(r);
    const radius = Math.max(0, Math.min(rawR !== null ? rawR : 0, w / 2, h / 2));
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radius);
      return true;
    }
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
    return true;
  }

  const AUTO_BLUR_ZONES = [
    { id: 'auto-face-strip', xPercent: 8, yPercent: 10, widthPercent: 84, heightPercent: 18 },
    { id: 'auto-plate-zone', xPercent: 24, yPercent: 54, widthPercent: 52, heightPercent: 16 }
  ];

  function normalizeBlurRegion(region) {
    if (!region || typeof region !== 'object') return null;
    const x1 = clamp(toFiniteNumber(region.xPercent) ?? 0, 0, 100);
    const y1 = clamp(toFiniteNumber(region.yPercent) ?? 0, 0, 100);
    const rawW = toFiniteNumber(region.widthPercent) ?? 0;
    const rawH = toFiniteNumber(region.heightPercent) ?? 0;
    const widthPercent = clamp(rawW, 0, 100 - x1);
    const heightPercent = clamp(rawH, 0, 100 - y1);
    if (widthPercent < 1 || heightPercent < 1) return null;
    return {
      id: toNonEmptyString(region.id, `blur-${Math.round(x1 * 10)}-${Math.round(y1 * 10)}`),
      xPercent: Number(x1.toFixed(2)),
      yPercent: Number(y1.toFixed(2)),
      widthPercent: Number(widthPercent.toFixed(2)),
      heightPercent: Number(heightPercent.toFixed(2))
    };
  }

  function applyBlurMosaicToContext(ctx, imageEl, blurRegions, targetW, targetH, options) {
    const opts = options || {};
    const regions = Array.isArray(blurRegions) ? blurRegions : [];
    const draft = opts.draftBlurRegion ? normalizeBlurRegion(opts.draftBlurRegion) : null;
    const allRegions = draft ? [...regions, Object.assign({ isDraft: true }, draft)] : regions;

    if (!ctx || allRegions.length === 0) return;

    const imgW = imageEl && (imageEl.naturalWidth || imageEl.width) ? (imageEl.naturalWidth || imageEl.width) : targetW;
    const imgH = imageEl && (imageEl.naturalHeight || imageEl.height) ? (imageEl.naturalHeight || imageEl.height) : targetH;

    for (const rawRegion of allRegions) {
      const region = normalizeBlurRegion(rawRegion);
      if (!region) continue;

      const rx = Math.round((region.xPercent / 100) * targetW);
      const ry = Math.round((region.yPercent / 100) * targetH);
      const rw = Math.max(2, Math.round((region.widthPercent / 100) * targetW));
      const rh = Math.max(2, Math.round((region.heightPercent / 100) * targetH));

      let pixelApplied = false;
      if (
        imageEl &&
        typeof document !== 'undefined' &&
        typeof document.createElement === 'function' &&
        imgW > 0 &&
        imgH > 0
      ) {
        try {
          const sx = Math.max(0, Math.round((region.xPercent / 100) * imgW));
          const sy = Math.max(0, Math.round((region.yPercent / 100) * imgH));
          const sw = Math.max(1, Math.min(imgW - sx, Math.round((region.widthPercent / 100) * imgW)));
          const sh = Math.max(1, Math.min(imgH - sy, Math.round((region.heightPercent / 100) * imgH)));

          const mosaicW = Math.max(3, Math.min(18, Math.round(rw / 12)));
          const mosaicH = Math.max(3, Math.min(18, Math.round(rh / 12)));
          const mosaicCanvas = document.createElement('canvas');
          mosaicCanvas.width = mosaicW;
          mosaicCanvas.height = mosaicH;
          const mctx = mosaicCanvas.getContext('2d');
          if (mctx) {
            mctx.imageSmoothingEnabled = true;
            mctx.drawImage(imageEl, sx, sy, sw, sh, 0, 0, mosaicW, mosaicH);
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(mosaicCanvas, 0, 0, mosaicW, mosaicH, rx, ry, rw, rh);
            ctx.restore();
            pixelApplied = true;
          }
        } catch {
          pixelApplied = false;
        }
      }

      if (!pixelApplied) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.restore();
      }

      if (opts.showGuides) {
        ctx.save();
        ctx.strokeStyle = rawRegion.isDraft ? '#38bdf8' : 'rgba(110, 231, 183, 0.85)';
        ctx.lineWidth = 1.5;
        if (typeof ctx.setLineDash === 'function') {
          ctx.setLineDash([4, 3]);
        }
        ctx.strokeRect(rx, ry, rw, rh);
        if (!rawRegion.isDraft && rw >= 54 && rh >= 18 && typeof ctx.fillText === 'function') {
          ctx.fillStyle = 'rgba(9, 16, 29, 0.82)';
          ctx.fillRect(rx + 2, ry + 2, Math.min(rw - 4, 62), 14);
          ctx.fillStyle = '#6ee7b7';
          ctx.font = '700 9px monospace';
          ctx.textBaseline = 'middle';
          ctx.fillText('REDACTED', rx + 6, ry + 9);
        }
        ctx.restore();
      }
    }
  }

  function extractVisualFeaturesFromImage(imageEl) {
    if (
      !imageEl ||
      typeof document === 'undefined' ||
      typeof document.createElement !== 'function'
    ) {
      return null;
    }
    try {
      const grid = document.createElement('canvas');
      grid.width = 32;
      grid.height = 32;
      const gctx = grid.getContext('2d');
      if (!gctx) return null;
      gctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in gctx) {
        gctx.imageSmoothingQuality = 'high';
      }
      gctx.drawImage(imageEl, 0, 0, 32, 32);
      const px = gctx.getImageData(0, 0, 32, 32).data;

      // Exact 4x4 block average from the 32x32 buffer (avoids browser single-step downscale aliasing)
      const rgb4x4 = [];
      for (let by = 0; by < 4; by += 1) {
        for (let bx = 0; bx < 4; bx += 1) {
          let sr = 0;
          let sg = 0;
          let sb = 0;
          for (let dy = 0; dy < 8; dy += 1) {
            for (let dx = 0; dx < 8; dx += 1) {
              const idx = ((by * 8 + dy) * 32 + (bx * 8 + dx)) * 4;
              sr += px[idx];
              sg += px[idx + 1];
              sb += px[idx + 2];
            }
          }
          rgb4x4.push(Math.round(sr / 64), Math.round(sg / 64), Math.round(sb / 64));
        }
      }

      const rowWaterScores = [];
      let lowerSmoothWaterPixels = 0;
      let lowerTotal = 0;
      for (let y = 0; y < 32; y += 1) {
        let rowWater = 0;
        let rowContrast = 0;
        for (let x = 0; x < 32; x += 1) {
          const idx = (y * 32 + x) * 4;
          const r = px[idx];
          const g = px[idx + 1];
          const b = px[idx + 2];
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
          const luma = 0.299 * r + 0.587 * g + 0.114 * b;

          let localGrad = 0;
          if (x > 0) {
            const pIdx = (y * 32 + (x - 1)) * 4;
            localGrad += Math.abs(r - px[pIdx]) + Math.abs(g - px[pIdx + 1]) + Math.abs(b - px[pIdx + 2]);
          }
          if (y > 0) {
            const uIdx = ((y - 1) * 32 + x) * 4;
            localGrad += (Math.abs(r - px[uIdx]) + Math.abs(g - px[uIdx + 1]) + Math.abs(b - px[uIdx + 2])) * 0.5;
          }
          rowContrast += localGrad;

          const isSmoothWater = localGrad <= 55 && sat <= 0.45 && luma >= 28 && luma <= 195;
          if (isSmoothWater) rowWater += 1;
          if (y >= 14) {
            lowerTotal += 1;
            if (isSmoothWater) lowerSmoothWaterPixels += 1;
          }
        }
        rowWaterScores.push({
          waterFrac: rowWater / 32,
          smoothness: 1 - Math.min(1, rowContrast / (32 * 160))
        });
      }

      let bestRow = 19;
      let bestTransition = -1;
      for (let y = 8; y <= 27; y += 1) {
        const above = rowWaterScores[y - 2];
        const below = rowWaterScores[y + 1];
        const gain = (below.waterFrac * 0.65 + below.smoothness * 0.35) - (above.waterFrac * 0.45 + above.smoothness * 0.25);
        if (gain > bestTransition) {
          bestTransition = gain;
          bestRow = y;
        }
      }

      return {
        rgb4x4,
        waterCoverageRatio: Number((lowerSmoothWaterPixels / Math.max(1, lowerTotal)).toFixed(3)),
        estimatedWaterLineYPercent: Math.round((bestRow / 32) * 100)
      };
    } catch {
      return null;
    }
  }

  function exportRedactedImageDataUrl(imageEl, blurRegions) {
    if (!imageEl || typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return null;
    }
    const maxDim = 1600;
    const natW = imageEl.naturalWidth || imageEl.width || 800;
    const natH = imageEl.naturalHeight || imageEl.height || 600;
    const scale = Math.min(1, maxDim / Math.max(1, natW, natH));
    const outW = Math.max(1, Math.round(natW * scale));
    const outH = Math.max(1, Math.round(natH * scale));

    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const octx = offscreen.getContext('2d');
    if (!octx) return null;

    octx.drawImage(imageEl, 0, 0, outW, outH);
    applyBlurMosaicToContext(octx, imageEl, blurRegions, outW, outH, { showGuides: false });
    return offscreen.toDataURL('image/jpeg', 0.88);
  }

  function renderCanvasOverlay(canvas, ctx, imageEl, analysis, uiState) {
    if (!canvas || !ctx) {
      return { renderedBoxes: [], waterPillRect: null };
    }

    const opts = uiState || {};
    const parsedDisplayW = toFiniteNumber(opts.displayW);
    const parsedCanvasW = toFiniteNumber(canvas.width);
    const parsedDisplayH = toFiniteNumber(opts.displayH);
    const parsedCanvasH = toFiniteNumber(canvas.height);
    const displayW = Math.max(1, parsedDisplayW !== null && parsedDisplayW > 0 ? parsedDisplayW : (parsedCanvasW !== null && parsedCanvasW > 0 ? parsedCanvasW : 640));
    const displayH = Math.max(1, parsedDisplayH !== null && parsedDisplayH > 0 ? parsedDisplayH : (parsedCanvasH !== null && parsedCanvasH > 0 ? parsedCanvasH : 400));
    const layers = Object.assign({ water: true, reference: true, hazard: true, vehicle: true }, opts.layers || {});
    const hoveredBoxId = opts.hoveredBoxId || null;
    const selectedBoxId = opts.selectedBoxId || null;
    const wavePhase = toFiniteNumber(opts.wavePhase) || 0;
    const blurRegions = Array.isArray(opts.blurRegions) ? opts.blurRegions : [];
    const draftBlurRegion = opts.draftBlurRegion || null;

    ctx.clearRect(0, 0, displayW, displayH);

    if (imageEl) {
      ctx.drawImage(imageEl, 0, 0, displayW, displayH);
    }

    if (blurRegions.length > 0 || draftBlurRegion) {
      applyBlurMosaicToContext(ctx, imageEl, blurRegions, displayW, displayH, {
        draftBlurRegion,
        showGuides: opts.showBlurGuides !== false
      });
    }

    const rulerBox = opts.draftRulerBox || opts.rulerBox || null;
    if (rulerBox) {
      const rx = (clamp(toFiniteNumber(rulerBox.xPercent) ?? 0, 0, 100) / 100) * displayW;
      const ry = (clamp(toFiniteNumber(rulerBox.yPercent) ?? 0, 0, 100) / 100) * displayH;
      const rw = Math.max(2, (clamp(toFiniteNumber(rulerBox.widthPercent) ?? 0, 0, 100) / 100) * displayW);
      const rh = Math.max(2, (clamp(toFiniteNumber(rulerBox.heightPercent) ?? 0, 0, 100) / 100) * displayH);

      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      if (typeof ctx.setLineDash === 'function') ctx.setLineDash([5, 3]);
      ctx.strokeRect(rx, ry, rw, rh);

      const rulerWaterY = toFiniteNumber(opts.rulerWaterLineYPercent);
      if (rulerWaterY !== null) {
        const wy = (clamp(rulerWaterY, 0, 100) / 100) * displayH;
        const boxBottomY = ry + rh;
        if (wy < boxBottomY) {
          ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
          const fillTop = Math.max(ry, wy);
          ctx.fillRect(rx, fillTop, rw, Math.max(1, boxBottomY - fillTop));
        }
        ctx.strokeStyle = '#6ee7b7';
        ctx.lineWidth = 2.5;
        if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(Math.max(0, rx - 14), wy);
        ctx.lineTo(Math.min(displayW, rx + rw + 14), wy);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (!analysis) {
      return { renderedBoxes: [], waterPillRect: null };
    }

    const overlay = analysis.overlayMarkers || {};
    const occupiedRects = [];
    let waterPillRect = null;

    // Stage 2 & 3: Water mask + glowing dashed water-line + depth pill
    const waterPctNum = toFiniteNumber(overlay.waterLineYPercent);
    const hasValidWaterLine = waterPctNum !== null;

    if (layers.water && hasValidWaterLine) {
      const pct = clamp(waterPctNum, 0, 100);
      const waterY = (pct / 100) * displayH;

      if (pct < 100) {
        ctx.save();
        if (typeof ctx.createLinearGradient === 'function') {
          const grad = ctx.createLinearGradient(0, waterY, 0, displayH);
          grad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
          grad.addColorStop(0.35, 'rgba(14, 165, 233, 0.30)');
          grad.addColorStop(1, 'rgba(3, 105, 161, 0.44)');
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = 'rgba(14, 165, 233, 0.30)';
        }

        if (wavePhase !== 0 && typeof ctx.beginPath === 'function' && typeof ctx.clip === 'function') {
          ctx.beginPath();
          ctx.moveTo(0, waterY);
          const step = Math.max(12, Math.round(displayW / 32));
          for (let x = 0; x <= displayW; x += step) {
            const wy = clamp(waterY + Math.sin(x * 0.035 + wavePhase) * 2.2, 0, displayH);
            ctx.lineTo(x, wy);
          }
          ctx.lineTo(displayW, displayH);
          ctx.lineTo(0, displayH);
          ctx.closePath();
          ctx.clip();
        }

        ctx.fillRect(0, waterY, displayW, displayH - waterY);
        ctx.restore();
      }

      // Dashed glowing water-line
      const padY = Math.min(2, displayH / 2);
      const lineY = clamp(waterY, padY, Math.max(padY, displayH - padY));
      ctx.save();
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 2.5;
      if (typeof ctx.setLineDash === 'function') {
        ctx.setLineDash([10, 6]);
      }
      ctx.beginPath();
      ctx.moveTo(0, lineY);
      ctx.lineTo(displayW, lineY);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(0, lineY);
      ctx.lineTo(displayW, lineY);
      ctx.stroke();
      ctx.restore();

      // Depth pill label (flips below line if near top edge; skipped on extreme narrow/short strips)
      if (displayW >= 24 && displayH >= 24) {
        const labelText = overlay.waterLineLabel || `Est. Water Surface (~${analysis.depthCm} cm / ${analysis.depthInches} in)`;
        ctx.save();
        ctx.font = '600 11px ui-monospace, SFMono-Regular, Consolas, monospace';
        const measuredW = typeof ctx.measureText === 'function' ? ctx.measureText(labelText).width : labelText.length * 6.6;
        const pillW = Math.max(1, Math.min(displayW - 16, Math.round(measuredW + 18)));
        const pillH = Math.min(22, Math.max(12, displayH - 8));
        const pillX = Math.min(12, Math.max(2, displayW - pillW - 2));
        const preferAboveY = lineY - pillH - 6;
        const maxPillY = Math.max(4, displayH - pillH - 4);
        const pillY = preferAboveY >= 4
          ? Math.min(preferAboveY, maxPillY)
          : clamp(lineY + 8, 4, maxPillY);

        ctx.fillStyle = 'rgba(9, 16, 29, 0.90)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        if (drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 5)) {
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#f0f9ff';
          ctx.textBaseline = 'middle';
          ctx.fillText(labelText, pillX + 9, pillY + pillH / 2 + 0.5);
          waterPillRect = { x: pillX, y: pillY, w: pillW, h: pillH };
          occupiedRects.push(waterPillRect);
        }
        ctx.restore();
      }
    }

    // Stage 4 & 5: Type-coded bounding boxes + collision-avoidant label badges
    const boxes = Array.isArray(overlay.boundingBoxes) ? overlay.boundingBoxes : [];
    const visibleBoxes = boxes.filter((box) => box && layers[box.type] !== false);
    const hasAnyActive = Boolean(hoveredBoxId || selectedBoxId);
    const renderedBoxes = [];

    for (const box of visibleBoxes) {
      const bx = clamp((box.xPercent / 100) * displayW, 0, Math.max(0, displayW - 10));
      const by = clamp((box.yPercent / 100) * displayH, 0, Math.max(0, displayH - 10));
      const bw = clamp((box.widthPercent / 100) * displayW, Math.min(10, displayW), Math.max(1, displayW - bx));
      const bh = clamp((box.heightPercent / 100) * displayH, Math.min(10, displayH), Math.max(1, displayH - by));
      const color = box.color || BOX_TYPE_COLORS[box.type] || BOX_TYPE_COLORS.reference;
      const isActive = box.id === hoveredBoxId || box.id === selectedBoxId;

      ctx.save();
      if (hasAnyActive && !isActive) {
        ctx.globalAlpha = 0.55;
      }

      ctx.fillStyle = hexToRgba(color, isActive ? 0.24 : 0.08);
      ctx.fillRect(bx, by, bw, bh);

      ctx.strokeStyle = color;
      ctx.lineWidth = isActive ? 2.5 : 1.3;
      if (isActive) {
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
      }
      ctx.strokeRect(bx, by, bw, bh);
      ctx.shadowBlur = 0;

      // 4 L-shaped corner brackets
      const bracketLen = Math.min(Math.max(1, Math.min(14, bw * 0.22, bh * 0.22)), bw / 2, bh / 2);
      ctx.lineWidth = isActive ? 3 : 2;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(bx, by + bracketLen);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + bracketLen, by);
      // Top-right
      ctx.moveTo(bx + bw - bracketLen, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + bracketLen);
      // Bottom-right
      ctx.moveTo(bx + bw, by + bh - bracketLen);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw - bracketLen, by + bh);
      // Bottom-left
      ctx.moveTo(bx + bracketLen, by + bh);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx, by + bh - bracketLen);
      ctx.stroke();

      // Label badge placement (skipped on extreme narrow/short strips)
      if (displayW >= 24 && displayH >= 24) {
        const rawLabel = String(box.label || box.type);
        const label = rawLabel.length > 28 ? `${rawLabel.slice(0, 26)}..` : rawLabel;
        ctx.font = '600 11px system-ui, -apple-system, sans-serif';
        const textW = typeof ctx.measureText === 'function' ? ctx.measureText(label).width : label.length * 6.5;
        const badgeW = Math.max(1, Math.min(displayW - 8, Math.round(textW + 16)));
        const badgeH = Math.min(19, Math.max(10, displayH - 8));
        const maxBadgeX = Math.max(4, displayW - badgeW - 4);
        const maxBadgeY = Math.max(4, displayH - badgeH - 4);

        const candidates = [
          { x: bx, y: by - badgeH - 4 },
          { x: bx + 4, y: by + 4 },
          { x: bx, y: by + bh + 4 },
          { x: bx + 4, y: by + bh - badgeH - 4 }
        ];

        let chosen = null;
        for (const c of candidates) {
          const clamped = {
            x: clamp(c.x, 4, maxBadgeX),
            y: clamp(c.y, 4, maxBadgeY),
            w: badgeW,
            h: badgeH
          };
          if (!occupiedRects.some((occ) => rectsOverlap(clamped, occ))) {
            chosen = clamped;
            break;
          }
        }

        if (!chosen) {
          let nudged = {
            x: clamp(bx, 4, maxBadgeX),
            y: clamp(by + 4, 4, maxBadgeY),
            w: badgeW,
            h: badgeH
          };
          for (let step = 0; step < 4; step += 1) {
            if (!occupiedRects.some((occ) => rectsOverlap(nudged, occ))) break;
            nudged = {
              x: nudged.x,
              y: clamp(nudged.y + badgeH + 3, 4, maxBadgeY),
              w: badgeW,
              h: badgeH
            };
          }
          chosen = nudged;
        }

        occupiedRects.push(chosen);
        ctx.fillStyle = 'rgba(9, 16, 29, 0.90)';
        if (drawRoundedRectPath(ctx, chosen.x, chosen.y, chosen.w, chosen.h, 4)) {
          ctx.fill();
          ctx.fillStyle = color;
          ctx.fillRect(chosen.x, chosen.y, Math.min(3, chosen.w), chosen.h);

          ctx.fillStyle = '#f8fafc';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, chosen.x + 8, chosen.y + chosen.h / 2 + 0.5);
        }
      }

      ctx.restore();
      renderedBoxes.push({ box, bx, by, bw, bh });
    }

    return { renderedBoxes, waterPillRect };
  }

  // --- Browser DOM Controller ---
  function initApp() {
    const els = {
      globalAlert: document.getElementById('global-alert'),
      globalAlertMessage: document.getElementById('global-alert-message'),
      alertRetryBtn: document.getElementById('alert-retry-btn'),
      alertDismissBtn: document.getElementById('alert-dismiss-btn'),

      presetGrid: document.getElementById('preset-grid'),
      presetsStatusHint: document.getElementById('presets-status-hint'),
      dropzone: document.getElementById('dropzone'),
      fileInput: document.getElementById('file-input'),
      anchorHintSelect: document.getElementById('anchor-hint-select'),
      corridorSelect: document.getElementById('corridor-select'),
      useGpsBtn: document.getElementById('use-gps-btn'),
      gpsStatusPill: document.getElementById('gps-status-pill'),
      settingsDirtyBadge: document.getElementById('settings-dirty-badge'),
      reanalyzeBtn: document.getElementById('reanalyze-btn'),
      clearBtn: document.getElementById('clear-btn'),
      redactBeforeUploadToggle: document.getElementById('redact-before-upload-toggle'),
      deepZoomToggle: document.getElementById('deep-zoom-toggle'),
      rulerModeBtn: document.getElementById('ruler-mode-btn'),
      clearRulerBtn: document.getElementById('clear-ruler-btn'),
      rulerStatusBadge: document.getElementById('ruler-status-badge'),
      privacyBlurModeBtn: document.getElementById('privacy-blur-mode-btn'),
      autoBlurZonesBtn: document.getElementById('auto-blur-zones-btn'),
      undoBlurBtn: document.getElementById('undo-blur-btn'),
      clearBlursBtn: document.getElementById('clear-blurs-btn'),
      privacyRedactedBadge: document.getElementById('privacy-redacted-badge'),

      activeSourceCaption: document.getElementById('active-source-caption'),
      layerWater: document.getElementById('layer-water'),
      layerReference: document.getElementById('layer-reference'),
      layerHazard: document.getElementById('layer-hazard'),
      layerVehicle: document.getElementById('layer-vehicle'),
      countReference: document.getElementById('count-reference'),
      countHazard: document.getElementById('count-hazard'),
      countVehicle: document.getElementById('count-vehicle'),

      canvasStage: document.getElementById('canvas-stage'),
      canvasEmptyState: document.getElementById('canvas-empty-state'),
      floodCanvas: document.getElementById('flood-canvas'),
      canvasTooltip: document.getElementById('canvas-tooltip'),
      canvasLoading: document.getElementById('canvas-loading'),
      loadingStageText: document.getElementById('loading-stage-text'),
      loadingSubtext: document.getElementById('loading-subtext'),
      spatialNote: document.getElementById('spatial-note'),

      analysisMetaLine: document.getElementById('analysis-meta-line'),
      lowConfidenceRulerPrompt: document.getElementById('low-confidence-ruler-prompt'),
      lowConfidencePromptText: document.getElementById('low-confidence-prompt-text'),
      promptRulerBtn: document.getElementById('prompt-ruler-btn'),
      depthEverydayLabel: document.getElementById('depth-everyday-label'),
      depthCmValue: document.getElementById('depth-cm-value'),
      depthInchesValue: document.getElementById('depth-inches-value'),
      depthRangeValue: document.getElementById('depth-range-value'),
      terrainConsensusReadout: document.getElementById('terrain-consensus-readout'),
      depthFill: document.getElementById('depth-fill'),
      depthNeedle: document.getElementById('depth-needle'),

      severityCard: document.getElementById('severity-card'),
      severityTierBadge: document.getElementById('severity-tier-badge'),
      severityStatusText: document.getElementById('severity-status-text'),
      severityDescription: document.getElementById('severity-description'),

      vehicleClearanceGrid: document.getElementById('vehicle-clearance-grid'),
      hazardsList: document.getElementById('hazards-list'),
      visualObservations: document.getElementById('visual-observations'),
      detectedAnchorSummary: document.getElementById('detected-anchor-summary'),
      referenceObjectsList: document.getElementById('reference-objects-list'),
      advisoriesList: document.getElementById('advisories-list'),

      geojsonStatusReadout: document.getElementById('geojson-status-readout'),
      geojsonSeveritySelect: document.getElementById('geojson-severity-select'),
      previewGeojsonBtn: document.getElementById('preview-geojson-btn'),
      copyGeojsonUrlBtn: document.getElementById('copy-geojson-url-btn'),
      downloadGeojsonBtn: document.getElementById('download-geojson-btn'),
      resetDbBtn: document.getElementById('reset-db-btn'),
      geojsonPreviewWrap: document.getElementById('geojson-preview-wrap'),
      geojsonPreviewMeta: document.getElementById('geojson-preview-meta'),
      closeGeojsonPreviewBtn: document.getElementById('close-geojson-preview-btn'),
      geojsonPreviewCode: document.getElementById('geojson-preview-code'),

      mainWorkspace: document.getElementById('main-workspace'),
      safeRoutesSection: document.getElementById('safe-routes-section'),
      cityAlertsSection: document.getElementById('city-alerts-section'),
      bbmpReportSection: document.getElementById('bbmp-report-section'),
      navTabChecker: document.getElementById('nav-tab-checker'),
      navTabRoutes: document.getElementById('nav-tab-routes'),
      navTabAlerts: document.getElementById('nav-tab-alerts'),
      navTabBbmp: document.getElementById('nav-tab-bbmp'),
      langBtnEn: document.getElementById('lang-btn-en'),
      langBtnKn: document.getElementById('lang-btn-kn'),
      gotoRoutesSectionBtn: document.getElementById('goto-routes-section-btn'),
      backFromRoutesBtn: document.getElementById('back-from-routes-btn'),
      gotoAlertsSectionBtn: document.getElementById('goto-alerts-section-btn'),
      backFromAlertsBtn: document.getElementById('back-from-alerts-btn'),
      gotoBbmpSectionBtn: document.getElementById('goto-bbmp-section-btn'),
      backToCheckerBtn: document.getElementById('back-to-checker-btn'),

      bbmpPhotoPreview: document.getElementById('bbmp-photo-preview'),
      bbmpPhotoEmpty: document.getElementById('bbmp-photo-empty'),
      bbmpScanSummary: document.getElementById('bbmp-scan-summary'),
      bbmpSummaryDepth: document.getElementById('bbmp-summary-depth'),
      bbmpSummaryRisk: document.getElementById('bbmp-summary-risk'),
      bbmpSummaryArea: document.getElementById('bbmp-summary-area'),

      bbmpPortalStatus: document.getElementById('bbmp-portal-status'),
      checkBbmpBtn: document.getElementById('check-bbmp-btn'),
      bbmpCategoryInput: document.getElementById('bbmp-category-input'),
      bbmpAreaInput: document.getElementById('bbmp-area-input'),
      bbmpLandmarkInput: document.getElementById('bbmp-landmark-input'),
      bbmpSubjectInput: document.getElementById('bbmp-subject-input'),
      bbmpDescriptionInput: document.getElementById('bbmp-description-input'),
      copyBbmpSubjectBtn: document.getElementById('copy-bbmp-subject-btn'),
      copyBbmpDescBtn: document.getElementById('copy-bbmp-desc-btn'),
      copyBbmpAllBtn: document.getElementById('copy-bbmp-all-btn'),
      downloadBbmpPhotoBtn: document.getElementById('download-bbmp-photo-btn'),
      openBbmpPortalBtn: document.getElementById('open-bbmp-portal-btn'),
      bbmpActionFeedback: document.getElementById('bbmp-action-feedback')
    };

    const ctx = els.floodCanvas.getContext('2d');
    const reducedMotion = typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

    const state = {
      samples: [],
      corridors: [],
      anchors: FALLBACK_ANCHORS.slice(),
      currentSampleId: null,
      uploadedDataUrl: null,
      sourceLabel: '',
      loadedImage: null,
      imageLoadSeq: 0,
      fileLoadSeq: 0,
      analysis: null,
      bbmpCheckedOnce: false,
      anchorHint: '',
      corridorId: 'bengaluru-central',
      customCoordinates: null,
      redactBeforeUpload: false,
      deepZoomEnabled: true,
      pendingRedactionUpload: false,
      privacyBlurMode: false,
      blurRegions: [],
      draftBlurRegion: null,
      blurDragStart: null,
      rulerMode: false, // false | 'draw_box' | 'pick_waterline'
      rulerBox: null,
      rulerWaterLineYPercent: null,
      rulerDragStart: null,
      draftRulerBox: null,
      suppressNextCanvasClick: false,
      geojsonMinSeverity: '',
      geojsonPreviewOpen: false,
      layers: { water: true, reference: true, hazard: true, vehicle: true },
      hoveredBoxId: null,
      selectedBoxId: null,
      displayW: 640,
      displayH: 400,
      wavePhase: 0,
      activeController: null,
      requestSeq: 0,
      waveRafId: null,
      lastAnalyzePayload: null
    };

    function formatTime(isoOrDate) {
      const d = isoOrDate ? new Date(isoOrDate) : new Date();
      if (Number.isNaN(d.getTime())) return '';
      return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }

    function showAlert(message, options) {
      const opts = options || {};
      els.globalAlertMessage.textContent = message;
      els.alertRetryBtn.hidden = !opts.canRetry;
      els.globalAlert.hidden = false;
    }

    function hideAlert() {
      els.globalAlert.hidden = true;
    }

    function populateAnchors(anchors) {
      state.anchors = anchors;
      const currentVal = els.anchorHintSelect.value;
      els.anchorHintSelect.textContent = '';

      const autoOpt = document.createElement('option');
      autoOpt.value = '';
      autoOpt.textContent = 'Detect automatically';
      els.anchorHintSelect.appendChild(autoOpt);

      for (const anchor of anchors) {
        const opt = document.createElement('option');
        opt.value = anchor.key;
        opt.textContent = anchor.typicalHeightCm !== null
          ? `${anchor.name} (~${anchor.typicalHeightCm} cm tall)`
          : anchor.name;
        els.anchorHintSelect.appendChild(opt);
      }

      if (currentVal && anchors.some((a) => a.key === currentVal)) {
        els.anchorHintSelect.value = currentVal;
      }
    }

    function renderPresetGrid(samples) {
      state.samples = samples;
      els.presetGrid.textContent = '';

      if (samples.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'preset-skeleton';
        empty.textContent = 'No Bengaluru presets returned by /api/samples.';
        els.presetGrid.appendChild(empty);
        return;
      }

      for (const sample of samples) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-card';
        btn.dataset.sampleId = sample.id;
        btn.setAttribute('aria-pressed', state.currentSampleId === sample.id ? 'true' : 'false');
        if (state.currentSampleId === sample.id) btn.classList.add('is-active');
        if (sample.summary) btn.title = sample.summary;

        const top = document.createElement('div');
        top.className = 'preset-top';

        const nameEl = document.createElement('span');
        nameEl.className = 'preset-name';
        nameEl.textContent = sample.name;

        const sevEl = document.createElement('span');
        const sevKey = sample.expectedSeverity.toLowerCase();
        sevEl.className = `preset-sev-text preset-sev-${sevKey}`;
        sevEl.textContent = formatSeveritySimpleLabel(sample.expectedSeverity);

        top.appendChild(nameEl);
        top.appendChild(sevEl);

        const locEl = document.createElement('span');
        locEl.className = 'preset-location';
        locEl.textContent = sample.location || 'Bengaluru';

        btn.appendChild(top);
        btn.appendChild(locEl);

        btn.addEventListener('click', () => selectSamplePreset(sample));
        els.presetGrid.appendChild(btn);
      }
    }

    function updatePresetActiveButtons() {
      const buttons = els.presetGrid.querySelectorAll('.preset-card');
      buttons.forEach((btn) => {
        const active = btn.dataset.sampleId === state.currentSampleId;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    function fitAndResizeCanvas() {
      if (!state.loadedImage) return;
      const availW = Math.max(280, els.canvasStage.clientWidth - 2);
      const maxH = Math.min(540, Math.round(window.innerHeight * 0.62));
      const { displayW, displayH } = fitCanvasDimensions(
        state.loadedImage.naturalWidth || 800,
        state.loadedImage.naturalHeight || 600,
        availW,
        maxH
      );
      state.displayW = displayW;
      state.displayH = displayH;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      els.floodCanvas.style.width = `${displayW}px`;
      els.floodCanvas.style.height = `${displayH}px`;
      els.floodCanvas.width = Math.round(displayW * dpr);
      els.floodCanvas.height = Math.round(displayH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawCanvas() {
      if (!state.loadedImage) return;
      renderCanvasOverlay(els.floodCanvas, ctx, state.loadedImage, state.analysis, {
        displayW: state.displayW,
        displayH: state.displayH,
        layers: state.layers,
        hoveredBoxId: state.hoveredBoxId,
        selectedBoxId: state.selectedBoxId,
        wavePhase: state.wavePhase,
        blurRegions: state.blurRegions,
        draftBlurRegion: state.draftBlurRegion,
        showBlurGuides: true,
        rulerBox: state.rulerBox,
        draftRulerBox: state.draftRulerBox,
        rulerWaterLineYPercent: state.rulerWaterLineYPercent
      });
    }

    function updatePrivacyUi() {
      const hasImage = Boolean(state.loadedImage || state.currentSampleId || state.uploadedDataUrl);
      const blurCount = state.blurRegions.length;
      const hasRuler = Boolean(state.rulerBox && state.rulerWaterLineYPercent !== null);

      if (els.redactBeforeUploadToggle) {
        els.redactBeforeUploadToggle.checked = Boolean(state.redactBeforeUpload);
      }
      if (els.deepZoomToggle) {
        els.deepZoomToggle.checked = Boolean(state.deepZoomEnabled);
      }
      if (els.rulerModeBtn) {
        els.rulerModeBtn.disabled = !hasImage;
        els.rulerModeBtn.setAttribute('aria-pressed', state.rulerMode ? 'true' : 'false');
        els.rulerModeBtn.classList.toggle('btn-toggle-active', Boolean(state.rulerMode));
        els.rulerModeBtn.textContent =
          state.rulerMode === 'pick_waterline'
            ? 'Step 2: Click Water Line...'
            : state.rulerMode === 'draw_box'
            ? 'Step 1: Draw Object Box...'
            : 'Manual Measure';
      }
      if (els.clearRulerBtn) {
        els.clearRulerBtn.disabled = !state.rulerBox && !state.rulerMode;
      }
      if (els.rulerStatusBadge) {
        els.rulerStatusBadge.hidden = !hasRuler;
      }
      if (els.privacyBlurModeBtn) {
        els.privacyBlurModeBtn.disabled = !hasImage;
        els.privacyBlurModeBtn.setAttribute('aria-pressed', state.privacyBlurMode ? 'true' : 'false');
        els.privacyBlurModeBtn.classList.toggle('btn-toggle-active', state.privacyBlurMode);
      }
      if (els.autoBlurZonesBtn) {
        els.autoBlurZonesBtn.disabled = !hasImage;
      }
      if (els.undoBlurBtn) {
        els.undoBlurBtn.disabled = blurCount === 0;
      }
      if (els.clearBlursBtn) {
        els.clearBlursBtn.disabled = blurCount === 0;
      }
      if (els.downloadBbmpPhotoBtn) {
        els.downloadBbmpPhotoBtn.disabled = !state.loadedImage;
      }
      if (els.privacyRedactedBadge) {
        els.privacyRedactedBadge.hidden = blurCount === 0;
        els.privacyRedactedBadge.textContent = `${blurCount} area${blurCount === 1 ? '' : 's'} blurred`;
      }
      if (els.floodCanvas) {
        els.floodCanvas.classList.toggle('is-blur-mode', Boolean(hasImage && state.privacyBlurMode));
        els.floodCanvas.classList.toggle('is-ruler-mode', Boolean(hasImage && state.rulerMode));
      }
      if (els.reanalyzeBtn) {
        if (state.pendingRedactionUpload) {
          els.reanalyzeBtn.textContent = blurCount > 0 ? 'Check Blurred Photo' : 'Check Photo';
        } else {
          els.reanalyzeBtn.textContent = 'Re-check Photo';
        }
      }
    }

    async function refreshGeoJsonStatus(openPreview) {
      const res = await fetchGeoJsonFeed({ minSeverity: state.geojsonMinSeverity });
      if (!res.ok) {
        if (els.geojsonStatusReadout) {
          els.geojsonStatusReadout.textContent = 'Map export currently unavailable';
        }
        return;
      }
      const fc = res.data;
      const meta = fc.metadata || {};
      const liveText = meta.liveCount ? ` (${meta.liveCount} from your checks)` : '';
      if (els.geojsonStatusReadout) {
        els.geojsonStatusReadout.textContent = `${fc.count} Bengaluru flood spot${fc.count === 1 ? '' : 's'} ready to export${liveText}`;
      }
      if (openPreview || state.geojsonPreviewOpen) {
        state.geojsonPreviewOpen = true;
        if (els.geojsonPreviewWrap) els.geojsonPreviewWrap.hidden = false;
        if (els.geojsonPreviewMeta) {
          els.geojsonPreviewMeta.textContent = `${fc.count} location${fc.count === 1 ? '' : 's'} included`;
        }
        if (els.geojsonPreviewCode) {
          els.geojsonPreviewCode.textContent = JSON.stringify(fc, null, 2);
        }
      }
    }

    function loadCanvasImage(src, caption) {
      state.imageLoadSeq += 1;
      const seq = state.imageLoadSeq;
      const img = new Image();
      img.onload = () => {
        if (seq !== state.imageLoadSeq) return;
        state.loadedImage = img;
        els.canvasEmptyState.hidden = true;
        els.floodCanvas.classList.add('is-ready');
        els.activeSourceCaption.textContent = caption;
        els.reanalyzeBtn.disabled = false;
        els.clearBtn.hidden = false;
        updatePrivacyUi();
        fitAndResizeCanvas();
        drawCanvas();
      };
      img.onerror = () => {
        if (seq !== state.imageLoadSeq) return;
        showAlert(`Failed to render image from "${caption}".`, { canRetry: false });
      };
      img.src = src;
    }

    function updateLayerCountBadges(analysis) {
      const boxes = analysis && analysis.overlayMarkers ? analysis.overlayMarkers.boundingBoxes : [];
      let refCount = 0;
      let hazardCount = 0;
      let vehicleCount = 0;
      for (const b of boxes) {
        if (b.type === 'reference') refCount += 1;
        else if (b.type === 'hazard') hazardCount += 1;
        else if (b.type === 'vehicle') vehicleCount += 1;
      }
      els.countReference.textContent = String(refCount);
      els.countHazard.textContent = String(hazardCount);
      els.countVehicle.textContent = String(vehicleCount);
    }

    function syncReferenceCardHighlight() {
      const items = els.referenceObjectsList.querySelectorAll('.reference-item[data-box-id]');
      items.forEach((el) => {
        const id = el.dataset.boxId;
        el.classList.toggle('is-highlighted', Boolean(id && id === state.hoveredBoxId));
        el.classList.toggle('is-selected', Boolean(id && id === state.selectedBoxId));
      });
    }

    function showTooltipForBox(box, px, py) {
      if (!box) {
        els.canvasTooltip.hidden = true;
        return;
      }
      els.canvasTooltip.textContent = '';

      const typeEl = document.createElement('div');
      typeEl.className = 'tooltip-type';
      typeEl.textContent = formatBoxTypeLabel(box.type);

      const titleEl = document.createElement('div');
      titleEl.className = 'tooltip-title';
      titleEl.textContent = box.label;

      const metaEl = document.createElement('div');
      metaEl.className = 'tooltip-meta';
      metaEl.textContent = box.confidence !== null
        ? `Confidence: ${Math.round(box.confidence * 100)}%`
        : 'Click to keep highlighted';

      els.canvasTooltip.appendChild(typeEl);
      els.canvasTooltip.appendChild(titleEl);
      els.canvasTooltip.appendChild(metaEl);

      const stageRect = typeof els.canvasStage.getBoundingClientRect === 'function'
        ? els.canvasStage.getBoundingClientRect()
        : { left: 0, top: 0, width: els.canvasStage.clientWidth || 500, height: els.canvasStage.clientHeight || 360 };
      const canvasRect = typeof els.floodCanvas.getBoundingClientRect === 'function'
        ? els.floodCanvas.getBoundingClientRect()
        : { left: stageRect.left, top: stageRect.top };

      const rawOffsetX = canvasRect.left - stageRect.left;
      const rawOffsetY = canvasRect.top - stageRect.top;
      const offsetX = Number.isFinite(rawOffsetX) ? rawOffsetX : 0;
      const offsetY = Number.isFinite(rawOffsetY) ? rawOffsetY : 0;
      const stageX = px + offsetX;
      const stageY = py + offsetY;

      const stageW = els.canvasStage.clientWidth || stageRect.width || 500;
      const stageH = els.canvasStage.clientHeight || stageRect.height || 360;
      const left = stageX > stageW - 210
        ? Math.max(8, stageX - 200)
        : Math.min(Math.max(8, stageW - 190), stageX + 14);
      const top = stageY > stageH - 95
        ? Math.max(8, stageY - 84)
        : Math.min(Math.max(8, stageH - 76), stageY + 14);

      els.canvasTooltip.style.left = `${Math.round(left)}px`;
      els.canvasTooltip.style.top = `${Math.round(top)}px`;
      els.canvasTooltip.hidden = false;
    }

    function renderTelemetry(analysis) {
      state.analysis = analysis;
      state.hoveredBoxId = null;
      state.selectedBoxId = null;
      els.canvasTooltip.hidden = true;
      els.settingsDirtyBadge.hidden = true;

      // Quiet inline metadata line (no pill clusters)
      if (els.analysisMetaLine) {
        const metaParts = [];
        if (analysis.confidence) {
          metaParts.push(`${analysis.confidence.label} accuracy (${analysis.confidence.score}%)`);
        }
        if (analysis.verificationStatus && analysis.verificationStatus !== 'Verified') {
          metaParts.push(analysis.verificationStatus);
        }
        const checkedAt = formatTime(analysis.timestamp);
        if (checkedAt) {
          metaParts.push(`Checked at ${checkedAt}`);
        }
        els.analysisMetaLine.textContent = metaParts.join(' · ') || 'Flood check complete';
      }

      if (els.lowConfidenceRulerPrompt) {
        const isLowOrOutlier =
          (analysis.confidence && analysis.confidence.score < 70) ||
          analysis.verificationStatus === 'Needs Double-Check' ||
          analysis.verificationStatus === 'Unverified / Outlier';
        if (isLowOrOutlier && !analysis.rulerCalibrated) {
          if (els.lowConfidencePromptText) {
            els.lowConfidencePromptText.textContent = analysis.outlierReason
              ? `Note: ${analysis.outlierReason} You can also trace an object on the photo to double-check.`
              : `This angle makes exact height harder to read (${analysis.confidence ? analysis.confidence.score : 60}% accuracy) — trace an object on the photo for a tighter reading.`;
          }
          els.lowConfidenceRulerPrompt.hidden = false;
        } else {
          els.lowConfidenceRulerPrompt.hidden = true;
        }
      }

      // Depth readout & everyday height label
      if (els.depthEverydayLabel) {
        els.depthEverydayLabel.textContent = getEverydayDepthLabel(analysis.depthCm);
      }
      els.depthCmValue.textContent = String(analysis.depthCm);
      els.depthInchesValue.textContent = formatFeetInches(analysis.depthCm, analysis.depthInches);
      if (els.depthRangeValue) {
        const range = analysis.depthRange;
        els.depthRangeValue.textContent = range && range.minCm !== range.maxCm
          ? `Likely between ${range.minCm} and ${range.maxCm} cm`
          : `Estimated around ${analysis.depthCm} cm`;
      }
      if (els.terrainConsensusReadout) {
        const terrainText = formatTerrainLayman(analysis.terrain, analysis.clusterStats);
        els.terrainConsensusReadout.textContent = terrainText || 'Street-level estimate ready';
      }
      const pct = clamp((analysis.depthCm / 100) * 100, 0, 100);
      els.depthFill.style.width = `${pct}%`;
      els.depthNeedle.style.left = `${pct}%`;

      // Risk level card
      const sev = analysis.severity;
      const i18n = getI18n();
      els.severityCard.dataset.tier = String(sev.tier);
      els.severityTierBadge.textContent = formatSeveritySimpleLabel(sev.tier);
      els.severityStatusText.textContent = i18n ? i18n.getSeverityStatusText(sev.tier) : sev.statusText;
      els.severityDescription.textContent = i18n ? i18n.getSeverityDescriptionText(sev.tier) : sev.description;

      const segs = els.severityCard.querySelectorAll('.tier-seg');
      segs.forEach((seg) => {
        seg.classList.toggle('is-active', Number(seg.dataset.tier) === sev.tier);
      });

      // Can My Vehicle Pass grid
      els.vehicleClearanceGrid.textContent = '';
      if (analysis.vehicleClearance.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-inline';
        empty.textContent = 'No vehicle guidance available for this photo.';
        els.vehicleClearanceGrid.appendChild(empty);
      } else {
        const lang = getActiveLang();
        for (const item of analysis.vehicleClearance) {
          const card = document.createElement('article');
          card.className = 'clearance-card';
          card.dataset.status = item.status;

          const head = document.createElement('div');
          head.className = 'clearance-head';

          const title = document.createElement('span');
          title.className = 'clearance-vehicle';
          title.textContent = i18n
            ? i18n.getVehicleDisplayName(item.id, item.vehicle)
            : item.vehicle;

          const verdictEl = document.createElement('span');
          verdictEl.className = 'clearance-verdict';
          verdictEl.textContent = formatVehicleStatusLabel(item.status);

          head.appendChild(title);
          head.appendChild(verdictEl);

          const limits = document.createElement('div');
          limits.className = 'clearance-limits';
          limits.textContent = lang === 'kn'
            ? `${item.intakeLimitCm} cm ವರೆಗೆ ಸುರಕ್ಷಿತ`
            : `Safe up to ${item.intakeLimitCm} cm`;

          const adv = document.createElement('p');
          adv.className = 'clearance-advisory';
          adv.textContent = i18n
            ? i18n.getVehicleAdvisoryText(item.id, item.status, item.advisory)
            : item.advisory;

          card.appendChild(head);
          card.appendChild(limits);
          card.appendChild(adv);
          els.vehicleClearanceGrid.appendChild(card);
        }
      }

      // Watch Out For & Plain Summary
      els.hazardsList.textContent = '';
      if (analysis.secondaryHazards.length === 0) {
        const none = document.createElement('span');
        none.className = 'empty-inline';
        none.textContent = 'No major street dangers spotted at this water level.';
        els.hazardsList.appendChild(none);
      } else {
        for (const hz of analysis.secondaryHazards) {
          const row = document.createElement('div');
          row.className = 'hazard-row';
          row.textContent = hz;
          els.hazardsList.appendChild(row);
        }
      }

      els.visualObservations.textContent = analysis.visualObservations
        || 'Estimated from how high the water reaches on visible street objects.';

      // How We Measured It
      if (analysis.detectedAnchor) {
        const a = analysis.detectedAnchor;
        const heightNote = a.typicalBaselineCm !== null ? ` (typically ~${a.typicalBaselineCm} cm tall)` : '';
        const waterWords = formatSubmersionWords(a.submersionRatio);
        els.detectedAnchorSummary.textContent = waterWords
          ? `Main clue: ${a.name}${heightNote} — ${waterWords}.`
          : `Main clue: ${a.name}${heightNote}.`;
        els.detectedAnchorSummary.hidden = false;
      } else {
        els.detectedAnchorSummary.hidden = true;
      }

      els.referenceObjectsList.textContent = '';
      const boxes = analysis.overlayMarkers.boundingBoxes;
      const refBoxes = boxes.filter((b) => b.type === 'reference');
      const usedBoxIds = new Set();
      if (analysis.referenceObjects.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-inline';
        empty.textContent = 'No specific street objects listed.';
        els.referenceObjectsList.appendChild(empty);
      } else {
        analysis.referenceObjects.forEach((refObj, idx) => {
          const row = document.createElement('div');
          row.className = 'reference-item';
          row.tabIndex = 0;

          let matchedBox = boxes.find((b) => b.id === refObj.id);
          if (!matchedBox) {
            const refNameLow = String(refObj.name || '').toLowerCase();
            const refKeyLow = String(refObj.key || '').toLowerCase().replace(/_/g, ' ');
            matchedBox = refBoxes.find((b) => {
              if (usedBoxIds.has(b.id)) return false;
              const lbl = String(b.label || '').toLowerCase();
              return (refNameLow && lbl.includes(refNameLow)) || (refKeyLow && lbl.includes(refKeyLow));
            });
          }
          if (!matchedBox && refBoxes[idx] && !usedBoxIds.has(refBoxes[idx].id)) {
            matchedBox = refBoxes[idx];
          }
          if (!matchedBox) {
            matchedBox = refBoxes.find((b) => !usedBoxIds.has(b.id)) || null;
          }
          if (matchedBox) {
            usedBoxIds.add(matchedBox.id);
            row.dataset.boxId = matchedBox.id;
          }

          const main = document.createElement('div');
          main.className = 'ref-main';

          const name = document.createElement('span');
          name.className = 'ref-name';
          name.textContent = refObj.name;

          const meta = document.createElement('span');
          meta.className = 'ref-meta';
          const parts = [];
          const subWords = formatSubmersionWords(refObj.submersionRatio);
          if (subWords) parts.push(subWords.charAt(0).toUpperCase() + subWords.slice(1));
          if (refObj.confidence !== null) parts.push(`${Math.round(refObj.confidence * 100)}% certainty`);
          meta.textContent = parts.length > 0 ? parts.join(' · ') : 'Used as depth clue';

          main.appendChild(name);
          main.appendChild(meta);

          const depth = document.createElement('span');
          depth.className = 'ref-depth';
          depth.textContent = `~${refObj.estimatedDepthCm} cm`;

          row.appendChild(main);
          row.appendChild(depth);

          row.addEventListener('mouseenter', () => {
            if (!row.dataset.boxId) return;
            state.hoveredBoxId = row.dataset.boxId;
            syncReferenceCardHighlight();
            drawCanvas();
          });
          row.addEventListener('mouseleave', () => {
            if (!row.dataset.boxId) return;
            state.hoveredBoxId = null;
            syncReferenceCardHighlight();
            drawCanvas();
          });
          row.addEventListener('click', () => {
            if (!row.dataset.boxId) return;
            state.selectedBoxId = state.selectedBoxId === row.dataset.boxId ? null : row.dataset.boxId;
            syncReferenceCardHighlight();
            drawCanvas();
          });
          row.addEventListener('keydown', (e) => {
            if (!row.dataset.boxId) return;
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              row.click();
            }
          });

          els.referenceObjectsList.appendChild(row);
        });
      }

      // Safety Tips
      els.advisoriesList.textContent = '';
      for (const adv of analysis.advisories) {
        const card = document.createElement('article');
        card.className = 'advisory-card';
        card.dataset.priority = adv.priority;

        const meta = document.createElement('div');
        meta.className = 'advisory-meta';

        const aud = document.createElement('span');
        aud.className = 'advisory-audience';
        aud.textContent = adv.audience;

        const prio = document.createElement('span');
        prio.className = 'advisory-priority';
        prio.textContent = formatPriorityLabel(adv.priority);

        meta.appendChild(aud);
        meta.appendChild(prio);

        const body = document.createElement('p');
        body.className = 'advisory-text';
        body.textContent = adv.text;

        card.appendChild(meta);
        card.appendChild(body);
        els.advisoriesList.appendChild(card);
      }

      updateLayerCountBadges(analysis);
      els.spatialNote.textContent = analysis.overlayMarkers.waterLineYPercent !== null || boxes.length > 0
        ? 'Hover or click any box on the photo for details'
        : 'No marked objects returned for this photo';

      populateBbmpTicket(analysis);
      if (root && root.HydroWatchSafeRoutes && typeof root.HydroWatchSafeRoutes.setScannedFlood === 'function') {
        root.HydroWatchSafeRoutes.setScannedFlood(analysis);
      }
      if (root && root.HydroWatchCityAlerts && typeof root.HydroWatchCityAlerts.setActiveScan === 'function') {
        root.HydroWatchCityAlerts.setActiveScan(analysis, {
          corridor: getSelectedCorridor(),
          customCoordinates: state.customCoordinates
        });
      }
      if (!state.bbmpCheckedOnce) {
        checkBbmpWebsite();
      }

      drawCanvas();
    }

    function setLoadingState(active) {
      if (!active) {
        els.canvasLoading.hidden = true;
        return;
      }

      els.loadingStageText.textContent = 'Scanning flood photo...';
      els.loadingSubtext.textContent = 'Checking water depth, safety risks, and street objects in parallel';
      els.canvasLoading.hidden = false;
    }

    async function runAnalysis(payload) {
      hideAlert();

      if (state.activeController) {
        state.activeController.abort();
      }
      const controller = new AbortController();
      state.activeController = controller;
      state.requestSeq += 1;
      const mySeq = state.requestSeq;
      state.lastAnalyzePayload = payload;

      setLoadingState(true);
      let firstPartialPainted = false;

      const res = await analyzeImageStream(payload, {
        signal: controller.signal,
        onPartial: (partialData) => {
          if (mySeq !== state.requestSeq) return;
          if (!firstPartialPainted) {
            firstPartialPainted = true;
            setLoadingState(false);
          }
          renderTelemetry(partialData);
        }
      });
      if (mySeq !== state.requestSeq) return;

      setLoadingState(false);

      if (res.aborted) return;

      if (!res.ok) {
        showAlert(res.error || 'Could not analyze this photo right now. Please try again.', {
          canRetry: true
        });
        return;
      }

      state.pendingRedactionUpload = false;
      state.privacyBlurMode = false;
      state.rulerMode = false;
      if (!state.currentSampleId && state.sourceLabel && els.activeSourceCaption) {
        els.activeSourceCaption.textContent = payload.privacyRedacted
          ? `Uploaded (blurred): ${state.sourceLabel}`
          : `Uploaded: ${state.sourceLabel}`;
      }
      updatePrivacyUi();
      renderTelemetry(res.data);

      // Optional Pass 2 Close-Up Check when accuracy is under 80%
      const shouldTwoPass =
        !payload.rulerCalibration &&
        state.deepZoomEnabled &&
        state.loadedImage &&
        res.data.confidence &&
        res.data.confidence.score < 80;

      if (shouldTwoPass) {
        const boxes = (res.data.overlayMarkers && res.data.overlayMarkers.boundingBoxes) || [];
        const candidates = boxes
          .filter((b) => b.type === 'reference' || b.type === 'vehicle')
          .slice(0, 2);
        const crops = candidates
          .map((b) => ({
            boxId: b.id,
            type: b.type,
            label: b.label,
            imageBase64: extractBoxCropDataUrl(state.loadedImage, b)
          }))
          .filter((c) => Boolean(c.imageBase64));

        if (crops.length > 0) {
          if (els.spatialNote) {
            els.spatialNote.textContent = 'Taking a closer look at key objects in the photo...';
          }
          const cropRes = await analyzeCrops(
            {
              crops,
              primaryAnalysis: res.data,
              engineMode: 'gemini',
              corridorId: payload.corridorId,
              coordinates: payload.coordinates
            },
            { signal: controller.signal }
          );
          if (mySeq !== state.requestSeq) return;
          if (cropRes.ok && cropRes.data && cropRes.data.twoPassApplied) {
            renderTelemetry(cropRes.data);
          } else if (els.spatialNote) {
            els.spatialNote.textContent = 'Hover or click any box on the photo for details';
          }
        }
      }

      refreshGeoJsonStatus(false);
    }

    function buildCurrentPayload() {
      const payload = {
        engineMode: 'gemini',
        language: getActiveLang()
      };
      if (state.anchorHint) {
        payload.anchorHint = state.anchorHint;
      }
      if (state.corridorId) {
        payload.corridorId = state.corridorId;
      }
      if (state.customCoordinates) {
        payload.coordinates = state.customCoordinates;
      }
      if (state.rulerBox && state.rulerWaterLineYPercent !== null) {
        payload.rulerCalibration = {
          anchorKey: state.anchorHint || (state.analysis && state.analysis.detectedAnchor && state.analysis.detectedAnchor.key) || 'car_wheel_half',
          box: state.rulerBox,
          waterLineYPercent: state.rulerWaterLineYPercent
        };
      }

      const hasRedactions = state.blurRegions.length > 0;
      if (hasRedactions && state.loadedImage) {
        const redactedUrl = exportRedactedImageDataUrl(state.loadedImage, state.blurRegions);
        if (redactedUrl) {
          payload.image = redactedUrl;
          payload.privacyRedacted = true;
        }
      }

      if (state.currentSampleId) {
        payload.sampleId = state.currentSampleId;
      } else if (!payload.image && state.uploadedDataUrl) {
        payload.image = state.uploadedDataUrl;
      }
      return payload;
    }

    function setEmptyInlineMessage(container, tagName, text) {
      container.textContent = '';
      const el = document.createElement(tagName);
      el.className = 'empty-inline';
      el.textContent = text;
      container.appendChild(el);
    }

    function resetTelemetryStandby() {
      state.analysis = null;
      state.hoveredBoxId = null;
      state.selectedBoxId = null;
      els.canvasTooltip.hidden = true;
      els.settingsDirtyBadge.hidden = true;

      if (els.analysisMetaLine) els.analysisMetaLine.textContent = 'Waiting for a photo';
      if (els.lowConfidenceRulerPrompt) els.lowConfidenceRulerPrompt.hidden = true;
      if (els.depthEverydayLabel) els.depthEverydayLabel.textContent = 'No reading yet';
      els.depthCmValue.textContent = '--';
      els.depthInchesValue.textContent = '';
      if (els.depthRangeValue) els.depthRangeValue.textContent = 'Estimate range will appear here';
      if (els.terrainConsensusReadout) els.terrainConsensusReadout.textContent = 'Area details will appear after checking a photo';
      els.depthFill.style.width = '0%';
      els.depthNeedle.style.left = '0%';

      els.severityCard.dataset.tier = '0';
      els.severityTierBadge.textContent = 'Waiting';
      els.severityStatusText.textContent = 'Pick a sample or upload a photo to check road safety.';
      els.severityDescription.textContent = 'You will see plain advice on whether it is safe to cross.';
      els.severityCard.querySelectorAll('.tier-seg').forEach((s) => s.classList.remove('is-active'));

      els.countReference.textContent = '0';
      els.countHazard.textContent = '0';
      els.countVehicle.textContent = '0';
      els.detectedAnchorSummary.hidden = true;
      els.visualObservations.textContent = 'A plain-English summary of what is visible in the photo will appear here.';
      els.spatialNote.textContent = 'Hover or click any box on the photo for details';

      setEmptyInlineMessage(els.vehicleClearanceGrid, 'div', 'Vehicle safety guidance will appear here after checking a photo.');
      setEmptyInlineMessage(els.hazardsList, 'span', 'No dangers checked yet.');
      setEmptyInlineMessage(els.referenceObjectsList, 'div', 'Measured street objects will appear here after checking a photo.');
      setEmptyInlineMessage(els.advisoriesList, 'div', 'Helpful safety steps will appear here after checking a photo.');
      populateBbmpTicket(null);
    }

    function selectSamplePreset(sample) {
      state.fileLoadSeq += 1;
      if (state.currentSampleId !== sample.id || state.uploadedDataUrl !== null) {
        resetTelemetryStandby();
      }
      state.currentSampleId = sample.id;
      state.uploadedDataUrl = null;
      state.pendingRedactionUpload = false;
      state.blurRegions = [];
      state.draftBlurRegion = null;
      state.privacyBlurMode = false;
      state.rulerMode = false;
      state.rulerBox = null;
      state.rulerWaterLineYPercent = null;
      state.draftRulerBox = null;
      state.corridorId = sample.id;
      state.customCoordinates = null;
      if (els.corridorSelect) {
        const opts = els.corridorSelect.options || els.corridorSelect.children || [];
        if (Array.from(opts).some((o) => o.value === sample.id)) {
          els.corridorSelect.value = sample.id;
        }
      }
      if (els.gpsStatusPill) els.gpsStatusPill.hidden = true;
      state.sourceLabel = `${sample.name} (${sample.location || 'Bengaluru'})`;
      updatePresetActiveButtons();
      updatePrivacyUi();
      loadCanvasImage(sample.imageUrl, `Preset: ${state.sourceLabel}`);
      runAnalysis(buildCurrentPayload());
    }

    async function readAndDownscaleIfNeeded(file) {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read selected image file.'));
        reader.readAsDataURL(file);
      });

      const img = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Selected file could not be decoded as an image.'));
        image.src = dataUrl;
      });

      const maxDim = 1280;
      const natW = img.naturalWidth || 800;
      const natH = img.naturalHeight || 600;
      const needsResize = Math.max(natW, natH) > maxDim || file.size > 450 * 1024;
      const currentBytes = estimatePayloadBytes({ image: dataUrl });
      if (!needsResize && currentBytes <= SAFE_IMAGE_PAYLOAD_BYTES) {
        return dataUrl;
      }

      const scale = Math.min(1, maxDim / Math.max(natW, natH));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));

      const offscreen = document.createElement('canvas');
      offscreen.width = targetW;
      offscreen.height = targetH;
      const octx = offscreen.getContext('2d');
      octx.drawImage(img, 0, 0, targetW, targetH);

      return offscreen.toDataURL('image/jpeg', 0.82);
    }

    async function handleFileSelection(file) {
      const check = validateImageFile(file);
      if (!check.valid) {
        showAlert(check.error, { canRetry: false });
        return;
      }

      state.fileLoadSeq += 1;
      const seq = state.fileLoadSeq;
      hideAlert();
      try {
        const dataUrl = await readAndDownscaleIfNeeded(file);
        if (seq !== state.fileLoadSeq) return;
        const bytes = estimatePayloadBytes({ image: dataUrl });
        if (bytes > SAFE_IMAGE_PAYLOAD_BYTES) {
          const mb = (bytes / (1024 * 1024)).toFixed(1);
          showAlert(
            `Encoded image (${mb} MB) exceeds the 15 MB server payload limit. Please choose a smaller photo.`,
            { canRetry: false }
          );
          return;
        }

        resetTelemetryStandby();
        state.currentSampleId = null;
        state.uploadedDataUrl = dataUrl;
        state.blurRegions = [];
        state.draftBlurRegion = null;
        state.rulerMode = false;
        state.rulerBox = null;
        state.rulerWaterLineYPercent = null;
        state.draftRulerBox = null;
        state.sourceLabel = file.name || 'Uploaded Photo';
        updatePresetActiveButtons();

        if (state.redactBeforeUpload) {
          state.pendingRedactionUpload = true;
          state.privacyBlurMode = true;
          updatePrivacyUi();
          loadCanvasImage(dataUrl, `Ready to blur: ${state.sourceLabel}`);
          els.spatialNote.textContent = 'Drag over faces or plates (or click Auto-Blur), then click Check Depth.';
        } else {
          state.pendingRedactionUpload = false;
          updatePrivacyUi();
          loadCanvasImage(dataUrl, state.sourceLabel);
          runAnalysis(buildCurrentPayload());
        }
      } catch (err) {
        if (seq !== state.fileLoadSeq) return;
        showAlert(err && err.message ? err.message : 'Unable to process image file.', { canRetry: false });
      }
    }

    function clearWorkspace() {
      if (state.activeController) {
        state.activeController.abort();
      }
      state.requestSeq += 1;
      state.imageLoadSeq += 1;
      state.fileLoadSeq += 1;
      setLoadingState(false, false);
      hideAlert();

      state.currentSampleId = null;
      state.uploadedDataUrl = null;
      state.sourceLabel = '';
      state.loadedImage = null;
      state.lastAnalyzePayload = null;
      state.pendingRedactionUpload = false;
      state.privacyBlurMode = false;
      state.blurRegions = [];
      state.draftBlurRegion = null;
      state.blurDragStart = null;
      state.rulerMode = false;
      state.rulerBox = null;
      state.rulerWaterLineYPercent = null;
      state.rulerDragStart = null;
      state.draftRulerBox = null;
      updatePresetActiveButtons();
      updatePrivacyUi();

      ctx.clearRect(0, 0, state.displayW, state.displayH);
      els.floodCanvas.classList.remove('is-ready');
      els.canvasEmptyState.hidden = false;
      els.activeSourceCaption.textContent = 'No photo selected yet';
      els.reanalyzeBtn.disabled = true;
      els.clearBtn.hidden = true;

      resetTelemetryStandby();
    }

    // Event Wiring
    els.alertDismissBtn.addEventListener('click', () => hideAlert());
    els.alertRetryBtn.addEventListener('click', () => {
      if (state.lastAnalyzePayload) runAnalysis(state.lastAnalyzePayload);
    });

    els.dropzone.addEventListener('click', () => els.fileInput.click());
    els.dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        els.fileInput.click();
      }
    });
    els.dropzone.addEventListener('dragenter', (e) => {
      e.preventDefault();
      els.dropzone.classList.add('is-dragover');
    });
    els.dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      els.dropzone.classList.add('is-dragover');
    });
    els.dropzone.addEventListener('dragleave', () => {
      els.dropzone.classList.remove('is-dragover');
    });
    els.dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      els.dropzone.classList.remove('is-dragover');
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) handleFileSelection(file);
    });

    els.fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleFileSelection(file);
      e.target.value = '';
    });

    els.anchorHintSelect.addEventListener('change', () => {
      state.anchorHint = els.anchorHintSelect.value;
      if (state.loadedImage) els.settingsDirtyBadge.hidden = false;
    });

    if (els.corridorSelect) {
      els.corridorSelect.addEventListener('change', () => {
        state.corridorId = els.corridorSelect.value || 'bengaluru-central';
        state.customCoordinates = null;
        if (els.gpsStatusPill) els.gpsStatusPill.hidden = true;
        if (state.loadedImage) els.settingsDirtyBadge.hidden = false;
        populateBbmpTicket(state.analysis);
      });
    }

    if (els.useGpsBtn) {
      els.useGpsBtn.addEventListener('click', () => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) {
          showAlert('Browser GPS geolocation is unavailable in this environment.', { canRetry: false });
          return;
        }
        els.useGpsBtn.disabled = true;
        els.useGpsBtn.textContent = 'Locating...';
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            els.useGpsBtn.disabled = false;
            els.useGpsBtn.textContent = 'Use My Location';
            state.customCoordinates = {
              lat: Number(pos.coords.latitude.toFixed(6)),
              lng: Number(pos.coords.longitude.toFixed(6))
            };
            if (els.gpsStatusPill) {
              els.gpsStatusPill.textContent = `Location attached (${state.customCoordinates.lat}, ${state.customCoordinates.lng})`;
              els.gpsStatusPill.hidden = false;
            }
            if (state.loadedImage) els.settingsDirtyBadge.hidden = false;
            populateBbmpTicket(state.analysis);
          },
          (err) => {
            els.useGpsBtn.disabled = false;
            els.useGpsBtn.textContent = 'Use My Location';
            showAlert(`Could not get your location (${err && err.message ? err.message : 'permission denied'}). Using the selected Bengaluru area instead.`, {
              canRetry: false
            });
          },
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
        );
      });
    }

    if (els.redactBeforeUploadToggle) {
      els.redactBeforeUploadToggle.addEventListener('change', () => {
        state.redactBeforeUpload = els.redactBeforeUploadToggle.checked;
        updatePrivacyUi();
      });
    }

    if (els.deepZoomToggle) {
      els.deepZoomToggle.addEventListener('change', () => {
        state.deepZoomEnabled = els.deepZoomToggle.checked;
      });
    }

    function activateRulerMode() {
      if (!state.loadedImage) return;
      state.privacyBlurMode = false;
      state.rulerMode = 'draw_box';
      state.rulerBox = null;
      state.rulerWaterLineYPercent = null;
      state.draftRulerBox = null;
      updatePrivacyUi();
      drawCanvas();
      els.spatialNote.textContent = 'Step 1 of 2: Drag a box around a known object (like a car wheel, scooter, or curb).';
    }

    if (els.rulerModeBtn) {
      els.rulerModeBtn.addEventListener('click', () => {
        if (state.rulerMode) {
          state.rulerMode = false;
          state.draftRulerBox = null;
          state.rulerDragStart = null;
          updatePrivacyUi();
          drawCanvas();
          els.spatialNote.textContent = 'Hover or click markers to inspect';
        } else {
          activateRulerMode();
        }
      });
    }

    if (els.promptRulerBtn) {
      els.promptRulerBtn.addEventListener('click', () => activateRulerMode());
    }

    if (els.clearRulerBtn) {
      els.clearRulerBtn.addEventListener('click', () => {
        state.rulerMode = false;
        state.rulerBox = null;
        state.rulerWaterLineYPercent = null;
        state.draftRulerBox = null;
        state.rulerDragStart = null;
        updatePrivacyUi();
        drawCanvas();
        if (state.analysis) els.settingsDirtyBadge.hidden = false;
      });
    }

    if (els.privacyBlurModeBtn) {
      els.privacyBlurModeBtn.addEventListener('click', () => {
        state.privacyBlurMode = !state.privacyBlurMode;
        if (state.privacyBlurMode) state.rulerMode = false;
        updatePrivacyUi();
        if (state.privacyBlurMode) {
          els.spatialNote.textContent = 'Blur Mode active: drag across faces or license plates on the image';
        } else {
          els.spatialNote.textContent = 'Hover or click markers to inspect';
        }
      });
    }

    if (els.autoBlurZonesBtn) {
      els.autoBlurZonesBtn.addEventListener('click', () => {
        if (!state.loadedImage) return;
        for (const zone of AUTO_BLUR_ZONES) {
          if (!state.blurRegions.some((r) => r.id === zone.id)) {
            state.blurRegions.push(Object.assign({}, zone));
          }
        }
        updatePrivacyUi();
        drawCanvas();
        if (state.analysis) els.settingsDirtyBadge.hidden = false;
      });
    }

    if (els.undoBlurBtn) {
      els.undoBlurBtn.addEventListener('click', () => {
        if (state.blurRegions.length === 0) return;
        state.blurRegions.pop();
        updatePrivacyUi();
        drawCanvas();
        if (state.analysis) els.settingsDirtyBadge.hidden = false;
      });
    }

    if (els.clearBlursBtn) {
      els.clearBlursBtn.addEventListener('click', () => {
        state.blurRegions = [];
        state.draftBlurRegion = null;
        updatePrivacyUi();
        drawCanvas();
        if (state.analysis) els.settingsDirtyBadge.hidden = false;
      });
    }

    if (els.geojsonSeveritySelect) {
      els.geojsonSeveritySelect.addEventListener('change', () => {
        state.geojsonMinSeverity = els.geojsonSeveritySelect.value || '';
        refreshGeoJsonStatus(state.geojsonPreviewOpen);
      });
    }

    if (els.previewGeojsonBtn) {
      els.previewGeojsonBtn.addEventListener('click', () => {
        if (state.geojsonPreviewOpen) {
          state.geojsonPreviewOpen = false;
          if (els.geojsonPreviewWrap) els.geojsonPreviewWrap.hidden = true;
        } else {
          refreshGeoJsonStatus(true);
        }
      });
    }

    if (els.closeGeojsonPreviewBtn) {
      els.closeGeojsonPreviewBtn.addEventListener('click', () => {
        state.geojsonPreviewOpen = false;
        if (els.geojsonPreviewWrap) els.geojsonPreviewWrap.hidden = true;
      });
    }

    if (els.copyGeojsonUrlBtn) {
      els.copyGeojsonUrlBtn.addEventListener('click', async () => {
        const relUrl = buildGeoJsonUrl({ minSeverity: state.geojsonMinSeverity });
        const fullUrl =
          typeof window !== 'undefined' && window.location && window.location.origin
            ? `${window.location.origin}${relUrl}`
            : relUrl;
        try {
          if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(fullUrl);
            const origText = els.copyGeojsonUrlBtn.textContent;
            els.copyGeojsonUrlBtn.textContent = 'Copied!';
            setTimeout(() => {
              els.copyGeojsonUrlBtn.textContent = origText;
            }, 1500);
          } else {
            showAlert(`GeoJSON Feed URL: ${fullUrl}`, { canRetry: false });
          }
        } catch {
          showAlert(`GeoJSON Feed URL: ${fullUrl}`, { canRetry: false });
        }
      });
    }

    if (els.downloadGeojsonBtn) {
      els.downloadGeojsonBtn.addEventListener('click', () => {
        const url = buildGeoJsonUrl({ minSeverity: state.geojsonMinSeverity, download: true });
        const link = document.createElement('a');
        link.href = url;
        link.download = 'hydrowatch-bengaluru-hazards.geojson';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      });
    }

    if (els.resetDbBtn) {
      els.resetDbBtn.addEventListener('click', async () => {
        const res = await resetLocalDb();
        if (res.ok) {
          refreshGeoJsonStatus(state.geojsonPreviewOpen);
        } else {
          showAlert(res.error || 'Failed to reset local DB.', { canRetry: false });
        }
      });
    }

    // --- Separate Section Navigation (Flood Checker | Safe Routes | City Alerts | Report to BBMP) ---
    function switchSection(target) {
      const activeSection =
        target === 'routes' || target === 'alerts' || target === 'bbmp' ? target : 'checker';
      if (els.mainWorkspace) els.mainWorkspace.hidden = activeSection !== 'checker';
      if (els.safeRoutesSection) els.safeRoutesSection.hidden = activeSection !== 'routes';
      if (els.cityAlertsSection) els.cityAlertsSection.hidden = activeSection !== 'alerts';
      if (els.bbmpReportSection) els.bbmpReportSection.hidden = activeSection !== 'bbmp';

      const tabs = [
        [els.navTabChecker, 'checker'],
        [els.navTabRoutes, 'routes'],
        [els.navTabAlerts, 'alerts'],
        [els.navTabBbmp, 'bbmp']
      ];
      for (const [btn, key] of tabs) {
        if (!btn) continue;
        const active = key === activeSection;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      }

      if (activeSection === 'routes') {
        if (root && root.HydroWatchSafeRoutes && typeof root.HydroWatchSafeRoutes.init === 'function') {
          root.HydroWatchSafeRoutes.init();
        }
      } else if (activeSection === 'alerts') {
        if (root && root.HydroWatchCityAlerts && typeof root.HydroWatchCityAlerts.setSelectedContext === 'function') {
          root.HydroWatchCityAlerts.setSelectedContext({
            corridor: getSelectedCorridor(),
            customCoordinates: state.customCoordinates
          });
        }
      } else if (activeSection === 'bbmp') {
        populateBbmpTicket(state.analysis);
        if (!state.bbmpCheckedOnce) {
          checkBbmpWebsite();
        }
      } else if (state.loadedImage) {
        fitAndResizeCanvas();
        drawCanvas();
      }

      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      }
    }

    if (els.navTabChecker) {
      els.navTabChecker.addEventListener('click', () => switchSection('checker'));
    }
    if (els.navTabRoutes) {
      els.navTabRoutes.addEventListener('click', () => switchSection('routes'));
    }
    if (els.navTabAlerts) {
      els.navTabAlerts.addEventListener('click', () => switchSection('alerts'));
    }
    if (els.navTabBbmp) {
      els.navTabBbmp.addEventListener('click', () => switchSection('bbmp'));
    }
    if (els.gotoRoutesSectionBtn) {
      els.gotoRoutesSectionBtn.addEventListener('click', () => switchSection('routes'));
    }
    if (els.backFromRoutesBtn) {
      els.backFromRoutesBtn.addEventListener('click', () => switchSection('checker'));
    }
    if (els.gotoAlertsSectionBtn) {
      els.gotoAlertsSectionBtn.addEventListener('click', () => switchSection('alerts'));
    }
    if (els.backFromAlertsBtn) {
      els.backFromAlertsBtn.addEventListener('click', () => switchSection('checker'));
    }
    if (els.gotoBbmpSectionBtn) {
      els.gotoBbmpSectionBtn.addEventListener('click', () => switchSection('bbmp'));
    }
    if (els.backToCheckerBtn) {
      els.backToCheckerBtn.addEventListener('click', () => switchSection('checker'));
    }

    // English | ಕನ್ನಡ Language Toggle Wiring
    const i18nStartup = getI18n();
    if (i18nStartup) {
      i18nStartup.applyDomTranslations();
      if (els.langBtnEn) {
        els.langBtnEn.addEventListener('click', () => i18nStartup.setLang('en'));
      }
      if (els.langBtnKn) {
        els.langBtnKn.addEventListener('click', () => i18nStartup.setLang('kn'));
      }
      i18nStartup.onChange(() => {
        if (state.analysis) {
          renderTelemetry(state.analysis);
        } else {
          resetTelemetryStandby();
        }
      });
    }

    // --- BBMP Flood Complaint Ticket Helper ---
    function getSelectedCorridor() {
      return state.corridors.find((c) => c.id === state.corridorId) || null;
    }

    function showBbmpFeedback(message) {
      if (!els.bbmpActionFeedback) return;
      els.bbmpActionFeedback.textContent = message;
      els.bbmpActionFeedback.hidden = false;
    }

    function syncBbmpEvidencePreview(analysis, draft) {
      if (els.bbmpPhotoPreview && els.bbmpPhotoEmpty) {
        if (state.loadedImage) {
          const previewSrc =
            state.blurRegions.length > 0
              ? exportRedactedImageDataUrl(state.loadedImage, state.blurRegions)
              : state.loadedImage.src;
          if (previewSrc) {
            els.bbmpPhotoPreview.src = previewSrc;
            els.bbmpPhotoPreview.hidden = false;
            els.bbmpPhotoEmpty.hidden = true;
          }
        } else {
          els.bbmpPhotoPreview.removeAttribute('src');
          els.bbmpPhotoPreview.hidden = true;
          els.bbmpPhotoEmpty.hidden = false;
        }
      }

      if (els.bbmpScanSummary) {
        if (analysis) {
          els.bbmpScanSummary.hidden = false;
          if (els.bbmpSummaryDepth) {
            const cm = Math.round(Number(analysis.depthCm) || 0);
            els.bbmpSummaryDepth.textContent = `${getEverydayDepthLabel(cm)} (~${cm} cm)`;
          }
          if (els.bbmpSummaryRisk) {
            els.bbmpSummaryRisk.textContent = formatSeveritySimpleLabel(
              analysis.severity && analysis.severity.tier
            );
          }
          if (els.bbmpSummaryArea) {
            els.bbmpSummaryArea.textContent = draft.areaLine || 'Bengaluru';
          }
        } else {
          els.bbmpScanSummary.hidden = true;
        }
      }
    }

    function populateBbmpTicket(analysis) {
      if (!els.bbmpSubjectInput || !els.bbmpDescriptionInput) return;
      const corridor = getSelectedCorridor();
      const selectedOptionText =
        els.corridorSelect && els.corridorSelect.selectedOptions && els.corridorSelect.selectedOptions[0]
          ? els.corridorSelect.selectedOptions[0].textContent
          : 'Bengaluru';

      const draft = buildBbmpTicketDraft(analysis, {
        corridor,
        customCoordinates: state.customCoordinates,
        areaLabel: selectedOptionText,
        landmark: els.bbmpLandmarkInput ? els.bbmpLandmarkInput.value : ''
      });

      if (els.bbmpCategoryInput) els.bbmpCategoryInput.value = draft.category;
      if (els.bbmpAreaInput) els.bbmpAreaInput.value = draft.areaLine;
      els.bbmpSubjectInput.value = draft.subject;
      els.bbmpDescriptionInput.value = draft.description;
      if (els.downloadBbmpPhotoBtn) {
        els.downloadBbmpPhotoBtn.disabled = !state.loadedImage;
      }
      syncBbmpEvidencePreview(analysis, draft);
    }

    function getComposedBbmpTicketText() {
      const category = els.bbmpCategoryInput ? els.bbmpCategoryInput.value.trim() : '';
      const area = els.bbmpAreaInput ? els.bbmpAreaInput.value.trim() : '';
      const subject = els.bbmpSubjectInput ? els.bbmpSubjectInput.value.trim() : '';
      const desc = els.bbmpDescriptionInput ? els.bbmpDescriptionInput.value.trim() : '';
      return [
        category ? `Category: ${category}` : null,
        area ? `Area / Ward: ${area}` : null,
        subject ? `Subject: ${subject}` : null,
        desc ? `\n${desc}` : null
      ]
        .filter(Boolean)
        .join('\n');
    }

    async function copyTextToClipboard(text, btnEl, feedbackMsg) {
      if (!text) return false;
      try {
        if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          if (btnEl) {
            const orig = btnEl.textContent;
            btnEl.textContent = 'Copied!';
            setTimeout(() => {
              btnEl.textContent = orig;
            }, 1500);
          }
          if (feedbackMsg) showBbmpFeedback(feedbackMsg);
          return true;
        }
      } catch {
        // Fallback below
      }
      if (feedbackMsg) showBbmpFeedback('Select and copy the text from the boxes above.');
      return false;
    }

    async function checkBbmpWebsite() {
      if (!els.bbmpPortalStatus) return;
      state.bbmpCheckedOnce = true;
      els.bbmpPortalStatus.classList.remove('is-online', 'is-offline');
      els.bbmpPortalStatus.textContent = 'Checking BBMP Sahaaya portal (nammabengaluru.org.in)...';
      if (els.checkBbmpBtn) {
        els.checkBbmpBtn.disabled = true;
        els.checkBbmpBtn.textContent = 'Checking...';
      }

      const res = await fetchBbmpStatus();

      if (els.checkBbmpBtn) {
        els.checkBbmpBtn.disabled = false;
        els.checkBbmpBtn.textContent = 'Check BBMP Website';
      }

      if (res.ok && res.data) {
        const d = res.data;
        if (els.openBbmpPortalBtn && d.portalUrl) {
          els.openBbmpPortalBtn.href = d.portalUrl;
        }
        els.bbmpPortalStatus.classList.add(d.reachable ? 'is-online' : 'is-offline');
        els.bbmpPortalStatus.textContent = `${d.note} Helpline: ${d.helpline || '1533'}.`;
      } else {
        els.bbmpPortalStatus.classList.add('is-offline');
        els.bbmpPortalStatus.textContent = 'Could not check the BBMP website right now. You can still open nammabengaluru.org.in directly or call 1533.';
      }
    }

    if (els.checkBbmpBtn) {
      els.checkBbmpBtn.addEventListener('click', () => checkBbmpWebsite());
    }

    if (els.bbmpLandmarkInput) {
      els.bbmpLandmarkInput.addEventListener('input', () => {
        populateBbmpTicket(state.analysis);
      });
    }

    if (els.copyBbmpSubjectBtn) {
      els.copyBbmpSubjectBtn.addEventListener('click', () => {
        copyTextToClipboard(
          els.bbmpSubjectInput ? els.bbmpSubjectInput.value : '',
          els.copyBbmpSubjectBtn,
          'Complaint subject copied.'
        );
      });
    }

    if (els.copyBbmpDescBtn) {
      els.copyBbmpDescBtn.addEventListener('click', () => {
        copyTextToClipboard(
          els.bbmpDescriptionInput ? els.bbmpDescriptionInput.value : '',
          els.copyBbmpDescBtn,
          'Complaint details copied — ready to paste into BBMP Sahaaya.'
        );
      });
    }

    if (els.copyBbmpAllBtn) {
      els.copyBbmpAllBtn.addEventListener('click', () => {
        copyTextToClipboard(
          getComposedBbmpTicketText(),
          els.copyBbmpAllBtn,
          'Full complaint text copied — paste it into the BBMP Sahaaya form.'
        );
      });
    }

    if (els.openBbmpPortalBtn) {
      els.openBbmpPortalBtn.addEventListener('click', () => {
        copyTextToClipboard(
          getComposedBbmpTicketText(),
          null,
          'Opening BBMP Sahaaya in a new tab — your complaint details have been copied so you can paste them right into the form.'
        );
      });
    }

    if (els.downloadBbmpPhotoBtn) {
      els.downloadBbmpPhotoBtn.addEventListener('click', () => {
        if (!state.loadedImage) return;
        const dataUrl = exportRedactedImageDataUrl(state.loadedImage, state.blurRegions);
        if (!dataUrl) return;
        const link = document.createElement('a');
        link.href = dataUrl;
        const slug = String(state.currentSampleId || state.corridorId || 'flood').replace(/[^a-z0-9-]+/gi, '-');
        link.download = `bbmp-flood-report-${slug}.jpg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showBbmpFeedback('Photo saved — attach this image when filing your complaint on BBMP Sahaaya.');
      });
    }

    els.reanalyzeBtn.addEventListener('click', () => {
      if (!state.currentSampleId && !state.uploadedDataUrl) return;
      runAnalysis(buildCurrentPayload());
    });

    els.clearBtn.addEventListener('click', () => clearWorkspace());

    [els.layerWater, els.layerReference, els.layerHazard, els.layerVehicle].forEach((input) => {
      input.addEventListener('change', () => {
        const layer = input.dataset.layer;
        state.layers[layer] = input.checked;
        drawCanvas();
      });
    });

    els.floodCanvas.addEventListener('pointerdown', (e) => {
      if (!state.loadedImage) return;
      if (state.rulerMode === 'draw_box') {
        const rect = els.floodCanvas.getBoundingClientRect();
        const pt = clientPointToPercent(rect, e.clientX, e.clientY);
        state.rulerDragStart = { xPercent: pt.xPercent, yPercent: pt.yPercent };
        state.draftRulerBox = {
          xPercent: pt.xPercent,
          yPercent: pt.yPercent,
          widthPercent: 0,
          heightPercent: 0
        };
        return;
      }
      if (!state.privacyBlurMode) return;
      const rect = els.floodCanvas.getBoundingClientRect();
      const pt = clientPointToPercent(rect, e.clientX, e.clientY);
      state.blurDragStart = { xPercent: pt.xPercent, yPercent: pt.yPercent };
      state.draftBlurRegion = {
        id: 'draft-blur',
        xPercent: pt.xPercent,
        yPercent: pt.yPercent,
        widthPercent: 0,
        heightPercent: 0
      };
      if (typeof els.floodCanvas.setPointerCapture === 'function') {
        try {
          els.floodCanvas.setPointerCapture(e.pointerId);
        } catch {
          // ignore pointer capture failure in synthetic environments
        }
      }
    });

    function finishBlurDrag(e) {
      if (state.rulerMode === 'draw_box' && state.rulerDragStart) {
        const rect = els.floodCanvas.getBoundingClientRect();
        const pt = clientPointToPercent(rect, e.clientX, e.clientY);
        const x1 = Math.min(state.rulerDragStart.xPercent, pt.xPercent);
        const y1 = Math.min(state.rulerDragStart.yPercent, pt.yPercent);
        const w = Math.abs(pt.xPercent - state.rulerDragStart.xPercent);
        const h = Math.abs(pt.yPercent - state.rulerDragStart.yPercent);

        state.rulerDragStart = null;
        state.draftRulerBox = null;
        if (w >= 2 && h >= 2) {
          state.rulerBox = {
            xPercent: Number(x1.toFixed(2)),
            yPercent: Number(y1.toFixed(2)),
            widthPercent: Number(w.toFixed(2)),
            heightPercent: Number(h.toFixed(2))
          };
          state.rulerMode = 'pick_waterline';
          state.suppressNextCanvasClick = true;
          updatePrivacyUi();
          els.spatialNote.textContent = 'Step 2 of 2: Click where the water meets that object.';
        }
        drawCanvas();
        return;
      }
      if (!state.blurDragStart) return;
      const rect = els.floodCanvas.getBoundingClientRect();
      const pt = clientPointToPercent(rect, e.clientX, e.clientY);
      const x1 = Math.min(state.blurDragStart.xPercent, pt.xPercent);
      const y1 = Math.min(state.blurDragStart.yPercent, pt.yPercent);
      const w = Math.abs(pt.xPercent - state.blurDragStart.xPercent);
      const h = Math.abs(pt.yPercent - state.blurDragStart.yPercent);

      state.blurDragStart = null;
      state.draftBlurRegion = null;

      if (w >= 1.5 && h >= 1.5) {
        const normalized = normalizeBlurRegion({
          id: `blur-${Date.now()}-${state.blurRegions.length + 1}`,
          xPercent: x1,
          yPercent: y1,
          widthPercent: w,
          heightPercent: h
        });
        if (normalized) {
          state.blurRegions.push(normalized);
          state.suppressNextCanvasClick = true;
          updatePrivacyUi();
          if (state.analysis) els.settingsDirtyBadge.hidden = false;
        }
      }
      drawCanvas();
    }

    els.floodCanvas.addEventListener('pointerup', finishBlurDrag);
    els.floodCanvas.addEventListener('pointercancel', () => {
      state.blurDragStart = null;
      state.draftBlurRegion = null;
      state.rulerDragStart = null;
      state.draftRulerBox = null;
      drawCanvas();
    });

    els.floodCanvas.addEventListener('pointermove', (e) => {
      if (state.rulerMode === 'draw_box' && state.rulerDragStart) {
        const rect = els.floodCanvas.getBoundingClientRect();
        const pt = clientPointToPercent(rect, e.clientX, e.clientY);
        const x1 = Math.min(state.rulerDragStart.xPercent, pt.xPercent);
        const y1 = Math.min(state.rulerDragStart.yPercent, pt.yPercent);
        state.draftRulerBox = {
          xPercent: x1,
          yPercent: y1,
          widthPercent: Math.abs(pt.xPercent - state.rulerDragStart.xPercent),
          heightPercent: Math.abs(pt.yPercent - state.rulerDragStart.yPercent)
        };
        drawCanvas();
        return;
      }
      if (state.privacyBlurMode && state.blurDragStart) {
        const rect = els.floodCanvas.getBoundingClientRect();
        const pt = clientPointToPercent(rect, e.clientX, e.clientY);
        const x1 = Math.min(state.blurDragStart.xPercent, pt.xPercent);
        const y1 = Math.min(state.blurDragStart.yPercent, pt.yPercent);
        state.draftBlurRegion = {
          id: 'draft-blur',
          xPercent: x1,
          yPercent: y1,
          widthPercent: Math.abs(pt.xPercent - state.blurDragStart.xPercent),
          heightPercent: Math.abs(pt.yPercent - state.blurDragStart.yPercent)
        };
        drawCanvas();
        return;
      }
      if (state.privacyBlurMode || state.rulerMode || !state.analysis) return;
      const rect = els.floodCanvas.getBoundingClientRect();
      const pt = clientPointToPercent(rect, e.clientX, e.clientY);
      const boxes = state.analysis.overlayMarkers.boundingBoxes;
      const hit = hitTestBoundingBox(pt.xPercent, pt.yPercent, boxes, state.layers);
      const nextId = hit ? hit.id : null;

      if (nextId !== state.hoveredBoxId) {
        state.hoveredBoxId = nextId;
        syncReferenceCardHighlight();
        drawCanvas();
      }
      if (hit) {
        showTooltipForBox(hit, pt.px, pt.py);
      } else if (!state.selectedBoxId) {
        els.canvasTooltip.hidden = true;
      }
    });

    els.floodCanvas.addEventListener('click', (e) => {
      if (state.suppressNextCanvasClick) {
        state.suppressNextCanvasClick = false;
        return;
      }
      if (state.rulerMode === 'pick_waterline' && state.rulerBox) {
        const rect = els.floodCanvas.getBoundingClientRect();
        const pt = clientPointToPercent(rect, e.clientX, e.clientY);
        state.rulerWaterLineYPercent = Number(pt.yPercent.toFixed(2));
        state.rulerMode = false;
        updatePrivacyUi();
        drawCanvas();
        runAnalysis(buildCurrentPayload());
        return;
      }
      if (state.privacyBlurMode || state.rulerMode || !state.analysis) return;
      const rect = els.floodCanvas.getBoundingClientRect();
      const pt = clientPointToPercent(rect, e.clientX, e.clientY);
      const boxes = state.analysis.overlayMarkers.boundingBoxes;
      const hit = hitTestBoundingBox(pt.xPercent, pt.yPercent, boxes, state.layers);

      if (hit) {
        state.selectedBoxId = state.selectedBoxId === hit.id ? null : hit.id;
        if (state.selectedBoxId) {
          showTooltipForBox(hit, pt.px, pt.py);
          const card = Array.from(
            els.referenceObjectsList.querySelectorAll('.reference-item[data-box-id]')
          ).find((el) => el.dataset.boxId === hit.id);
          if (card && typeof card.scrollIntoView === 'function') {
            card.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
          }
        } else {
          els.canvasTooltip.hidden = true;
        }
      } else {
        state.selectedBoxId = null;
        els.canvasTooltip.hidden = true;
      }
      syncReferenceCardHighlight();
      drawCanvas();
    });

    els.floodCanvas.addEventListener('pointerleave', () => {
      if (state.hoveredBoxId !== null) {
        state.hoveredBoxId = null;
        syncReferenceCardHighlight();
        drawCanvas();
      }
      if (!state.selectedBoxId) {
        els.canvasTooltip.hidden = true;
      }
    });

    if (typeof ResizeObserver === 'function') {
      let resizeRaf = null;
      const observer = new ResizeObserver(() => {
        if (!state.loadedImage) return;
        if (resizeRaf) cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(() => {
          fitAndResizeCanvas();
          drawCanvas();
        });
      });
      observer.observe(els.canvasStage);
    }

    // Subtle water shimmer loop when active & visible
    if (!reducedMotion && typeof requestAnimationFrame === 'function') {
      let lastFrame = 0;
      const tick = (ts) => {
        state.waveRafId = requestAnimationFrame(tick);
        if (document.hidden || !state.loadedImage || !state.analysis || !state.layers.water) return;
        if (state.analysis.overlayMarkers.waterLineYPercent === null) return;
        if (ts - lastFrame < 48) return;
        lastFrame = ts;
        state.wavePhase = (state.wavePhase + 0.14) % (Math.PI * 2);
        drawCanvas();
      };
      state.waveRafId = requestAnimationFrame(tick);
    }

    // Startup hydration (no header engine/health polling)
    populateAnchors(FALLBACK_ANCHORS);
    updatePrivacyUi();
    refreshGeoJsonStatus(false);

    Promise.allSettled([fetchModels(), fetchSamples(), fetchCorridors()]).then(([modelsRes, samplesRes, corridorsRes]) => {
      if (corridorsRes.status === 'fulfilled' && corridorsRes.value.ok && els.corridorSelect && corridorsRes.value.data.length > 0) {
        state.corridors = corridorsRes.value.data;
        els.corridorSelect.textContent = '';
        for (const c of corridorsRes.value.data) {
          const opt = document.createElement('option');
          opt.value = c.id;
          opt.textContent = `${c.name} (${c.location})`;
          els.corridorSelect.appendChild(opt);
        }
        els.corridorSelect.value = state.corridorId;
        populateBbmpTicket(state.analysis);
      }

      if (modelsRes.status === 'fulfilled' && modelsRes.value.ok) {
        populateAnchors(modelsRes.value.data.referenceAnchors);
      }

      if (samplesRes.status === 'fulfilled' && samplesRes.value.ok) {
        renderPresetGrid(samplesRes.value.data);
        els.presetsStatusHint.textContent = `Click any of the ${samplesRes.value.data.length} Bengaluru photos below to check water depth`;
      } else {
        els.presetGrid.textContent = '';
        const errDiv = document.createElement('div');
        errDiv.className = 'preset-skeleton';
        errDiv.textContent = 'Could not load Bengaluru sample locations.';
        els.presetGrid.appendChild(errDiv);
      }
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initApp);
    } else {
      initApp();
    }
  }

  const exportsObj = {
    MAX_JSON_PAYLOAD_BYTES,
    SAFE_IMAGE_PAYLOAD_BYTES,
    ANALYZE_TIMEOUT_MS,
    HEALTH_POLL_MS,
    FALLBACK_ANCHORS,
    SEVERITY_TIERS,
    BOX_TYPE_COLORS,
    AUTO_BLUR_ZONES,
    clamp,
    toFiniteNumber,
    toNonEmptyString,
    estimatePayloadBytes,
    getSeverityFromDepth,
    synthesizeVehicleClearance,
    getVehicleDisplayMeta,
    normalizeHealthResponse,
    normalizeModelsResponse,
    normalizeSamplesResponse,
    normalizeAnalysisResponse,
    validateImageFile,
    requestJson,
    fetchHealth,
    fetchModels,
    fetchSamples,
    fetchCorridors,
    fetchBbmpStatus,
    buildBbmpTicketDraft,
    buildGeoJsonUrl,
    fetchGeoJsonFeed,
    extractBoxCropDataUrl,
    analyzeCrops,
    resetLocalDb,
    normalizeBlurRegion,
    applyBlurMosaicToContext,
    extractVisualFeaturesFromImage,
    exportRedactedImageDataUrl,
    analyzeImage,
    fitCanvasDimensions,
    clientPointToPercent,
    hitTestBoundingBox,
    drawRoundedRectPath,
    renderCanvasOverlay
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else if (root) {
    root.HydroWatchApp = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
