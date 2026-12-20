'use strict';

/**
 * server.js
 * HydroWatch Image Flood & Depth Analyzer HTTP Server (R1)
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { REFERENCE_ANCHORS } = require('./lib/depth-calibration');
const {
  DEFAULT_MODEL,
  analyzeFloodImage,
  analyzeZoomedCrops
} = require('./lib/ollama-vision');
const {
  getAllSamples,
  getSampleById,
  loadSampleImageBase64
} = require('./lib/sample-data');
const {
  BENGALURU_CORRIDORS,
  createGeoJsonStore
} = require('./lib/geojson');

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const MAX_PAYLOAD_BYTES = 15 * 1024 * 1024; // 15 MB limit

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp'
};

function sendJson(res, statusCode, data, contentType = 'application/json', extraHeaders = {}) {
  const jsonStr = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(jsonStr),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    ...extraHeaders
  });
  res.end(jsonStr);
}

/**
 * Safe static file server preventing directory traversal
 */
function serveStaticFile(req, res, pathname, rawPath = pathname) {
  // Reject raw traversal patterns before URL normalization / decoding
  if (
    rawPath.includes('..') ||
    rawPath.includes('%2e') ||
    rawPath.includes('%2E') ||
    pathname.includes('..') ||
    pathname.includes('%2e') ||
    pathname.includes('%2E')
  ) {
    sendJson(res, 403, { error: 'Forbidden: Invalid path' });
    return;
  }

  const reqPath = pathname === '/' ? '/index.html' : pathname;
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(reqPath);
  } catch {
    sendJson(res, 400, { error: 'Bad Request: Malformed URL encoding' });
    return;
  }

  // Reject null bytes before path.normalize / fs.stat
  if (decodedPath.includes('\0') || reqPath.includes('\0')) {
    sendJson(res, 400, { error: 'Bad Request: Null byte in path' });
    return;
  }

  // Reject traversal and colon characters (blocks Windows NTFS Alternate Data Streams such as ::$DATA)
  if (
    decodedPath.includes('..') ||
    decodedPath.includes(':') ||
    reqPath.includes(':') ||
    rawPath.includes(':')
  ) {
    sendJson(res, 403, { error: 'Forbidden: Invalid path' });
    return;
  }

  const normalized = path.normalize(decodedPath).replace(/^(\.\.[\/\\])+/, '');
  const relativeSubPath = normalized.replace(/^[\/\\]+/, '');
  const filePath = path.join(PUBLIC_DIR, relativeSubPath);

  // Strict containment check against PUBLIC_DIR
  const rel = path.relative(PUBLIC_DIR, filePath);
  if (
    rel.startsWith('..') ||
    path.isAbsolute(rel) ||
    !(filePath === PUBLIC_DIR || filePath.startsWith(PUBLIC_DIR + path.sep))
  ) {
    sendJson(res, 403, { error: 'Forbidden: Path traversal detected' });
    return;
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      sendJson(res, 404, { error: `File not found: ${pathname}` });
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*'
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
    stream.on('error', () => {
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Failed to stream static asset' });
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  });
}

/**
 * Parse incoming JSON body with 15 MB payload guard
 */
function readJsonBody(req, res) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let tooLarge = false;
    let settled = false;

    const settleResolve = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const settleReject = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (tooLarge || settled) return;
      size += chunk.length;
      if (size > MAX_PAYLOAD_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        if (res && !res.headersSent) {
          sendJson(res, 413, { error: 'Payload Too Large: exceeds 15 MB limit' });
        }
        // Drain remaining incoming bytes instead of req.destroy() to avoid ECONNRESET
        req.resume();
        const err = new Error('Payload Too Large: exceeds 15 MB limit');
        err.statusCode = 413;
        err.handled = true;
        settleReject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (tooLarge || settled) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      chunks.length = 0;
      if (!raw) {
        settleResolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        settleResolve(parsed);
      } catch (e) {
        const err = new Error(`Malformed JSON payload: ${e.message}`);
        err.statusCode = 400;
        settleReject(err);
      }
    });

    req.on('error', (err) => {
      if (!tooLarge) {
        chunks.length = 0;
        settleReject(err);
      }
    });

    req.on('close', () => {
      if (!settled && !tooLarge && !req.complete) {
        chunks.length = 0;
        const err = new Error('Request aborted before body completed');
        err.statusCode = 400;
        settleReject(err);
      }
    });
  });
}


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

