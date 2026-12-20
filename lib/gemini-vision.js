'use strict';

/**
 * gemini-vision.js
 * Server-side Google Gemini API flood vision analyzer powered by @google/genai.
 * Exclusively uses server-side GEMINI_API_KEY and Gemini 4 Flash (gemini-4-hydrogen).
 */

const { GoogleGenAI, Type, ThinkingLevel } = require('@google/genai');

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const MAX_TRANSIENT_RETRIES = 2;
const FAST_THINKING_LEVEL = (ThinkingLevel && ThinkingLevel.LOW) || 'LOW';

let cachedClient = null;
let cachedApiKey = null;

function getGeminiClient() {
  const apiKey = typeof process.env.GEMINI_API_KEY === 'string'
    ? process.env.GEMINI_API_KEY.trim()
    : '';
  if (!apiKey) {
    const err = new Error(
      'Gemini API key is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets and try again.'
    );
    err.statusCode = 500;
    throw err;
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

function detectMimeType(cleanBase64, rawInput = '') {
  const headerMatch = /^data:(image\/[a-zA-Z0-9+.-]+);base64,/i.exec(String(rawInput || ''));
  if (headerMatch && headerMatch[1]) {
    return headerMatch[1].toLowerCase();
  }
  if (cleanBase64.startsWith('/9j/')) return 'image/jpeg';
  if (cleanBase64.startsWith('iVBOR')) return 'image/png';
  if (cleanBase64.startsWith('UklGR')) return 'image/webp';
  return 'image/jpeg';
}

const SCHEMA_TYPE_MAP = {
  object: Type.OBJECT,
  array: Type.ARRAY,
  string: Type.STRING,
  number: Type.NUMBER,
  integer: Type.INTEGER,
  boolean: Type.BOOLEAN
};

function buildGeminiResponseSchema(visionSchema) {
  if (Array.isArray(visionSchema)) {
    return visionSchema.map(buildGeminiResponseSchema);
  }
  if (!visionSchema || typeof visionSchema !== 'object') {
    return visionSchema;
  }
  const out = {};
  for (const [k, v] of Object.entries(visionSchema)) {
    if (k === 'additionalProperties') continue;
    if (k === 'type' && typeof v === 'string') {
      const mapped = SCHEMA_TYPE_MAP[v.toLowerCase()];
      out[k] = mapped || v;
    } else {
      out[k] = buildGeminiResponseSchema(v);
    }
  }
  return out;
}

function classifyGeminiError(err) {
  const rawMessage = err && err.message ? String(err.message) : 'Unknown Gemini API error';
  const status = Number(err && (err.status || err.statusCode || err.code));

  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(rawMessage)) {
    const e = new Error('The configured Gemini API key appears invalid. Please check Settings > Secrets.');
    e.statusCode = 400;
    return e;
  }
  if (status === 401 || status === 403 || /PERMISSION_DENIED/i.test(rawMessage)) {
    const e = new Error('Gemini API access was denied. Please verify your API key in Settings > Secrets.');
    e.statusCode = 401;
    return e;
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate/i.test(rawMessage)) {
    const e = new Error('Gemini API is temporarily busy or reached its rate limit. Please wait a moment and try again.');
    e.statusCode = 429;
    return e;
  }
  if (status === 404 || /NOT_FOUND/i.test(rawMessage)) {
    const e = new Error(`Gemini model (${DEFAULT_GEMINI_MODEL}) was not found. Please try again later.`);
    e.statusCode = 500;
    return e;
  }
  if (err && (err.name === 'AbortError' || err.name === 'TimeoutError' || /timeout|timed out/i.test(rawMessage))) {
    const e = new Error('Gemini took too long to respond. Please try again.');
    e.statusCode = 408;
    return e;
  }

  const e = new Error(`Could not analyze the photo with Gemini right now (${rawMessage.slice(0, 180)}). Please try again.`);
  e.statusCode = status === 400 || status === 401 || status === 429 ? status : 500;
  return e;
}

function isRetryableError(err) {
  const status = Number(err && (err.status || err.statusCode));
  if (status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = err && err.message ? String(err.message) : '';
  return /ECONNRESET|ETIMEDOUT|fetch failed|temporarily unavailable|overloaded/i.test(msg);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Analyze a flood image using Google Gemini API via @google/genai SDK (structured JSON).
 */
async function analyzeImageWithGemini(base64Image, {
  model = DEFAULT_GEMINI_MODEL,
  systemPrompt = '',
  userPrompt = 'Analyze this urban flood photo. Return valid JSON matching the schema.',
  visionSchema = null,
  rawImageInput = '',
  thinkingLevel = FAST_THINKING_LEVEL,
  maxRetries = MAX_TRANSIENT_RETRIES
} = {}) {
  const ai = getGeminiClient();

  const cleanBase64 = String(base64Image || '')
    .replace(/^data:image\/[^;]+;base64,/i, '')
    .trim();
  if (!cleanBase64) {
    const err = new Error('Please upload or select a flood photo before running analysis.');
    err.statusCode = 400;
    throw err;
  }

  const effectiveModel = typeof model === 'string' && model.trim() ? model.trim() : DEFAULT_GEMINI_MODEL;
  const mimeType = detectMimeType(cleanBase64, rawImageInput);

  const config = {
    responseMimeType: 'application/json'
  };
  if (thinkingLevel) {
    config.thinkingConfig = { thinkingLevel };
  }
  if (systemPrompt) {
    config.systemInstruction = systemPrompt;
  }
  if (visionSchema && typeof visionSchema === 'object') {
    config.responseSchema = buildGeminiResponseSchema(visionSchema);
  }

  const imagePart = {
    inlineData: {
      mimeType,
      data: cleanBase64
    }
  };
  const textPart = {
    text: userPrompt
  };

  let lastErr = null;
  let response = null;
  const retryLimit = Number.isInteger(maxRetries) && maxRetries >= 0 ? maxRetries : MAX_TRANSIENT_RETRIES;

  for (let attempt = 0; attempt <= retryLimit; attempt += 1) {
    try {
      response = await ai.models.generateContent({
        model: effectiveModel,
        contents: { parts: [imagePart, textPart] },
        config
      });
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      if (attempt < retryLimit && isRetryableError(err)) {
        await sleep(350 * Math.pow(2, attempt));
        continue;
      }
      throw classifyGeminiError(err);
    }
  }

  if (lastErr || !response) {
    throw classifyGeminiError(lastErr || new Error('Empty response from Gemini API'));
  }

  const partText = typeof response.text === 'string' ? response.text.trim() : '';
  if (!partText) {
    const err = new Error('Gemini returned an empty result for this photo. Please try again.');
    err.statusCode = 500;
    throw err;
  }

  const cleanedJson = partText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed;
  try {
    parsed = JSON.parse(cleanedJson);
  } catch (err) {
    const parseErr = new Error(`Could not read the analysis response from Gemini (${err.message}). Please try again.`);
    parseErr.statusCode = 500;
    throw parseErr;
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const shapeErr = new Error('Gemini returned an unexpected response format. Please try again.');
    shapeErr.statusCode = 500;
    throw shapeErr;
  }

  return parsed;
}

module.exports = {
  DEFAULT_GEMINI_MODEL,
  FAST_THINKING_LEVEL,
  detectMimeType,
  buildGeminiResponseSchema,
  analyzeImageWithGemini
};
