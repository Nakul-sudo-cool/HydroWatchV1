'use strict';

/**
 * ollama-vision.js (Multi-Sub-Agent Parallel Gemini Vision Pipeline)
 * Powered exclusively by server-side Gemini 4 Flash (gemini-4-hydrogen) with ThinkingLevel.LOW.
 * Splits flood scanning into 3 focused concurrent sub-agents so depth calibration,
 * plain-English safety/hazard summaries, and spatial bounding boxes run in parallel
 * for dramatically faster results, with optional progressive partial updates.
 */

const {
  REFERENCE_ANCHORS,
  resolveAnchorKey,
  calibrateDepth
} = require('./depth-calibration');
const {
  DEFAULT_GEMINI_MODEL,
  FAST_THINKING_LEVEL,
  analyzeImageWithGemini
} = require('./gemini-vision');

const DEFAULT_MODEL = DEFAULT_GEMINI_MODEL;

function parsePositiveFinite(val) {
  if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'object') {
    return null;
  }
  if (typeof val === 'string' && val.trim() === '') {
    return null;
  }
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const VEHICLE_SUBMERSION_DEPTH_CM = {
  dry: 4,
  tire_bottom: 14,
  axle_hub: 31,
  door_sill: 38,
  bumper_grille: 50,
  hood_or_above: 75
};

// --- Sub-Agent 1 Schema: Fast Depth & Reference Calibration ---
const DEPTH_AGENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'visibleSubmergedParts',
    'anchor',
    'submersionRatio',
    'depthCm',
    'secondaryAnchors',
    'detectedVehicles',
    'waterLineYPercent',
    'cameraAngle'
  ],
  properties: {
    visibleSubmergedParts: {
      type: 'array',
      items: { type: 'string' }
    },
    anchor: {
      type: 'string',
      enum: Object.keys(REFERENCE_ANCHORS)
    },
    submersionRatio: { type: 'number' },
    depthCm: { type: 'number' },
    secondaryAnchors: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['anchor', 'submersionRatio', 'confidence'],
        properties: {
          anchor: { type: 'string', enum: Object.keys(REFERENCE_ANCHORS) },
          submersionRatio: { type: 'number' },
          confidence: { type: 'number' }
        }
      }
    },
    detectedVehicles: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['vehicleType', 'submersionStage', 'estimatedSubmersionPercent', 'isStalled'],
        properties: {
          vehicleType: {
            type: 'string',
            enum: ['two-wheeler', 'auto-rickshaw', 'sedan', 'suv', 'bus_truck']
          },
          submersionStage: {
            type: 'string',
            enum: ['dry', 'tire_bottom', 'axle_hub', 'door_sill', 'bumper_grille', 'hood_or_above']
          },
          estimatedSubmersionPercent: { type: 'number' },
          isStalled: { type: 'boolean' }
        }
      }
    },
    waterLineYPercent: { type: 'number' },
    cameraAngle: {
      type: 'string',
      enum: ['eye_level', 'elevated', 'low_angle']
    }
  }
};

// --- Sub-Agent 2 Schema: Fast Commuter Safety & Plain-English Summary ---
const SAFETY_AGENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['waterLineDescription', 'secondaryHazards', 'visualObservations'],
  properties: {
    waterLineDescription: { type: 'string' },
    secondaryHazards: {
      type: 'array',
      items: { type: 'string' }
    },
    visualObservations: { type: 'string' }
  }
};

// --- Sub-Agent 3 Schema: Fast Spatial Overlays & Bounding Boxes ---
const SPATIAL_AGENT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['waterLineYPercent', 'boundingBoxes'],
  properties: {
    waterLineYPercent: { type: 'number' },
    boundingBoxes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'type', 'xPercent', 'yPercent', 'widthPercent', 'heightPercent'],
        properties: {
          label: { type: 'string' },
          type: { type: 'string', enum: ['reference', 'hazard', 'vehicle'] },
          xPercent: { type: 'number' },
          yPercent: { type: 'number' },
          widthPercent: { type: 'number' },
          heightPercent: { type: 'number' }
        }
      }
    }
  }
};

// Legacy combined schema export for backward compatibility with unit tests
const VISION_RESPONSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'visibleSubmergedParts',
    'waterLineDescription',
    'detectedVehicles',
    'secondaryAnchors',
    'anchor',
    'submersionRatio',
    'depthCm',
    'waterLineYPercent',
    'visualObservations',
    'secondaryHazards',
    'boundingBoxes'
  ],
  properties: Object.assign(
    {},
    DEPTH_AGENT_SCHEMA.properties,
    SAFETY_AGENT_SCHEMA.properties,
    SPATIAL_AGENT_SCHEMA.properties
  )
};

