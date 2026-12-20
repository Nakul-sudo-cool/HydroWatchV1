/**
 * test/unit_m4_alerts_i18n.js
 * Verification suite for City Alerts, WhatsApp/SMS/PNG Warning Card, English/Kannada i18n,
 * Safe Routes community flood sync, and server config endpoint.
 * Run: node test/unit_m4_alerts_i18n.js
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT_DIR = path.resolve(__dirname, '..');
const HTML_PATH = path.join(ROOT_DIR, 'public', 'index.html');
const CSS_PATH = path.join(ROOT_DIR, 'public', 'style.css');
const ALERTS_JS_PATH = path.join(ROOT_DIR, 'public', 'city-alerts.js');
const SAFE_ROUTES_JS_PATH = path.join(ROOT_DIR, 'public', 'safe-routes.js');
const APP_JS_PATH = path.join(ROOT_DIR, 'public', 'app.js');

const i18n = require(path.join(ROOT_DIR, 'public', 'i18n.js'));
const warningCard = require(path.join(ROOT_DIR, 'public', 'warning-card.js'));
const safeRoutes = require(SAFE_ROUTES_JS_PATH);
const vision = require(path.join(ROOT_DIR, 'lib', 'ollama-vision.js'));
const { startServer } = require(path.join(ROOT_DIR, 'server.js'));

let passed = 0;
let failed = 0;

async function runTest(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error(err && err.stack ? err.stack : err);
  }
}

function createCanvasMock() {
  const calls = [];
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    clearRect() {},
    fillRect(x, y, w, h) { calls.push({ op: 'fillRect', x, y, w, h }); },
    strokeRect() {},
    createLinearGradient() { return gradient; },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    measureText(t) { return { width: String(t).length * 10 }; },
    fillText(text, x, y) { calls.push({ op: 'fillText', text, x, y }); }
  };
  return {
    width: 0,
    height: 0,
    calls,
    getContext(kind) {
      return kind === '2d' ? ctx : null;
    }
  };
}

function requestJson(port, urlPath) {
  return new Promise((resolve, reject) => {
    http
      .get({ hostname: '127.0.0.1', port, path: urlPath }, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(body) });
          } catch (err) {
            resolve({ status: res.statusCode, raw: body, parseError: err });
          }
        });
      })
      .on('error', reject);
  });
}

async function main() {
  await runTest('English & Kannada i18n dictionary parity and dynamic translators', () => {
    const enKeys = Object.keys(i18n.TEXT_MAP.en).sort();
    const knKeys = Object.keys(i18n.TEXT_MAP.kn).sort();
    assert.deepEqual(enKeys, knKeys, 'English and Kannada dictionaries must share identical keys');

    assert.equal(i18n.t('navAlerts', 'en'), 'City Alerts');
    assert.equal(i18n.t('navAlerts', 'kn'), 'ನಗರ ಎಚ್ಚರಿಕೆಗಳು');
    assert.equal(i18n.getSeveritySimpleLabel(3, 'en'), 'High Risk');
    assert.equal(i18n.getSeveritySimpleLabel(3, 'kn'), 'ಹೆಚ್ಚು ಅಪಾಯ');
    assert.equal(i18n.getEverydayDepthLabel(42, 'en'), 'Knee-deep water');
    assert.equal(i18n.getEverydayDepthLabel(42, 'kn'), 'ಮೊಣಕಾಲಿನ ಮಟ್ಟದ ನೀರು');
    assert.equal(i18n.getVehicleStatusLabel('IMPASSABLE', 'kn'), 'ಪ್ರವೇಶಿಸಬೇಡಿ');
    assert.equal(i18n.getVehicleDisplayName('two-wheelers', 'Scooters', 'kn'), 'ಸ್ಕೂಟರ್ ಮತ್ತು ಬೈಕ್‌ಗಳು');

    assert.equal(i18n.setLang('kn'), 'kn');
    assert.equal(i18n.getLang(), 'kn');
    assert.equal(i18n.setLang('en'), 'en');
  });

  await runTest('WhatsApp & SMS Warning Card builds bilingual share links and 1080x1350 PNG poster', () => {
    const sampleReport = {
      location: 'Silk Board Junction (ORR)',
      ward: 'BTM Layout (Ward 176)',
      lat: 12.9177,
      lng: 77.6238,
      depthCm: 38,
      severityTier: 3,
      summary: 'Service road waterlogged above scooter silencers.'
    };

    const enMsg = warningCard.buildWarningMessage(sampleReport, {
      lang: 'en',
      landmarkNote: 'Near Silk Board flyover loop'
    });
    assert.ok(enMsg.includes('Silk Board Junction (ORR)'));
    assert.ok(enMsg.includes('~38 cm'));
    assert.ok(enMsg.includes('Near Silk Board flyover loop'));
    assert.ok(enMsg.includes('https://maps.google.com/?q=12.91770,77.62380'));

    const knMsg = warningCard.buildWarningMessage(sampleReport, { lang: 'kn' });
    assert.ok(knMsg.includes('ಹೈಡ್ರೋವಾಚ್ ಪ್ರವಾಹ ಎಚ್ಚರಿಕೆ'));
    assert.ok(knMsg.includes('~38 cm'));
    assert.ok(knMsg.includes('ಹೆಚ್ಚು ಅಪಾಯ'));

    const links = warningCard.buildShareLinks(enMsg);
    assert.ok(links.whatsappUrl.startsWith('https://wa.me/?text='));
    assert.ok(links.smsUrl.startsWith('sms:?&body='));
    assert.ok(decodeURIComponent(links.whatsappUrl.split('=')[1]).includes('Silk Board Junction'));

    const canvas = createCanvasMock();
    warningCard.renderWarningCardCanvas(canvas, sampleReport, { lang: 'kn', landmarkNote: 'Metro pillar 42' });
    assert.equal(canvas.width, 1080);
    assert.equal(canvas.height, 1350);
    assert.ok(canvas.calls.some((c) => c.op === 'fillText' && String(c.text).includes('~38 cm')));
    assert.ok(canvas.calls.some((c) => c.op === 'fillText' && String(c.text).includes('ಹೈಡ್ರೋವಾಚ್')));
  });

  await runTest('Gemini sub-agent prompts support Kannada (kn) mode cleanly', () => {
    const safetyEn = vision.buildSafetyAgentPrompt('en');
    const safetyKn = vision.buildSafetyAgentPrompt('kn');
    const spatialKn = vision.buildSpatialAgentPrompt('kn');

    assert.ok(!safetyEn.includes('ಕನ್ನಡ'));
    assert.ok(safetyKn.includes('Kannada') && safetyKn.includes('ಕನ್ನಡ'));
    assert.ok(spatialKn.includes('Kannada') && spatialKn.includes('ಕನ್ನಡ'));
  });

  await runTest('HTML, CSS, and JS DOM IDs match cleanly across Flood Checker, Safe Routes, City Alerts, and BBMP', () => {
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    const css = fs.readFileSync(CSS_PATH, 'utf8');
    const alertsJs = fs.readFileSync(ALERTS_JS_PATH, 'utf8');
    const routesJs = fs.readFileSync(SAFE_ROUTES_JS_PATH, 'utf8');
    const appJs = fs.readFileSync(APP_JS_PATH, 'utf8');

    for (const scriptFile of [appJs, routesJs, alertsJs]) {
      const idMatches = [...scriptFile.matchAll(/document\.getElementById\(['"]([^'"]+)['"]\)/g)];
      for (const m of idMatches) {
        const id = m[1];
        assert.ok(
          html.includes(`id="${id}"`),
          `Missing DOM id="${id}" in public/index.html`
        );
      }
    }

    assert.ok(html.includes('id="city-alerts-section"'));
    assert.ok(html.includes('id="nav-tab-alerts"'));
    assert.ok(html.includes('id="lang-btn-en"') && html.includes('id="lang-btn-kn"'));
    assert.ok(html.includes('id="share-whatsapp-link"') && html.includes('id="share-sms-link"'));

    assert.ok(css.includes('.lang-toggle-btn.is-active'));
    assert.ok(css.includes('.alerts-workspace-grid'));
    assert.ok(css.includes('.city-alert-card'));
    assert.ok(css.includes('.btn-whatsapp') && css.includes('.btn-sms'));
  });

  await runTest('Safe Routes evaluates flood exposure accurately against community flood zones', () => {
    const pathPts = [
      { lat: 12.9177, lng: 77.6238 },
      { lat: 12.9250, lng: 77.6300 }
    ];
    const activeZones = [
      { id: 'live-1', name: 'Silk Board Junction', lat: 12.9178, lng: 77.6239, depthCm: 36, radiusM: 380 }
    ];
    const exposure = safeRoutes.evaluateRouteFloodExposure(pathPts, activeZones);
    assert.equal(exposure.status, 'flooded');
    assert.equal(exposure.hits.length, 1);

    const clearExposure = safeRoutes.evaluateRouteFloodExposure(
      [{ lat: 13.0200, lng: 77.5900 }],
      activeZones
    );
    assert.equal(clearExposure.status, 'clear');
  });

  await runTest('Express server serves /firebase-applet-config.json safely without private secrets', async () => {
    const started = await startServer(0, { host: '127.0.0.1' });
    try {
      const port = started.port;
      const res = await requestJson(port, '/firebase-applet-config.json');
      assert.equal(res.status, 200);
      assert.ok(res.data && res.data.projectId);
      assert.ok(res.data.firestoreDatabaseId);
      assert.equal(res.data.privateKey, undefined);
    } finally {
      await new Promise((resolve) => started.server.close(resolve));
    }
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main();
