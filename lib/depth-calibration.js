/**
 * depth-calibration.js
 * HydroWatch Reference-Object Depth Calibration, Passability & Hazard Engine (R2)
 */

// Grounded physical dimensions (in centimeters) for urban flood reference anchors
const REFERENCE_ANCHORS = {
  pedestrian_ankle: {
    name: 'Pedestrian Ankle Level',
    typicalHeightCm: 9,
    minCm: 7,
    maxCm: 10,
    category: 'pedestrian',
    description: 'Water reaching human ankle (malleolus)'
  },
  car_wheel_rim: {
    name: 'Sedan Wheel Rim Lower Edge',
    typicalHeightCm: 14,
    minCm: 12,
    maxCm: 15,
    category: 'sedan',
    description: 'Lower alloy/steel rim lip of passenger sedan'
  },
  curb_sidewalk: {
    name: 'Standard Sidewalk Curb',
    typicalHeightCm: 15,
    minCm: 10,
    maxCm: 20,
    category: 'infrastructure',
    description: 'Road curb / pedestrian walkway edge'
  },
  pedestrian_shin: {
    name: 'Pedestrian Mid-Shin Level',
    typicalHeightCm: 22,
    minCm: 20,
    maxCm: 25,
    category: 'pedestrian',
    description: 'Water reaching mid-shin / lower calf'
  },
  car_wheel_half: {
    name: 'Car Wheel Hub / Axle Center',
    typicalHeightCm: 31,
    minCm: 28,
    maxCm: 33,
    category: 'sedan',
    description: 'Submerged up to sedan wheel center hub (~half tire diameter)'
  },
  car_door_sill: {
    name: 'Passenger Car Door Sill',
    typicalHeightCm: 38,
    minCm: 35,
    maxCm: 42,
    category: 'sedan',
    description: 'Bottom of passenger sedan door threshold / rocker panel'
  },
  suv_axle_hub: {
    name: 'SUV Wheel Hub / Axle Center',
    typicalHeightCm: 38,
    minCm: 35,
    maxCm: 40,
    category: 'suv',
    description: 'Submerged up to SUV wheel center hub'
  },
  pedestrian_knee: {
    name: 'Pedestrian Knee Level',
    typicalHeightCm: 45,
    minCm: 40,
    maxCm: 50,
    category: 'pedestrian',
    description: 'Water reaching human knee (patella)'
  },
  car_bumper: {
    name: 'Sedan Front / Rear Bumper',
    typicalHeightCm: 50,
    minCm: 45,
    maxCm: 55,
    category: 'sedan',
    description: 'Water at sedan bumper / lower air-intake grille'
  },
  suv_door_sill: {
    name: 'SUV Door Sill / Rocker Panel',
    typicalHeightCm: 56,
    minCm: 50,
    maxCm: 65,
    category: 'suv',
    description: 'Bottom of SUV door threshold'
  },
  pedestrian_thigh: {
    name: 'Pedestrian Mid-Thigh Level',
    typicalHeightCm: 60,
    minCm: 55,
    maxCm: 65,
    category: 'pedestrian',
    description: 'Water reaching human mid-thigh; severe hydrodynamic drag'
  },
  car_tire_full: {
    name: 'Standard Car Tire Top',
    typicalHeightCm: 63,
    minCm: 60,
    maxCm: 65,
    category: 'sedan',
    description: 'Entire sedan tire fully submerged to wheel arch'
  },
  suv_bumper: {
    name: 'SUV Bumper / Grille',
    typicalHeightCm: 68,
    minCm: 60,
    maxCm: 75,
    category: 'suv',
    description: 'Water at SUV bumper / lower grille'
  },
  car_hood_grille: {
    name: 'Car Hood / Headlight Grille',
    typicalHeightCm: 75,
    minCm: 70,
    maxCm: 80,
    category: 'sedan',
    description: 'Water at sedan hood / engine bay level'
  },
  suv_tire_top: {
    name: 'SUV Full Tire / Wheel Arch',
    typicalHeightCm: 75,
    minCm: 70,
    maxCm: 80,
    category: 'suv',
    description: 'Entire SUV tire fully submerged to wheel arch'
  },
  pedestrian_waist: {
    name: 'Pedestrian Waist Level',
    typicalHeightCm: 95,
    minCm: 90,
    maxCm: 100,
    category: 'pedestrian',
    description: 'Waist-deep dangerous torrent; life-safety threshold'
  },
  suv_hood: {
    name: 'SUV Hood / Bonnet Level',
    typicalHeightCm: 100,
    minCm: 90,
    maxCm: 115,
    category: 'suv',
    description: 'Water reaching high SUV hood / bonnet level'
  },
  bbmp_curb_painted: {
    name: 'BBMP Painted Yellow-Black Curb',
    typicalHeightCm: 17,
    minCm: 15,
    maxCm: 20,
    category: 'infrastructure',
    description: 'Standard Bengaluru BBMP yellow-black painted arterial curb block'
  },
  auto_rickshaw_hub: {
    name: 'Auto-Rickshaw Wheel Hub (8-in)',
    typicalHeightCm: 20,
    minCm: 18,
    maxCm: 22,
    category: 'auto-rickshaw',
    description: 'Bajaj RE / Piaggio Ape 8-inch wheel hub center'
  },
  scooter_exhaust: {
    name: 'Scooter / Two-Wheeler Exhaust & CVT',
    typicalHeightCm: 22,
    minCm: 18,
    maxCm: 26,
    category: 'two-wheeler',
    description: 'Activa / Jupiter exhaust silencer & CVT air-intake level'
  },
  scooter_footboard: {
    name: 'Scooter Floorboard / Step-Through',
    typicalHeightCm: 28,
    minCm: 25,
    maxCm: 32,
    category: 'two-wheeler',
    description: 'Rider floorboard deck on Indian scooters'
  },
  auto_rickshaw_floor: {
    name: 'Auto-Rickshaw Passenger Floorboard',
    typicalHeightCm: 32,
    minCm: 28,
    maxCm: 36,
    category: 'auto-rickshaw',
    description: 'Passenger cabin step/floorboard of Bengaluru auto-rickshaw'
  },
  bmtc_bus_step: {
    name: 'BMTC Bus Entry Step / Low-Floor Sill',
    typicalHeightCm: 34,
    minCm: 28,
    maxCm: 40,
    category: 'bus',
    description: 'BMTC city bus boarding step & low-floor electronics cutoff'
  },
  scooter_tire_top: {
    name: 'Scooter / Motorcycle Front Tire Top',
    typicalHeightCm: 42,
    minCm: 38,
    maxCm: 48,
    category: 'two-wheeler',
    description: 'Top of front tire / mudguard arch on two-wheelers'
  },
  bmtc_bus_hub: {
    name: 'BMTC Bus / Truck Wheel Axle Hub',
    typicalHeightCm: 48,
    minCm: 45,
    maxCm: 52,
    category: 'bus',
    description: 'Wheel center hub of heavy BMTC bus or commercial truck'
  },
  bbmp_jersey_barrier: {
    name: 'Concrete Jersey / Flyover Barrier',
    typicalHeightCm: 80,
    minCm: 75,
    maxCm: 85,
    category: 'infrastructure',
    description: 'Bengaluru flyover/underpass concrete median barrier'
  }
};

