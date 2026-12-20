/**
 * sample-data.js
 * Bengaluru Flood Presets & Bundled Local Sample Asset Loader (R4)
 */

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SAMPLES_DIR = path.join(__dirname, '..', 'public', 'samples');

const VISUAL_FINGERPRINTS = {
  koramangala: [54, 66, 71, 82, 96, 97, 100, 113, 113, 83, 110, 118, 92, 103, 105, 114, 107, 96, 94, 94, 88, 73, 89, 94, 120, 142, 150, 152, 140, 131, 173, 152, 146, 63, 82, 89, 110, 132, 136, 104, 105, 100, 176, 160, 161, 130, 136, 134],
  'silk-board': [78, 85, 87, 189, 198, 203, 132, 140, 145, 63, 68, 70, 59, 66, 63, 96, 107, 113, 81, 84, 83, 44, 45, 43, 96, 93, 85, 115, 111, 100, 57, 53, 51, 28, 27, 29, 116, 106, 88, 144, 141, 129, 79, 68, 54, 37, 28, 22],
  'hebbal-underpass': [152, 130, 75, 129, 105, 53, 93, 75, 45, 87, 73, 47, 190, 171, 109, 164, 140, 75, 141, 126, 77, 140, 122, 78, 162, 160, 177, 114, 96, 80, 113, 104, 85, 86, 75, 63, 93, 83, 81, 87, 57, 17, 124, 143, 147, 71, 71, 77],
  bellandur: [75, 73, 72, 126, 129, 134, 103, 105, 110, 89, 93, 98, 74, 71, 68, 135, 128, 122, 133, 130, 128, 93, 101, 108, 89, 88, 87, 110, 106, 101, 126, 124, 122, 155, 162, 170, 70, 71, 72, 106, 101, 93, 86, 85, 84, 105, 111, 116]
};

let sampleShaCache = null;