function toSafeApiErrorStatus(statusCode) {
  const code = Number(statusCode);
  if (!Number.isInteger(code) || code < 400 || code > 599) return 500;
  if (code === 403) return 401;
  if (code === 504) return 408;
  if (code === 502 || code === 503) return 500;
  return code;
}

const BBMP_PORTAL_URL = 'https://nammabengaluru.org.in/';
const BBMP_FALLBACK_URL = 'https://bbmp.gov.in/';
const BBMP_HELPLINE = '1533';

async function checkBbmpPortalReachability(timeoutMs = 5000) {
  const checkedAt = new Date().toISOString();
  const tryUrl = async (targetUrl) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: {
          'User-Agent': 'HydroWatch-Bengaluru/1.0'
        }
      });
      return {
        ok: resp.status >= 200 && resp.status < 500,
        status: resp.status,
        finalUrl: resp.url || targetUrl
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        error: err && err.name === 'AbortError' ? 'Timed out' : (err && err.message) || 'Network error'
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const primary = await tryUrl(BBMP_PORTAL_URL);
  if (primary.ok) {
    return {
      portalName: 'BBMP Namma Bengaluru (Sahaaya 2.0)',
      portalUrl: BBMP_PORTAL_URL,
      fallbackPortalUrl: BBMP_FALLBACK_URL,
      helpline: BBMP_HELPLINE,
      reachable: true,
      httpStatus: primary.status,
      checkedAt,
      note: 'BBMP Sahaaya portal is online. Copy your flood details below and paste them into the complaint form.'
    };
  }

  const fallback = await tryUrl(BBMP_FALLBACK_URL);
  if (fallback.ok) {
    return {
      portalName: 'BBMP Official Portal',
      portalUrl: BBMP_PORTAL_URL,
      fallbackPortalUrl: BBMP_FALLBACK_URL,
      helpline: BBMP_HELPLINE,
      reachable: true,
      httpStatus: fallback.status,
      checkedAt,
      note: 'BBMP main site responded, though Sahaaya may be slow. You can still open the portal or call 1533.'
    };
  }

  return {
    portalName: 'BBMP Namma Bengaluru (Sahaaya 2.0)',
    portalUrl: BBMP_PORTAL_URL,
    fallbackPortalUrl: BBMP_FALLBACK_URL,
    helpline: BBMP_HELPLINE,
    reachable: false,
    httpStatus: primary.status || 0,
    checkedAt,
    note: 'Could not verify the BBMP portal from the server right now. You can still open it directly in your browser or call 1533.'
  };
}

/**
 * Create HTTP Server instance
 */