function stripBase64Header(base64Image) {
  return String(base64Image || '')
    .replace(/^data:image\/[^;]+;base64,/i, '')
    .trim();
}

async function checkOllamaStatus() {
  const configured = Boolean(
    typeof process.env.GEMINI_API_KEY === 'string' && process.env.GEMINI_API_KEY.trim()
  );
  return {
    online: configured,
    engine: 'gemini',
    activeVisionModel: DEFAULT_GEMINI_MODEL,
    qwenVisionAvailable: false,
    models: configured ? [DEFAULT_GEMINI_MODEL] : []
  };
}

function buildDepthAgentPrompt() {
  const anchorGuide = Object.entries(REFERENCE_ANCHORS)
    .map(([key, info]) => `- ${key} (${info.typicalHeightCm}cm)`)
    .join('\n');

  return `You are a fast flood water-depth calibration sub-agent for Bengaluru streets.
Estimate water depth from visible reference objects only (curbs, wheels, scooters, buses, pedestrians, barriers).

Valid anchor keys (typical height):
${anchorGuide}

Calibration cues:
- Tire bottom / lower rim -> car_wheel_rim (14cm), stage "tire_bottom"
- Yellow-black road curb -> bbmp_curb_painted (17cm)
- Auto wheel hub -> auto_rickshaw_hub (20cm); cabin floor -> auto_rickshaw_floor (32cm)
- Scooter exhaust -> scooter_exhaust (22cm); footboard -> scooter_footboard (28cm); tire top -> scooter_tire_top (42cm)
- Car wheel center hub -> car_wheel_half (31cm), stage "axle_hub"
- Bus entry step -> bmtc_bus_step (34cm); bus axle -> bmtc_bus_hub (48cm)
- Car door bottom edge -> car_door_sill (38cm), stage "door_sill"
- Car front bumper -> car_bumper (50cm), stage "bumper_grille"
- Headlights/hood submerged -> car_hood_grille (75cm+), stage "hood_or_above"
- Concrete road median barrier -> bbmp_jersey_barrier (80cm)

Rules:
1. List 1-4 concrete visibleSubmergedParts.
2. Fill detectedVehicles (up to 4) and secondaryAnchors (up to 3).
3. Pick primary anchor for the HIGHEST reliable submerged landmark; set submersionRatio relative to that anchor (1.0 = full anchor height; never < 0.6 if submerged up to that landmark).
4. Set depthCm = round(anchorHeight * submersionRatio), waterLineYPercent (0-100), and cameraAngle. Be concise and accurate.`;
}

function buildSafetyAgentPrompt(language = 'en') {
  if (language === 'kn') {
    return `You are a fast everyday flood safety summary sub-agent for Bengaluru commuters.
Inspect the flood photo and produce concise, natural everyday Kannada (ಕನ್ನಡ script) safety guidance that Bengaluru drivers and pedestrians understand immediately (no code jargon, keep numeric cm/m digits standard):
1. waterLineDescription: 1 short Kannada phrase saying where the water reaches (e.g., "ಕಾರಿನ ಟೈರ್‌ಗಳ ಅರ್ಧದಷ್ಟು ಮತ್ತು ಸ್ಕೂಟರ್ ಫುಟ್‌ಬೋರ್ಡ್ ಮೇಲೆ ನೀರು").
2. secondaryHazards: 2-4 short everyday warnings in Kannada visible or likely in this scene (e.g., "ಕಲುಷಿತ ನೀರಿನಡಿ ಕಾಣದ ಗುಂಡಿಗಳು", "ರಸ್ತೆ ಬದಿಯ ತೆರೆದ ಚರಂಡಿ ಅಪಾಯ", "ನೀರಿನಲ್ಲಿ ಕೆಟ್ಟು ನಿಂತ ದ್ವಿಚಕ್ರ ವಾಹನಗಳು").
3. visualObservations: 1-2 short, clear sentences in Kannada describing the road condition and water height.`;
  }
  return `You are a fast everyday flood safety summary sub-agent for Bengaluru commuters.
Inspect the flood photo and produce concise, plain-English safety info (zero jargon, zero variable names, zero acronyms):
1. waterLineDescription: 1 short phrase saying where the water reaches (e.g., "Halfway up car tires and over the scooter footboard").
2. secondaryHazards: 2-4 short everyday warnings visible or likely in this scene (e.g., "Hidden potholes under murky water", "Possible open roadside drains", "Stalled two-wheelers blocking lane").
3. visualObservations: 1-2 short, clear sentences a regular driver or walker immediately understands describing the street condition and water height.`;
}

