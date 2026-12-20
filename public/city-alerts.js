/**
 * public/city-alerts.js
 * Dedicated City Alerts workspace:
 * - Live shared Bengaluru Flood Feed backed by Firebase Firestore + Google Sign-In
 * - One-click WhatsApp, SMS, Copy, and PNG Warning Card builder
 * - Automatic syncing of active community flood spots into Google Maps Safe Routes
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDocFromServer,
  getDoc,
  setDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  runTransaction,
  serverTimestamp,
  Timestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
};

let app = null;
let auth = null;
let db = null;
let unsubscribeFeed = null;

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth && auth.currentUser ? auth.currentUser.uid : null,
      email: auth && auth.currentUser ? auth.currentUser.email : null,
      emailVerified: auth && auth.currentUser ? auth.currentUser.emailVerified : null,
      isAnonymous: auth && auth.currentUser ? auth.currentUser.isAnonymous : null,
      tenantId: auth && auth.currentUser ? auth.currentUser.tenantId : null,
      providerInfo:
        auth && auth.currentUser && Array.isArray(auth.currentUser.providerData)
          ? auth.currentUser.providerData.map((p) => ({
              providerId: p.providerId,
              email: p.email
            }))
          : []
    },
    operationType,
    path
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function getI18n() {
  return window.HydroWatchI18n || null;
}

function getWarningCardApi() {
  return window.HydroWatchWarningCard || null;
}

function getCurrentLang() {
  const i18n = getI18n();
  return i18n ? i18n.getLang() : 'en';
}

function tr(key, fallback) {
  const i18n = getI18n();
  return i18n ? i18n.t(key) : fallback || key;
}

function safeFirstName(user) {
  const raw = (user && user.displayName) || 'Bengaluru Commuter';
  const cleaned = String(raw).replace(/[^\p{L}\p{N}\s._-]/gu, '').trim();
  const first = cleaned.split(/\s+/)[0] || 'Commuter';
  return first.slice(0, 60);
}

function sanitizeId(raw, fallback) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

function clampBengaluruCoords(coords, corridor) {
  const fallbackLat = corridor && Number.isFinite(Number(corridor.lat)) ? Number(corridor.lat) : 12.9716;
  const fallbackLng = corridor && Number.isFinite(Number(corridor.lng)) ? Number(corridor.lng) : 77.5946;
  const rawLat = coords && Number.isFinite(Number(coords.lat)) ? Number(coords.lat) : fallbackLat;
  const rawLng = coords && Number.isFinite(Number(coords.lng)) ? Number(coords.lng) : fallbackLng;
  return {
    lat: Number(Math.min(13.34, Math.max(12.61, rawLat)).toFixed(6)),
    lng: Number(Math.min(77.99, Math.max(77.21, rawLng)).toFixed(6))
  };
}

function formatRelativeTime(ts, lang) {
  let ms = null;
  if (ts && typeof ts.toMillis === 'function') {
    ms = ts.toMillis();
  } else if (ts instanceof Date) {
    ms = ts.getTime();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts).getTime();
    if (Number.isFinite(parsed)) ms = parsed;
  }
  if (!ms) return lang === 'kn' ? 'ಈಗಷ್ಟೇ' : 'Just now';
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (diffMin < 1) return lang === 'kn' ? 'ಈಗಷ್ಟೇ' : 'Just now';
  if (diffMin < 60) return lang === 'kn' ? `${diffMin} ನಿಮಿಷದ ಹಿಂದೆ` : `${diffMin}m ago`;
  const hrs = Math.round(diffMin / 60);
  if (hrs < 24) return lang === 'kn' ? `${hrs} ಗಂಟೆ ಹಿಂದೆ` : `${hrs}h ago`;
  return new Date(ms).toLocaleDateString();
}

function initCityAlertsController() {
  const els = {
    authStatusText: document.getElementById('alerts-auth-status'),
    signInBtn: document.getElementById('alerts-google-signin-btn'),
    signOutBtn: document.getElementById('alerts-google-signout-btn'),

    publishSummaryText: document.getElementById('alerts-publish-summary'),
    publishLandmarkInput: document.getElementById('alerts-publish-landmark'),
    publishBtn: document.getElementById('alerts-publish-btn'),
    publishFeedback: document.getElementById('alerts-publish-feedback'),

    cardSourceBadge: document.getElementById('warning-card-source-label'),
    cardLandmarkInput: document.getElementById('warning-card-landmark'),
    cardDepthBadge: document.getElementById('warning-preview-depth'),
    cardSeverityBadge: document.getElementById('warning-preview-severity'),
    cardLocationText: document.getElementById('warning-preview-location'),
    cardSubText: document.getElementById('warning-preview-sub'),
    cardVehiclesText: document.getElementById('warning-preview-vehicles'),
    messagePreview: document.getElementById('warning-message-preview'),
    whatsappLink: document.getElementById('share-whatsapp-link'),
    smsLink: document.getElementById('share-sms-link'),
    copyWarningBtn: document.getElementById('copy-warning-btn'),
    downloadPngBtn: document.getElementById('download-warning-card-btn'),
    shareFeedback: document.getElementById('warning-share-feedback'),

    filterBtns: Array.from(document.querySelectorAll('[data-alerts-filter]')),
    liveFeedCount: document.getElementById('live-feed-count'),
    liveFeedList: document.getElementById('live-alerts-feed-list')
  };

  if (!els.liveFeedList) return;

  const state = {
    firebaseReady: false,
    user: null,
    activeScan: null, // Latest analyzed scan from Flood Checker
    selectedCorridor: null,
    customCoordinates: null,
    cardOverrideReport: null, // When user picks a report from the Live Feed
    reports: [],
    filter: 'all', // 'all' | 'active' | 'cleared'
    userVotes: new Map(), // reportId -> 'still_flooded' | 'cleared'
    pendingVotes: new Set()
  };

  function showPublishFeedback(msg, isError = false) {
    if (!els.publishFeedback) return;
    els.publishFeedback.textContent = msg;
    els.publishFeedback.dataset.tone = isError ? 'error' : 'ok';
    els.publishFeedback.hidden = !msg;
  }

  function showShareFeedback(msg) {
    if (!els.shareFeedback) return;
    els.shareFeedback.textContent = msg;
    els.shareFeedback.hidden = !msg;
  }

  function getEffectiveCardReport() {
    if (state.cardOverrideReport) return state.cardOverrideReport;
    if (state.activeScan) return state.activeScan;
    if (state.reports.length > 0) return state.reports[0];

    const c = state.selectedCorridor || {};
    return {
      location: c.location || 'MG Road / Central Bengaluru',
      ward: c.ward || 'Shanthala Nagar (Ward 111)',
      lat: (state.customCoordinates && state.customCoordinates.lat) || c.lat || 12.9716,
      lng: (state.customCoordinates && state.customCoordinates.lng) || c.lng || 77.5946,
      depthCm: 28,
      severityTier: 2,
      severityLevel: 'Moderate',
      summary:
        getCurrentLang() === 'kn'
          ? 'ರಸ್ತೆ ಮೇಲೆ ಮಳೆನೀರು ನಿಂತಿರುವ ಮಾದರಿ ಎಚ್ಚರಿಕೆ ಕಾರ್ಡ್. ನಿಮ್ಮ ಸ್ಕ್ಯಾನ್ ಅಥವಾ ಲೈವ್ ವರದಿಯನ್ನು ಆರಿಸಿ.'
          : 'Sample warning card preview — scan a flood photo or pick a live report from the feed.'
    };
  }

  function renderWarningCardPanel() {
    const wc = getWarningCardApi();
    if (!wc) return;
    const lang = getCurrentLang();
    const report = getEffectiveCardReport();
    const landmarkNote = els.cardLandmarkInput ? els.cardLandmarkInput.value.trim() : '';

    const message = wc.buildWarningMessage(report, { lang, landmarkNote });
    const links = wc.buildShareLinks(message);

    if (els.cardSourceBadge) {
      if (state.cardOverrideReport) {
        els.cardSourceBadge.textContent =
          lang === 'kn'
            ? `ನಗರ ವರದಿ: ${report.location}`
            : `City report: ${report.location}`;
      } else if (state.activeScan) {
        els.cardSourceBadge.textContent =
          lang === 'kn'
            ? `ನಿಮ್ಮ ಸ್ಕ್ಯಾನ್: ${report.location || 'ಬೆಂಗಳೂರು'}`
            : `Your latest scan: ${report.location || 'Bengaluru'}`;
      } else {
        els.cardSourceBadge.textContent =
          lang === 'kn' ? 'ಪೂರ್ವವೀಕ್ಷಣೆ ಕಾರ್ಡ್' : 'Preview warning card';
      }
    }

    const depthCm = Math.round(Number(report.depthCm) || 0);
    const tier = Number(report.severityTier ?? (report.severity && report.severity.tier)) || 2;
    const i18n = getI18n();
    const depthLabel = i18n ? i18n.getEverydayDepthLabel(depthCm, lang) : `${depthCm} cm`;
    const riskLabel = i18n ? i18n.getSeveritySimpleLabel(tier, lang) : 'Moderate';

    if (els.cardDepthBadge) els.cardDepthBadge.textContent = `~${depthCm} cm · ${depthLabel}`;
    if (els.cardSeverityBadge) {
      els.cardSeverityBadge.textContent = riskLabel;
      els.cardSeverityBadge.dataset.tier = String(tier);
    }
    if (els.cardLocationText) els.cardLocationText.textContent = report.location || 'Bengaluru';
    if (els.cardSubText) {
      const subParts = [report.ward, landmarkNote || report.landmarkNote].filter(Boolean);
      els.cardSubText.textContent = subParts.join(' · ') || 'Bengaluru Urban';
    }

    if (els.cardVehiclesText) {
      const vehicles = wc.summarizeVehiclesFromReport(report, lang);
      const blocked = vehicles.filter((v) => v.status === 'IMPASSABLE').map((v) => v.name);
      const safe = vehicles.filter((v) => v.status === 'PASSABLE').map((v) => v.name);
      if (blocked.length > 0) {
        els.cardVehiclesText.textContent =
          lang === 'kn'
            ? `ಹೋಗಬಾರದು: ${blocked.join(', ')}`
            : `Avoid: ${blocked.join(', ')}`;
      } else {
        els.cardVehiclesText.textContent =
          lang === 'kn'
            ? `ಸುರಕ್ಷಿತ: ${safe.join(', ')}`
            : `Safe: ${safe.join(', ')}`;
      }
    }

    if (els.messagePreview) els.messagePreview.value = message;
    if (els.whatsappLink) els.whatsappLink.href = links.whatsappUrl;
    if (els.smsLink) els.smsLink.href = links.smsUrl;
  }

  function renderPublishSummary() {
    const lang = getCurrentLang();
    if (!els.publishSummaryText || !els.publishBtn) return;

    if (!state.activeScan) {
      els.publishSummaryText.textContent = tr('publishNoScanHint', 'Check or upload a flood photo in Flood Checker first.');
      els.publishBtn.disabled = !state.user || !state.firebaseReady;
      return;
    }

    const s = state.activeScan;
    const cm = Math.round(Number(s.depthCm) || 0);
    const loc = s.location || (state.selectedCorridor && state.selectedCorridor.location) || 'Bengaluru';
    els.publishSummaryText.textContent =
      lang === 'kn'
        ? `ಸಿದ್ಧವಾಗಿದೆ: ${loc} (~${cm} cm ನೀರು)`
        : `Ready to post: ${loc} (~${cm} cm reported water depth)`;
    els.publishBtn.disabled = !state.user || !state.firebaseReady;
  }

  function renderAuthControls() {
    const lang = getCurrentLang();
    if (els.authStatusText) {
      if (!state.firebaseReady) {
        els.authStatusText.textContent =
          lang === 'kn' ? 'ಲೈವ್ ನಗರ ಡೇಟಾಬೇಸ್ ಸಂಪರ್ಕಿಸಲಾಗುತ್ತಿದೆ...' : 'Connecting to shared Bengaluru city database...';
      } else if (state.user) {
        const name = safeFirstName(state.user);
        els.authStatusText.textContent =
          lang === 'kn'
            ? `${name} ಆಗಿ ಸೈನ್ ಇನ್ ಆಗಿದ್ದೀರಿ · ವರದಿ ಪೋಸ್ಟ್ ಮಾಡಬಹುದು ಅಥವಾ ಖಚಿತಪಡಿಸಬಹುದು.`
            : `Signed in as ${name} · You can post alerts and confirm active road conditions.`;
      } else {
        els.authStatusText.textContent = tr(
          'authSignedOutHint',
          'Sign in with Google to post a live flood report or confirm road conditions.'
        );
      }
    }

    if (els.signInBtn) els.signInBtn.hidden = Boolean(state.user) || !state.firebaseReady;
    if (els.signOutBtn) els.signOutBtn.hidden = !state.user;
    renderPublishSummary();
  }

  function syncActiveReportsToSafeRoutes() {
    if (!window.HydroWatchSafeRoutes || typeof window.HydroWatchSafeRoutes.setCommunityFloodZones !== 'function') {
      return;
    }
    const zones = state.reports
      .filter((r) => r.status === 'active' && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)))
      .map((r) => ({
        id: `live-${r.id}`,
        name: r.location || 'Reported Flood Zone',
        ward: r.ward || '',
        lat: Number(r.lat),
        lng: Number(r.lng),
        depthCm: Number(r.depthCm) || 20,
        severity: r.severityLevel || 'Moderate',
        radiusM: Number(r.depthCm) >= 35 ? 380 : 290,
        isCommunity: true
      }));
    window.HydroWatchSafeRoutes.setCommunityFloodZones(zones);
  }

  async function hydrateUserVotesForReports(reports) {
    if (!db || !state.user || !Array.isArray(reports) || reports.length === 0) return;
    const uid = state.user.uid;
    const toCheck = reports.filter((r) => !state.userVotes.has(r.id)).slice(0, 12);
    await Promise.allSettled(
      toCheck.map(async (r) => {
        try {
          const snap = await getDoc(doc(db, 'floodReports', r.id, 'votes', uid));
          if (snap.exists()) {
            const data = snap.data();
            if (data && data.vote) state.userVotes.set(r.id, data.vote);
          }
        } catch {
          // Ignore individual lookup check; rendered feed stays intact
        }
      })
    );
    renderLiveFeed();
  }

  async function castVote(report, voteType) {
    if (!db || !state.user) {
      showPublishFeedback(
        getCurrentLang() === 'kn'
          ? 'ಮತ ಹಾಕಲು ದಯವಿಟ್ಟು ಮೊದಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
          : 'Please sign in with Google above to confirm flood status.',
        true
      );
      return;
    }
    if (state.pendingVotes.has(report.id) || state.userVotes.has(report.id)) return;

    state.pendingVotes.add(report.id);
    renderLiveFeed();

    const uid = state.user.uid;
    const reportPath = `floodReports/${report.id}`;
    const reportRef = doc(db, 'floodReports', report.id);
    const voteRef = doc(db, 'floodReports', report.id, 'votes', uid);

    try {
      await runTransaction(db, async (tx) => {
        const [repSnap, voteSnap] = await Promise.all([tx.get(reportRef), tx.get(voteRef)]);
        if (!repSnap.exists() || voteSnap.exists()) return;

        const current = repSnap.data();
        const curFlooded = Number.isInteger(current.stillFloodedCount) ? current.stillFloodedCount : 1;
        const curCleared = Number.isInteger(current.clearedCount) ? current.clearedCount : 0;

        let nextFlooded = curFlooded;
        let nextCleared = curCleared;
        let nextStatus = current.status === 'cleared' ? 'cleared' : 'active';

        if (voteType === 'still_flooded') {
          nextFlooded = curFlooded + 1;
          nextStatus = 'active';
        } else {
          nextCleared = curCleared + 1;
          nextStatus = nextCleared >= curFlooded ? 'cleared' : 'active';
        }

        tx.set(voteRef, {
          vote: voteType,
          voterUid: uid,
          updatedAt: serverTimestamp()
        });

        tx.update(reportRef, {
          stillFloodedCount: nextFlooded,
          clearedCount: nextCleared,
          status: nextStatus,
          updatedAt: serverTimestamp()
        });
      });
      state.userVotes.set(report.id, voteType);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, reportPath);
    } finally {
      state.pendingVotes.delete(report.id);
      renderLiveFeed();
    }
  }

  function renderLiveFeed() {
    if (!els.liveFeedList) return;
    const lang = getCurrentLang();
    const i18n = getI18n();

    const activeTotal = state.reports.filter((r) => r.status === 'active').length;
    if (els.liveFeedCount) {
      els.liveFeedCount.textContent =
        lang === 'kn'
          ? `${activeTotal} ಸಕ್ರಿಯ ಪ್ರವಾಹ ಸ್ಥಳಗಳು`
          : `${activeTotal} active flood zone${activeTotal === 1 ? '' : 's'}`;
    }

    const filtered = state.reports.filter((r) => {
      if (state.filter === 'active') return r.status === 'active';
      if (state.filter === 'cleared') return r.status === 'cleared';
      return true;
    });

    els.liveFeedList.textContent = '';
    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-inline';
      empty.textContent =
        lang === 'kn'
          ? 'ಈ ವಿಭಾಗದಲ್ಲಿ ಇನ್ನೂ ಯಾವುದೇ ಪ್ರವಾಹ ವರದಿಗಳಿಲ್ಲ. ಮೊದಲ ವರದಿಯನ್ನು ಪ್ರಕಟಿಸಿ!'
          : 'No flood reports in this view yet. Post the current check to alert commuters!';
      els.liveFeedList.appendChild(empty);
      return;
    }

    for (const rep of filtered) {
      const card = document.createElement('article');
      card.className = 'city-alert-card';
      card.dataset.status = rep.status;
      card.dataset.tier = String(rep.severityTier || 2);

      const top = document.createElement('div');
      top.className = 'city-alert-top';

      const locBlock = document.createElement('div');
      const title = document.createElement('h4');
      title.className = 'city-alert-title';
      title.textContent = rep.location || 'Bengaluru';

      const sub = document.createElement('span');
      sub.className = 'city-alert-meta';
      const relTime = formatRelativeTime(rep.createdAt, lang);
      sub.textContent = [rep.ward, rep.authorName, relTime].filter(Boolean).join(' · ');

      locBlock.appendChild(title);
      locBlock.appendChild(sub);

      const badges = document.createElement('div');
      badges.className = 'city-alert-badges';

      const depthChip = document.createElement('span');
      depthChip.className = 'alert-depth-tag';
      depthChip.textContent = `~${Math.round(Number(rep.depthCm) || 0)} cm`;

      const statusChip = document.createElement('span');
      statusChip.className = `alert-status-tag ${rep.status === 'cleared' ? 'is-cleared' : 'is-active'}`;
      statusChip.textContent =
        rep.status === 'cleared'
          ? tr('clearedTag', 'Water Cleared')
          : tr('activeTag', 'Active Flood');

      badges.appendChild(depthChip);
      badges.appendChild(statusChip);

      top.appendChild(locBlock);
      top.appendChild(badges);

      const desc = document.createElement('p');
      desc.className = 'city-alert-summary';
      const depthWord = i18n ? i18n.getEverydayDepthLabel(rep.depthCm, lang) : rep.everydayDepthLabel;
      desc.textContent = [depthWord, rep.landmarkNote, rep.summary].filter(Boolean).join(' · ');

      const actions = document.createElement('div');
      actions.className = 'city-alert-actions';

      const userVote = state.userVotes.get(rep.id);
      const isPending = state.pendingVotes.has(rep.id);

      const floodedBtn = document.createElement('button');
      floodedBtn.type = 'button';
      floodedBtn.className = `btn btn-ghost btn-sm ${userVote === 'still_flooded' ? 'is-voted' : ''}`;
      floodedBtn.textContent = `${tr('stillFloodedBtn', 'Still Flooded')} (${rep.stillFloodedCount || 1})`;
      floodedBtn.disabled = Boolean(userVote) || isPending;
      floodedBtn.addEventListener('click', () => castVote(rep, 'still_flooded'));

      const clearedBtn = document.createElement('button');
      clearedBtn.type = 'button';
      clearedBtn.className = `btn btn-ghost btn-sm ${userVote === 'cleared' ? 'is-voted' : ''}`;
      clearedBtn.textContent = `${tr('clearedBtn', 'Cleared')} (${rep.clearedCount || 0})`;
      clearedBtn.disabled = Boolean(userVote) || isPending;
      clearedBtn.addEventListener('click', () => castVote(rep, 'cleared'));

      const cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.className = 'btn btn-ghost btn-sm';
      cardBtn.textContent = tr('shareCardBtn', 'Use in Card');
      cardBtn.addEventListener('click', () => {
        state.cardOverrideReport = rep;
        if (els.cardLandmarkInput) els.cardLandmarkInput.value = rep.landmarkNote || '';
        renderWarningCardPanel();
        showShareFeedback(
          lang === 'kn'
            ? `ವಾರ್ನಿಂಗ್ ಕಾರ್ಡ್‌ಗೆ "${rep.location}" ಲೋಡ್ ಆಗಿದೆ.`
            : `Loaded "${rep.location}" into the warning card.`
        );
      });

      const routeBtn = document.createElement('button');
      routeBtn.type = 'button';
      routeBtn.className = 'btn btn-ghost btn-sm';
      routeBtn.textContent = tr('safeRouteAroundBtn', 'Safe Route Around');
      routeBtn.addEventListener('click', () => {
        if (window.HydroWatchSafeRoutes && typeof window.HydroWatchSafeRoutes.setScannedFlood === 'function') {
          window.HydroWatchSafeRoutes.setScannedFlood({
            location: rep.location,
            ward: rep.ward,
            coordinates: { lat: Number(rep.lat), lng: Number(rep.lng) },
            depthCm: Number(rep.depthCm) || 25,
            severity: { level: rep.severityLevel || 'Moderate' }
          });
        }
        const routesTab = document.getElementById('nav-tab-routes');
        if (routesTab) routesTab.click();
      });

      actions.appendChild(floodedBtn);
      actions.appendChild(clearedBtn);
      actions.appendChild(cardBtn);
      actions.appendChild(routeBtn);

      card.appendChild(top);
      card.appendChild(desc);
      card.appendChild(actions);
      els.liveFeedList.appendChild(card);
    }
  }

  async function publishCurrentScan() {
    const lang = getCurrentLang();
    if (!db || !state.firebaseReady) {
      showPublishFeedback('Database connection not ready yet.', true);
      return;
    }
    if (!state.user) {
      showPublishFeedback(
        lang === 'kn'
          ? 'ವರದಿ ಪ್ರಕಟಿಸಲು ಮೊದಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.'
          : 'Please sign in with Google first to post a shared alert.',
        true
      );
      return;
    }

    const scan = state.activeScan;
    const corridor = state.selectedCorridor || {};
    const location = String(
      (scan && scan.location) || corridor.location || corridor.name || 'Central Bengaluru'
    )
      .trim()
      .slice(0, 140);
    const ward = String((scan && scan.ward) || corridor.ward || 'Bengaluru Urban')
      .trim()
      .slice(0, 120);
    const corridorId = sanitizeId(
      (scan && scan.sampleId) || corridor.id,
      'bengaluru-central'
    );
    const coords = clampBengaluruCoords(
      (scan && scan.coordinates) || state.customCoordinates,
      corridor
    );
    const depthCm = Math.min(500, Math.max(1, Math.round(Number(scan && scan.depthCm) || 22)));
    const rawTier = Number(scan && scan.severity && scan.severity.tier);
    const severityTier = Number.isInteger(rawTier) ? Math.min(4, Math.max(1, rawTier)) : 2;
    const tierToEnum = { 1: 'Minimal', 2: 'Moderate', 3: 'Severe', 4: 'Critical' };
    const severityLevel = tierToEnum[severityTier] || 'Moderate';

    const i18n = getI18n();
    const everydayDepthLabel = String(
      i18n ? i18n.getEverydayDepthLabel(depthCm, 'en') : 'Waterlogged road'
    ).slice(0, 80);

    const vehicles = Array.isArray(scan && scan.vehicleClearance) ? scan.vehicleClearance : [];
    const passableFor = vehicles
      .filter((v) => v.status === 'PASSABLE')
      .map((v) => String(v.id || v.vehicle).slice(0, 40))
      .slice(0, 6);
    const impassableFor = vehicles
      .filter((v) => v.status === 'IMPASSABLE')
      .map((v) => String(v.id || v.vehicle).slice(0, 40))
      .slice(0, 6);

    const summary = String(
      (scan && scan.visualObservations) ||
        `Water depth reported around ${depthCm} cm on ${location}.`
    )
      .trim()
      .slice(0, 400);
    const landmarkNote = els.publishLandmarkInput
      ? els.publishLandmarkInput.value.trim().slice(0, 160)
      : '';

    const reportId = `hw-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const payload = {
      location,
      ward,
      corridorId,
      lat: coords.lat,
      lng: coords.lng,
      depthCm,
      severityLevel,
      severityTier,
      everydayDepthLabel,
      passableFor,
      impassableFor,
      summary,
      status: 'active',
      stillFloodedCount: 1,
      clearedCount: 0,
      authorUid: state.user.uid,
      authorName: safeFirstName(state.user),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    if (landmarkNote) {
      payload.landmarkNote = landmarkNote;
    }

    if (els.publishBtn) {
      els.publishBtn.disabled = true;
      els.publishBtn.textContent = tr('publishingBtn', 'Posting...');
    }
    showPublishFeedback('', false);

    try {
      await setDoc(doc(db, 'floodReports', reportId), payload);
      state.userVotes.set(reportId, 'still_flooded');
      if (els.cardLandmarkInput && landmarkNote) {
        els.cardLandmarkInput.value = landmarkNote;
      }
      state.cardOverrideReport = null;
      renderWarningCardPanel();
      showPublishFeedback(
        lang === 'kn'
          ? 'ಲೈವ್ ನಗರ ಎಚ್ಚರಿಕೆ ಪ್ರಕಟವಾಗಿದೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಮಾರ್ಗಗಳಿಗೆ ಸಿಂಕ್ ಆಗಿದೆ.'
          : 'Live flood alert posted and synced across Bengaluru Safe Routes.',
        false
      );
    } catch (err) {
      showPublishFeedback(
        lang === 'kn' ? 'ವರದಿಯನ್ನು ಉಳಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ.' : 'Could not publish alert right now.',
        true
      );
      handleFirestoreError(err, OperationType.CREATE, `floodReports/${reportId}`);
    } finally {
      if (els.publishBtn) {
        els.publishBtn.disabled = !state.user;
        els.publishBtn.textContent = tr('publishBtn', 'Post Live Flood Alert');
      }
    }
  }

  function startFeedSubscription() {
    if (!db || unsubscribeFeed) return;
    const pathForList = 'floodReports';
    const minTs = Timestamp.fromMillis(1577836800000); // 2020-01-01T00:00:00Z
    const liveQuery = query(
      collection(db, pathForList),
      where('createdAt', '>', minTs),
      orderBy('createdAt', 'desc'),
      limit(30)
    );

    unsubscribeFeed = onSnapshot(
      liveQuery,
      (snapshot) => {
        const items = [];
        snapshot.forEach((docSnap) => {
          items.push({ id: docSnap.id, ...docSnap.data() });
        });
        state.reports = items;
        renderLiveFeed();
        syncActiveReportsToSafeRoutes();
        if (!state.activeScan && !state.cardOverrideReport) {
          renderWarningCardPanel();
        }
        if (state.user) {
          hydrateUserVotesForReports(items);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, pathForList);
      }
    );
  }

  // Bind UI Controls
  if (els.signInBtn) {
    els.signInBtn.addEventListener('click', async () => {
      if (!auth) return;
      try {
        const provider = new GoogleAuthProvider();
        await signInWithPopup(auth, provider);
      } catch (err) {
        showPublishFeedback(
          err && err.message ? err.message : 'Google Sign-In was cancelled.',
          true
        );
      }
    });
  }

  if (els.signOutBtn) {
    els.signOutBtn.addEventListener('click', async () => {
      if (!auth) return;
      await signOut(auth);
    });
  }

  if (els.publishBtn) {
    els.publishBtn.addEventListener('click', () => publishCurrentScan());
  }

  if (els.cardLandmarkInput) {
    els.cardLandmarkInput.addEventListener('input', () => renderWarningCardPanel());
  }

  if (els.copyWarningBtn) {
    els.copyWarningBtn.addEventListener('click', async () => {
      const text = els.messagePreview ? els.messagePreview.value : '';
      if (!text) return;
      try {
        if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
          showShareFeedback(
            getCurrentLang() === 'kn' ? 'ಎಚ್ಚರಿಕೆ ಪಠ್ಯ ಕಾಪಿ ಆಗಿದೆ!' : 'Alert text copied to clipboard!'
          );
        }
      } catch {
        showShareFeedback(
          getCurrentLang() === 'kn' ? 'ಪಠ್ಯವನ್ನು ಆಯ್ಕೆಮಾಡಿ ಕಾಪಿ ಮಾಡಿ.' : 'Select and copy the message text above.'
        );
      }
    });
  }

  if (els.downloadPngBtn) {
    els.downloadPngBtn.addEventListener('click', () => {
      const wc = getWarningCardApi();
      if (!wc) return;
      const canvas = document.createElement('canvas');
      const report = getEffectiveCardReport();
      const landmarkNote = els.cardLandmarkInput ? els.cardLandmarkInput.value.trim() : '';
      wc.renderWarningCardCanvas(canvas, report, { lang: getCurrentLang(), landmarkNote });
      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      const slug = sanitizeId(report.location, 'bengaluru');
      a.download = `hydrowatch-alert-${slug}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showShareFeedback(
        getCurrentLang() === 'kn' ? 'PNG ಎಚ್ಚರಿಕೆ ಕಾರ್ಡ್ ಡೌನ್‌ಲೋಡ್ ಆಗಿದೆ!' : 'PNG Warning Card saved to downloads!'
      );
    });
  }

  els.filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.alertsFilter || 'all';
      els.filterBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderLiveFeed();
    });
  });

  window.addEventListener('hydrowatch-lang-changed', () => {
    renderAuthControls();
    renderWarningCardPanel();
    renderLiveFeed();
  });

  // Expose integration hooks for app.js
  window.HydroWatchCityAlerts = {
    setActiveScan(analysis, context) {
      state.activeScan = analysis || null;
      if (context && context.corridor) state.selectedCorridor = context.corridor;
      if (context && context.customCoordinates) state.customCoordinates = context.customCoordinates;
      if (analysis) state.cardOverrideReport = null;
      renderPublishSummary();
      renderWarningCardPanel();
    },
    setSelectedContext(context) {
      if (context && context.corridor) state.selectedCorridor = context.corridor;
      if (context && context.customCoordinates !== undefined) {
        state.customCoordinates = context.customCoordinates;
      }
      renderPublishSummary();
      renderWarningCardPanel();
    }
  };

  renderAuthControls();
  renderWarningCardPanel();

  // Bootstrap Firebase dynamically from /firebase-applet-config.json
  fetch('/firebase-applet-config.json')
    .then((res) => (res.ok ? res.json() : null))
    .then(async (cfg) => {
      if (!cfg || !cfg.apiKey || !cfg.projectId) {
        throw new Error('Missing Firebase configuration');
      }
      app = initializeApp(cfg);
      auth = getAuth(app);
      db = cfg.firestoreDatabaseId ? getFirestore(app, cfg.firestoreDatabaseId) : getFirestore(app);
      state.firebaseReady = true;

      await testConnection();

      onAuthStateChanged(auth, (user) => {
        state.user = user || null;
        state.userVotes.clear();
        renderAuthControls();
        if (user && state.reports.length > 0) {
          hydrateUserVotesForReports(state.reports);
        }
      });

      renderAuthControls();
      startFeedSubscription();
    })
    .catch((err) => {
      console.error('Firebase initialization error:', err);
      state.firebaseReady = false;
      renderAuthControls();
    });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCityAlertsController);
} else {
  initCityAlertsController();
}