const ANCHOR_ALIASES = {
  curb: 'curb_sidewalk',
  sidewalk_curb: 'curb_sidewalk',
  bbmp_curb: 'bbmp_curb_painted',
  auto_wheel: 'auto_rickshaw_hub',
  auto_hub: 'auto_rickshaw_hub',
  auto_floor: 'auto_rickshaw_floor',
  rickshaw_floor: 'auto_rickshaw_floor',
  two_wheeler_exhaust: 'scooter_exhaust',
  scooter_silencer: 'scooter_exhaust',
  scooter_wheel: 'scooter_tire_top',
  bmtc_step: 'bmtc_bus_step',
  bmtc_hub: 'bmtc_bus_hub',
  jersey_barrier: 'bbmp_jersey_barrier',
  sedan_rim_bottom: 'car_wheel_rim',
  wheel_rim: 'car_wheel_rim',
  sedan_axle_hub: 'car_wheel_half',
  car_wheel: 'car_wheel_half',
  sedan_door_sill: 'car_door_sill',
  sedan_bumper: 'car_bumper',
  sedan_tire_top: 'car_tire_full',
  tire: 'car_tire_full',
  car_tire: 'car_tire_full',
  car_hood: 'car_hood_grille',
  sedan_hood: 'car_hood_grille',
  pedestrian_mid_shin: 'pedestrian_shin',
  pedestrian_mid_thigh: 'pedestrian_thigh'
};