function createServer(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const geoJsonStore = createGeoJsonStore({
    persist: Boolean(opts.persist),
    dbPath: opts.dbPath,
    enableLiveElevation: opts.enableLiveElevation === true
  });

  const server = http.createServer(async (req, res) => {
    // Enable CORS preflight
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400'
      });
      res.end();
      return;
    }

    const rawPath = typeof req.url === 'string' ? req.url.split('?')[0] : '/';
    let parsedUrl;
    try {
      if (typeof req.headers.host === 'string' && req.headers.host.trim() !== '') {
        new URL(`http://${req.headers.host.trim()}`);
      }
      parsedUrl = new URL(req.url, 'http://127.0.0.1');
    } catch {
      sendJson(res, 400, { error: 'Bad Request: Invalid URL' });
      return;
    }

    const pathname = parsedUrl.pathname;

    // --- API Routes ---
    if (pathname.startsWith('/api/')) {
      // GET /api/health
      if (pathname === '/api/health') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use GET for /api/health' });
          return;
        }

        const addr = server.address();
        const boundPort = addr && typeof addr === 'object' ? addr.port : 3000;
        const geminiConfigured = Boolean(
          typeof process.env.GEMINI_API_KEY === 'string' && process.env.GEMINI_API_KEY.trim()
        );

        sendJson(res, 200, {
          status: 'ok',
          service: 'hydrowatch-analyzer',
          port: boundPort,
          engine: 'gemini',
          model: DEFAULT_MODEL,
          geminiConfigured,
          heuristicFallbackReady: false,
          timestamp: new Date().toISOString()
        });
        return;
      }

      // GET /api/models
      if (pathname === '/api/models') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use GET for /api/models' });
          return;
        }

        const geminiConfigured = Boolean(
          typeof process.env.GEMINI_API_KEY === 'string' && process.env.GEMINI_API_KEY.trim()
        );

        sendJson(res, 200, {
          defaultVisionModel: DEFAULT_MODEL,
          activeVisionModel: DEFAULT_MODEL,
          geminiConfigured,
          availableEngines: ['gemini'],
          referenceAnchors: REFERENCE_ANCHORS
        });
        return;
      }

      // GET /api/samples
      if (pathname === '/api/samples') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use GET for /api/samples' });
          return;
        }

        const samples = getAllSamples();
        sendJson(res, 200, {
          count: samples.length,
          samples
        });
        return;
      }

      // GET /api/corridors
      if (pathname === '/api/corridors') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use GET for /api/corridors' });
          return;
        }

        sendJson(res, 200, {
          count: BENGALURU_CORRIDORS.length,
          corridors: BENGALURU_CORRIDORS
        });
        return;
      }

      // GET /api/bbmp/check
      if (pathname === '/api/bbmp/check') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use GET for /api/bbmp/check' });
          return;
        }

        const status = await checkBbmpPortalReachability(5000);
        sendJson(res, 200, status);
        return;
      }

      // GET /api/maps/config
      if (pathname === '/api/maps/config') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use GET for /api/maps/config' });
          return;
        }

        const rawKey = process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
        const apiKey = typeof rawKey === 'string' ? rawKey.trim() : '';
        sendJson(res, 200, {
          configured: Boolean(apiKey),
          apiKey: apiKey || null
        });
        return;
      }

      // GET /api/hazards.geojson
      if (pathname === '/api/hazards.geojson') {
        if (req.method !== 'GET') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use GET for /api/hazards.geojson' });
          return;
        }

        const minSeverity = parsedUrl.searchParams.get('minSeverity') || undefined;
        const source = parsedUrl.searchParams.get('source') || undefined;
        const downloadParam = (parsedUrl.searchParams.get('download') || '').toLowerCase();
        const extraHeaders =
          downloadParam === '1' || downloadParam === 'true'
            ? {
                'Content-Disposition': 'attachment; filename="hydrowatch-bengaluru-hazards.geojson"'
              }
            : {};

        const collection = geoJsonStore.getFeatureCollection({ minSeverity, source });
        sendJson(res, 200, collection, 'application/geo+json; charset=utf-8', extraHeaders);
        return;
      }

      // POST /api/analyze-image and POST /api/analyze-image-stream
      if (pathname === '/api/analyze-image' || pathname === '/api/analyze-image-stream') {
        const isStream = pathname === '/api/analyze-image-stream';
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: `Method Not Allowed: Use POST for ${pathname}` });
          return;
        }

        let body;
        try {
          body = await readJsonBody(req, res);
        } catch (err) {
          if (!res.headersSent && !err.handled) {
            sendJson(res, err.statusCode || 400, { error: err.message });
          }
          return;
        }

        if (!body || typeof body !== 'object' || Array.isArray(body)) {
          sendJson(res, 400, { error: 'Invalid JSON request body: expected an object' });
          return;
        }

        const requestedMode =
          typeof body.engineMode === 'string' && body.engineMode.trim()
            ? body.engineMode.trim().toLowerCase()
            : '';
        const forceHeuristic = body.forceHeuristic === true || body.forceHeuristic === 'true';

        if (forceHeuristic || (requestedMode && requestedMode !== 'gemini')) {
          sendJson(res, 400, { error: 'Only Gemini API mode is enabled on this application.' });
          return;
        }

        if (body.image !== undefined && typeof body.image !== 'string') {
          sendJson(res, 400, { error: 'Invalid image field: expected base64 string or data URL' });
          return;
        }

        const hasSampleId = typeof body.sampleId === 'string' && body.sampleId.trim().length > 0;
        const strippedImage =
          typeof body.image === 'string'
            ? body.image.replace(/^data:image\/[^;]+;base64,/i, '').trim()
            : '';
        const hasImage = strippedImage.length > 0;

        if (body.image !== undefined && !hasSampleId && !hasImage) {
          sendJson(res, 400, {
            error: 'Invalid or empty base64 image payload'
          });
          return;
        }

        if (!hasSampleId && !hasImage) {
          sendJson(res, 400, { error: 'Please upload a photo or choose a sample location.' });
          return;
        }

        let imageBase64 = null;
        let sampleMeta = null;

        if (hasSampleId) {
          sampleMeta = getSampleById(body.sampleId);
          if (!sampleMeta) {
            sendJson(res, 400, { error: `Unknown sample location: "${body.sampleId}"` });
            return;
          }
          if (hasImage) {
            imageBase64 = body.image;
          } else {
            try {
              imageBase64 = loadSampleImageBase64(body.sampleId);
            } catch (err) {
              sendJson(res, 500, { error: `Failed to load sample photo: ${err.message}` });
              return;
            }
          }
        } else {
          imageBase64 = body.image;
        }

        const anchorHint =
          typeof body.anchorHint === 'string' && body.anchorHint.trim()
            ? body.anchorHint.trim()
            : undefined;

        const parsedRatio = parsePositiveFinite(body.submersionRatio);
        const parsedRatioHint = parsePositiveFinite(body.submersionRatioHint);

        const corridorId =
          typeof body.corridorId === 'string' && body.corridorId.trim()
            ? body.corridorId.trim()
            : undefined;
        const locationLabel =
          typeof body.locationLabel === 'string' && body.locationLabel.trim()
            ? body.locationLabel.trim()
            : undefined;
        const coordinates =
          body.coordinates && typeof body.coordinates === 'object' ? body.coordinates : undefined;
        const privacyRedacted =
          body.privacyRedacted === true || body.privacyRedacted === 'true';
        const rulerCalibration =
          body.rulerCalibration && typeof body.rulerCalibration === 'object'
            ? body.rulerCalibration
            : undefined;
        const language =
          typeof body.language === 'string' && body.language.trim().toLowerCase() === 'kn'
            ? 'kn'
            : 'en';

        let clientClosed = false;
        const writeSse = (eventName, payload) => {
          if (clientClosed || res.writableEnded) return;
          res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
        };

        if (isStream) {
          req.on('close', () => {
            clientClosed = true;
          });
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
            'Access-Control-Allow-Origin': '*'
          });
        }

        try {
          const result = await analyzeFloodImage({
            imageBase64,
            sampleMeta,
            anchorHint,
            submersionRatio: parsedRatio !== null ? parsedRatio : undefined,
            submersionRatioHint:
              parsedRatioHint !== null
                ? parsedRatioHint
                : parsedRatio !== null
                ? parsedRatio
                : undefined,
            rulerCalibration,
            language,
            engineMode: 'gemini',
            onPartialResult: isStream
              ? (partialResult, agentName) => {
                  partialResult.privacyRedacted = privacyRedacted;
                  partialResult.rulerCalibrated = Boolean(rulerCalibration);
                  if (sampleMeta) {
                    partialResult.location = sampleMeta.location;
                    partialResult.ward = sampleMeta.ward;
                    partialResult.coordinates = sampleMeta.coordinates;
                  }
                  writeSse('partial', { agent: agentName, data: partialResult });
                }
              : null
          });

          const geoFeature = await geoJsonStore.recordAnalysis(result, {
            sampleMeta,
            hasCustomImage: hasImage,
            corridorId,
            locationLabel,
            coordinates,
            privacyRedacted,
            rulerCalibrated: Boolean(rulerCalibration)
          });

          if (geoFeature) {
            result.geojsonFeatureId = geoFeature.id;
            result.location = geoFeature.properties.location;
            result.ward = geoFeature.properties.ward;
            result.coordinates = {
              lat: geoFeature.geometry.coordinates[1],
              lng: geoFeature.geometry.coordinates[0]
            };
            result.terrain = geoFeature.properties.terrain;
            result.clusterStats = geoFeature.properties.clusterStats;
            result.verificationStatus = geoFeature.properties.verificationStatus;
            result.outlierReason = geoFeature.properties.outlierReason;
          }
          result.privacyRedacted = privacyRedacted;
          result.rulerCalibrated = Boolean(rulerCalibration);

          if (isStream) {
            writeSse('done', result);
            if (!res.writableEnded) res.end();
          } else {
            sendJson(res, 200, result);
          }
        } catch (err) {
          const status = toSafeApiErrorStatus(err && err.statusCode);
          const message = err && err.message ? err.message : 'Flood analysis failed.';
          if (isStream) {
            writeSse('error', { error: message, statusCode: status });
            if (!res.writableEnded) res.end();
          } else {
            sendJson(res, status, { error: message });
          }
        }
        return;
      }

      // POST /api/analyze-crops (Two-Pass Close-Up verification — Gemini only)
      if (pathname === '/api/analyze-crops') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use POST for /api/analyze-crops' });
          return;
        }

        let body;
        try {
          body = await readJsonBody(req, res);
        } catch (err) {
          if (!res.headersSent && !err.handled) {
            sendJson(res, err.statusCode || 400, { error: err.message });
          }
          return;
        }

        if (!body || typeof body !== 'object' || Array.isArray(body) || !body.primaryAnalysis) {
          sendJson(res, 400, { error: 'Invalid request body: expected primaryAnalysis and crops' });
          return;
        }

        const requestedMode =
          typeof body.engineMode === 'string' && body.engineMode.trim()
            ? body.engineMode.trim().toLowerCase()
            : '';
        if (requestedMode && requestedMode !== 'gemini') {
          sendJson(res, 400, { error: 'Only Gemini API mode is enabled on this application.' });
          return;
        }

        try {
          const refined = await analyzeZoomedCrops({
            crops: body.crops,
            primaryAnalysis: body.primaryAnalysis,
            engineMode: 'gemini'
          });

          if (refined.twoPassApplied) {
            const geoFeature = await geoJsonStore.recordAnalysis(refined, {
              sampleMeta: refined.sampleId ? getSampleById(refined.sampleId) : null,
              hasCustomImage: true,
              corridorId: body.corridorId,
              coordinates: body.coordinates,
              privacyRedacted: Boolean(refined.privacyRedacted)
            });
            if (geoFeature) {
              refined.geojsonFeatureId = geoFeature.id;
              refined.terrain = geoFeature.properties.terrain;
              refined.clusterStats = geoFeature.properties.clusterStats;
              refined.verificationStatus = geoFeature.properties.verificationStatus;
              refined.outlierReason = geoFeature.properties.outlierReason;
            }
          }

          sendJson(res, 200, refined);
        } catch (err) {
          const status = toSafeApiErrorStatus(err && err.statusCode);
          sendJson(res, status, { error: err && err.message ? err.message : 'Close-up verification failed.' });
        }
        return;
      }

      // POST /api/reports/reset (Clear local persisted live incidents)
      if (pathname === '/api/reports/reset') {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'Method Not Allowed: Use POST for /api/reports/reset' });
          return;
        }
        const resetResult = geoJsonStore.resetLiveIncidents();
        sendJson(res, 200, { ok: true, ...resetResult });
        return;
      }

      // Unrecognized /api route
      sendJson(res, 404, { error: `API endpoint not found: ${pathname}` });
      return;
    }

    // Expose Firebase client configuration generated by ProvisionFirebase
    if (pathname === '/firebase-applet-config.json') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
      fs.readFile(cfgPath, 'utf8', (err, content) => {
        if (err) {
          sendJson(res, 404, { error: 'Firebase configuration not found' });
          return;
        }
        try {
          const parsed = JSON.parse(content);
          sendJson(res, 200, parsed, 'application/json; charset=utf-8', {
            'Cache-Control': 'no-cache'
          });
        } catch {
          sendJson(res, 500, { error: 'Invalid Firebase configuration file' });
        }
      });
      return;
    }

    // --- Static File Routes ---
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method Not Allowed' });
      return;
    }

    serveStaticFile(req, res, pathname, rawPath);
  });

  return server;
}

