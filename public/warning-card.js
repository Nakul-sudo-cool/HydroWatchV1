/**
 * public/warning-card.js
 * HydroWatch One-Click WhatsApp & SMS Warning Card Builder + 1080x1350 PNG Poster Renderer
 * Dual-mode classic script: runs in browsers as window.HydroWatchWarningCard and in Node CommonJS.
 */
(function (root) {
  'use strict';

  function getI18n() {
    if (root && root.HydroWatchI18n) return root.HydroWatchI18n;
    if (typeof require === 'function') {
      try {
        return require('./i18n.js');
      } catch {
        return null;
      }
    }
    return null;
  }

  function toNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function getTierColors(tier) {
    const t = Math.min(4, Math.max(1, Math.round(toNum(tier, 2))));
    if (t === 1) return { primary: '#047857', bright: '#10b981', tint: '#ecfdf5', border: '#6ee7b7' };
    if (t === 2) return { primary: '#b45309', bright: '#f59e0b', tint: '#fffbeb', border: '#fcd34d' };
    if (t === 3) return { primary: '#dc2626', bright: '#f43f5e', tint: '#fff1f2', border: '#fda4af' };
    return { primary: '#be123c', bright: '#e11d48', tint: '#ffe4e6', border: '#fb7185' };
  }

  function summarizeVehiclesFromReport(report, lang) {
    const i18n = getI18n();
    const depthCm = toNum(report && report.depthCm, 0);

    // Build normalized list from vehicleClearance or passableFor / impassableFor arrays
    if (report && Array.isArray(report.vehicleClearance) && report.vehicleClearance.length > 0) {
      return report.vehicleClearance.map((v) => ({
        id: v.id || v.category || 'sedans',
        name: i18n ? i18n.getVehicleDisplayName(v.id, v.vehicle, lang) : v.vehicle,
        status: String(v.status || 'CAUTION').toUpperCase(),
        statusLabel: i18n ? i18n.getVehicleStatusLabel(v.status, lang) : v.status
      }));
    }

    const twoW = depthCm <= 15 ? 'PASSABLE' : depthCm <= 20 ? 'CAUTION' : 'IMPASSABLE';
    const cars = depthCm <= 20 ? 'PASSABLE' : depthCm <= 30 ? 'CAUTION' : 'IMPASSABLE';
    const suvs = depthCm <= 40 ? 'PASSABLE' : depthCm <= 60 ? 'CAUTION' : 'IMPASSABLE';
    const bus = depthCm <= 50 ? 'PASSABLE' : depthCm <= 80 ? 'CAUTION' : 'IMPASSABLE';

    const list = [
      { id: 'two-wheelers', status: twoW },
      { id: 'sedans', status: cars },
      { id: 'SUVs', status: suvs },
      { id: 'buses/trucks', status: bus }
    ];
    return list.map((item) => ({
      id: item.id,
      name: i18n ? i18n.getVehicleDisplayName(item.id, item.id, lang) : item.id,
      status: item.status,
      statusLabel: i18n ? i18n.getVehicleStatusLabel(item.status, lang) : item.status
    }));
  }

  function buildWarningMessage(report, options) {
    const opts = options || {};
    const i18n = getI18n();
    const lang = opts.lang === 'kn' ? 'kn' : 'en';
    const r = report || {};

    const location = (r.location && String(r.location).trim()) || (lang === 'kn' ? 'ಬೆಂಗಳೂರು ರಸ್ತೆ' : 'Bengaluru Road');
    const ward = r.ward && String(r.ward).trim() ? String(r.ward).trim() : '';
    const landmark = (opts.landmarkNote !== undefined ? opts.landmarkNote : r.landmarkNote) || '';
    const cleanLandmark = String(landmark).trim();
    const depthCm = Math.round(toNum(r.depthCm, 0));
    const depthFt = (depthCm / 30.48).toFixed(1);
    const tier = toNum(r.severityTier ?? (r.severity && r.severity.tier), depthCm >= 60 ? 4 : depthCm >= 30 ? 3 : depthCm >= 10 ? 2 : 1);

    const depthLabel = i18n
      ? i18n.getEverydayDepthLabel(depthCm, lang)
      : `${depthCm} cm`;
    const riskLabel = i18n
      ? i18n.getSeveritySimpleLabel(tier, lang)
      : (r.severityLevel || 'Moderate Risk');

    const vehicles = summarizeVehiclesFromReport(r, lang);
    const blocked = vehicles.filter((v) => v.status === 'IMPASSABLE').map((v) => v.name);
    const caution = vehicles.filter((v) => v.status === 'CAUTION').map((v) => v.name);
    const safe = vehicles.filter((v) => v.status === 'PASSABLE').map((v) => v.name);

    const lat = toNum(r.lat ?? (r.coordinates && r.coordinates.lat), null);
    const lng = toNum(r.lng ?? (r.coordinates && r.coordinates.lng), null);
    const mapLink = Number.isFinite(lat) && Number.isFinite(lng)
      ? `https://maps.google.com/?q=${lat.toFixed(5)},${lng.toFixed(5)}`
      : '';

    const hazards = Array.isArray(r.secondaryHazards) ? r.secondaryHazards.slice(0, 2) : [];
    const summaryText = (r.summary || r.visualObservations || '').trim();

    if (lang === 'kn') {
      const lines = [
        `🚨 *ಹೈಡ್ರೋವಾಚ್ ಪ್ರವಾಹ ಎಚ್ಚರಿಕೆ — ಬೆಂಗಳೂರು*`,
        `📍 *ಸ್ಥಳ:* ${location}${ward ? ` (${ward})` : ''}`,
        cleanLandmark ? `🧭 *ಗುರುತು:* ${cleanLandmark}` : null,
        `🌊 *ನೀರಿನ ಆಳ:* ~${depthCm} cm (~${depthFt} ಅಡಿ) — ${depthLabel}`,
        `⚠️ *ಅಪಾಯದ ಮಟ್ಟ:* ${riskLabel}`,
        blocked.length > 0 ? `🚫 *ಹೋಗಬಾರದ ವಾಹನಗಳು:* ${blocked.join(', ')}` : null,
        caution.length > 0 ? `⚡ *ನಿಧಾನವಾಗಿ ಚಲಿಸಿ:* ${caution.join(', ')}` : null,
        safe.length > 0 ? `✅ *ಸುರಕ್ಷಿತ ವಾಹನಗಳು:* ${safe.join(', ')}` : null,
        hazards.length > 0 ? `🛑 *ಎಚ್ಚರಿಕೆ:* ${hazards.join('; ')}` : (summaryText ? `ℹ️ *ವಿವರ:* ${summaryText}` : null),
        mapLink ? `🗺️ *ನಕ್ಷೆ ಸ್ಥಳ:* ${mapLink}` : null,
        `ದಯವಿಟ್ಟು ಸುರಕ್ಷಿತ ಪರ್ಯಾಯ ಮಾರ್ಗವನ್ನು ಬಳಸಿ.`
      ];
      return lines.filter(Boolean).join('\n');
    }

    const lines = [
      `🚨 *HydroWatch Flood Warning — Bengaluru*`,
      `📍 *Location:* ${location}${ward ? ` (${ward})` : ''}`,
      cleanLandmark ? `🧭 *Landmark:* ${cleanLandmark}` : null,
      `🌊 *Water Depth:* ~${depthCm} cm (~${depthFt} ft) — ${depthLabel}`,
      `⚠️ *Road Risk:* ${riskLabel}`,
      blocked.length > 0 ? `🚫 *Do Not Enter:* ${blocked.join(', ')}` : null,
      caution.length > 0 ? `⚡ *Drive Slowly:* ${caution.join(', ')}` : null,
      safe.length > 0 ? `✅ *Safe to Pass:* ${safe.join(', ')}` : null,
      hazards.length > 0 ? `🛑 *Watch Out:* ${hazards.join('; ')}` : (summaryText ? `ℹ️ *Update:* ${summaryText}` : null),
      mapLink ? `🗺️ *Map Pin:* ${mapLink}` : null,
      `Avoid flooded underpasses and take an alternate route.`
    ];
    return lines.filter(Boolean).join('\n');
  }

  function buildShareLinks(messageText) {
    const encoded = encodeURIComponent(String(messageText || '').trim());
    return {
      whatsappUrl: `https://wa.me/?text=${encoded}`,
      smsUrl: `sms:?&body=${encoded}`
    };
  }

  function wrapLines(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const w of words) {
      const candidate = current ? `${current} ${w}` : w;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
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
  }

  function renderWarningCardCanvas(canvas, report, options) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const opts = options || {};
    const lang = opts.lang === 'kn' ? 'kn' : 'en';
    const i18n = getI18n();
    const r = report || {};

    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    const depthCm = Math.round(toNum(r.depthCm, 0));
    const depthFt = (depthCm / 30.48).toFixed(1);
    const tier = toNum(r.severityTier ?? (r.severity && r.severity.tier), depthCm >= 60 ? 4 : depthCm >= 30 ? 3 : depthCm >= 10 ? 2 : 1);
    const palette = getTierColors(tier);
    const location = (r.location && String(r.location).trim()) || 'Bengaluru Flood Zone';
    const ward = r.ward && String(r.ward).trim() ? String(r.ward).trim() : '';
    const landmark = String((opts.landmarkNote !== undefined ? opts.landmarkNote : r.landmarkNote) || '').trim();

    const fontStack = lang === 'kn'
      ? '"Noto Sans Kannada", "Plus Jakarta Sans", system-ui, sans-serif'
      : '"Plus Jakarta Sans", system-ui, sans-serif';
    const displayFont = lang === 'kn'
      ? '"Noto Sans Kannada", "Bricolage Grotesque", system-ui, sans-serif'
      : '"Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif';

    // Pure white bright canvas background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    // Subtle top ambient gradient
    const bgGrad = ctx.createLinearGradient(0, 0, W, 380);
    bgGrad.addColorStop(0, '#eef6ff');
    bgGrad.addColorStop(1, '#ffffff');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, 380);

    // Top bright severity bar
    ctx.fillStyle = palette.bright;
    ctx.fillRect(0, 0, W, 22);

    // Header brand + severity pill
    ctx.fillStyle = '#0066ff';
    ctx.font = `700 28px ${displayFont}`;
    ctx.fillText(
      lang === 'kn' ? 'ಹೈಡ್ರೋವಾಚ್ ಬೆಂಗಳೂರು · ಪ್ರವಾಹ ಎಚ್ಚರಿಕೆ' : 'HYDROWATCH BENGALURU · FLOOD WARNING',
      64,
      92
    );

    const riskText = i18n ? i18n.getSeveritySimpleLabel(tier, lang) : 'Flood Risk';
    ctx.font = `700 26px ${fontStack}`;
    const pillW = Math.max(210, ctx.measureText(riskText).width + 64);
    ctx.fillStyle = palette.tint;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, W - 64 - pillW, 56, pillW, 54, 27);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = palette.primary;
    ctx.fillText(riskText, W - 64 - pillW + 32, 92);

    // Location Headline
    ctx.fillStyle = '#0b1526';
    ctx.font = `700 46px ${displayFont}`;
    const locLines = wrapLines(ctx, location, W - 128).slice(0, 2);
    let cursorY = 175;
    for (const line of locLines) {
      ctx.fillText(line, 64, cursorY);
      cursorY += 56;
    }

    if (ward || landmark) {
      ctx.fillStyle = '#536882';
      ctx.font = `600 26px ${fontStack}`;
      const subText = [ward, landmark].filter(Boolean).join(' · ');
      const subLines = wrapLines(ctx, subText, W - 128).slice(0, 2);
      for (const line of subLines) {
        ctx.fillText(line, 64, cursorY + 6);
        cursorY += 36;
      }
    }

    // Main Water Depth Box
    const heroY = Math.max(325, cursorY + 24);
    ctx.fillStyle = palette.tint;
    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 64, heroY, W - 128, 250, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = palette.primary;
    ctx.font = `700 26px ${fontStack}`;
    ctx.fillText(
      lang === 'kn' ? 'ಅಂದಾಜು ನೀರಿನ ಆಳ' : 'ESTIMATED WATER DEPTH',
      104,
      heroY + 56
    );

    ctx.fillStyle = '#0b1526';
    ctx.font = `700 104px "JetBrains Mono", monospace`;
    ctx.fillText(`~${depthCm} cm`, 104, heroY + 168);

    const depthLabel = i18n ? i18n.getEverydayDepthLabel(depthCm, lang) : `${depthCm} cm`;
    ctx.fillStyle = palette.primary;
    ctx.font = `700 34px ${fontStack}`;
    ctx.fillText(depthLabel, 540, heroY + 136);

    ctx.fillStyle = '#536882';
    ctx.font = `600 26px ${fontStack}`;
    ctx.fillText(
      lang === 'kn' ? `(~${depthFt} ಅಡಿ ಎತ್ತರ)` : `(~${depthFt} ft deep)`,
      540,
      heroY + 184
    );

    // 4-Vehicle Clearance Grid
    const gridY = heroY + 286;
    ctx.fillStyle = '#0b1526';
    ctx.font = `700 30px ${displayFont}`;
    ctx.fillText(
      lang === 'kn' ? 'ವಾಹನಗಳ ಸಂಚಾರ ಮಾರ್ಗದರ್ಶನ' : 'VEHICLE PASSABILITY',
      64,
      gridY
    );

    const vehicles = summarizeVehiclesFromReport(r, lang);
    const cardW = (W - 128 - 28) / 2;
    const cardH = 128;
    vehicles.slice(0, 4).forEach((v, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const vx = 64 + col * (cardW + 28);
      const vy = gridY + 26 + row * (cardH + 22);

      const vStyle =
        v.status === 'PASSABLE'
          ? { bg: '#ecfdf5', bd: '#6ee7b7', fg: '#047857' }
          : v.status === 'CAUTION'
          ? { bg: '#fffbeb', bd: '#fcd34d', fg: '#b45309' }
          : { bg: '#fff1f2', bd: '#fda4af', fg: '#dc2626' };

      ctx.fillStyle = vStyle.bg;
      ctx.strokeStyle = vStyle.bd;
      ctx.lineWidth = 2.5;
      drawRoundedRect(ctx, vx, vy, cardW, cardH, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0b1526';
      ctx.font = `700 26px ${fontStack}`;
      ctx.fillText(v.name, vx + 24, vy + 50);

      ctx.fillStyle = vStyle.fg;
      ctx.font = `700 26px ${fontStack}`;
      ctx.fillText(v.statusLabel, vx + 24, vy + 94);
    });

    // Advisory / Summary Callout Box
    const noteY = gridY + 26 + 2 * (cardH + 22) + 20;
    const obsText = (r.summary || r.visualObservations || '').trim() ||
      (i18n ? i18n.getSeverityDescriptionText(tier, lang) : '');
    ctx.fillStyle = '#f5faff';
    ctx.strokeStyle = '#c7dcf3';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 64, noteY, W - 128, 175, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0066ff';
    ctx.font = `700 22px ${fontStack}`;
    ctx.fillText(
      lang === 'kn' ? 'ರಸ್ತೆ ಪರಿಸ್ಥಿತಿ ಮತ್ತು ಎಚ್ಚರಿಕೆ' : 'STREET CONDITION & SAFETY NOTE',
      92,
      noteY + 42
    );

    ctx.fillStyle = '#2c3e57';
    ctx.font = `500 24px ${fontStack}`;
    const obsLines = wrapLines(ctx, obsText, W - 184).slice(0, 3);
    obsLines.forEach((line, idx) => {
      ctx.fillText(line, 92, noteY + 84 + idx * 34);
    });

    // Footer Bar
    ctx.fillStyle = '#eef6ff';
    ctx.fillRect(0, H - 108, W, 108);
    ctx.fillStyle = '#0b1526';
    ctx.font = `700 24px ${fontStack}`;
    ctx.fillText(
      lang === 'kn'
        ? 'ಬೆಂಗಳೂರು ಪ್ರವಾಹ ತಪ್ಪಿಸಿ · ಸುರಕ್ಷಿತ ಮಾರ್ಗಕ್ಕಾಗಿ HydroWatch ಬಳಸಿ'
        : 'Shared via HydroWatch Bengaluru · Check Safe Routes before driving',
      64,
      H - 54
    );

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    ctx.fillStyle = '#536882';
    ctx.font = `600 22px "JetBrains Mono", monospace`;
    ctx.fillText(timeStr, W - 180, H - 54);

    return canvas;
  }

  const exportsObj = {
    summarizeVehiclesFromReport,
    buildWarningMessage,
    buildShareLinks,
    renderWarningCardCanvas
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else if (root) {
    root.HydroWatchWarningCard = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
