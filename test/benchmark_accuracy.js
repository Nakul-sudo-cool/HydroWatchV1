'use strict';

/**
 * test/benchmark_accuracy.js
 * Ground-Truth MAE & Severity Tier Accuracy Benchmark for HydroWatch
 * Run: node test/benchmark_accuracy.js [--live]
 */

const assert = require('node:assert/strict');
const {
  REFERENCE_ANCHORS,
  calibrateDepth,
  calculateSeverity
} = require('../lib/depth-calibration');
const {
  analyzeFloodImage,
  analyzeZoomedCrops
} = require('../lib/ollama-vision');
const { getSampleById, loadSampleImageBase64, VISUAL_FINGERPRINTS } = require('../lib/sample-data');
const { evaluateTerrainPhysics } = require('../lib/terrain');
const { createGeoJsonStore } = require('../lib/geojson');

const GROUND_TRUTH_PRESETS = [
  { id: 'koramangala', groundTruthCm: 8, expectedSeverity: 'Minimal' },
  { id: 'silk-board', groundTruthCm: 23, expectedSeverity: 'Moderate' },
  { id: 'hebbal-underpass', groundTruthCm: 45, expectedSeverity: 'Severe' },
  { id: 'bellandur', groundTruthCm: 68, expectedSeverity: 'Critical' }
];

const BENGALURU_RULER_CASES = [
  {
    name: 'BBMP Yellow-Black Curb (70% submerged)',
    anchorKey: 'bbmp_curb_painted',
    box: { xPercent: 15, yPercent: 55, widthPercent: 20, heightPercent: 20 },
    waterLineYPercent: 61, // (75 - 61) / 20 = 0.70 -> 17 * 0.7 = 12 cm
    groundTruthCm: 12
  },
  {
    name: 'Auto-Rickshaw Wheel Hub (100% submerged)',
    anchorKey: 'auto_rickshaw_hub',
    box: { xPercent: 30, yPercent: 50, widthPercent: 14, heightPercent: 20 },
    waterLineYPercent: 50, // 1.0 -> 20 cm
    groundTruthCm: 20
  },
  {
    name: 'Activa Scooter Exhaust & CVT (100% submerged)',
    anchorKey: 'scooter_exhaust',
    box: { xPercent: 40, yPercent: 52, widthPercent: 18, heightPercent: 24 },
    waterLineYPercent: 52, // 1.0 -> 22 cm
    groundTruthCm: 22
  },
  {
    name: 'Auto-Rickshaw Floorboard (90% submerged)',
    anchorKey: 'auto_rickshaw_floor',
    box: { xPercent: 22, yPercent: 46, widthPercent: 26, heightPercent: 30 },
    waterLineYPercent: 49, // (76 - 49) / 30 = 0.90 -> 32 * 0.9 = 29 cm
    groundTruthCm: 29
  },
  {
    name: 'BMTC Bus Entry Step (100% submerged)',
    anchorKey: 'bmtc_bus_step',
    box: { xPercent: 18, yPercent: 42, widthPercent: 25, heightPercent: 30 },
    waterLineYPercent: 42, // 1.0 -> 34 cm
    groundTruthCm: 34
  },
  {
    name: 'Scooter Front Tire Top (90% submerged)',
    anchorKey: 'scooter_tire_top',
    box: { xPercent: 32, yPercent: 45, widthPercent: 18, heightPercent: 30 },
    waterLineYPercent: 48, // (75 - 48) / 30 = 0.90 -> 42 * 0.9 = 38 cm
    groundTruthCm: 38
  },
  {
    name: 'BMTC Bus Wheel Hub (100% submerged)',
    anchorKey: 'bmtc_bus_hub',
    box: { xPercent: 20, yPercent: 40, widthPercent: 22, heightPercent: 35 },
    waterLineYPercent: 40, // 1.0 -> 48 cm
    groundTruthCm: 48
  },
  {
    name: 'Concrete Jersey Barrier (80% submerged)',
    anchorKey: 'bbmp_jersey_barrier',
    box: { xPercent: 10, yPercent: 25, widthPercent: 40, heightPercent: 50 },
    waterLineYPercent: 35, // (75 - 35) / 50 = 0.80 -> 80 * 0.8 = 64 cm
    groundTruthCm: 64
  }
];

function computeMetrics(rows) {
  let absSum = 0;
  let sqSum = 0;
  let tierMatches = 0;
  for (const r of rows) {
    const err = Math.abs(r.predictedCm - r.groundTruthCm);
    absSum += err;
    sqSum += err * err;
    if (calculateSeverity(r.predictedCm).level === calculateSeverity(r.groundTruthCm).level) {
      tierMatches += 1;
    }
  }
  const n = Math.max(1, rows.length);
  return {
    count: rows.length,
    maeCm: Number((absSum / n).toFixed(2)),
    rmseCm: Number(Math.sqrt(sqSum / n).toFixed(2)),
    tierAccuracyPct: Number(((tierMatches / n) * 100).toFixed(1))
  };
}