/**
 * Start HTTP server on specified port (or ephemeral 0)
 */
async function startServer(port = 3000, options = {}) {
  const isBlank =
    port === undefined ||
    port === null ||
    typeof port === 'boolean' ||
    typeof port === 'object' ||
    (typeof port !== 'number' && typeof port !== 'string') ||
    String(port).trim() === '';
  const parsedPort = isBlank ? Number.NaN : Number(port);
  const targetPort =
    !isBlank && Number.isInteger(parsedPort) && parsedPort >= 0 && parsedPort <= 65535
      ? parsedPort
      : 3000;
  const server = createServer(options);
  const listenHost = options && options.host ? options.host : '0.0.0.0';

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      reject(err);
    };
    server.once('error', onError);
    server.listen(targetPort, listenHost, () => {
      server.removeListener('error', onError);
      resolve();
    });
  });

  const addr = server.address();
  const boundPort = addr && typeof addr === 'object' ? addr.port : targetPort;
  const url = `http://127.0.0.1:${boundPort}`;

  return {
    server,
    port: boundPort,
    url
  };
}

// Auto-run if invoked directly via CLI
if (require.main === module) {
  const cliPort = Number(process.env.PORT) || 3000;
  startServer(cliPort, { persist: true, enableLiveElevation: true })
    .then(({ url }) => {
      console.log(`HydroWatch Flood Analyzer running at: ${url}`);
      console.log(`Emergency Command Center: ${url}/`);
      console.log(`API Endpoints: ${url}/api/health | ${url}/api/samples | ${url}/api/models | ${url}/api/hazards.geojson`);
    })
    .catch((err) => {
      console.error(`Failed to start HydroWatch server: ${err.message}`);
      process.exit(1);
    });
}

module.exports = {
  createServer,
  startServer,
  PUBLIC_DIR,
  MIME_TYPES
};