function buildSpatialAgentPrompt(language = 'en') {
  const labelInstruction =
    language === 'kn'
      ? 'short everyday Kannada (ಕನ್ನಡ) labels (2-4 words)'
      : 'short plain-English labels (2-4 words like "Car wheel in water", "Stalled scooter", "Deep water puddle")';
  return `You are a fast flood visual-overlay localization sub-agent.
Locate up to 6 key items in the photo as normalized 0-100 percentage boundingBoxes with type in ['reference', 'hazard', 'vehicle'] and ${labelInstruction}. Also estimate waterLineYPercent (0 = top, 100 = bottom).`;
}

async function analyzeImageWithOllama() {
  const err = new Error('Local Ollama mode is disabled. Only Gemini API mode is enabled.');
  err.statusCode = 400;
  throw err;
}

function buildReferenceObjects(calibrated, confidence) {
  const refBoxes = (calibrated.overlayMarkers && Array.isArray(calibrated.overlayMarkers.boundingBoxes))
    ? calibrated.overlayMarkers.boundingBoxes.filter((b) => b.type === 'reference')
    : [];

  if (refBoxes.length === 0) {
    return [
      {
        key: calibrated.detectedAnchor.key,
        name: calibrated.detectedAnchor.name,
        estimatedDepthCm: calibrated.depthCm,
        submersionRatio: calibrated.detectedAnchor.submersionRatio,
        confidence,
        bbox: {
          xPercent: 28,
          yPercent: 48,
          widthPercent: 26,
          heightPercent: 22
        }
      }
    ];
  }

  return refBoxes.map((b) => ({
    key: calibrated.detectedAnchor.key,
    name: b.label || calibrated.detectedAnchor.name,
    estimatedDepthCm: calibrated.depthCm,
    submersionRatio: calibrated.detectedAnchor.submersionRatio,
    confidence,
    bbox: {
      xPercent: b.xPercent,
      yPercent: b.yPercent,
      widthPercent: b.widthPercent,
      heightPercent: b.heightPercent
    }
  }));
}

function normalizeDetectedVehicles(rawVehicles) {
  if (!Array.isArray(rawVehicles)) return [];
  const validTypes = new Set(['two-wheeler', 'auto-rickshaw', 'sedan', 'suv', 'bus_truck']);
  const validStages = new Set(Object.keys(VEHICLE_SUBMERSION_DEPTH_CM));
  return rawVehicles
    .filter((v) => v && typeof v === 'object')
    .map((v) => {
      const vehicleType = validTypes.has(v.vehicleType) ? v.vehicleType : 'sedan';
      const submersionStage = validStages.has(v.submersionStage) ? v.submersionStage : 'tire_bottom';
      const rawPct = Number(v.estimatedSubmersionPercent);
      const estimatedSubmersionPercent = Number.isFinite(rawPct)
        ? Math.min(100, Math.max(0, Math.round(rawPct)))
        : 0;
      return {
        vehicleType,
        submersionStage,
        estimatedSubmersionPercent,
        isStalled: Boolean(v.isStalled)
      };
    });
}

function computeConsensusRatio({ anchorKey, baseRatio, secondaryAnchors, detectedVehicles = [] }) {
  const anchorBaseline = REFERENCE_ANCHORS[anchorKey].typicalHeightCm;
  const primaryDepthCm = anchorBaseline * baseRatio;

  const samples = [{ depthCm: primaryDepthCm, weight: 1.0 }];

  if (Array.isArray(secondaryAnchors)) {
    for (const sec of secondaryAnchors) {
      if (!sec || typeof sec !== 'object' || !sec.anchor) continue;
      const secKey = resolveAnchorKey(sec.anchor);
      const secBaseline = REFERENCE_ANCHORS[secKey].typicalHeightCm;
      const secRatio = parsePositiveFinite(sec.submersionRatio);
      if (secRatio === null) continue;
      const rawConf = Number(sec.confidence);
      const weight = Number.isFinite(rawConf) ? Math.min(1.0, Math.max(0.1, rawConf)) : 0.5;
      samples.push({ depthCm: secBaseline * secRatio, weight });
    }
  }

  for (const veh of detectedVehicles) {
    const stageDepth = VEHICLE_SUBMERSION_DEPTH_CM[veh.submersionStage];
    if (typeof stageDepth === 'number' && veh.submersionStage !== 'dry') {
      samples.push({ depthCm: stageDepth, weight: 0.55 });
    }
  }

  if (samples.length === 1) {
    return baseRatio;
  }

  let totalWeightedDepth = 0;
  let totalWeight = 0;
  for (const s of samples) {
    totalWeightedDepth += s.depthCm * s.weight;
    totalWeight += s.weight;
  }

  const consensusDepthCm = totalWeightedDepth / totalWeight;
  return Number((consensusDepthCm / anchorBaseline).toFixed(3));
}