const DEFAULT_ANCHOR_KEY = 'car_wheel_half';

/**
 * Resolve an anchor key or alias into a canonical REFERENCE_ANCHORS key.
 */
function resolveAnchorKey(anchorKey) {
  if (typeof anchorKey !== 'string') {
    return DEFAULT_ANCHOR_KEY;
  }
  const normalized = anchorKey.trim().toLowerCase();
  if (normalized && Object.prototype.hasOwnProperty.call(REFERENCE_ANCHORS, normalized)) {
    return normalized;
  }
  if (normalized && Object.prototype.hasOwnProperty.call(ANCHOR_ALIASES, normalized)) {
    return ANCHOR_ALIASES[normalized];
  }
  return DEFAULT_ANCHOR_KEY;
}

function sanitizeDepthCm(depthCm) {
  if (isBlankInput(depthCm)) return 0;
  const n = Number(depthCm);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * Determine 4-tier flood severity based on depth in cm:
 * < 10: Minimal (tier 1)
 * 10 <= d < 30: Moderate (tier 2)
 * 30 <= d < 60: Severe (tier 3)
 * >= 60: Critical (tier 4)
 */
function calculateSeverity(depthCm) {
  const d = sanitizeDepthCm(depthCm);
  if (d < 10) {
    return {
      level: 'Minimal',
      tier: 1,
      color: '#10b981',
      bgBadge: 'rgba(16, 185, 129, 0.15)',
      description: 'Shallow ankle-deep puddles under 10 cm. Safe to drive with normal care.',
      statusText: 'Low Risk — Safe to Drive'
    };
  }
  if (d < 30) {
    return {
      level: 'Moderate',
      tier: 2,
      color: '#f59e0b',
      bgBadge: 'rgba(245, 158, 11, 0.15)',
      description: 'Shin-deep water covering street curbs (10–30 cm). Risky for scooters and low cars.',
      statusText: 'Moderate Water — Risky for Two-Wheelers'
    };
  }
  if (d < 60) {
    return {
      level: 'Severe',
      tier: 3,
      color: '#ef4444',
      bgBadge: 'rgba(239, 68, 68, 0.15)',
      description: 'Knee-deep flooding (30–60 cm). Regular cars can stall or get stuck; avoid underpasses.',
      statusText: 'Deep Water — Unsafe for Cars'
    };
  }
  return {
    level: 'Critical',
    tier: 4,
    color: '#dc2626',
    bgBadge: 'rgba(220, 38, 38, 0.22)',
    description: 'Waist-deep or deeper water (60+ cm). Dangerous for all vehicles and people — turn around.',
    statusText: 'Dangerous Flooding — Stay Out'
  };
}

/**
 * Compute grounded clearance & passability matrix across 4 vehicle categories.
 */
function evaluateVehicleClearance(depthCm) {
  const d = sanitizeDepthCm(depthCm);

  const twoWheelerStatus = d <= 15 ? 'PASSABLE' : d <= 20 ? 'CAUTION' : 'IMPASSABLE';
  const sedanStatus = d <= 20 ? 'PASSABLE' : d <= 30 ? 'CAUTION' : 'IMPASSABLE';
  const suvStatus = d <= 40 ? 'PASSABLE' : d <= 60 ? 'CAUTION' : 'IMPASSABLE';
  const busStatus = d <= 50 ? 'PASSABLE' : d <= 80 ? 'CAUTION' : 'IMPASSABLE';

  const statusToColor = (status) =>
    status === 'PASSABLE' ? '#10b981' : status === 'CAUTION' ? '#f59e0b' : '#ef4444';

  let busAdvisory;
  if (d <= 25) {
    busAdvisory = 'Safe for all buses and trucks.';
  } else if (d <= 50) {
    busAdvisory =
      'High-floor buses and trucks can pass, but low-floor AC buses should avoid this stretch.';
  } else if (d <= 80) {
    busAdvisory =
      'Only tall buses and trucks should creep through slowly; low-floor city buses cannot pass.';
  } else {
    busAdvisory =
      'Too deep even for buses and heavy trucks. Do not drive through.';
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
      advisory:
        twoWheelerStatus === 'PASSABLE'
          ? 'Safe to ride slowly. Watch for slippery patches and hidden potholes.'
          : twoWheelerStatus === 'CAUTION'
          ? 'Risky above 15 cm — water can enter the exhaust pipe and stall your bike.'
          : 'Too deep (over 20 cm). Water can flood the engine or knock riders off balance.'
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
      advisory:
        sedanStatus === 'PASSABLE'
          ? 'Safe to drive at a slow, steady pace so water does not splash up.'
          : sedanStatus === 'CAUTION'
          ? 'Water is close to the door bottom. Drive very slowly or take another route.'
          : 'Too deep (over 30 cm). Water can stall the engine, damage electronics, or lift the car.'
    },
    {
      id: 'SUVs',
      category: 'SUVs',
      vehicle: 'SUVs & Crossovers',
      intakeLimitCm: 40,
      cautionLimitCm: 60,
      status: suvStatus,
      passable: suvStatus === 'PASSABLE',
      statusColor: statusToColor(suvStatus),
      advisory:
        suvStatus === 'PASSABLE'
          ? 'Safe to pass with normal ground clearance.'
          : suvStatus === 'CAUTION'
          ? 'Drive slowly in low gear and stay away from deeper dips or underpasses.'
          : 'Too deep (over 60 cm). Even tall SUVs can lose traction or stall here.'
    },
    {
      id: 'buses/trucks',
      category: 'buses/trucks',
      vehicle: 'Buses & Heavy Trucks',
      intakeLimitCm: 50,
      cautionLimitCm: 80,
      status: busStatus,
      passable: busStatus === 'PASSABLE',
      statusColor: statusToColor(busStatus),
      advisory: busAdvisory
    }
  ];
}

