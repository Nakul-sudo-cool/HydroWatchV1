(function (root) {
  'use strict';

  /**
   * safe-routes.js
   * Practical Flood-Aware Alternative Route Finder powered by Google Maps Platform:
   * - Maps JavaScript API (Map, InfoWindow, Circle)
   * - Routes library (Route.computeRoutes with computeAlternativeRoutes, createPolylines, createWaypointAdvancedMarkers)
   * - Places API (New) (PlaceAutocompleteElement with gmp-select + place.fetchFields)
   * - AdvancedMarkerElement + PinElement (with mapId: 'DEMO_MAP_ID')
   *
   * Reference docs:
   * - https://developers.google.com/maps/documentation/javascript/routes?utm_campaign=gmp_mcp_codeassist_v1_aistudio
   * - https://developers.google.com/maps/documentation/javascript/place-autocomplete-new?utm_campaign=gmp_mcp_codeassist_v1_aistudio
   * - https://developers.google.com/maps/documentation/javascript/advanced-markers/overview?utm_campaign=gmp_mcp_codeassist_v1_aistudio
   */

  const BENGALURU_CENTER = { lat: 12.9716, lng: 77.5946 };
  const FLOOD_DIRECT_HIT_M = 280;
  const FLOOD_NEARBY_WARN_M = 600;
  const ATTRIBUTION_ID = 'gmp_mcp_codeassist_v1_aistudio';

  const QUICK_TRIPS = [
    {
      id: 'koramangala-whitefield',
      label: 'Koramangala → Whitefield',
      origin: { label: 'Koramangala 4th Block, Bengaluru', address: 'Koramangala 4th Block, Bengaluru, Karnataka, India' },
      destination: { label: 'Whitefield, Bengaluru', address: 'Whitefield, Bengaluru, Karnataka, India' }
    },
    {
      id: 'hebbal-mgroad',
      label: 'Hebbal → MG Road',
      origin: { label: 'Hebbal Flyover, Bengaluru', address: 'Hebbal Flyover, Bengaluru, Karnataka, India' },
      destination: { label: 'MG Road, Bengaluru', address: 'MG Road, Bengaluru, Karnataka, India' }
    },
    {
      id: 'ecity-indiranagar',
      label: 'Electronic City → Indiranagar',
      origin: { label: 'Electronic City, Bengaluru', address: 'Electronic City, Bengaluru, Karnataka, India' },
      destination: { label: 'Indiranagar 100 Feet Road, Bengaluru', address: 'Indiranagar 100 Feet Road, Bengaluru, Karnataka, India' }
    }
  ];

  // --- Tier 1 Demo-Key Quota Defense (Early Module-Root Listeners) ---
  let quotaExceededTriggered = false;
  function notifyQuotaExceeded() {
    if (quotaExceededTriggered) return;
    quotaExceededTriggered = true;
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }

  if (typeof window !== 'undefined') {
    window.gm_authFailure = function () {
      notifyQuotaExceeded();
    };
    const origConsoleError = console.error;
    console.error = function (...args) {
      origConsoleError.apply(console, args);
      const msg = args.map((a) => String(a)).join(' ');
      if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
        notifyQuotaExceeded();
      }
    };
  }

  function isQuotaError(err) {
    if (!err) return false;
    const status = Number(err.status || err.code);
    if (status === 429) return true;
    const msg = String(err.message || err.status || err).toUpperCase();
    return (
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('OVER_QUERY_LIMIT') ||
      msg.includes('QUOTA') ||
      msg.includes('OVERQUOTAMAPERROR')
    );
  }

  // --- Geometry Helpers (Haversine + Perpendicular Flood Bypass) ---
  function haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (deg) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function extractLatLng(pt) {
    if (!pt) return null;
    const lat = typeof pt.lat === 'function' ? pt.lat() : Number(pt.lat);
    const lng = typeof pt.lng === 'function' ? pt.lng() : Number(pt.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    return { lat, lng };
  }

  function evaluateRouteFloodExposure(routePath, floodZones) {
    const pts = Array.isArray(routePath) ? routePath : [];
    const zones = Array.isArray(floodZones) ? floodZones : [];
    if (pts.length === 0 || zones.length === 0) {
      return {
        status: 'clear',
        label: 'Clear of Reported Floods',
        detail: 'Does not pass near any currently reported flood points.',
        hits: [],
        nearby: [],
        minDistanceM: Infinity
      };
    }

    const hits = [];
    const nearby = [];
    let overallMin = Infinity;

    for (const zone of zones) {
      let minDist = Infinity;
      for (let i = 0; i < pts.length; i += 1) {
        const coord = extractLatLng(pts[i]);
        if (!coord) continue;
        const d = haversineMeters(coord.lat, coord.lng, zone.lat, zone.lng);
        if (d < minDist) minDist = d;
      }
      if (minDist < overallMin) overallMin = minDist;
      const hitRadius = zone.radiusM || FLOOD_DIRECT_HIT_M;
      if (minDist <= hitRadius) {
        hits.push({ zone, distanceM: Math.round(minDist) });
      } else if (minDist <= FLOOD_NEARBY_WARN_M) {
        nearby.push({ zone, distanceM: Math.round(minDist) });
      }
    }

    hits.sort((a, b) => a.distanceM - b.distanceM);
    nearby.sort((a, b) => a.distanceM - b.distanceM);

    if (hits.length > 0) {
      const top = hits[0].zone;
      return {
        status: 'flooded',
        label: 'Crosses Flooded Area',
        detail: `Passes through ${top.name} (~${top.depthCm} cm water reported).`,
        hits,
        nearby,
        minDistanceM: Math.round(overallMin)
      };
    }

    if (nearby.length > 0) {
      const top = nearby[0].zone;
      return {
        status: 'caution',
        label: 'Passes Near Flood Zone',
        detail: `Comes within ${nearby[0].distanceM} m of ${top.name} (~${top.depthCm} cm).`,
        hits,
        nearby,
        minDistanceM: Math.round(overallMin)
      };
    }

    return {
      status: 'clear',
      label: 'Clear of Reported Floods',
      detail: 'Stays well clear of all reported waterlogged junctions.',
      hits,
      nearby,
      minDistanceM: Math.round(overallMin)
    };
  }

  function computePerpendicularBypassWaypoints(origin, destination, floodZone, offsetKm = 2.2) {
    if (!origin || !destination || !floodZone) return [];
    const dLat = destination.lat - origin.lat;
    const dLng = destination.lng - origin.lng;
    const len = Math.hypot(dLat, dLng);
    if (len < 1e-5) return [];

    // Unit perpendicular vectors
    const perpLat = -dLng / len;
    const perpLng = dLat / len;
    const degPerKmLat = 1 / 111.32;
    const degPerKmLng = 1 / (111.32 * Math.cos((floodZone.lat * Math.PI) / 180));

    return [1, -1].map((sign) => ({
      lat: Number((floodZone.lat + sign * perpLat * offsetKm * degPerKmLat).toFixed(6)),
      lng: Number((floodZone.lng + sign * perpLng * offsetKm * degPerKmLng).toFixed(6))
    }));
  }

  function readLocalizedText(val, fallback) {
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (val && typeof val === 'object' && typeof val.text === 'string' && val.text.trim()) {
      return val.text.trim();
    }
    return fallback;
  }

  function formatDistanceFallback(meters) {
    const m = Number(meters);
    if (!Number.isFinite(m) || m <= 0) return '--';
    return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
  }

  function formatDurationFallback(durationMillis) {
    const ms = Number(durationMillis);
    if (!Number.isFinite(ms) || ms <= 0) return '--';
    const mins = Math.max(1, Math.round(ms / 60000));
    if (mins < 60) return `${mins} min`;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem > 0 ? `${hrs} hr ${rem} min` : `${hrs} hr`;
  }

  function buildGoogleMapsNavUrl(origin, destination, travelMode, viaWaypoint) {
    const params = new URLSearchParams({ api: '1' });
    const fmt = (pt) =>
      pt && pt.location
        ? `${pt.location.lat},${pt.location.lng}`
        : (pt && (pt.address || pt.label)) || '';
    params.set('origin', fmt(origin));
    params.set('destination', fmt(destination));
    const modeMap = {
      DRIVING: 'driving',
      TWO_WHEELER: 'driving',
      WALKING: 'walking',
      TRANSIT: 'transit'
    };
    params.set('travelmode', modeMap[travelMode] || 'driving');
    if (viaWaypoint && Number.isFinite(viaWaypoint.lat) && Number.isFinite(viaWaypoint.lng)) {
      params.set('waypoints', `${viaWaypoint.lat},${viaWaypoint.lng}`);
    }
    return `https://www.google.com/maps/dir/?${params.toString()}`;
  }

  // --- Official Dynamic Maps JS API Loader ---
  let loaderPromise = null;
  function loadGoogleMapsBootstrap(apiKey) {
    if (typeof window === 'undefined') return Promise.reject(new Error('Browser required'));
    if (window.google && window.google.maps && typeof window.google.maps.importLibrary === 'function') {
      return Promise.resolve();
    }
    if (loaderPromise) return loaderPromise;

    loaderPromise = new Promise((resolve, reject) => {
      const g = {
        key: apiKey,
        v: 'weekly',
        language: 'en',
        region: 'IN'
      };
      const c = 'google';
      const l = 'importLibrary';
      const q = '__ib__';
      const m = document;
      let b = window;
      b = b[c] || (b[c] = {});
      const d = b.maps || (b.maps = {});
      const r = new Set();
      const e = new URLSearchParams();
      let h;
      const u = () =>
        h ||
        (h = new Promise((f, n) => {
          const a = m.createElement('script');
          e.set('libraries', [...r] + '');
          for (const k in g) {
            e.set(
              k.replace(/[A-Z]/g, (t) => '_' + t[0].toLowerCase()),
              g[k]
            );
          }
          e.set('callback', `${c}.maps.${q}`);
          a.src = `https://maps.${c}apis.com/maps/api/js?${e}`;
          d[q] = f;
          a.onerror = () => {
            h = undefined;
            n(new Error('Google Maps JavaScript API could not load.'));
          };
          a.nonce = m.querySelector('script[nonce]')?.nonce || '';
          m.head.append(a);
        }));
      if (!d[l]) {
        d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n));
      }
      resolve();
    });

    return loaderPromise;
  }

  // --- Stateful Safe Routes Controller ---
  function createSafeRoutesController() {
    const state = {
      initialized: false,
      initializing: false,
      map: null,
      infoWindow: null,
      libs: null,
      origin: null, // { label, location: { lat, lng } }
      destination: null,
      travelMode: 'DRIVING',
      avoidTolls: false,
      avoidHighways: false,
      floodZones: [],
      communityFloodZones: [],
      scannedFlood: null,
      floodOverlays: [],
      routePolylines: [],
      waypointMarkers: [],
      evaluatedRoutes: [],
      selectedRouteIdx: 0,
      lastRequestKey: null,
      failedRequestKey: null,
      detourWaypoint: null
    };

    let els = {};

    function bindElements() {
      els = {
        quotaBanner: document.getElementById('gmp-quota-banner'),
        mapContainer: document.getElementById('safe-routes-map'),
        mapStatus: document.getElementById('safe-routes-status'),
        originSlot: document.getElementById('route-origin-slot'),
        destSlot: document.getElementById('route-dest-slot'),
        originSelected: document.getElementById('route-origin-selected'),
        destSelected: document.getElementById('route-dest-selected'),
        useMyLocBtn: document.getElementById('route-use-gps-btn'),
        swapBtn: document.getElementById('route-swap-btn'),
        modeBtns: Array.from(document.querySelectorAll('[data-route-mode]')),
        avoidTollsCheck: document.getElementById('route-avoid-tolls'),
        avoidHighwaysCheck: document.getElementById('route-avoid-highways'),
        findRoutesBtn: document.getElementById('find-safe-routes-btn'),
        detourBtn: document.getElementById('try-flood-detour-btn'),
        quickTripsRow: document.getElementById('route-quick-trips'),
        scannedFloodBanner: document.getElementById('route-scanned-flood-banner'),
        scannedFloodText: document.getElementById('route-scanned-flood-text'),
        routeCardsList: document.getElementById('route-cards-list'),
        routeStepsWrap: document.getElementById('route-steps-wrap'),
        routeStepsTitle: document.getElementById('route-steps-title'),
        routeStepsList: document.getElementById('route-steps-list'),
        openGmapsNavLink: document.getElementById('open-gmaps-nav-link'),
        floodZoneCountText: document.getElementById('route-flood-zones-count')
      };
    }

    function showStatus(msg, tone) {
      if (!els.mapStatus) return;
      els.mapStatus.textContent = msg;
      els.mapStatus.dataset.tone = tone || 'info';
      els.mapStatus.hidden = !msg;
    }

    function updateSelectedEndpointLabels() {
      if (els.originSelected) {
        els.originSelected.textContent = state.origin
          ? `Start: ${state.origin.label}`
          : 'Search above or click "Use My Location"';
      }
      if (els.destSelected) {
        els.destSelected.textContent = state.destination
          ? `Destination: ${state.destination.label}`
          : 'Search a Bengaluru destination above';
      }
    }

    function updateScannedFloodNotice() {
      if (!els.scannedFloodBanner || !els.scannedFloodText) return;
      if (state.scannedFlood) {
        els.scannedFloodText.textContent = `Avoiding scanned flood at ${state.scannedFlood.name} (~${state.scannedFlood.depthCm} cm water) along with active Bengaluru flood zones.`;
        els.scannedFloodBanner.hidden = false;
      } else {
        els.scannedFloodBanner.hidden = true;
      }
    }

    function clearRouteGraphics() {
      for (const poly of state.routePolylines) {
        if (poly && typeof poly.setMap === 'function') poly.setMap(null);
      }
      state.routePolylines = [];

      for (const m of state.waypointMarkers) {
        if (m) m.map = null;
      }
      state.waypointMarkers = [];
    }

    function clearFloodOverlays() {
      for (const item of state.floodOverlays) {
        if (item.circle && typeof item.circle.setMap === 'function') item.circle.setMap(null);
        if (item.marker) item.marker.map = null;
      }
      state.floodOverlays = [];
    }

    function getMergedFloodZones() {
      const merged = [];
      const pushIfDistinct = (z) => {
        if (!z || !Number.isFinite(Number(z.lat)) || !Number.isFinite(Number(z.lng))) return;
        const duplicate = merged.some((m) => haversineMeters(m.lat, m.lng, z.lat, z.lng) < 80);
        if (!duplicate) merged.push(z);
      };
      if (state.scannedFlood) pushIfDistinct(state.scannedFlood);
      for (const z of state.communityFloodZones) pushIfDistinct(z);
      for (const z of state.floodZones) pushIfDistinct(z);
      return merged;
    }

    function renderFloodZonesOnMap() {
      if (!state.map || !state.libs) return;
      clearFloodOverlays();

      const { Circle } = state.libs.maps;
      const { AdvancedMarkerElement, PinElement } = state.libs.marker;

      const allZones = getMergedFloodZones();

      if (els.floodZoneCountText) {
        els.floodZoneCountText.textContent =
          allZones.length > 0
            ? `${allZones.length} active flood zone${allZones.length === 1 ? '' : 's'} shown on map`
            : 'No flood zones reported yet';
      }

      for (const zone of allZones) {
        const isCritical = zone.depthCm >= 35 || zone.isScanned;
        const fillColor = isCritical ? '#dc2626' : '#d97706';

        const circle = new Circle({
          map: state.map,
          center: { lat: zone.lat, lng: zone.lng },
          radius: zone.radiusM || (isCritical ? 360 : 280),
          fillColor,
          fillOpacity: isCritical ? 0.2 : 0.14,
          strokeColor: fillColor,
          strokeOpacity: 0.72,
          strokeWeight: 1.5,
          clickable: false
        });

        const pin = new PinElement({
          background: fillColor,
          borderColor: '#ffffff',
          glyphColor: '#ffffff',
          glyphText: `${Math.round(zone.depthCm)}`,
          scale: isCritical ? 1.0 : 0.88
        });

        const marker = new AdvancedMarkerElement({
          map: state.map,
          position: { lat: zone.lat, lng: zone.lng },
          title: `${zone.name} (~${zone.depthCm} cm water)`
        });
        marker.append(pin);

        marker.addEventListener('click', () => {
          if (!state.infoWindow) return;
          const wrap = document.createElement('div');
          wrap.className = 'gmp-infowindow-content';
          const h = document.createElement('strong');
          h.textContent = zone.name;
          const p = document.createElement('p');
          p.textContent = `Reported water depth: ~${Math.round(zone.depthCm)} cm (${zone.severity || 'Flooded'})`;
          wrap.appendChild(h);
          wrap.appendChild(p);
          if (zone.ward) {
            const w = document.createElement('span');
            w.textContent = zone.ward;
            wrap.appendChild(w);
          }
          state.infoWindow.setContent(wrap);
          state.infoWindow.open({ map: state.map, anchor: marker });
        });

        state.floodOverlays.push({ circle, marker, zone });
      }
    }

    async function loadFloodZonesFromServer() {
      try {
        const res = await fetch('/api/hazards.geojson');
        if (!res.ok) return;
        const fc = await res.json();
        if (!fc || !Array.isArray(fc.features)) return;
        state.floodZones = fc.features
          .map((f) => {
            const coords = f && f.geometry && Array.isArray(f.geometry.coordinates) ? f.geometry.coordinates : null;
            const props = (f && f.properties) || {};
            if (!coords || coords.length < 2) return null;
            const lng = Number(coords[0]);
            const lat = Number(coords[1]);
            const depthCm = Number(props.depthCm) || 0;
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || depthCm < 12) return null;
            return {
              id: props.id || f.id,
              name: props.location || props.name || 'Flooded Junction',
              ward: props.ward || '',
              lat,
              lng,
              depthCm,
              severity: props.severity || 'Moderate',
              radiusM: depthCm >= 35 ? 360 : 280
            };
          })
          .filter(Boolean);
        renderFloodZonesOnMap();
      } catch {
        // Non-blocking
      }
    }

    async function drawAllRoutesOnMap() {
      if (!state.map || !state.evaluatedRoutes.length) return;
      clearRouteGraphics();

      const selectedItem = state.evaluatedRoutes[state.selectedRouteIdx] || state.evaluatedRoutes[0];

      // Draw unselected alternatives first underneath
      state.evaluatedRoutes.forEach((item, idx) => {
        if (idx === state.selectedRouteIdx) return;
        const strokeColor = item.exposure.status === 'flooded' ? '#ef4444' : '#94a3b8';
        const polys = item.route.createPolylines({
          polylineOptions: {
            map: state.map,
            strokeColor,
            strokeOpacity: item.exposure.status === 'flooded' ? 0.55 : 0.65,
            strokeWeight: 5,
            zIndex: 5
          }
        });
        polys.forEach((p) => {
          p.addListener('click', () => {
            state.selectedRouteIdx = idx;
            renderRouteCards();
            drawAllRoutesOnMap();
          });
        });
        state.routePolylines.push(...polys);
      });

      // Draw selected route prominently on top
      const selectedColor =
        selectedItem.exposure.status === 'clear'
          ? '#059669'
          : selectedItem.exposure.status === 'caution'
          ? '#d97706'
          : '#dc2626';

      const primaryPolys = selectedItem.route.createPolylines({
        polylineOptions: {
          map: state.map,
          strokeColor: selectedColor,
          strokeOpacity: 0.95,
          strokeWeight: 7,
          zIndex: 20
        }
      });
      state.routePolylines.push(...primaryPolys);

      try {
        const markers = await selectedItem.route.createWaypointAdvancedMarkers({ map: state.map });
        if (Array.isArray(markers)) {
          state.waypointMarkers.push(...markers);
        }
      } catch {
        // Marker helper optional if viewport lacks waypoints
      }

      if (selectedItem.route.viewport) {
        state.map.fitBounds(selectedItem.route.viewport, 48);
      } else if (Array.isArray(selectedItem.route.path) && selectedItem.route.path.length > 0 && state.libs.core) {
        const bounds = new state.libs.core.LatLngBounds();
        selectedItem.route.path.forEach((pt) => bounds.extend(pt));
        state.map.fitBounds(bounds, 48);
      }
    }

    function renderTurnByTurnSteps(item) {
      if (!els.routeStepsWrap || !els.routeStepsList) return;
      const legs = Array.isArray(item.route.legs) ? item.route.legs : [];
      const steps = [];
      for (const leg of legs) {
        if (Array.isArray(leg.steps)) {
          for (const st of leg.steps) steps.push(st);
        }
      }

      if (steps.length === 0) {
        els.routeStepsWrap.hidden = true;
        return;
      }

      els.routeStepsWrap.hidden = false;
      if (els.routeStepsTitle) {
        els.routeStepsTitle.textContent = `Turn-by-Turn Directions (${item.title})`;
      }
      els.routeStepsList.textContent = '';

      steps.forEach((step) => {
        const li = document.createElement('li');
        li.className = 'route-step-item';

        const instr = document.createElement('span');
        instr.className = 'route-step-instruction';
        instr.textContent =
          (step.instructions && String(step.instructions).trim()) ||
          (step.navigationInstruction && step.navigationInstruction.instructions) ||
          'Continue along road';

        const distText = readLocalizedText(
          step.localizedValues && step.localizedValues.distance,
          formatDistanceFallback(step.distanceMeters)
        );
        const meta = document.createElement('span');
        meta.className = 'route-step-dist';
        meta.textContent = distText;

        li.appendChild(instr);
        li.appendChild(meta);
        els.routeStepsList.appendChild(li);
      });
    }

    function renderRouteCards() {
      if (!els.routeCardsList) return;
      els.routeCardsList.textContent = '';

      if (state.evaluatedRoutes.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-inline';
        empty.textContent = 'Choose a start point and destination, then click Find Safe Routes.';
        els.routeCardsList.appendChild(empty);
        if (els.routeStepsWrap) els.routeStepsWrap.hidden = true;
        if (els.openGmapsNavLink) els.openGmapsNavLink.hidden = true;
        if (els.detourBtn) els.detourBtn.hidden = true;
        return;
      }

      const allExposed = state.evaluatedRoutes.every((r) => r.exposure.status === 'flooded');
      if (els.detourBtn) {
        els.detourBtn.hidden = !allExposed;
      }

      state.evaluatedRoutes.forEach((item, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'route-option-card';
        btn.dataset.exposure = item.exposure.status;
        if (idx === state.selectedRouteIdx) btn.classList.add('is-selected');

        const top = document.createElement('div');
        top.className = 'route-card-top';

        const title = document.createElement('span');
        title.className = 'route-card-title';
        title.textContent = item.title;

        const badge = document.createElement('span');
        badge.className = 'route-safety-label';
        badge.dataset.exposure = item.exposure.status;
        badge.textContent = item.exposure.label;

        top.appendChild(title);
        top.appendChild(badge);

        const metrics = document.createElement('div');
        metrics.className = 'route-card-metrics';
        metrics.textContent = `${item.durationText} · ${item.distanceText}`;

        const detail = document.createElement('p');
        detail.className = 'route-card-detail';
        detail.textContent = item.exposure.detail;

        btn.appendChild(top);
        btn.appendChild(metrics);
        btn.appendChild(detail);

        btn.addEventListener('click', () => {
          state.selectedRouteIdx = idx;
          renderRouteCards();
          drawAllRoutesOnMap();
        });

        els.routeCardsList.appendChild(btn);
      });

      const active = state.evaluatedRoutes[state.selectedRouteIdx] || state.evaluatedRoutes[0];
      renderTurnByTurnSteps(active);

      if (els.openGmapsNavLink && state.origin && state.destination) {
        els.openGmapsNavLink.href = buildGoogleMapsNavUrl(
          state.origin,
          state.destination,
          state.travelMode,
          active.detourWaypoint || null
        );
        els.openGmapsNavLink.hidden = false;
      }
    }

    async function computeSafeRoutes({ useDetour = false } = {}) {
      if (!state.initialized || !state.libs) {
        showStatus('Google Maps is still loading. Please wait a moment and try again.', 'info');
        return;
      }
      if (!state.origin || !state.destination) {
        showStatus('Please choose both a starting point and a destination.', 'warn');
        return;
      }

      const activeZones = getMergedFloodZones();

      const originInput = state.origin.location || state.origin.address || state.origin.label;
      const destInput = state.destination.location || state.destination.address || state.destination.label;

      let detourCandidates = [];
      if (useDetour && state.evaluatedRoutes.length > 0) {
        const baseRoute = state.evaluatedRoutes[0];
        const hitZone =
          (baseRoute.exposure.hits[0] && baseRoute.exposure.hits[0].zone) ||
          state.scannedFlood;
        const basePath = Array.isArray(baseRoute.route && baseRoute.route.path) ? baseRoute.route.path : [];
        const resolvedOrigin =
          state.origin.location || (basePath.length > 0 ? extractLatLng(basePath[0]) : null);
        const resolvedDest =
          state.destination.location || (basePath.length > 0 ? extractLatLng(basePath[basePath.length - 1]) : null);
        if (hitZone && resolvedOrigin && resolvedDest) {
          detourCandidates = computePerpendicularBypassWaypoints(
            resolvedOrigin,
            resolvedDest,
            hitZone,
            2.4
          );
        }
      }

      const reqKey = JSON.stringify({
        o: originInput,
        d: destInput,
        m: state.travelMode,
        t: state.avoidTolls,
        h: state.avoidHighways,
        detour: useDetour ? detourCandidates : null
      });

      // Guardrail: never auto-retry a latched failed key without input change
      if (reqKey === state.failedRequestKey && !useDetour) {
        showStatus('Please adjust your start, destination, or travel mode and try again.', 'warn');
        return;
      }

      const { Route } = state.libs.routes;
      if (els.findRoutesBtn) {
        els.findRoutesBtn.disabled = true;
        els.findRoutesBtn.textContent = useDetour ? 'Finding Flood Bypass...' : 'Finding Routes...';
      }
      if (els.detourBtn) els.detourBtn.disabled = true;
      showStatus(
        useDetour
          ? 'Calculating a flood-bypass detour around the waterlogged junction...'
          : 'Checking Google Maps for alternative routes and flood clearance...',
        'info'
      );

      try {
        const fields = [
          'path',
          'legs',
          'distanceMeters',
          'durationMillis',
          'localizedValues',
          'routeLabels',
          'viewport'
        ];
        const canTraffic = state.travelMode === 'DRIVING' || state.travelMode === 'TWO_WHEELER';
        const routeModifiers = {};
        if (state.avoidTolls) routeModifiers.avoidTolls = true;
        if (state.avoidHighways) routeModifiers.avoidHighways = true;

        let evaluated = [];

        if (useDetour && detourCandidates.length > 0) {
          for (let i = 0; i < detourCandidates.length; i += 1) {
            const viaPt = detourCandidates[i];
            const req = {
              origin: originInput,
              destination: destInput,
              intermediates: [{ location: viaPt, via: true }],
              travelMode: state.travelMode,
              fields
            };
            if (canTraffic) req.routingPreference = 'TRAFFIC_AWARE';
            if (Object.keys(routeModifiers).length > 0) req.routeModifiers = routeModifiers;

            const resp = await Route.computeRoutes(req);
            const r = resp && Array.isArray(resp.routes) && resp.routes[0];
            if (r) {
              const exposure = evaluateRouteFloodExposure(r.path, activeZones);
              evaluated.push({
                route: r,
                exposure,
                detourWaypoint: viaPt,
                title: `Flood Bypass Option ${i + 1}`,
                distanceText: readLocalizedText(
                  r.localizedValues && r.localizedValues.distance,
                  formatDistanceFallback(r.distanceMeters)
                ),
                durationText: readLocalizedText(
                  r.localizedValues && r.localizedValues.duration,
                  formatDurationFallback(r.durationMillis)
                )
              });
            }
          }
        } else {
          const req = {
            origin: originInput,
            destination: destInput,
            travelMode: state.travelMode,
            computeAlternativeRoutes: true,
            fields
          };
          if (canTraffic) req.routingPreference = 'TRAFFIC_AWARE';
          if (Object.keys(routeModifiers).length > 0) req.routeModifiers = routeModifiers;

          const resp = await Route.computeRoutes(req);
          const routes = resp && Array.isArray(resp.routes) ? resp.routes : [];

          evaluated = routes.map((r, idx) => {
            const exposure = evaluateRouteFloodExposure(r.path, activeZones);
            const routeName =
              idx === 0 ? 'Primary Route' : `Alternative Route ${idx}`;
            return {
              route: r,
              exposure,
              detourWaypoint: null,
              title: routeName,
              distanceText: readLocalizedText(
                r.localizedValues && r.localizedValues.distance,
                formatDistanceFallback(r.distanceMeters)
              ),
              durationText: readLocalizedText(
                r.localizedValues && r.localizedValues.duration,
                formatDurationFallback(r.durationMillis)
              )
            };
          });
        }

        if (evaluated.length === 0) {
          state.evaluatedRoutes = [];
          renderRouteCards();
          clearRouteGraphics();
          showStatus('No routes were found between these two locations. Try another Bengaluru landmark.', 'warn');
          return;
        }

        // Rank clearest routes first, then fastest duration
        const rankOrder = { clear: 0, caution: 1, flooded: 2 };
        evaluated.sort((a, b) => {
          const diff = rankOrder[a.exposure.status] - rankOrder[b.exposure.status];
          if (diff !== 0) return diff;
          return (Number(a.route.durationMillis) || 0) - (Number(b.route.durationMillis) || 0);
        });

        // Label the top safe alternative clearly
        if (evaluated[0].exposure.status === 'clear' && evaluated.length > 1) {
          evaluated[0].title = `Recommended Safe Route`;
        }

        state.lastRequestKey = reqKey;
        state.failedRequestKey = null;
        state.evaluatedRoutes = evaluated;
        state.selectedRouteIdx = 0;

        renderRouteCards();
        await drawAllRoutesOnMap();

        const clearCount = evaluated.filter((e) => e.exposure.status === 'clear').length;
        if (clearCount > 0) {
          showStatus(
            `Found ${evaluated.length} route option${evaluated.length === 1 ? '' : 's'} — ${clearCount} stay${clearCount === 1 ? 's' : ''} clear of reported floods.`,
            'ok'
          );
        } else {
          showStatus(
            `All ${evaluated.length} direct route${evaluated.length === 1 ? '' : 's'} pass near reported flooding. Click "Try Flood-Bypass Detour" below.`,
            'warn'
          );
        }
      } catch (err) {
        state.failedRequestKey = reqKey;
        if (isQuotaError(err)) {
          notifyQuotaExceeded();
          showStatus('Google Maps routing quota was reached. See the notice at the top of the page.', 'error');
        } else {
          const msg = err && err.message ? err.message : 'Unable to calculate routes right now.';
          showStatus(`Could not load routes (${msg}). Please check your locations and try again.`, 'error');
        }
      } finally {
        if (els.findRoutesBtn) {
          els.findRoutesBtn.disabled = false;
          els.findRoutesBtn.textContent = 'Find Safe Routes';
        }
        if (els.detourBtn) els.detourBtn.disabled = false;
      }
    }

    function mountPlaceAutocomplete(containerEl, placeholder, onPlacePicked) {
      if (!containerEl || !state.libs || !state.libs.places) return;
      const { PlaceAutocompleteElement } = state.libs.places;
      containerEl.textContent = '';

      const ac = new PlaceAutocompleteElement({
        includedRegionCodes: ['in'],
        locationBias: { center: BENGALURU_CENTER, radius: 30000 }
      });
      ac.setAttribute('placeholder', placeholder);
      ac.className = 'gmp-autocomplete-widget';

      ac.addEventListener('gmp-select', async (event) => {
        try {
          const prediction = event && event.placePrediction;
          if (!prediction || typeof prediction.toPlace !== 'function') return;
          const place = prediction.toPlace();
          await place.fetchFields({ fields: ['displayName', 'formattedAddress', 'location'] });
          const loc = extractLatLng(place.location);
          if (!loc) return;
          const label = place.displayName || place.formattedAddress || `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`;
          onPlacePicked({ label, location: loc });
        } catch (err) {
          if (isQuotaError(err)) {
            notifyQuotaExceeded();
          } else {
            showStatus('Could not read that selected place. Please pick another suggestion.', 'warn');
          }
        }
      });

      containerEl.appendChild(ac);
    }

    function renderQuickTrips() {
      if (!els.quickTripsRow) return;
      els.quickTripsRow.textContent = '';
      QUICK_TRIPS.forEach((trip) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-ghost btn-sm';
        btn.textContent = trip.label;
        btn.addEventListener('click', () => {
          state.origin = { label: trip.origin.label, address: trip.origin.address };
          state.destination = { label: trip.destination.label, address: trip.destination.address };
          state.failedRequestKey = null;
          updateSelectedEndpointLabels();
          computeSafeRoutes({ useDetour: false });
        });
        els.quickTripsRow.appendChild(btn);
      });
    }

    function bindUiEvents() {
      if (els.quotaBanner) {
        window.addEventListener('gmp-quota-exceeded', () => {
          els.quotaBanner.hidden = false;
        });
        if (quotaExceededTriggered) {
          els.quotaBanner.hidden = false;
        }
      }

      renderQuickTrips();

      els.modeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.routeMode || 'DRIVING';
          state.travelMode = mode;
          state.failedRequestKey = null;
          els.modeBtns.forEach((b) => {
            const active = b === btn;
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          if (state.origin && state.destination && state.initialized) {
            computeSafeRoutes({ useDetour: false });
          }
        });
      });

      if (els.avoidTollsCheck) {
        els.avoidTollsCheck.addEventListener('change', () => {
          state.avoidTolls = els.avoidTollsCheck.checked;
          state.failedRequestKey = null;
        });
      }

      if (els.avoidHighwaysCheck) {
        els.avoidHighwaysCheck.addEventListener('change', () => {
          state.avoidHighways = els.avoidHighwaysCheck.checked;
          state.failedRequestKey = null;
        });
      }

      if (els.swapBtn) {
        els.swapBtn.addEventListener('click', () => {
          const prevOrigin = state.origin;
          state.origin = state.destination;
          state.destination = prevOrigin;
          state.failedRequestKey = null;
          updateSelectedEndpointLabels();
          if (state.origin && state.destination && state.initialized) {
            computeSafeRoutes({ useDetour: false });
          }
        });
      }

      if (els.useMyLocBtn) {
        els.useMyLocBtn.addEventListener('click', () => {
          if (!navigator || !navigator.geolocation) {
            showStatus('Browser GPS location is not available here.', 'warn');
            return;
          }
          els.useMyLocBtn.disabled = true;
          els.useMyLocBtn.textContent = 'Locating...';
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              els.useMyLocBtn.disabled = false;
              els.useMyLocBtn.textContent = 'Use My Location';
              const lat = Number(pos.coords.latitude.toFixed(6));
              const lng = Number(pos.coords.longitude.toFixed(6));
              state.origin = { label: `My Current Location (${lat}, ${lng})`, location: { lat, lng } };
              state.failedRequestKey = null;
              updateSelectedEndpointLabels();
              if (state.map) {
                state.map.panTo({ lat, lng });
                state.map.setZoom(13);
              }
            },
            () => {
              els.useMyLocBtn.disabled = false;
              els.useMyLocBtn.textContent = 'Use My Location';
              showStatus('Could not read your GPS location. Please type a Bengaluru start point instead.', 'warn');
            },
            { enableHighAccuracy: true, timeout: 6000 }
          );
        });
      }

      if (els.findRoutesBtn) {
        els.findRoutesBtn.addEventListener('click', () => computeSafeRoutes({ useDetour: false }));
      }

      if (els.detourBtn) {
        els.detourBtn.addEventListener('click', () => computeSafeRoutes({ useDetour: true }));
      }
    }

    async function init() {
      bindElements();
      if (state.initialized) {
        await loadFloodZonesFromServer();
        if (state.map && window.google && window.google.maps && window.google.maps.event) {
          window.google.maps.event.trigger(state.map, 'resize');
        }
        return;
      }
      if (state.initializing) return;
      state.initializing = true;
      bindUiEvents();
      updateSelectedEndpointLabels();
      updateScannedFloodNotice();

      showStatus('Loading Google Maps for Bengaluru...', 'info');
      try {
        const cfgRes = await fetch('/api/maps/config');
        const cfg = cfgRes.ok ? await cfgRes.json() : { configured: false };
        if (!cfg.configured || !cfg.apiKey) {
          showStatus(
            'Google Maps API key is not configured yet. Please enable Google Maps in Settings > Secrets and refresh.',
            'error'
          );
          state.initializing = false;
          return;
        }

        await loadGoogleMapsBootstrap(cfg.apiKey);

        const [mapsLib, routesLib, placesLib, markerLib, coreLib] = await Promise.all([
          window.google.maps.importLibrary('maps'),
          window.google.maps.importLibrary('routes'),
          window.google.maps.importLibrary('places'),
          window.google.maps.importLibrary('marker'),
          window.google.maps.importLibrary('core')
        ]);

        state.libs = {
          maps: mapsLib,
          routes: routesLib,
          places: placesLib,
          marker: markerLib,
          core: coreLib
        };

        const { Map, InfoWindow } = mapsLib;
        state.map = new Map(els.mapContainer, {
          center: state.scannedFlood
            ? { lat: state.scannedFlood.lat, lng: state.scannedFlood.lng }
            : BENGALURU_CENTER,
          zoom: 12,
          mapId: 'DEMO_MAP_ID',
          internalUsageAttributionIds: [ATTRIBUTION_ID],
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true
        });
        state.infoWindow = new InfoWindow();

        mountPlaceAutocomplete(els.originSlot, 'Enter starting point in Bengaluru...', (picked) => {
          state.origin = picked;
          state.failedRequestKey = null;
          updateSelectedEndpointLabels();
          if (state.map) state.map.panTo(picked.location);
        });

        mountPlaceAutocomplete(els.destSlot, 'Enter destination in Bengaluru...', (picked) => {
          state.destination = picked;
          state.failedRequestKey = null;
          updateSelectedEndpointLabels();
        });

        state.initialized = true;
        state.initializing = false;

        await loadFloodZonesFromServer();
        showStatus('Search a start & destination or pick a quick Bengaluru route below to check flood-free alternatives.', 'info');
      } catch (err) {
        state.initializing = false;
        if (isQuotaError(err)) {
          notifyQuotaExceeded();
        }
        showStatus(
          `Unable to load Google Maps right now (${err && err.message ? err.message : 'network error'}).`,
          'error'
        );
      }
    }

    function setScannedFlood(analysis) {
      if (!analysis || !analysis.coordinates) {
        state.scannedFlood = null;
      } else {
        state.scannedFlood = {
          id: 'scanned-flood-active',
          name: analysis.location || 'Scanned Flood Location',
          ward: analysis.ward || '',
          lat: analysis.coordinates.lat,
          lng: analysis.coordinates.lng,
          depthCm: Number(analysis.depthCm) || 25,
          severity: (analysis.severity && analysis.severity.level) || 'Moderate',
          radiusM: (Number(analysis.depthCm) || 0) >= 35 ? 400 : 300,
          isScanned: true
        };
      }
      updateScannedFloodNotice();
      if (state.initialized) {
        renderFloodZonesOnMap();
        if (state.scannedFlood && state.map) {
          state.map.panTo({ lat: state.scannedFlood.lat, lng: state.scannedFlood.lng });
          state.map.setZoom(13);
        }
      }
    }

    function setCommunityFloodZones(zones) {
      state.communityFloodZones = Array.isArray(zones) ? zones.slice() : [];
      if (state.initialized) {
        renderFloodZonesOnMap();
        if (state.evaluatedRoutes.length > 0) {
          const merged = getMergedFloodZones();
          state.evaluatedRoutes.forEach((item) => {
            item.exposure = evaluateRouteFloodExposure(item.route.path, merged);
          });
          renderRouteCards();
        }
      }
    }

    return {
      init,
      setScannedFlood,
      setCommunityFloodZones,
      refreshFloodZones: loadFloodZonesFromServer
    };
  }

  const controller = createSafeRoutesController();

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      haversineMeters,
      evaluateRouteFloodExposure,
      computePerpendicularBypassWaypoints,
      buildGoogleMapsNavUrl,
      QUICK_TRIPS
    };
  } else if (root) {
    root.HydroWatchSafeRoutes = controller;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