function computeRulerCalibration(rulerCalibration) {
  if (!rulerCalibration || typeof rulerCalibration !== 'object') return null;
  const box = rulerCalibration.box;
  if (!box || typeof box !== 'object') return null;
  const xPercent = Number(box.xPercent);
  const yPercent = Number(box.yPercent);
  const widthPercent = Number(box.widthPercent);
  const heightPercent = Number(box.heightPercent);
  const waterLineYPercent = Number(rulerCalibration.waterLineYPercent);

  if (
    !Number.isFinite(xPercent) ||
    !Number.isFinite(yPercent) ||
    !Number.isFinite(widthPercent) ||
    !Number.isFinite(heightPercent) ||
    !Number.isFinite(waterLineYPercent) ||
    heightPercent <= 0 ||
    widthPercent <= 0
  ) {
    return null;
  }

  const boxBottom = yPercent + heightPercent;
  const rawRatio = (boxBottom - waterLineYPercent) / heightPercent;
  const submersionRatio = Number(Math.min(1.5, Math.max(0.1, rawRatio)).toFixed(3));
  const anchorKey = resolveAnchorKey(rulerCalibration.anchorKey);

  return {
    anchorKey,
    submersionRatio,
    waterLineYPercent: Math.round(Math.min(95, Math.max(10, waterLineYPercent))),
    box: {
      id: 'ruler-1',
      type: 'reference',
      label: `Measured: ${REFERENCE_ANCHORS[anchorKey].name} (${Math.round(submersionRatio * 100)}%)`,
      xPercent: Number(Math.min(96, Math.max(0, xPercent)).toFixed(1)),
      yPercent: Number(Math.min(96, Math.max(0, yPercent)).toFixed(1)),
      widthPercent: Number(Math.min(100, Math.max(4, widthPercent)).toFixed(1)),
      heightPercent: Number(Math.min(100, Math.max(4, heightPercent)).toFixed(1)),
      color: '#38bdf8'
    }
  };
}

/**
 * Pure synthesizer that combines outputs from whichever sub-agents have finished so far.
 * Used both for progressive streaming updates (e.g. instant Depth + Vehicle Clearance)
 * and for the final merged response once all 3 sub-agents settle.
 */