/**
 * Combine visual hazard detections with deterministic Bengaluru urban flood hazard rules.
 */
function deriveSecondaryHazards(depthCm, detectedHazards = [], context = {}) {
  const ctx = context && typeof context === 'object' ? context : {};
  const d = sanitizeDepthCm(depthCm);
  const combined = [];
  const seen = new Set();

  const pushUnique = (text) => {
    if (typeof text !== 'string') return;
    const cleaned = text.trim();
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(cleaned);
    }
  };

  if (Array.isArray(detectedHazards)) {
    for (const h of detectedHazards) {
      pushUnique(h);
    }
  }

  if (d >= 5) {
    pushUnique('Hidden potholes and slippery road surface');
  }
  if (d >= 15) {
    pushUnique('Possible open manholes or overflowing street drains');
  }
  if (d >= 20) {
    pushUnique('Traffic slowdown from stalled vehicles');
  }
  if (d >= 30) {
    pushUnique('Stay clear of street light poles, transformers, and hanging wires');
  }

  const locationContext = `${ctx.sampleId || ''} ${ctx.location || ''} ${ctx.ward || ''}`;
  if (d >= 15 && (/bellandur|koramangala/i.test(locationContext) || ctx.sewageRisk === true)) {
    pushUnique('Dirty drain water — avoid skin contact');
  }

  if (combined.length === 0) {
    pushUnique('Light roadside pooling — watch for splashes');
  }

  return combined;
}

/**
 * Generate audience-targeted everyday safety tips.
 */