const SAMPLES = [
  {
    id: 'koramangala',
    name: 'Koramangala',
    location: 'Koramangala 4th Block / Inner Ring Road',
    ward: 'Ward 151 — Koramangala',
    coordinates: { lat: 12.9352, lng: 77.6245 },
    imageUrl: '/samples/koramangala.jpg',
    localImagePath: 'public/samples/koramangala.jpg',
    expectedSeverity: 'Minimal',
    defaultAnchor: 'curb_sidewalk',
    defaultSubmersionRatio: 0.55,
    defaultWaterLineYPercent: 62,
    defaultBoundingBoxes: [
      {
        id: 'ref-1',
        type: 'reference',
        label: 'Parked Two-Wheelers & Curb (~8 cm)',
        xPercent: 31,
        yPercent: 58,
        widthPercent: 24,
        heightPercent: 28,
        color: '#38bdf8'
      },
      {
        id: 'haz-1',
        type: 'hazard',
        label: 'BESCOM Transformer Cage Proximity',
        xPercent: 72,
        yPercent: 52,
        widthPercent: 25,
        heightPercent: 32,
        color: '#f59e0b'
      }
    ],
    defaultHazards: [
      'Reduced road traction & hidden asphalt potholes',
      'Gutter drainage backflow near Inner Ring Road'
    ],
    summary:
      'Shallow monsoon sheet runoff (~8 cm) across Koramangala parking lane and curb; two-wheelers remain passable at reduced speed while gutter drains and nearby fenced transformer bay require monitoring.',
    attribution: {
      source: 'Wikimedia Commons',
      title: 'File:Bangalore monsoon.jpg',
      author: 'Wikimedia Commons contributor',
      license: 'CC BY 2.0',
      url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Bangalore_monsoon.jpg?width=1024',
      sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Bangalore_monsoon.jpg'
    }
  },
  {
    id: 'silk-board',
    name: 'Silk Board',
    location: 'Silk Board Junction / Outer Ring Road',
    ward: 'Ward 174 — HSR Layout / Madivala',
    coordinates: { lat: 12.9177, lng: 77.6238 },
    imageUrl: '/samples/silk-board.jpg',
    localImagePath: 'public/samples/silk-board.jpg',
    expectedSeverity: 'Moderate',
    defaultAnchor: 'car_wheel_half',
    defaultSubmersionRatio: 0.75,
    defaultWaterLineYPercent: 60,
    defaultBoundingBoxes: [
      {
        id: 'ref-1',
        type: 'reference',
        label: 'Hatchback Wheel Hub (~23 cm)',
        xPercent: 4,
        yPercent: 57,
        widthPercent: 9,
        heightPercent: 14,
        color: '#38bdf8'
      },
      {
        id: 'veh-1',
        type: 'vehicle',
        label: 'Scooter — Two-Wheelers Impassable (>20 cm)',
        xPercent: 39,
        yPercent: 50,
        widthPercent: 6,
        heightPercent: 12,
        color: '#ef4444'
      },
      {
        id: 'haz-1',
        type: 'hazard',
        label: 'Submerged Carriageway & Drain Zone',
        xPercent: 20,
        yPercent: 62,
        widthPercent: 28,
        heightPercent: 22,
        color: '#f59e0b'
      }
    ],
    defaultHazards: [
      'Open or dislodged storm-drain covers along ORR service road',
      'Two-wheeler silencer backflow & stalled commuter bottleneck',
      'Hidden road craters under turbid runoff'
    ],
    summary:
      'Moderate arterial flooding (~23 cm) along Bengaluru carriageway reaching sedan lower wheel hubs; two-wheelers face silencer backflow and stalling while low sedans must proceed with caution.',
    attribution: {
      source: 'Wikimedia Commons',
      title: 'File:Flooding in Bangalore 3.jpg',
      author: 'Shyamal',
      license: 'CC BY-SA 4.0',
      url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Flooding_in_Bangalore_3.jpg?width=1280',
      sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Flooding_in_Bangalore_3.jpg'
    }
  },
  {
    id: 'hebbal-underpass',
    name: 'Hebbal Underpass',
    location: 'Hebbal Flyover Underpass / Bellary Road',
    ward: 'Ward 21 — Hebbal',
    coordinates: { lat: 13.0358, lng: 77.5970 },
    imageUrl: '/samples/hebbal-underpass.jpg',
    localImagePath: 'public/samples/hebbal-underpass.jpg',
    expectedSeverity: 'Severe',
    defaultAnchor: 'bbmp_jersey_barrier',
    defaultSubmersionRatio: 0.56,
    defaultWaterLineYPercent: 58,
    defaultBoundingBoxes: [
      {
        id: 'ref-1',
        type: 'reference',
        label: 'Underpass Retaining Wall & Curb (~45 cm)',
        xPercent: 18,
        yPercent: 54,
        widthPercent: 38,
        heightPercent: 28,
        color: '#38bdf8'
      },
      {
        id: 'haz-1',
        type: 'hazard',
        label: 'Underpass Bowl Accumulation & Drain Backflow',
        xPercent: 50,
        yPercent: 50,
        widthPercent: 22,
        heightPercent: 28,
        color: '#ef4444'
      }
    ],
    defaultHazards: [
      'Deep water pooling in the underpass — cars can stall or start floating',
      'Low-floor AC buses cannot safely pass through',
      'Hidden curbs and roadside electrical boxes under the water'
    ],
    summary:
      'Knee-deep water (~45 cm) pooled inside the underpass, covering curbs and walls. Unsafe for scooters, cars, and low-floor AC buses.',
    attribution: {
      source: 'Wikimedia Commons',
      title: 'File:Flooded underpass beneath the A1 - geograph.org.uk - 7667772.jpg',
      author: 'Jonathan Thacker',
      license: 'CC BY-SA 2.0',
      url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Flooded_underpass_beneath_the_A1_-_geograph.org.uk_-_7667772.jpg?width=1024',
      sourcePageUrl:
        'https://commons.wikimedia.org/wiki/File:Flooded_underpass_beneath_the_A1_-_geograph.org.uk_-_7667772.jpg'
    }
  },
  {
    id: 'bellandur',
    name: 'Bellandur',
    location: 'Bellandur Lake / Ecospace Outer Ring Road',
    ward: 'Ward 150 — Bellandur',
    coordinates: { lat: 12.9260, lng: 77.6762 },
    imageUrl: '/samples/bellandur.jpg',
    localImagePath: 'public/samples/bellandur.jpg',
    expectedSeverity: 'Critical',
    defaultAnchor: 'car_hood_grille',
    defaultSubmersionRatio: 0.9,
    defaultWaterLineYPercent: 32,
    defaultBoundingBoxes: [
      {
        id: 'ref-1',
        type: 'reference',
        label: 'SUV Bumper & Headlight Grille Line (~68 cm)',
        xPercent: 20,
        yPercent: 4,
        widthPercent: 35,
        heightPercent: 31,
        color: '#38bdf8'
      },
      {
        id: 'veh-1',
        type: 'vehicle',
        label: 'Submerged Sedans — Total Closure',
        xPercent: 58,
        yPercent: 20,
        widthPercent: 40,
        heightPercent: 78,
        color: '#ef4444'
      },
      {
        id: 'haz-1',
        type: 'hazard',
        label: 'BESCOM Electrical & UGD Biohazard Channel',
        xPercent: 6,
        yPercent: 34,
        widthPercent: 50,
        heightPercent: 56,
        color: '#ef4444'
      }
    ],
    defaultHazards: [
      'Exposed BESCOM electrical lines & submerged transformer electrocution hazard',
      'Bellandur rajakaluve & UGD sewage overflow (leptospirosis biohazard)',
      'Total vehicle immobilization & hydrodynamic sweep risk'
    ],
    summary:
      'Critical inundation (~68 cm) submerging SUVs and sedans up to lower bumper/headlight grille height across the flooded carriageway; total road closure required with high BESCOM electrical and UGD sewage biohazard risk.',
    attribution: {
      source: 'Wikimedia Commons',
      title: 'File:Flooded street and vehicles.JPG',
      author: 'MarkBuckawicki',
      license: 'CC0',
      url: 'https://commons.wikimedia.org/wiki/Special:FilePath/Flooded_street_and_vehicles.JPG?width=1280',
      sourcePageUrl: 'https://commons.wikimedia.org/wiki/File:Flooded_street_and_vehicles.JPG'
    }
  }
];