function buildAnalysisPayload({
  depthData,
  safetyData,
  spatialData,
  parsedRuler,
  anchorHint,
  submersionRatio,
  submersionRatioHint,
  sampleMeta,
  activeModelName,
  subAgentTimingsMs,
  partial = false
}) {
  const visionResult = Object.assign({}, depthData || {}, safetyData || {}, {
    boundingBoxes: (spatialData && Array.isArray(spatialData.boundingBoxes))
      ? spatialData.boundingBoxes
      : [],
    waterLineYPercent:
      (depthData && depthData.waterLineYPercent !== undefined)
        ? depthData.waterLineYPercent
        : (spatialData ? spatialData.waterLineYPercent : undefined)
  });

  const analysisSource = `gemini-${activeModelName}`;
  const detectedVehicles = normalizeDetectedVehicles(visionResult.detectedVehicles);
  const visibleSubmergedParts = Array.isArray(visionResult.visibleSubmergedParts)
    ? visionResult.visibleSubmergedParts.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim())
    : [];
  const hintRatio = parsePositiveFinite(submersionRatio) ?? parsePositiveFinite(submersionRatioHint);

  let calibrated;
  let visualObservations;

  if (parsedRuler) {
    const rawHazards = Array.isArray(visionResult.secondaryHazards)
      ? visionResult.secondaryHazards
      : [];
    const existingBoxes = Array.isArray(visionResult.boundingBoxes)
      ? visionResult.boundingBoxes.filter((b) => b && b.type !== 'reference')
      : [];
    const contextOptions = {
      sampleId: sampleMeta && sampleMeta.id,
      location: sampleMeta && sampleMeta.location,
      ward: sampleMeta && sampleMeta.ward,
      waterLineYPercent: parsedRuler.waterLineYPercent,
      boundingBoxes: [parsedRuler.box, ...existingBoxes],
      confidenceMethod: 'ruler-geometry'
    };

    calibrated = calibrateDepth(
      parsedRuler.anchorKey,
      parsedRuler.submersionRatio,
      rawHazards,
      contextOptions
    );
    visualObservations =
      typeof visionResult.visualObservations === 'string' && visionResult.visualObservations.trim()
        ? `${visionResult.visualObservations.trim()} Depth was fine-tuned using your manual measurement on the photo (~${calibrated.depthCm} cm).`
        : `Measured against ${calibrated.detectedAnchor.name} on the photo (~${calibrated.depthCm} cm deep).`;
  } else {
    const anchorKey = resolveAnchorKey(anchorHint || visionResult.anchor);
    const anchorBaseline = REFERENCE_ANCHORS[anchorKey].typicalHeightCm;

    let effectiveRatio = 1.0;
    const visionRatio = parsePositiveFinite(visionResult.submersionRatio);
    const visionDepth = parsePositiveFinite(visionResult.depthCm);

    if (hintRatio !== null) {
      effectiveRatio = hintRatio;
    } else if (!anchorHint && visionDepth !== null) {
      const anchorDepth = visionRatio !== null ? anchorBaseline * visionRatio : null;
      if (visionRatio === null || Math.abs(visionRatio - 1.0) < 0.01) {
        effectiveRatio = visionDepth / anchorBaseline;
      } else if (
        anchorDepth !== null &&
        visionDepth >= 18 &&
        anchorDepth < visionDepth * 0.55
      ) {
        const blendedDepth = anchorDepth * 0.35 + visionDepth * 0.65;
        effectiveRatio = Number((blendedDepth / anchorBaseline).toFixed(3));
      } else {
        effectiveRatio = visionRatio;
      }
    } else if (visionRatio !== null) {
      effectiveRatio = visionRatio;
    }

    if (hintRatio === null && !anchorHint) {
      effectiveRatio = computeConsensusRatio({
        anchorKey,
        baseRatio: effectiveRatio,
        secondaryAnchors: visionResult.secondaryAnchors,
        detectedVehicles
      });
    }

    const primaryDepthEst = anchorBaseline * effectiveRatio;
    const cueDepths = [];
    if (Array.isArray(visionResult.secondaryAnchors)) {
      for (const sec of visionResult.secondaryAnchors) {
        if (!sec || !sec.anchor) continue;
        const sk = resolveAnchorKey(sec.anchor);
        const sr = parsePositiveFinite(sec.submersionRatio);
        if (sr !== null) cueDepths.push(REFERENCE_ANCHORS[sk].typicalHeightCm * sr);
      }
    }
    for (const veh of detectedVehicles) {
      if (veh.submersionStage !== 'dry' && typeof VEHICLE_SUBMERSION_DEPTH_CM[veh.submersionStage] === 'number') {
        cueDepths.push(VEHICLE_SUBMERSION_DEPTH_CM[veh.submersionStage]);
      }
    }

    const agreeingCues = cueDepths.filter((d) => Math.abs(d - primaryDepthEst) <= 12).length;
    const maxSpread = cueDepths.reduce((mx, d) => Math.max(mx, Math.abs(d - primaryDepthEst)), 0);
    const agreementCount = 1 + agreeingCues;
    const cameraAngle =
      typeof visionResult.cameraAngle === 'string' ? visionResult.cameraAngle.trim() : 'eye_level';
    const confidenceNotes = [];
    let confidenceAdjustment = 0;
    if (maxSpread > 15) {
      confidenceAdjustment -= 8;
      confidenceNotes.push('Objects in the photo show slightly different water levels; try the Manual Measure Tool for a tighter estimate');
    }
    if (cameraAngle === 'elevated') {
      confidenceAdjustment -= 8;
      confidenceNotes.push('High camera angle can make water depth look slightly different');
    }

    const contextOptions = {
      sampleId: sampleMeta && sampleMeta.id,
      location: sampleMeta && sampleMeta.location,
      ward: sampleMeta && sampleMeta.ward,
      waterLineYPercent: visionResult.waterLineYPercent,
      boundingBoxes: visionResult.boundingBoxes,
      confidenceMethod: 'ai-multi-agent',
      agreementCount,
      confidenceAdjustment,
      confidenceNotes
    };

    calibrated = calibrateDepth(
      anchorKey,
      effectiveRatio,
      visionResult.secondaryHazards,
      contextOptions
    );

    visualObservations =
      typeof visionResult.visualObservations === 'string' && visionResult.visualObservations.trim()
        ? visionResult.visualObservations.trim()
        : partial
        ? `Water reaches the ${calibrated.detectedAnchor.name.toLowerCase()} (~${calibrated.depthCm} cm). Finishing safety summary...`
        : `Water reaches the ${calibrated.detectedAnchor.name.toLowerCase()}, putting depth at about ${calibrated.depthCm} cm.`;
  }

  return {
    ok: true,
    partial,
    analysisSource,
    fallbackUsed: false,
    fallbackReason: null,
    model: activeModelName,
    sampleId: sampleMeta && sampleMeta.id ? sampleMeta.id : null,
    matchedPresetId: null,
    depthCm: calibrated.depthCm,
    depthInches: calibrated.depthInches,
    depthRange: calibrated.depthRange,
    confidence: calibrated.confidence,
    severity: calibrated.severity,
    detectedAnchor: calibrated.detectedAnchor,
    referenceObjects: buildReferenceObjects(
      calibrated,
      Number((calibrated.confidence.score / 100).toFixed(2))
    ),
    vehicleClearance: calibrated.vehicleClearance,
    secondaryHazards: calibrated.secondaryHazards,
    advisories: calibrated.advisories,
    overlayMarkers: calibrated.overlayMarkers,
    detectedVehicles,
    visibleSubmergedParts,
    visualObservations,
    subAgents: subAgentTimingsMs || null,
    timestamp: calibrated.timestamp
  };
}