function generateAdvisories(depthCm, severity, secondaryHazards = [], vehicleClearance = []) {
  const d = sanitizeDepthCm(depthCm);
  const sev =
    severity && typeof severity === 'object' && typeof severity.level === 'string' && severity.level.trim()
      ? severity
      : calculateSeverity(d);
  const blockedNames = (Array.isArray(vehicleClearance) ? vehicleClearance : [])
    .filter((v) => v.status === 'IMPASSABLE')
    .map((v) => v.vehicle.toLowerCase());
  const cautionNames = (Array.isArray(vehicleClearance) ? vehicleClearance : [])
    .filter((v) => v.status === 'CAUTION')
    .map((v) => v.vehicle.toLowerCase());

  const commuterPriority = d >= 60 ? 'CRITICAL' : d >= 30 ? 'HIGH' : d >= 10 ? 'MEDIUM' : 'LOW';
  const commuterText =
    blockedNames.length > 0
      ? `Avoid this road (water is about ${d} cm deep). Not safe for ${blockedNames.join(', ')}${cautionNames.length ? `; risky for ${cautionNames.join(', ')}` : ''}. Take a flyover, side road, or Metro instead.`
      : cautionNames.length > 0
      ? `Drive slowly (about ${d} cm deep). Extra care needed for ${cautionNames.join(', ')} due to hidden potholes and waves from passing vehicles.`
      : `Road looks passable (about ${d} cm deep). Leave extra room to brake on wet pavement.`;

  const pedestrianPriority = d >= 45 ? 'CRITICAL' : d >= 15 ? 'HIGH' : 'LOW';
  const pedestrianText =
    d >= 30
      ? `Do not walk through this water (about ${d} cm deep). Open drains and live electrical poles cannot be seen underwater.`
      : d >= 15
      ? `Try not to wade through the water (about ${d} cm deep). Hidden curbs, open drains, and dirty runoff make walking unsafe.`
      : `Stick to raised footpaths and step around curb puddles.`;

  const bmtcPriority = d >= 30 ? 'HIGH' : d >= 25 ? 'MEDIUM' : 'LOW';
  const bmtcText =
    d >= 60
      ? `Road and underpasses should be closed to traffic (about ${d} cm deep) and city buses rerouted.`
      : d >= 30
      ? `Keep underpasses closed and reroute low-floor AC buses away from this stretch.`
      : d > 25
      ? `Watch water levels closely — low-floor AC buses may need to divert if water rises further.`
      : `City buses can run normally; drivers should slow down near roadside drains.`;

  const advisories = [
    { audience: 'For Drivers & Riders', priority: commuterPriority, text: commuterText },
    { audience: 'For People Walking', priority: pedestrianPriority, text: pedestrianText },
    { audience: 'Buses & Traffic', priority: bmtcPriority, text: bmtcText }
  ];

  const hasElecOrDrain = (Array.isArray(secondaryHazards) ? secondaryHazards : []).some((h) =>
    /bescom|electrical|manhole|drain|rajakaluve|biohazard|sewage|wires|poles/i.test(String(h))
  );

  if (d >= 20 || hasElecOrDrain) {
    advisories.push({
      audience: 'City Emergency Crew',
      priority: d >= 60 ? 'CRITICAL' : 'HIGH',
      text:
        d >= 30
          ? `Send water pumps, mark open drains with barricades, and cut power to nearby street electrical boxes.`
          : `Clear blocked roadside drain grates and place warning cones around open manholes.`
    });
  }

  return advisories;
}

const BOX_COLORS = {
  reference: '#38bdf8',
  hazard: '#f59e0b',
  vehicle: '#a855f7'
};

function isBlankInput(val) {
  return (
    val === null ||
    val === undefined ||
    typeof val === 'boolean' ||
    typeof val === 'object' ||
    (typeof val === 'string' && val.trim() === '')
  );
}

function clampPercent(val, fallback) {
  if (isBlankInput(val)) return fallback;
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(Math.min(100, Math.max(0, n)).toFixed(1));
}

/**
 * Build normalized canvas overlay markers for interactive rendering.
 */