function cloneSample(sample) {
  return structuredClone(sample);
}

/**
 * Return cloned metadata list of all 4 Bengaluru flood presets.
 */
function getAllSamples() {
  return SAMPLES.map(cloneSample);
}

/**
 * Look up a preset by id (case-insensitive, trimmed). Returns null if not found.
 */
function getSampleById(id) {
  if (typeof id !== 'string') return null;
  const normalized = id.trim().toLowerCase();
  if (!normalized) return null;
  const found = SAMPLES.find((s) => s.id.toLowerCase() === normalized);
  return found ? cloneSample(found) : null;
}

/**
 * Load the locally bundled JPEG for a preset and return its raw base64 string.
 */
function loadSampleImageBase64(id) {
  const sample = getSampleById(id);
  if (!sample) {
    throw new Error(`Unknown flood sample preset: "${id}"`);
  }

  const filePath = path.join(SAMPLES_DIR, `${sample.id}.jpg`);
  if (!fs.existsSync(filePath)) {
    throw new Error(`Sample image file missing on disk: ${filePath}`);
  }

  const buf = fs.readFileSync(filePath);
  if (buf.length < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
    throw new Error(`Sample image is not a valid JPEG: ${filePath}`);
  }

  return buf.toString('base64');
}

function getSampleShaMap() {
  if (sampleShaCache) return sampleShaCache;
  sampleShaCache = new Map();
  for (const s of SAMPLES) {
    try {
      const filePath = path.join(SAMPLES_DIR, `${s.id}.jpg`);
      if (fs.existsSync(filePath)) {
        const buf = fs.readFileSync(filePath);
        const digest = crypto.createHash('sha256').update(buf).digest('hex');
        sampleShaCache.set(digest, s.id);
      }
    } catch {
      // ignore missing sample on disk
    }
  }
  return sampleShaCache;
}

/**
 * Match a raw base64 image buffer against the 4 bundled Bengaluru sample JPEGs by SHA-256.
 */
function matchSampleByBase64Hash(cleanBase64) {
  if (typeof cleanBase64 !== 'string' || !cleanBase64.trim()) return null;
  try {
    const buf = Buffer.from(cleanBase64.trim(), 'base64');
    if (buf.length < 32) return null;
    const digest = crypto.createHash('sha256').update(buf).digest('hex');
    const matchedId = getSampleShaMap().get(digest);
    return matchedId ? getSampleById(matchedId) : null;
  } catch {
    return null;
  }
}

/**
 * Match a client-extracted 4x4 RGB fingerprint (48 ints) against the 4 Bengaluru sample JPEGs.
 * Tolerant to JPEG re-encoding, resizing, and partial privacy redaction blurs.
 */
function matchSampleByFingerprint(rgb4x4) {
  if (!Array.isArray(rgb4x4) || rgb4x4.length !== 48) return null;
  const nums = rgb4x4.map((v) => Number(v));
  if (nums.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return null;

  const scores = [];
  for (const [id, ref] of Object.entries(VISUAL_FINGERPRINTS)) {
    let diffSum = 0;
    for (let i = 0; i < 48; i += 1) {
      diffSum += Math.abs(nums[i] - ref[i]);
    }
    scores.push({ id, mae: diffSum / 48 });
  }
  scores.sort((a, b) => a.mae - b.mae);
  const best = scores[0];
  const second = scores[1];
  if (best && best.mae <= 22 && (!second || second.mae - best.mae >= 5)) {
    return getSampleById(best.id);
  }
  return null;
}

module.exports = {
  SAMPLES,
  VISUAL_FINGERPRINTS,
  getAllSamples,
  getSampleById,
  loadSampleImageBase64,
  matchSampleByBase64Hash,
  matchSampleByFingerprint
};