/**
 * Launch 3 focused Gemini sub-agents concurrently:
 *  1. Depth & Reference Calibration Sub-Agent (core depth, anchor, vehicle submersion)
 *  2. Safety & Plain-English Summary Sub-Agent (hazards, commuter summary)
 *  3. Spatial Overlay Sub-Agent (bounding boxes & water line)
 *
 * Calls onPartialResult(partialPayload, agentName) whenever an early sub-agent finishes
 * once depth calibration is ready, allowing SSE streaming to paint depth & safety cards
 * immediately without waiting for slower sub-agents.
 */
async function analyzeFloodImage({
  imageBase64,
  anchorHint,
  submersionRatio,
  submersionRatioHint,
  rulerCalibration,
  sampleMeta,
  language = 'en',
  forceHeuristic = false,
  engineMode,
  onPartialResult = null,
  visionRunner = analyzeImageWithGemini
} = {}) {
  const normalizedLanguage = typeof language === 'string' && language.trim().toLowerCase() === 'kn' ? 'kn' : 'en';
  const requestedMode = typeof engineMode === 'string' ? engineMode.trim().toLowerCase() : '';
  if (forceHeuristic === true || (requestedMode && requestedMode !== 'gemini')) {
    const err = new Error('Only Gemini API mode is enabled on this application.');
    err.statusCode = 400;
    throw err;
  }

  const cleanBase64 = stripBase64Header(imageBase64);
  if (!cleanBase64) {
    const err = new Error('A valid flood photo is required for Gemini analysis.');
    err.statusCode = 400;
    throw err;
  }

  const parsedRuler = computeRulerCalibration(rulerCalibration);
  const activeModelName = DEFAULT_GEMINI_MODEL;
  const startedAt = Date.now();
  const timings = {};

  let depthData = null;
  let safetyData = null;
  let spatialData = null;

  const emitProgress = (agentName) => {
    if (typeof onPartialResult !== 'function') return;
    // Wait until either depthData OR parsedRuler is available so depth numbers are always accurate
    if (!depthData && !parsedRuler) return;
    try {
      const partialPayload = buildAnalysisPayload({
        depthData,
        safetyData,
        spatialData,
        parsedRuler,
        anchorHint,
        submersionRatio,
        submersionRatioHint,
        sampleMeta,
        activeModelName,
        subAgentTimingsMs: Object.assign({}, timings),
        partial: true
      });
      onPartialResult(partialPayload, agentName);
    } catch {
      // Never abort analysis because of a stream observer error
    }
  };

  // Sub-Agent 1: Depth & Reference Calibration (skip if user already supplied exact manual ruler)
  const depthPromise = parsedRuler
    ? Promise.resolve(null).then(() => {
        timings.depthMs = 0;
        return null;
      })
    : visionRunner(cleanBase64, {
        model: activeModelName,
        systemPrompt: buildDepthAgentPrompt(),
        userPrompt: anchorHint
          ? `Estimate flood depth in cm using reference anchor "${anchorHint}" if visible, plus any other submerged landmarks and vehicles.`
          : 'Estimate flood depth in cm using the highest clearly submerged street object or vehicle landmark.',
        visionSchema: DEPTH_AGENT_SCHEMA,
        rawImageInput: imageBase64,
        thinkingLevel: FAST_THINKING_LEVEL
      }).then((res) => {
        depthData = res;
        timings.depthMs = Date.now() - startedAt;
        emitProgress('depth');
        return res;
      });

  // Sub-Agent 2: Safety & Plain-English / Kannada Summary (runs concurrently with Depth)
  const safetyPromise = visionRunner(cleanBase64, {
    model: activeModelName,
    systemPrompt: buildSafetyAgentPrompt(normalizedLanguage),
    userPrompt:
      normalizedLanguage === 'kn'
        ? 'Summarize the street flood condition and list immediate commuter hazards in natural everyday Kannada.'
        : 'Summarize the street flood condition in plain English and list immediate commuter hazards.',
    visionSchema: SAFETY_AGENT_SCHEMA,
    rawImageInput: imageBase64,
    thinkingLevel: FAST_THINKING_LEVEL,
    maxRetries: 1
  }).then((res) => {
    safetyData = res;
    timings.safetyMs = Date.now() - startedAt;
    emitProgress('safety');
    return res;
  });

  // Sub-Agent 3: Spatial Overlay & Bounding Boxes (runs concurrently with Depth & Safety)
  const spatialPromise = visionRunner(cleanBase64, {
    model: activeModelName,
    systemPrompt: buildSpatialAgentPrompt(normalizedLanguage),
    userPrompt:
      normalizedLanguage === 'kn'
        ? 'Locate key vehicles, flood reference objects, and hazards as bounding boxes with short Kannada labels plus waterLineYPercent.'
        : 'Locate key vehicles, flood reference objects, and hazards as bounding boxes plus the waterLineYPercent.',
    visionSchema: SPATIAL_AGENT_SCHEMA,
    rawImageInput: imageBase64,
    thinkingLevel: FAST_THINKING_LEVEL,
    maxRetries: 1
  }).then((res) => {
    spatialData = res;
    timings.spatialMs = Date.now() - startedAt;
    emitProgress('spatial');
    return res;
  });

  const [depthSettled, safetySettled, spatialSettled] = await Promise.allSettled([
    depthPromise,
    safetyPromise,
    spatialPromise
  ]);

  // Strict Gemini-only rule: never fall back to heuristics if core depth agent fails (or if ruler mode & safety fails)
  if (!parsedRuler && depthSettled.status === 'rejected') {
    throw depthSettled.reason;
  }
  if (parsedRuler && safetySettled.status === 'rejected' && spatialSettled.status === 'rejected') {
    throw safetySettled.reason;
  }

  // If an auth/key error occurred on any sub-agent, surface it cleanly;
  // transient burst 429s on optional secondary sub-agents degrade gracefully when depth succeeded
  for (const s of [safetySettled, spatialSettled]) {
    if (s.status === 'rejected') {
      const code = Number(s.reason && s.reason.statusCode);
      if (code === 400 || code === 401) {
        throw s.reason;
      }
    }
  }

  timings.totalMs = Date.now() - startedAt;

  return buildAnalysisPayload({
    depthData,
    safetyData,
    spatialData,
    parsedRuler,
    anchorHint,
    submersionRatio,
    submersionRatioHint,
    sampleMeta,
    activeModelName,
    subAgentTimingsMs: timings,
    partial: false
  });
}