function buildOverlayMarkers(depthCm, depthInches, detectedAnchor, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const d = sanitizeDepthCm(depthCm);
  const rawY = isBlankInput(opts.waterLineYPercent) ? Number.NaN : Number(opts.waterLineYPercent);
  const waterLineYPercent = Number.isFinite(rawY)
    ? Math.round(Math.min(95, Math.max(10, rawY)))
    : Math.round(Math.max(25, Math.min(88, 86 - d * 0.55)));

  const depthFeet = (d / 30.48).toFixed(1);
  const waterLineLabel = `Water level: ~${d} cm (${depthFeet} ft)`;

  const rawBoxes = Array.isArray(opts.boundingBoxes) ? opts.boundingBoxes : [];
  const boundingBoxes = rawBoxes
    .filter((b) => b && typeof b === 'object')
    .map((b, idx) => {
      const type = ['reference', 'hazard', 'vehicle'].includes(b.type) ? b.type : 'reference';
      let xPercent = clampPercent(b.xPercent, 25);
      if (xPercent > 96) xPercent = 96;
      let widthPercent = Math.max(4, clampPercent(b.widthPercent, 22));
      if (xPercent + widthPercent > 100) {
        widthPercent = Number(Math.max(4, 100 - xPercent).toFixed(1));
      }

      let yPercent = clampPercent(b.yPercent, Math.max(10, waterLineYPercent - 14));
      if (yPercent > 96) yPercent = 96;
      let heightPercent = Math.max(4, clampPercent(b.heightPercent, 20));
      if (yPercent + heightPercent > 100) {
        heightPercent = Number(Math.max(4, 100 - yPercent).toFixed(1));
      }

      const defaultId = `${type.slice(0, 3)}-${idx + 1}`;
      const boxId = typeof b.id === 'string' && b.id.trim() ? b.id.trim() : defaultId;
      const defaultLabel =
        detectedAnchor && typeof detectedAnchor.name === 'string' && detectedAnchor.name.trim()
          ? detectedAnchor.name.trim()
          : 'Reference Marker';
      const boxLabel = typeof b.label === 'string' && b.label.trim() ? b.label.trim() : defaultLabel;

      return {
        id: boxId,
        type,
        label: boxLabel,
        xPercent,
        yPercent,
        widthPercent,
        heightPercent,
        color: typeof b.color === 'string' && b.color.trim() ? b.color.trim() : BOX_COLORS[type]
      };
    });

  if (boundingBoxes.length === 0) {
    const boxY = Math.max(8, Math.min(72, waterLineYPercent - 16));
    boundingBoxes.push({
      id: 'ref-1',
      type: 'reference',
      label: `${detectedAnchor ? detectedAnchor.name : 'Reference Anchor'} (~${d} cm)`,
      xPercent: 28,
      yPercent: boxY,
      widthPercent: 26,
      heightPercent: 22,
      color: BOX_COLORS.reference
    });
  }

  return {
    waterLineYPercent,
    waterLineLabel,
    boundingBoxes
  };
}

/**
 * Compute depth uncertainty interval (minCm..maxCm) and calibration confidence score (0-100).
 */