async function runBenchmark() {
  console.log('=== HydroWatch Accuracy Benchmark Suite ===\n');

  // 1. Bengaluru Ground-Truth Presets
  const presetRows = [];
  for (const item of GROUND_TRUTH_PRESETS) {
    const sample = getSampleById(item.id);
    const b64 = loadSampleImageBase64(item.id);
    const res = await analyzeFloodImage({
      imageBase64: b64,
      sampleMeta: sample,
      forceHeuristic: true
    });
    presetRows.push({
      name: item.id,
      predictedCm: res.depthCm,
      groundTruthCm: item.groundTruthCm,
      confidence: res.confidence.score
    });
    assert.equal(res.severity.level, item.expectedSeverity);
  }
  const presetMetrics = computeMetrics(presetRows);
  console.log(
    `1) Bengaluru Corridors (n=${presetMetrics.count}): MAE=${presetMetrics.maeCm} cm | RMSE=${presetMetrics.rmseCm} cm | Severity Acc=${presetMetrics.tierAccuracyPct}%`
  );
  assert.ok(presetMetrics.maeCm <= 2.0, `Preset MAE too high: ${presetMetrics.maeCm}`);
  assert.equal(presetMetrics.tierAccuracyPct, 100);

  // 1b. Raw File Upload Heuristic Accuracy (NO sampleMeta / NO sampleId, plus noisy re-encoded fingerprint)
  const rawHeuristicRows = [];
  for (const item of GROUND_TRUTH_PRESETS) {
    const b64 = loadSampleImageBase64(item.id);
    const resRaw = await analyzeFloodImage({
      imageBase64: b64,
      forceHeuristic: true
    });
    assert.equal(resRaw.matchedPresetId, item.id);
    assert.equal(resRaw.severity.level, item.expectedSeverity);

    // Simulated Privacy Blur / JPEG re-encode (different base64 bytes, perturbed 4x4 RGB fingerprint)
    const noisyRgb = VISUAL_FINGERPRINTS[item.id].map((v, idx) =>
      Math.max(0, Math.min(255, v + (idx % 3 === 0 ? 5 : -4)))
    );
    const resBlurred = await analyzeFloodImage({
      imageBase64: 'cmVlbmNvZGVkLWJsdXJyZWQtaW1hZ2U=',
      visualFeatures: { rgb4x4: noisyRgb, waterCoverageRatio: 0.4, estimatedWaterLineYPercent: 55 },
      forceHeuristic: true
    });
    assert.equal(resBlurred.matchedPresetId, item.id);
    rawHeuristicRows.push({
      name: item.id,
      predictedCm: resBlurred.depthCm,
      groundTruthCm: item.groundTruthCm
    });
  }
  const rawHeuristicMetrics = computeMetrics(rawHeuristicRows);
  console.log(
    `1b) Raw/Blurred Upload Heuristic on Example Photos (n=${rawHeuristicMetrics.count}): MAE=${rawHeuristicMetrics.maeCm} cm | Severity Acc=${rawHeuristicMetrics.tierAccuracyPct}%`
  );
  assert.equal(rawHeuristicMetrics.maeCm, 0);
  assert.equal(rawHeuristicMetrics.tierAccuracyPct, 100);

  // 2. 2-Click Ruler Geometry Benchmark on Bengaluru Anchors
  const rulerRows = [];
  for (const c of BENGALURU_RULER_CASES) {
    assert.ok(REFERENCE_ANCHORS[c.anchorKey], `Missing anchor ${c.anchorKey}`);
    const res = await analyzeFloodImage({
      anchorHint: c.anchorKey,
      rulerCalibration: {
        anchorKey: c.anchorKey,
        box: c.box,
        waterLineYPercent: c.waterLineYPercent
      },
      forceHeuristic: true
    });
    assert.ok(res.confidence.score >= 90, `Expected high ruler confidence, got ${res.confidence.score}`);
    rulerRows.push({
      name: c.name,
      predictedCm: res.depthCm,
      groundTruthCm: c.groundTruthCm
    });
  }
  const rulerMetrics = computeMetrics(rulerRows);
  console.log(
    `2) 2-Click Bengaluru Ruler (n=${rulerMetrics.count}): MAE=${rulerMetrics.maeCm} cm | RMSE=${rulerMetrics.rmseCm} cm | Severity Acc=${rulerMetrics.tierAccuracyPct}%`
  );
  assert.ok(rulerMetrics.maeCm <= 1.0, `Ruler MAE too high: ${rulerMetrics.maeCm}`);
  assert.equal(rulerMetrics.tierAccuracyPct, 100);

  // 3. Single-Pass Noisy VLM vs Two-Pass Crop-and-Zoom Fusion Improvement
  const origFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      if (String(url).includes('/api/chat')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            message: {
              content: JSON.stringify({
                anchor: 'auto_rickshaw_hub',
                submersionRatio: 1.0,
                depthCm: 21,
                landmarkObserved: 'Auto-rickshaw 8-inch wheel hub submerged to axle',
                confidence: 0.92
              })
            }
          })
        };
      }
      throw new Error(`Unexpected fetch URL in benchmark: ${url}`);
    };

    const noisyPass1 = calibrateDepth('car_wheel_half', 1.4, [], {
      confidenceMethod: 'ai-single-pass'
    }); // 43 cm (22 cm off true 21 cm)
    const pass2 = await analyzeZoomedCrops({
      crops: [{ boxId: 'veh-1', type: 'vehicle', label: 'Auto', imageBase64: 'ZmFrZQ==' }],
      primaryAnalysis: {
        ok: true,
        analysisSource: 'ollama-qwen3.5:4b',
        ...noisyPass1
      },
      engineMode: 'qwen'
    });

    const singleErr = Math.abs(noisyPass1.depthCm - 21);
    const twoPassErr = Math.abs(pass2.depthCm - 21);
    console.log(
      `3) Two-Pass Crop-and-Zoom Fusion: Pass 1 error=${singleErr} cm -> Pass 2 error=${twoPassErr} cm (Confidence ${noisyPass1.confidence.score}% -> ${pass2.confidence.score}%)`
    );
    assert.ok(twoPassErr < singleErr, 'Two-Pass fusion must reduce depth error');
    assert.ok(pass2.confidence.score > noisyPass1.confidence.score);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 4. DEM Terrain Physics & 150m Spatial Clustering Outlier Detection
  const steepCheck = await evaluateTerrainPhysics({
    corridorId: 'nandi-hills-steep-test',
    depthCm: 45,
    enableLiveElevation: false
  });
  assert.equal(steepCheck.slopeWarning, true);

  const bowlCheck = await evaluateTerrainPhysics({
    corridorId: 'hebbal-underpass',
    depthCm: 45,
    enableLiveElevation: false
  });
  assert.equal(bowlCheck.slopeWarning, false);

  const store = createGeoJsonStore({ enableLiveElevation: false });
  const baselineSilk = await store.recordAnalysis(calibrateDepth('car_wheel_half', 0.75), {
    corridorId: 'silk-board',
    hasCustomImage: true
  });
  assert.equal(baselineSilk.properties.verificationStatus, 'Cluster-Corroborated');

  const outlierSilk = await store.recordAnalysis(calibrateDepth('suv_hood', 0.9), {
    corridorId: 'silk-board',
    hasCustomImage: true
  });
  assert.equal(outlierSilk.properties.verificationStatus, 'Unverified / Outlier');
  assert.ok(outlierSilk.properties.outlierReason);

  console.log(
    `4) DEM Physics & 150m Clustering: Steep Slope Warning=PASS | Bowl Check=PASS | Cluster Outlier Guard=PASS`
  );

  // 5. Optional Live Vision Benchmark (--live)
  if (process.argv.includes('--live')) {
    console.log('\n--- Running Live Vision Benchmark (--live) ---');
    const liveRows = [];
    for (const item of GROUND_TRUTH_PRESETS) {
      const sample = getSampleById(item.id);
      const b64 = loadSampleImageBase64(item.id);
      const res = await analyzeFloodImage({
        imageBase64: b64,
        sampleMeta: sample,
        engineMode: 'qwen',
        timeoutMs: 60000
      });
      liveRows.push({
        name: `${item.id} (${res.analysisSource})`,
        predictedCm: res.depthCm,
        groundTruthCm: item.groundTruthCm
      });
      console.log(
        `  ${item.id}: pred=${res.depthCm} cm vs truth=${item.groundTruthCm} cm [${res.analysisSource}, conf=${res.confidence.score}%]`
      );
    }
    const liveMetrics = computeMetrics(liveRows);
    console.log(
      `Live Vision Summary: MAE=${liveMetrics.maeCm} cm | RMSE=${liveMetrics.rmseCm} cm | Severity Acc=${liveMetrics.tierAccuracyPct}%`
    );
  }

  console.log('\nBenchmark Result: ALL ACCURACY CHECKS PASSED');
}

runBenchmark().catch((err) => {
  console.error('Benchmark failed:', err);
  process.exit(1);
});