const CROP_ZOOM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['anchor', 'submersionRatio', 'depthCm', 'landmarkObserved', 'confidence'],
  properties: {
    anchor: { type: 'string', enum: Object.keys(REFERENCE_ANCHORS) },
    submersionRatio: { type: 'number' },
    depthCm: { type: 'number' },
    landmarkObserved: { type: 'string' },
    confidence: { type: 'number' }
  }
};

/**
 * Pass 2 Close-Up verification — runs crop sub-agents concurrently with Promise.all + ThinkingLevel.LOW.
 */
async function analyzeZoomedCrops({
  crops = [],
  primaryAnalysis,
  engineMode,
  visionRunner = analyzeImageWithGemini
} = {}) {
  const requestedMode = typeof engineMode === 'string' ? engineMode.trim().toLowerCase() : '';
  if (requestedMode && requestedMode !== 'gemini') {
    const err = new Error('Only Gemini API mode is enabled on this application.');
    err.statusCode = 400;
    throw err;
  }
  if (!primaryAnalysis || typeof primaryAnalysis !== 'object') {
    const err = new Error('Primary analysis data is required for close-up verification.');
    err.statusCode = 400;
    throw err;
  }

  const validCrops = (Array.isArray(crops) ? crops : [])
    .filter((c) => c && typeof c === 'object' && stripBase64Header(c.imageBase64).length > 0)
    .slice(0, 2);

  if (validCrops.length === 0) {
    return Object.assign({}, primaryAnalysis, { twoPassApplied: false });
  }

  const cropPrompt = `You are a close-up water-line calibration sub-agent for a Bengaluru street photo crop.
Pick the exact anchor from: ${Object.keys(REFERENCE_ANCHORS).join(', ')}.
Return anchor, submersionRatio, depthCm, short plain-English landmarkObserved, and confidence (0.0-1.0).`;

  // Run all close-up crop sub-agents in parallel
  const cropResults = await Promise.all(
    validCrops.map(async (crop) => {
      const cleanCropB64 = stripBase64Header(crop.imageBase64);
      const parsedCrop = await visionRunner(cleanCropB64, {
        model: DEFAULT_GEMINI_MODEL,
        systemPrompt: cropPrompt,
        userPrompt: `Inspect this close-up crop (${crop.label || crop.type || 'street object'}). Estimate exact submersionRatio and depthCm.`,
        visionSchema: CROP_ZOOM_SCHEMA,
        rawImageInput: crop.imageBase64,
        thinkingLevel: FAST_THINKING_LEVEL,
        maxRetries: 1
      });
      return { crop, parsedCrop };
    })
  );

  const cropInsights = [];
  for (const { crop, parsedCrop } of cropResults) {
    if (parsedCrop && typeof parsedCrop === 'object' && !Array.isArray(parsedCrop)) {
      const cropAnchorKey = resolveAnchorKey(parsedCrop.anchor);
      const cropBaseline = REFERENCE_ANCHORS[cropAnchorKey].typicalHeightCm;
      const ratio = parsePositiveFinite(parsedCrop.submersionRatio);
      const rawDepth = parsePositiveFinite(parsedCrop.depthCm);
      const estDepth = rawDepth !== null ? rawDepth : ratio !== null ? cropBaseline * ratio : null;
      if (estDepth !== null) {
        const rawConf = Number(parsedCrop.confidence);
        const weight = Number.isFinite(rawConf) ? Math.min(1.0, Math.max(0.3, rawConf)) : 0.7;
        cropInsights.push({
          boxId: crop.boxId || null,
          anchorKey: cropAnchorKey,
          depthCm: Math.round(estDepth),
          weight,
          landmarkObserved:
            typeof parsedCrop.landmarkObserved === 'string' && parsedCrop.landmarkObserved.trim()
              ? parsedCrop.landmarkObserved.trim()
              : REFERENCE_ANCHORS[cropAnchorKey].name
        });
      }
    }
  }

  if (cropInsights.length === 0) {
    return Object.assign({}, primaryAnalysis, { twoPassApplied: false, cropInsights: [] });
  }

  const baseAnchorKey = resolveAnchorKey(
    primaryAnalysis.detectedAnchor && primaryAnalysis.detectedAnchor.key
  );
  const baseBaseline = REFERENCE_ANCHORS[baseAnchorKey].typicalHeightCm;
  let totalDepth = (Number(primaryAnalysis.depthCm) || baseBaseline) * 0.8;
  let totalWeight = 0.8;
  for (const ci of cropInsights) {
    totalDepth += ci.depthCm * (ci.weight * 1.35);
    totalWeight += ci.weight * 1.35;
  }
  const fusedRatio = Number(((totalDepth / totalWeight) / baseBaseline).toFixed(3));
  const overlay = primaryAnalysis.overlayMarkers || {};

  const recalibrated = calibrateDepth(baseAnchorKey, fusedRatio, primaryAnalysis.secondaryHazards || [], {
    sampleId: primaryAnalysis.sampleId,
    waterLineYPercent: overlay.waterLineYPercent,
    boundingBoxes: overlay.boundingBoxes,
    confidenceMethod: 'two-pass-crop',
    agreementCount: 1 + cropInsights.length,
    confidenceNotes: cropInsights.map((c) => `Close-up check: ${c.landmarkObserved} (~${c.depthCm} cm)`)
  });

  return Object.assign({}, primaryAnalysis, {
    depthCm: recalibrated.depthCm,
    depthInches: recalibrated.depthInches,
    depthRange: recalibrated.depthRange,
    confidence: recalibrated.confidence,
    detectedAnchor: recalibrated.detectedAnchor,
    severity: recalibrated.severity,
    vehicleClearance: recalibrated.vehicleClearance,
    secondaryHazards: recalibrated.secondaryHazards,
    advisories: recalibrated.advisories,
    overlayMarkers: recalibrated.overlayMarkers,
    referenceObjects: buildReferenceObjects(
      recalibrated,
      Number((recalibrated.confidence.score / 100).toFixed(2))
    ),
    twoPassApplied: true,
    cropInsights,
    visualObservations: `${primaryAnalysis.visualObservations} Close-up check confirmed water near ${cropInsights.map((c) => `${c.landmarkObserved.toLowerCase()} (~${c.depthCm} cm)`).join(' and ')}.`,
    timestamp: recalibrated.timestamp
  });
}

module.exports = {
  DEFAULT_MODEL,
  VISION_RESPONSE_SCHEMA,
  DEPTH_AGENT_SCHEMA,
  SAFETY_AGENT_SCHEMA,
  SPATIAL_AGENT_SCHEMA,
  CROP_ZOOM_SCHEMA,
  VEHICLE_SUBMERSION_DEPTH_CM,
  stripBase64Header,
  normalizeDetectedVehicles,
  computeConsensusRatio,
  computeRulerCalibration,
  checkOllamaStatus,
  analyzeImageWithOllama,
  analyzeFloodImage,
  analyzeZoomedCrops,
  buildSafetyAgentPrompt,
  buildSpatialAgentPrompt
};