function computeDepthConfidence(depthCm, anchor, ratio, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const d = sanitizeDepthCm(depthCm);
  const method =
    typeof opts.confidenceMethod === 'string' && opts.confidenceMethod.trim()
      ? opts.confidenceMethod.trim()
      : 'ai-single-pass';

  const anchorMinRatio = anchor && anchor.typicalHeightCm ? anchor.minCm / anchor.typicalHeightCm : 0.88;
  const anchorMaxRatio = anchor && anchor.typicalHeightCm ? anchor.maxCm / anchor.typicalHeightCm : 1.12;
  const baseHalfSpread = Math.max(
    2,
    Math.round(((anchorMaxRatio - anchorMinRatio) * d) / 2)
  );

  let baseScore = 76;
  let spreadMultiplier = 1.0;
  const reasons = [];

  if (method === 'ruler-geometry') {
    baseScore = 94;
    spreadMultiplier = 0.45;
    reasons.push('Direct 2-click pixel-ratio ruler geometry');
  } else if (method === 'two-pass-crop') {
    baseScore = 88;
    spreadMultiplier = 0.65;
    reasons.push('Verified with Pass 2 crop-and-zoom landmark check');
  } else if (method === 'sample-preset') {
    baseScore = 84;
    spreadMultiplier = 0.8;
    reasons.push('Grounded Bengaluru corridor preset calibration');
  } else if (method === 'pixel-heuristic') {
    baseScore = 62;
    spreadMultiplier = 1.25;
    reasons.push('Offline pixel waterline & turbid-surface heuristic');
  } else if (method === 'heuristic-hash') {
    baseScore = 44;
    spreadMultiplier = 1.85;
    reasons.push('Offline byte-heuristic without visual AI or ruler geometry');
  } else {
    baseScore = 76;
    spreadMultiplier = 1.0;
    reasons.push('Single-pass vision anchor estimation');
  }

  if (Number.isFinite(Number(opts.agreementCount)) && Number(opts.agreementCount) >= 2) {
    baseScore += Math.min(8, Number(opts.agreementCount) * 3);
    reasons.push(`Multi-anchor consensus (${opts.agreementCount} cues)`);
  }

  if (Number.isFinite(Number(opts.confidenceAdjustment))) {
    baseScore += Number(opts.confidenceAdjustment);
  }

  if (Array.isArray(opts.confidenceNotes)) {
    for (const note of opts.confidenceNotes) {
      if (typeof note === 'string' && note.trim()) reasons.push(note.trim());
    }
  }

  const score = Math.max(15, Math.min(99, Math.round(baseScore)));
  const halfSpread = Math.max(1, Math.round(baseHalfSpread * spreadMultiplier));
  const minCm = Math.max(1, Math.round(d - halfSpread));
  const maxCm = Math.max(minCm + 1, Math.round(d + halfSpread));
  const label = score >= 80 ? 'High' : score >= 60 ? 'Medium' : 'Low';

  return {
    score,
    label,
    method,
    minCm,
    maxCm,
    reasons
  };
}

/**
 * Deterministic, monotonic calibration from reference anchor and submersion ratio.
 */
function calibrateDepth(anchorKey, submersionRatio = 1.0, secondaryHazards = [], options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const resolvedKey = resolveAnchorKey(anchorKey);
  const anchor = REFERENCE_ANCHORS[resolvedKey];

  const parsedRatio = isBlankInput(submersionRatio) ? Number.NaN : Number(submersionRatio);
  const clampedRatio = Number.isFinite(parsedRatio)
    ? Math.min(1.5, Math.max(0.1, parsedRatio))
    : 1.0;

  const depthCm = Math.max(1, Math.round(anchor.typicalHeightCm * clampedRatio));
  const depthInches = Number((depthCm / 2.54).toFixed(1));

  const severity = calculateSeverity(depthCm);
  const vehicleClearance = evaluateVehicleClearance(depthCm);
  const mergedHazards = deriveSecondaryHazards(depthCm, secondaryHazards, opts);
  const advisories = generateAdvisories(depthCm, severity, mergedHazards, vehicleClearance);

  const detectedAnchor = {
    key: resolvedKey,
    name: anchor.name,
    typicalBaselineCm: anchor.typicalHeightCm,
    submersionRatio: Number(clampedRatio.toFixed(3))
  };

  const confidence = computeDepthConfidence(depthCm, anchor, clampedRatio, opts);
  const depthRange = { minCm: confidence.minCm, maxCm: confidence.maxCm };
  const overlayMarkers = buildOverlayMarkers(depthCm, depthInches, detectedAnchor, opts);

  return {
    depthCm,
    depthInches,
    depthRange,
    confidence,
    detectedAnchor,
    severity,
    vehicleClearance,
    secondaryHazards: mergedHazards,
    advisories,
    overlayMarkers,
    timestamp: new Date().toISOString()
  };
}

module.exports = {
  REFERENCE_ANCHORS,
  ANCHOR_ALIASES,
  resolveAnchorKey,
  calculateSeverity,
  evaluateVehicleClearance,
  deriveSecondaryHazards,
  generateAdvisories,
  buildOverlayMarkers,
  computeDepthConfidence,
  calibrateDepth
};
