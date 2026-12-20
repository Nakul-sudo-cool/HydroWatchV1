/**
 * public/i18n.js
 * HydroWatch English & Kannada (ಕನ್ನಡ) Localization Engine
 * Dual-mode classic script: runs in browsers as window.HydroWatchI18n and in Node CommonJS.
 */
(function (root) {
  'use strict';

  const STORAGE_KEY = 'hydrowatch.lang';

  const TEXT_MAP = {
    en: {
      brandTagline: 'Bengaluru Flood Safety & Routing',
      navChecker: 'Flood Checker',
      navRoutes: 'Safe Routes',
      navAlerts: 'City Alerts',
      navBbmp: 'Report to BBMP',
      skipLink: 'Skip to flood checker',

      presetsHeading: 'Sample Bengaluru Locations',
      presetsHint: 'Click any area below to see a live flood check',
      uploadHeading: 'Upload a Flood Photo',
      uploadHint: 'Drop a street photo to check water depth and whether your vehicle can pass',
      dropzoneTitle: 'Drop a flood photo here or click to choose',
      dropzoneHint: 'JPEG, PNG, or WebP · Large photos are resized automatically',
      anchorLabel: 'Known Object in Photo (Optional)',
      anchorAuto: 'Detect automatically',
      corridorLabel: 'Area in Bengaluru',
      useGps: 'Use My Location',
      locating: 'Locating...',
      recheckPhoto: 'Re-check Photo',
      clearBtn: 'Clear',
      blurFacesLabel: 'Blur Faces & Plates First',
      autoZoomLabel: 'Auto Close-Up Check',
      manualMeasure: 'Manual Measure',
      clearMeasure: 'Clear Measure',
      measuredBadge: 'Manually measured',
      blurArea: 'Blur Area',
      autoBlur: 'Auto-Blur',
      undoBtn: 'Undo',
      clearBlurs: 'Clear Blurs',

      canvasHeading: 'Flood Photo View',
      noPhotoSelected: 'No photo selected yet',
      layerWater: 'Water Line',
      layerRef: 'Landmarks',
      layerHazard: 'Dangers',
      layerVehicle: 'Vehicles',
      canvasEmptyTitle: 'Choose a photo to check flood depth',
      canvasEmptySub:
        'Pick one of the Bengaluru sample locations above or upload a street photo to see water depth, vehicle safety, and local hazards.',
      spatialNoteDefault: 'Hover or click any box on the photo for details',

      telemetryHeading: 'Water Depth & Safety Summary',
      waitingPhoto: 'Waiting for a photo',
      depthMetricLabel: 'Estimated Water Depth',
      noReadingYet: 'No reading yet',
      depthRangePlaceholder: 'Estimate range will appear here',
      terrainPlaceholder: 'Area details will appear after checking a photo',
      roadRiskLabel: 'Road Risk Level',
      waitingStatus: 'Waiting',
      tierLow: 'Low',
      tierModerate: 'Moderate',
      tierHigh: 'High',
      tierExtreme: 'Extreme',
      pickSamplePrompt: 'Pick a sample or upload a photo to check road safety.',
      plainAdvicePrompt: 'You will see plain advice on whether it is safe to cross.',

      clearanceHeading: 'Can My Vehicle Pass?',
      clearanceHint: 'Clear go / no-go guidance based on safe wading height for each vehicle type',
      clearanceEmpty: 'Vehicle safety guidance will appear here after checking a photo.',
      hazardsHeading: 'Watch Out For',
      hazardsHint: 'Hidden street dangers and what we spotted in the photo',
      hazardsEmpty: 'No dangers checked yet.',
      observationsEmpty: 'A plain-English summary of what is visible in the photo will appear here.',
      anchorsHeading: 'How We Measured It',
      anchorsHint: 'Everyday street objects used to judge depth · Hover or click to highlight on the photo',
      anchorsEmpty: 'Measured street objects will appear here after checking a photo.',
      advisoriesHeading: 'Safety Tips',
      advisoriesHint: 'Practical steps for drivers, walkers, and local transit',
      advisoriesEmpty: 'Helpful safety steps will appear here after checking a photo.',

      nextRoutesTitle: 'Avoid This Flood',
      nextRoutesSub: 'Find flood-free alternative routes on Google Maps.',
      nextRoutesBtn: 'Find Safe Routes →',
      nextAlertsTitle: 'City Alerts & Warning Card',
      nextAlertsSub: 'Post to the live city feed or send on WhatsApp & SMS.',
      nextAlertsBtn: 'Share Flood Alert →',
      nextBbmpTitle: 'Report to BBMP',
      nextBbmpSub: 'Generate a complaint draft with this photo’s details.',
      nextBbmpBtn: 'Report Flood →',

      geojsonHeading: 'Share & Export Map Data',
      geojsonHint: 'Download or share flood markers for navigation apps',
      geojsonFilterLabel: 'Show Risk Levels',
      previewData: 'Preview Data',
      copyLink: 'Copy Link',
      downloadMapFile: 'Download Map File',
      clearSavedReports: 'Clear Saved Reports',

      routesTitle: 'Safe Alternative Routes',
      routesSubtitle:
        'Compare live Google Maps alternatives across Bengaluru, spot flooded junctions along the way, and launch turn-by-turn navigation on the clearest route.',
      backToChecker: '← Back to Flood Checker',
      planTripHeading: 'Plan Your Trip',
      planTripHint: 'Search Bengaluru places or pick a quick commute below',
      startLabel: 'Starting Point',
      destLabel: 'Destination',
      swapBtn: 'Swap',
      modeCar: 'Car / SUV',
      modeTwoWheeler: 'Two-Wheeler',
      modeWalk: 'Walk',
      avoidTolls: 'Avoid tolls',
      avoidHighways: 'Avoid highways',
      findSafeRoutes: 'Find Safe Routes',
      tryDetour: 'Try Flood-Bypass Detour',
      quickTripsLabel: 'Quick Bengaluru Routes',
      routeOptionsHeading: 'Route Options',
      routeOptionsHint: 'Ranked from clearest of floods to most exposed · Click any route to inspect',
      routeOptionsEmpty: 'Choose a start point and destination, then click Find Safe Routes.',
      openGmapsNav: 'Start Turn-by-Turn in Google Maps ↗',
      liveMapHeading: 'Live Bengaluru Flood & Route Map',
      legendClear: 'Clear Route',
      legendCaution: 'Near Flood',
      legendFlood: 'Flooded Zone',

      alertsTitle: 'City Alerts & Warning Card',
      alertsSubtitle:
        'Share one-click flood warnings with family and neighbors on WhatsApp or SMS, and view or confirm live flood reports across Bengaluru.',
      authSignedOutHint: 'Sign in with Google to post a live flood report or confirm road conditions.',
      authSignInBtn: 'Sign in with Google',
      authSignOutBtn: 'Sign Out',
      publishPanelHeading: 'Post Current Check to Live City Feed',
      publishPanelHint: 'Saved to the shared Bengaluru database and synced straight into Safe Routes',
      publishBtn: 'Post Live Flood Alert',
      publishingBtn: 'Posting...',
      publishNoScanHint: 'Check or upload a flood photo in Flood Checker first, or select an area to share.',

      warningCardHeading: 'WhatsApp & SMS Warning Card',
      warningCardHint: 'Ready-to-send commuter alert built from your scan or any live city report',
      landmarkInputLabel: 'Landmark / Cross-Road Note (Optional)',
      landmarkPlaceholder: 'e.g., Near Ecospace Gate 2 / Silk Board service road',
      messagePreviewLabel: 'Message Text Preview',
      sendWhatsapp: 'Send on WhatsApp',
      sendSms: 'Send via SMS',
      copyAlertText: 'Copy Alert Text',
      savePngCard: 'Save Warning Card (PNG)',

      liveFeedHeading: 'Live Bengaluru Flood Feed',
      liveFeedHint: 'Real-time flood points shared by commuters · Active points are avoided in Safe Routes',
      filterAll: 'All',
      filterActive: 'Active Only',
      filterCleared: 'Cleared',
      stillFloodedBtn: 'Still Flooded',
      clearedBtn: 'Cleared',
      shareCardBtn: 'Use in Card',
      safeRouteAroundBtn: 'Safe Route Around',
      activeTag: 'Active Flood',
      clearedTag: 'Water Cleared',

      bbmpTitle: 'Report Flood to BBMP',
      bbmpSubtitle:
        'Review the details gathered from your scanned photo, check the BBMP website, and open BBMP Sahaaya to file your complaint.',
      bbmpEvidenceTitle: 'Scanned Flood Evidence',
      bbmpEvidenceHint: 'Details automatically pulled from your last scan',
      bbmpPhotoEmptyTitle: 'No flood photo scanned yet.',
      bbmpPhotoEmptySub:
        'You can still type your complaint manually on the right, or go back to Flood Checker to scan a photo first.',
      bbmpPortalHeading: 'BBMP Sahaaya Website',
      bbmpPortalHint: 'Official Bengaluru flood & drain complaint portal · 24/7 Helpline: 1533',
      checkBbmpBtn: 'Check BBMP Website',
      bbmpDraftHeading: 'Flood Complaint Draft',
      bbmpDraftHint: 'Edit any field below before copying or opening the BBMP portal',
      bbmpCategoryLabel: 'Suggested BBMP Category',
      bbmpAreaLabel: 'Area, Ward & GPS',
      bbmpLandmarkLabel: 'Nearest Landmark or Cross Road (Type Manually)',
      bbmpSubjectLabel: 'Complaint Subject',
      bbmpDetailsLabel: 'Complaint Details (Ready to Paste on BBMP Website)',
      copySubject: 'Copy subject',
      copyDetails: 'Copy details',
      copyFullTicket: 'Copy Full Ticket',
      savePhotoAttach: 'Save Photo to Attach',
      openBbmpPortal: 'Open BBMP Complaint Portal ↗'
    },

    kn: {
      brandTagline: 'ಬೆಂಗಳೂರು ಪ್ರವಾಹ ಸುರಕ್ಷತೆ ಮತ್ತು ಮಾರ್ಗದರ್ಶಿ',
      navChecker: 'ಪ್ರವಾಹ ಪರಿಶೀಲನೆ',
      navRoutes: 'ಸುರಕ್ಷಿತ ಮಾರ್ಗಗಳು',
      navAlerts: 'ನಗರ ಎಚ್ಚರಿಕೆಗಳು',
      navBbmp: 'ಬಿಬಿಎಂಪಿ ದೂರು',
      skipLink: 'ಪ್ರವಾಹ ಪರಿಶೀಲನೆಗೆ ತೆರಳಿ',

      presetsHeading: 'ಬೆಂಗಳೂರು ಮಾದರಿ ಸ್ಥಳಗಳು',
      presetsHint: 'ನೇರ ಪ್ರವಾಹ ಪರಿಶೀಲನೆಗಾಗಿ ಕೆಳಗಿನ ಯಾವುದೇ ಸ್ಥಳವನ್ನು ಕ್ಲಿಕ್ ಮಾಡಿ',
      uploadHeading: 'ಪ್ರವಾಹದ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
      uploadHint: 'ನೀರಿನ ಆಳ ಮತ್ತು ನಿಮ್ಮ ವಾಹನ ಹೋಗಬಹುದೇ ಎಂದು ತಿಳಿಯಲು ರಸ್ತೆ ಫೋಟೋ ಹಾಕಿ',
      dropzoneTitle: 'ಪ್ರವಾಹದ ಫೋಟೋವನ್ನು ಇಲ್ಲಿ ಬಿಡಿ ಅಥವಾ ಆಯ್ಕೆ ಮಾಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ',
      dropzoneHint: 'JPEG, PNG, ಅಥವಾ WebP · ದೊಡ್ಡ ಫೋಟೋಗಳನ್ನು ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಚಿಕ್ಕದಾಗಿಸಲಾಗುತ್ತದೆ',
      anchorLabel: 'ಫೋಟೋದಲ್ಲಿರುವ ತಿಳಿದಿರುವ ವಸ್ತು (ಐಚ್ಛಿಕ)',
      anchorAuto: 'ಸ್ವಯಂಚಾಲಿತವಾಗಿ ಪತ್ತೆಹಚ್ಚಿ',
      corridorLabel: 'ಬೆಂಗಳೂರಿನ ಪ್ರದೇಶ',
      useGps: 'ನನ್ನ ಸ್ಥಳ ಬಳಸಿ',
      locating: 'ಸ್ಥಳ ಹುಡುಕುತ್ತಿದೆ...',
      recheckPhoto: 'ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ',
      clearBtn: 'ತೆರವುಗೊಳಿಸಿ',
      blurFacesLabel: 'ಮೊದಲು ಮುಖ ಮತ್ತು ನಂಬರ್ ಪ್ಲೇಟ್ ಮಸುಕುಗೊಳಿಸಿ',
      autoZoomLabel: 'ಸ್ವಯಂ ಹತ್ತಿರದ ಪರಿಶೀಲನೆ',
      manualMeasure: 'ಕೈಯಾರೆ ಅಳೆಯಿರಿ',
      clearMeasure: 'ಅಳತೆ ತೆರವುಗೊಳಿಸಿ',
      measuredBadge: 'ಕೈಯಾರೆ ಅಳೆಯಲಾಗಿದೆ',
      blurArea: 'ಭಾಗ ಮಸುಕುಗೊಳಿಸಿ',
      autoBlur: 'ಸ್ವಯಂ ಮಸುಕು',
      undoBtn: 'ಹಿಂದಕ್ಕೆ',
      clearBlurs: 'ಮಸುಕು ತೆಗೆಯಿರಿ',

      canvasHeading: 'ಪ್ರವಾಹ ಫೋಟೋ ನೋಟ',
      noPhotoSelected: 'ಇನ್ನೂ ಯಾವುದೇ ಫೋಟೋ ಆಯ್ಕೆಯಾಗಿಲ್ಲ',
      layerWater: 'ನೀರಿನ ಮಟ್ಟ',
      layerRef: 'ಗುರುತುಗಳು',
      layerHazard: 'ಅಪಾಯಗಳು',
      layerVehicle: 'ವಾಹನಗಳು',
      canvasEmptyTitle: 'ನೀರಿನ ಆಳ ಪರೀಕ್ಷಿಸಲು ಫೋಟೋ ಆಯ್ಕೆಮಾಡಿ',
      canvasEmptySub:
        'ನೀರಿನ ಆಳ, ವಾಹನ ಸುರಕ್ಷತೆ ಮತ್ತು ಸ್ಥಳೀಯ ಅಪಾಯಗಳನ್ನು ನೋಡಲು ಮೇಲಿನ ಬೆಂಗಳೂರು ಸ್ಥಳವನ್ನು ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
      spatialNoteDefault: 'ವಿವರಗಳಿಗಾಗಿ ಫೋಟೋ ಮೇಲಿನ ಯಾವುದೇ ಚೌಕವನ್ನು ಕ್ಲಿಕ್ ಮಾಡಿ',

      telemetryHeading: 'ನೀರಿನ ಆಳ ಮತ್ತು ಸುರಕ್ಷತಾ ಸಾರಾಂಶ',
      waitingPhoto: 'ಫೋಟೋಕ್ಕಾಗಿ ಕಾಯುತ್ತಿದೆ',
      depthMetricLabel: 'ಅಂದಾಜು ನೀರಿನ ಆಳ',
      noReadingYet: 'ಇನ್ನೂ ಅಳತೆ ಇಲ್ಲ',
      depthRangePlaceholder: 'ಅಂದಾಜು ವ್ಯಾಪ್ತಿ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ',
      terrainPlaceholder: 'ಫೋಟೋ ಪರಿಶೀಲಿಸಿದ ನಂತರ ಪ್ರದೇಶದ ವಿವರಗಳು ಕಾಣಿಸುತ್ತವೆ',
      roadRiskLabel: 'ರಸ್ತೆ ಅಪಾಯದ ಮಟ್ಟ',
      waitingStatus: 'ಕಾಯುತ್ತಿದೆ',
      tierLow: 'ಕಡಿಮೆ',
      tierModerate: 'ಮಧ್ಯಮ',
      tierHigh: 'ಹೆಚ್ಚು',
      tierExtreme: 'ತೀವ್ರ',
      pickSamplePrompt: 'ರಸ್ತೆ ಸುರಕ್ಷತೆ ನೋಡಲು ಮಾದರಿ ಆಯ್ಕೆಮಾಡಿ ಅಥವಾ ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ.',
      plainAdvicePrompt: 'ದಾಟುವುದು ಸುರಕ್ಷಿತವೇ ಎಂಬ ಸ್ಪಷ್ಟ ಸಲಹೆ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.',

      clearanceHeading: 'ನನ್ನ ವಾಹನ ಹೋಗಬಹುದೇ?',
      clearanceHint: 'ಪ್ರತಿ ವಾಹನದ ಸುರಕ್ಷಿತ ನೀರಿನ ಮಟ್ಟದ ಆಧಾರದ ಮೇಲೆ ಸ್ಪಷ್ಟ ಮಾರ್ಗದರ್ಶನ',
      clearanceEmpty: 'ಫೋಟೋ ಪರಿಶೀಲಿಸಿದ ನಂತರ ವಾಹನ ಸುರಕ್ಷತಾ ಸಲಹೆ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.',
      hazardsHeading: 'ಎಚ್ಚರಿಕೆ ವಹಿಸಿ',
      hazardsHint: 'ರಸ್ತೆಯ ಗುಪ್ತ ಅಪಾಯಗಳು ಮತ್ತು ಫೋಟೋದಲ್ಲಿ ಕಂಡುಬಂದ ಅಂಶಗಳು',
      hazardsEmpty: 'ಇನ್ನೂ ಯಾವುದೇ ಅಪಾಯಗಳನ್ನು ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ.',
      observationsEmpty: 'ಫೋಟೋದಲ್ಲಿ ಕಾಣುವ ಸ್ಥಿತಿಯ ಸರಳ ಸಾರಾಂಶ ಇಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.',
      anchorsHeading: 'ನಾವು ಹೇಗೆ ಅಳೆದಿದ್ದೇವೆ',
      anchorsHint: 'ನೀರಿನ ಆಳ ಅಳೆಯಲು ಬಳಸಿದ ರಸ್ತೆಯ ವಸ್ತುಗಳು',
      anchorsEmpty: 'ಅಳೆಯಲಾದ ವಸ್ತುಗಳು ಫೋಟೋ ಪರಿಶೀಲಿಸಿದ ನಂತರ ಕಾಣಿಸುತ್ತವೆ.',
      advisoriesHeading: 'ಸುರಕ್ಷತಾ ಸಲಹೆಗಳು',
      advisoriesHint: 'ಚಾಲಕರು, ಪಾದಚಾರಿಗಳು ಮತ್ತು ಪ್ರಯಾಣಿಕರಿಗೆ ಉಪಯುಕ್ತ ಸಲಹೆಗಳು',
      advisoriesEmpty: 'ಫೋಟೋ ಪರಿಶೀಲಿಸಿದ ನಂತರ ಸುರಕ್ಷತಾ ಸಲಹೆಗಳು ಕಾಣಿಸುತ್ತವೆ.',

      nextRoutesTitle: 'ಈ ಪ್ರವಾಹವನ್ನು ತಪ್ಪಿಸಿ',
      nextRoutesSub: 'Google Maps ನಲ್ಲಿ ಪ್ರವಾಹ-ರಹಿತ ಪರ್ಯಾಯ ಮಾರ್ಗಗಳನ್ನು ಹುಡುಕಿ.',
      nextRoutesBtn: 'ಸುರಕ್ಷಿತ ಮಾರ್ಗ ನೋಡಿ →',
      nextAlertsTitle: 'ನಗರ ಎಚ್ಚರಿಕೆ ಮತ್ತು ವಾರ್ನಿಂಗ್ ಕಾರ್ಡ್',
      nextAlertsSub: 'ಲೈವ್ ಸಿಟಿ ಫೀಡ್‌ಗೆ ಹಾಕಿ ಅಥವಾ WhatsApp ಮತ್ತು SMS ಮೂಲಕ ಕಳುಹಿಸಿ.',
      nextAlertsBtn: 'ಎಚ್ಚರಿಕೆ ಹಂಚಿಕೊಳ್ಳಿ →',
      nextBbmpTitle: 'ಬಿಬಿಎಂಪಿಗೆ ದೂರು ನೀಡಿ',
      nextBbmpSub: 'ಈ ಫೋಟೋ ವಿವರಗಳೊಂದಿಗೆ ಬಿಬಿಎಂಪಿ ದೂರು ಕರಡು ತಯಾರಿಸಿ.',
      nextBbmpBtn: 'ದೂರು ನೀಡಿ →',

      geojsonHeading: 'ನಕ್ಷೆ ಡೇಟಾ ಹಂಚಿಕೊಳ್ಳಿ ಮತ್ತು ಡೌನ್‌ಲೋಡ್ ಮಾಡಿ',
      geojsonHint: 'ನ್ಯಾವಿಗೇಷನ್ ಆ್ಯಪ್‌ಗಳಿಗಾಗಿ ಪ್ರವಾಹ ಡೇಟಾ ಪಡೆಯಿರಿ',
      geojsonFilterLabel: 'ಅಪಾಯದ ಮಟ್ಟ ತೋರಿಸಿ',
      previewData: 'ಡೇಟಾ ನೋಡಿ',
      copyLink: 'ಲಿಂಕ್ ಕಾಪಿ ಮಾಡಿ',
      downloadMapFile: 'ನಕ್ಷೆ ಫೈಲ್ ಡೌನ್‌ಲೋಡ್',
      clearSavedReports: 'ಉಳಿಸಿದ ವರದಿ ತೆರವುಗೊಳಿಸಿ',

      routesTitle: 'ಸುರಕ್ಷಿತ ಪರ್ಯಾಯ ಮಾರ್ಗಗಳು',
      routesSubtitle:
        'ಬೆಂಗಳೂರಿನ ಲೈವ್ Google Maps ಪರ್ಯಾಯ ಮಾರ್ಗಗಳನ್ನು ಹೋಲಿಸಿ, ಪ್ರವಾಹದ ಜಂಕ್ಷನ್‌ಗಳನ್ನು ತಪ್ಪಿಸಿ ಮತ್ತು ಸುರಕ್ಷಿತ ಮಾರ್ಗದಲ್ಲಿ ಪ್ರಯಾಣಿಸಿ.',
      backToChecker: '← ಪ್ರವಾಹ ಪರಿಶೀಲನೆಗೆ ಹಿಂತಿರುಗಿ',
      planTripHeading: 'ನಿಮ್ಮ ಪ್ರಯಾಣವನ್ನು ಯೋಜಿಸಿ',
      planTripHint: 'ಬೆಂಗಳೂರಿನ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಿ ಅಥವಾ ಕೆಳಗಿನ ತ್ವರಿತ ಮಾರ್ಗವನ್ನು ಆರಿಸಿ',
      startLabel: 'ಪ್ರಾರಂಭದ ಸ್ಥಳ',
      destLabel: 'ಗಮ್ಯಸ್ಥಾನ',
      swapBtn: 'ಬದಲಿಸಿ',
      modeCar: 'ಕಾರು / ಎಸ್‌ಯುವಿ',
      modeTwoWheeler: 'ದ್ವಿಚಕ್ರ ವಾಹನ',
      modeWalk: 'ನಡಿಗೆ',
      avoidTolls: 'ಟೋಲ್ ತಪ್ಪಿಸಿ',
      avoidHighways: 'ಹೈವೇ ತಪ್ಪಿಸಿ',
      findSafeRoutes: 'ಸುರಕ್ಷಿತ ಮಾರ್ಗ ಹುಡುಕಿ',
      tryDetour: 'ಪ್ರವಾಹ-ತಪ್ಪಿಸುವ ಸುತ್ತು ಮಾರ್ಗ ನೋಡಿ',
      quickTripsLabel: 'ತ್ವರಿತ ಬೆಂಗಳೂರು ಮಾರ್ಗಗಳು',
      routeOptionsHeading: 'ಮಾರ್ಗದ ಆಯ್ಕೆಗಳು',
      routeOptionsHint: 'ಪ್ರವಾಹ ಮುಕ್ತ ಮಾರ್ಗದಿಂದ ಕ್ರಮವಾಗಿ ಜೋಡಿಸಲಾಗಿದೆ · ನೋಡಲು ಕ್ಲಿಕ್ ಮಾಡಿ',
      routeOptionsEmpty: 'ಪ್ರಾರಂಭ ಮತ್ತು ಗಮ್ಯಸ್ಥಾನವನ್ನು ಆರಿಸಿ ನಂತರ ಸುರಕ್ಷಿತ ಮಾರ್ಗ ಹುಡುಕಿ ಕ್ಲಿಕ್ ಮಾಡಿ.',
      openGmapsNav: 'Google Maps ನಲ್ಲಿ ನ್ಯಾವಿಗೇಷನ್ ಆರಂಭಿಸಿ ↗',
      liveMapHeading: 'ಲೈವ್ ಬೆಂಗಳೂರು ಪ್ರವಾಹ ಮತ್ತು ಮಾರ್ಗ ನಕ್ಷೆ',
      legendClear: 'ಸುರಕ್ಷಿತ ಮಾರ್ಗ',
      legendCaution: 'ಪ್ರವಾಹದ ಸಮೀಪ',
      legendFlood: 'ಪ್ರವಾಹ ಪೀಡಿತ ಪ್ರದೇಶ',

      alertsTitle: 'ನಗರ ಎಚ್ಚರಿಕೆಗಳು ಮತ್ತು ವಾರ್ನಿಂಗ್ ಕಾರ್ಡ್',
      alertsSubtitle:
        'ಕುಟುಂಬ ಮತ್ತು ಪ್ರಯಾಣಿಕರಿಗೆ ಒಂದೇ ಕ್ಲಿಕ್‌ನಲ್ಲಿ WhatsApp ಅಥವಾ SMS ಪ್ರವಾಹ ಎಚ್ಚರಿಕೆ ಕಳುಹಿಸಿ, ಮತ್ತು ಬೆಂಗಳೂರಿನ ಲೈವ್ ವರದಿಗಳನ್ನು ನೋಡಿ.',
      authSignedOutHint: 'ಲೈವ್ ಪ್ರವಾಹ ವರದಿ ಪ್ರಕಟಿಸಲು ಅಥವಾ ರಸ್ತೆ ಸ್ಥಿತಿಯನ್ನು ಖಚಿತಪಡಿಸಲು Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ.',
      authSignInBtn: 'Google ಮೂಲಕ ಸೈನ್ ಇನ್ ಮಾಡಿ',
      authSignOutBtn: 'ಸೈನ್ ಔಟ್',
      publishPanelHeading: 'ಪ್ರಸ್ತುತ ಪರಿಶೀಲನೆಯನ್ನು ಲೈವ್ ಸಿಟಿ ಫೀಡ್‌ಗೆ ಹಾಕಿ',
      publishPanelHint: 'ಬೆಂಗಳೂರು ಹಂಚಿಕೆಯ ಡೇಟಾಬೇಸ್‌ನಲ್ಲಿ ಉಳಿಸಲಾಗುತ್ತದೆ ಮತ್ತು ಸುರಕ್ಷಿತ ಮಾರ್ಗಗಳಿಗೆ ತಕ್ಷಣವೇ ಸಿಂಕ್ ಆಗುತ್ತದೆ',
      publishBtn: 'ಲೈವ್ ಪ್ರವಾಹ ಎಚ್ಚರಿಕೆ ಪ್ರಕಟಿಸಿ',
      publishingBtn: 'ಪ್ರಕಟಿಸಲಾಗುತ್ತಿದೆ...',
      publishNoScanHint: 'ಮೊದಲು ಪ್ರವಾಹ ಪರಿಶೀಲನೆಯಲ್ಲಿ ಫೋಟೋ ಸ್ಕ್ಯಾನ್ ಮಾಡಿ ಅಥವಾ ಪ್ರದೇಶವನ್ನು ಆಯ್ಕೆಮಾಡಿ.',

      warningCardHeading: 'WhatsApp ಮತ್ತು SMS ಎಚ್ಚರಿಕೆ ಕಾರ್ಡ್',
      warningCardHint: 'ನಿಮ್ಮ ಸ್ಕ್ಯಾನ್ ಅಥವಾ ಯಾವುದೇ ನಗರ ವರದಿಯಿಂದ ಸಿದ್ಧವಾದ ಪ್ರಯಾಣಿಕರ ಎಚ್ಚರಿಕೆ',
      landmarkInputLabel: 'ಹತ್ತಿರದ ಗುರುತು / ಕ್ರಾಸ್ ರಸ್ತೆ ಸೂಚನೆ (ಐಚ್ಛಿಕ)',
      landmarkPlaceholder: 'ಉದಾ: ಇಕೋಸ್ಪೇಸ್ ಗೇಟ್ 2 ಹತ್ತಿರ / ಸಿಲ್ಕ್ ಬೋರ್ಡ್ ಸರ್ವೀಸ್ ರಸ್ತೆ',
      messagePreviewLabel: 'ಸಂದೇಶದ ಪೂರ್ವವೀಕ್ಷಣೆ',
      sendWhatsapp: 'WhatsApp ನಲ್ಲಿ ಕಳುಹಿಸಿ',
      sendSms: 'SMS ಮೂಲಕ ಕಳುಹಿಸಿ',
      copyAlertText: 'ಎಚ್ಚರಿಕೆ ಪಠ್ಯ ಕಾಪಿ ಮಾಡಿ',
      savePngCard: 'ಎಚ್ಚರಿಕೆ ಕಾರ್ಡ್ ಉಳಿಸಿ (PNG)',

      liveFeedHeading: 'ಲೈವ್ ಬೆಂಗಳೂರು ಪ್ರವಾಹ ಫೀಡ್',
      liveFeedHint: 'ಪ್ರಯಾಣಿಕರು ಹಂಚಿಕೊಂಡ ನೇರ ಪ್ರವಾಹ ಮಾಹಿತಿ · ಸಕ್ರಿಯ ಸ್ಥಳಗಳನ್ನು ಸುರಕ್ಷಿತ ಮಾರ್ಗಗಳು ತಪ್ಪಿಸುತ್ತವೆ',
      filterAll: 'ಎಲ್ಲಾ',
      filterActive: 'ಸಕ್ರಿಯ ಮಾತ್ರ',
      filterCleared: 'ನೀರು ಇಳಿದಿದೆ',
      stillFloodedBtn: 'ಇನ್ನೂ ನೀರಿದೆ',
      clearedBtn: 'ನೀರು ಇಳಿದಿದೆ',
      shareCardBtn: 'ಕಾರ್ಡ್‌ನಲ್ಲಿ ಬಳಸಿ',
      safeRouteAroundBtn: 'ಪರ್ಯಾಯ ಮಾರ್ಗ ನೋಡಿ',
      activeTag: 'ಸಕ್ರಿಯ ಪ್ರವಾಹ',
      clearedTag: 'ನೀರು ಇಳಿದಿದೆ',

      bbmpTitle: 'ಬಿಬಿಎಂಪಿಗೆ ಪ್ರವಾಹ ದೂರು ನೀಡಿ',
      bbmpSubtitle:
        'ನಿಮ್ಮ ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ ಫೋಟೋದ ವಿವರಗಳನ್ನು ಪರಿಶೀಲಿಸಿ, ಬಿಬಿಎಂಪಿ ವೆಬ್‌ಸೈಟ್ ಪರೀಕ್ಷಿಸಿ ಮತ್ತು ಬಿಬಿಎಂಪಿ ಸಹಾಯ ಪೋರ್ಟಲ್‌ನಲ್ಲಿ ದೂರು ದಾಖಲಿಸಿ.',
      bbmpEvidenceTitle: 'ಸ್ಕ್ಯಾನ್ ಮಾಡಿದ ಪ್ರವಾಹದ ಸಾಕ್ಷಿ',
      bbmpEvidenceHint: 'ನಿಮ್ಮ ಕೊನೆಯ ಸ್ಕ್ಯಾನ್‌ನಿಂದ ಸ್ವಯಂಚಾಲಿತವಾಗಿ ತೆಗೆದುಕೊಂಡ ವಿವರಗಳು',
      bbmpPhotoEmptyTitle: 'ಇನ್ನೂ ಯಾವುದೇ ಪ್ರವಾಹ ಫೋಟೋ ಸ್ಕ್ಯಾನ್ ಮಾಡಿಲ್ಲ.',
      bbmpPhotoEmptySub:
        'ನೀವು ಬಲಭಾಗದಲ್ಲಿ ನಿಮ್ಮ ದೂರನ್ನು ಟೈಪ್ ಮಾಡಬಹುದು ಅಥವಾ ಮೊದಲು ಪ್ರವಾಹ ಪರಿಶೀಲನೆಯಲ್ಲಿ ಫೋಟೋ ಸ್ಕ್ಯಾನ್ ಮಾಡಬಹುದು.',
      bbmpPortalHeading: 'ಬಿಬಿಎಂಪಿ ಸಹಾಯ ವೆಬ್‌ಸೈಟ್',
      bbmpPortalHint: 'ಅಧಿಕೃತ ಬೆಂಗಳೂರು ಪ್ರವಾಹ ಮತ್ತು ಚರಂಡಿ ದೂರು ಪೋರ್ಟಲ್ · 24/7 ಸಹಾಯವಾಣಿ: 1533',
      checkBbmpBtn: 'ಬಿಬಿಎಂಪಿ ವೆಬ್‌ಸೈಟ್ ಪರಿಶೀಲಿಸಿ',
      bbmpDraftHeading: 'ಪ್ರವಾಹ ದೂರು ಕರಡು',
      bbmpDraftHint: 'ಬಿಬಿಎಂಪಿ ಪೋರ್ಟಲ್‌ಗೆ ಕಾಪಿ ಮಾಡುವ ಮೊದಲು ಕೆಳಗಿನ ವಿವರಗಳನ್ನು ತಿದ್ದುಪಡಿ ಮಾಡಬಹುದು',
      bbmpCategoryLabel: 'ಶಿಫಾರಸು ಮಾಡಿದ ಬಿಬಿಎಂಪಿ ವರ್ಗ',
      bbmpAreaLabel: 'ಪ್ರದೇಶ, ವಾರ್ಡ್ ಮತ್ತು GPS',
      bbmpLandmarkLabel: 'ಹತ್ತಿರದ ಗುರುತು ಅಥವಾ ಕ್ರಾಸ್ ರಸ್ತೆ (ಟೈಪ್ ಮಾಡಿ)',
      bbmpSubjectLabel: 'ದೂರಿನ ವಿಷಯ',
      bbmpDetailsLabel: 'ದೂರಿನ ವಿವರಗಳು (ಬಿಬಿಎಂಪಿ ಪೋರ್ಟಲ್‌ಗೆ ಪೇಸ್ಟ್ ಮಾಡಲು ಸಿದ್ಧ)',
      copySubject: 'ವಿಷಯ ಕಾಪಿ',
      copyDetails: 'ವಿವರ ಕಾಪಿ',
      copyFullTicket: 'ಸಂಪೂರ್ಣ ದೂರು ಕಾಪಿ',
      savePhotoAttach: 'ಲಗತ್ತಿಸಲು ಫೋಟೋ ಉಳಿಸಿ',
      openBbmpPortal: 'ಬಿಬಿಎಂಪಿ ದೂರು ಪೋರ್ಟಲ್ ತೆರೆಯಿರಿ ↗'
    }
  };

  function getSavedLang() {
    try {
      if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored === 'kn' || stored === 'en') return stored;
      }
    } catch {
      // Ignore storage access restrictions
    }
    return 'en';
  }

  let currentLang = getSavedLang();
  const listeners = new Set();

  function getLang() {
    return currentLang;
  }

  function setLang(lang) {
    const next = lang === 'kn' ? 'kn' : 'en';
    currentLang = next;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage failure
    }
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = next === 'kn' ? 'kn' : 'en';
    }
    applyDomTranslations(next);
    listeners.forEach((cb) => {
      try {
        cb(next);
      } catch {
        // Ignore subscriber error
      }
    });
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('hydrowatch-lang-changed', { detail: { lang: next } }));
    }
    return next;
  }

  function onChange(cb) {
    if (typeof cb === 'function') listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function t(key, langOverride) {
    const lang = langOverride === 'kn' || langOverride === 'en' ? langOverride : currentLang;
    const dict = TEXT_MAP[lang] || TEXT_MAP.en;
    return dict[key] !== undefined ? dict[key] : (TEXT_MAP.en[key] || key);
  }

  function getEverydayDepthLabel(depthCm, langOverride) {
    const lang = langOverride || currentLang;
    const d = Math.max(0, Number(depthCm) || 0);
    if (lang === 'kn') {
      if (d < 10) return 'ಕಣಕಾಲಿನ ಮಟ್ಟದ ನೀರು';
      if (d < 25) return 'ಮೊಣಕಾಲಿನ ಕೆಳಭಾಗದ ನೀರು';
      if (d < 45) return 'ಮೊಣಕಾಲಿನ ಮಟ್ಟದ ನೀರು';
      if (d < 65) return 'ತೊಡೆ ಮಟ್ಟದ ಪ್ರವಾಹ';
      return 'ಸೊಂಟದ ಮಟ್ಟ ಅಥವಾ ಅದಕ್ಕಿಂತ ಹೆಚ್ಚು';
    }
    if (d < 10) return 'Ankle-deep puddle';
    if (d < 25) return 'Shin-deep water';
    if (d < 45) return 'Knee-deep water';
    if (d < 65) return 'Thigh-deep flooding';
    return 'Waist-deep or deeper';
  }

  function getSeveritySimpleLabel(levelOrTier, langOverride) {
    const lang = langOverride || currentLang;
    const raw = String(levelOrTier || '').trim().toLowerCase();
    let tier = 2;
    if (raw === '1' || raw === 'minimal') tier = 1;
    else if (raw === '2' || raw === 'moderate') tier = 2;
    else if (raw === '3' || raw === 'severe') tier = 3;
    else if (raw === '4' || raw === 'critical') tier = 4;

    if (lang === 'kn') {
      if (tier === 1) return 'ಕಡಿಮೆ ಅಪಾಯ';
      if (tier === 2) return 'ಮಧ್ಯಮ ಅಪಾಯ';
      if (tier === 3) return 'ಹೆಚ್ಚು ಅಪಾಯ';
      return 'ತೀವ್ರ ಅಪಾಯ';
    }
    if (tier === 1) return 'Low Risk';
    if (tier === 2) return 'Moderate Risk';
    if (tier === 3) return 'High Risk';
    return 'Extreme Risk';
  }

  function getSeverityStatusText(tier, langOverride) {
    const lang = langOverride || currentLang;
    const n = Number(tier) || 2;
    if (lang === 'kn') {
      if (n <= 1) return 'ಕಡಿಮೆ ಅಪಾಯ — ವಾಹನ ಚಲಾಯಿಸಲು ಸುರಕ್ಷಿತ';
      if (n === 2) return 'ಮಧ್ಯಮ ನೀರು — ದ್ವಿಚಕ್ರ ವಾಹನಗಳಿಗೆ ಅಪಾಯಕಾರಿ';
      if (n === 3) return 'ಆಳವಾದ ನೀರು — ಕಾರುಗಳಿಗೆ ಸುರಕ್ಷಿತವಲ್ಲ';
      return 'ಅಪಾಯಕಾರಿ ಪ್ರವಾಹ — ಒಳಗೆ ಹೋಗಬೇಡಿ';
    }
    if (n <= 1) return 'Low Risk — Safe to Drive';
    if (n === 2) return 'Moderate Water — Risky for Two-Wheelers';
    if (n === 3) return 'Deep Water — Unsafe for Cars';
    return 'Dangerous Flooding — Stay Out';
  }

  function getSeverityDescriptionText(tier, langOverride) {
    const lang = langOverride || currentLang;
    const n = Number(tier) || 2;
    if (lang === 'kn') {
      if (n <= 1) return '10 cm ಗಿಂತ ಕಡಿಮೆ ಆಳದ ನೀರು. ಸಾಮಾನ್ಯ ಎಚ್ಚರಿಕೆಯೊಂದಿಗೆ ಚಲಿಸಬಹುದು.';
      if (n === 2) return '10–30 cm ನೀರು ರಸ್ತೆ ಬದಿಯ ಕಲ್ಲುಗಳನ್ನು ಮುಚ್ಚಿದೆ. ಸ್ಕೂಟರ್ ಮತ್ತು ಸಣ್ಣ ಕಾರುಗಳಿಗೆ ಅಪಾಯ.';
      if (n === 3) return '30–60 cm ಮೊಣಕಾಲಿನ ಮಟ್ಟದ ನೀರು. ಕಾರುಗಳು ನೀರಿನಲ್ಲಿ ಕೆಟ್ಟು ನಿಲ್ಲಬಹುದು; ಅಂಡರ್‌ಪಾಸ್ ತಪ್ಪಿಸಿ.';
      return '60+ cm ಸೊಂಟದ ಮಟ್ಟದ ನೀರು. ಎಲ್ಲಾ ವಾಹನಗಳು ಮತ್ತು ಜನರಿಗೆ ಅಪಾಯಕಾರಿ — ಹಿಂತಿರುಗಿ.';
    }
    if (n <= 1) return 'Shallow ankle-deep puddles under 10 cm. Safe to drive with normal care.';
    if (n === 2) return 'Shin-deep water covering street curbs (10–30 cm). Risky for scooters and low cars.';
    if (n === 3) return 'Knee-deep flooding (30–60 cm). Regular cars can stall or get stuck; avoid underpasses.';
    return 'Waist-deep or deeper water (60+ cm). Dangerous for all vehicles and people — turn around.';
  }

  function getVehicleStatusLabel(status, langOverride) {
    const lang = langOverride || currentLang;
    const norm = String(status || '').toUpperCase();
    if (lang === 'kn') {
      if (norm === 'PASSABLE') return 'ಹೋಗಬಹುದು';
      if (norm === 'CAUTION') return 'ನಿಧಾನವಾಗಿ ಚಲಿಸಿ';
      return 'ಪ್ರವೇಶಿಸಬೇಡಿ';
    }
    if (norm === 'PASSABLE') return 'Safe to Pass';
    if (norm === 'CAUTION') return 'Drive Slowly';
    return 'Do Not Enter';
  }

  function getVehicleDisplayName(id, fallback, langOverride) {
    const lang = langOverride || currentLang;
    if (lang === 'kn') {
      if (id === 'two-wheelers') return 'ಸ್ಕೂಟರ್ ಮತ್ತು ಬೈಕ್‌ಗಳು';
      if (id === 'sedans') return 'ಕಾರುಗಳು ಮತ್ತು ಹ್ಯಾಚ್‌ಬ್ಯಾಕ್';
      if (id === 'SUVs') return 'ಎಸ್‌ಯುವಿ ಮತ್ತು ಎತ್ತರದ ಕಾರುಗಳು';
      if (id === 'buses/trucks') return 'ಬಸ್ ಮತ್ತು ದೊಡ್ಡ ಟ್ರಕ್‌ಗಳು';
    }
    if (id === 'two-wheelers') return 'Scooters & Motorcycles';
    if (id === 'sedans') return 'Cars & Hatchbacks';
    if (id === 'SUVs') return 'SUVs & Tall Cars';
    if (id === 'buses/trucks') return 'Buses & Large Trucks';
    return fallback || id;
  }

  function getVehicleAdvisoryText(id, status, fallback, langOverride) {
    const lang = langOverride || currentLang;
    if (lang !== 'kn') return fallback || '';
    const norm = String(status || '').toUpperCase();
    if (id === 'two-wheelers') {
      if (norm === 'PASSABLE') return 'ನಿಧಾನವಾಗಿ ಚಲಾಯಿಸಬಹುದು. ಜಾರುವ ರಸ್ತೆ ಮತ್ತು ಗುಂಡಿಗಳ ಬಗ್ಗೆ ಗಮನವಿರಲಿ.';
      if (norm === 'CAUTION') return 'ತುಂಬಾ ನಿಧಾನವಾಗಿ ಹೋಗಿ. ನೀರು ಸೈಲೆನ್ಸರ್ ಹತ್ತಿರ ಬರಬಹುದು.';
      return 'ಪ್ರವೇಶಿಸಬೇಡಿ. ಎಂಜಿನ್ ಆಫ್ ಆಗಬಹುದು ಮತ್ತು ನೀರಿನ ರಭಸಕ್ಕೆ ಬೀಳುವ ಅಪಾಯವಿದೆ.';
    }
    if (id === 'sedans') {
      if (norm === 'PASSABLE') return 'ಚಲಾಯಿಸಲು ಸುರಕ್ಷಿತ. ನೀರು ಎಂಜಿನ್ ಒಳಗೆ ಹೋಗದಂತೆ ನಿಧಾನವಾಗಿ ಚಲಿಸಿ.';
      if (norm === 'CAUTION') return 'ನಿಧಾನವಾಗಿ ಚಲಿಸಿ. ನೀರು ಬಾಗಿಲಿನ ಅಂಚಿನವರೆಗೆ ಇದೆ — ಆಳವಾದ ಗುಂಡಿಗಳನ್ನು ತಪ್ಪಿಸಿ.';
      return 'ಪ್ರವೇಶಿಸಬೇಡಿ. ಎಂಜಿನ್‌ಗೆ ನೀರು ನುಗ್ಗಿ ಕಾರು ಕೆಟ್ಟು ನಿಲ್ಲುವ ಅಪಾಯವಿದೆ.';
    }
    if (id === 'SUVs') {
      if (norm === 'PASSABLE') return 'ಸಾಕಷ್ಟು ಗ್ರೌಂಡ್ ಕ್ಲಿಯರೆನ್ಸ್ ಇರುವುದರಿಂದ ಸುರಕ್ಷಿತವಾಗಿ ಹೋಗಬಹುದು.';
      if (norm === 'CAUTION') return 'ಕಡಿಮೆ ಗೇರ್‌ನಲ್ಲಿ ನಿಧಾನವಾಗಿ ಚಲಿಸಿ ಮತ್ತು ಅಂಡರ್‌ಪಾಸ್‌ಗಳನ್ನು ತಪ್ಪಿಸಿ.';
      return 'ಪ್ರವೇಶಿಸಬೇಡಿ. ಈ ಆಳದಲ್ಲಿ ಎತ್ತರದ ವಾಹನಗಳೂ ನಿಯಂತ್ರಣ ಕಳೆದುಕೊಳ್ಳಬಹುದು.';
    }
    if (norm === 'PASSABLE') return 'ಬಸ್ ಮತ್ತು ಭಾರೀ ಟ್ರಕ್‌ಗಳಿಗೆ ಸುರಕ್ಷಿತ. ಲೋ-ಫ್ಲೋರ್ ಎಸಿ ಬಸ್‌ಗಳು ಎಚ್ಚರಿಕೆ ವಹಿಸಿ.';
    if (norm === 'CAUTION') return 'ಅಲೆಗಳು ಏಳದಂತೆ ನಿಧಾನವಾಗಿ ಚಲಿಸಿ. ಲೋ-ಫ್ಲೋರ್ ಎಸಿ ಬಸ್‌ಗಳು ಪ್ರವೇಶಿಸಬೇಡಿ.';
    return 'ಪ್ರವೇಶಿಸಬೇಡಿ. ಬಸ್ ಮತ್ತು ದೊಡ್ಡ ಟ್ರಕ್‌ಗಳಿಗೂ ನೀರು ತುಂಬಾ ಆಳವಾಗಿದೆ.';
  }

  function getPriorityLabel(priority, langOverride) {
    const lang = langOverride || currentLang;
    const norm = String(priority || '').toUpperCase();
    if (lang === 'kn') {
      if (norm === 'CRITICAL') return 'ತುರ್ತು';
      if (norm === 'HIGH') return 'ಪ್ರಮುಖ';
      if (norm === 'MEDIUM') return 'ಎಚ್ಚರಿಕೆ';
      return 'ಮಾಹಿತಿ';
    }
    if (norm === 'CRITICAL') return 'Urgent';
    if (norm === 'HIGH') return 'Important';
    if (norm === 'MEDIUM') return 'Caution';
    return 'Info';
  }

  function applyDomTranslations(langOverride) {
    if (typeof document === 'undefined') return;
    const lang = langOverride || currentLang;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) {
        el.textContent = t(key, lang);
      }
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) {
        el.setAttribute('placeholder', t(key, lang));
      }
    });
    const toggleEn = document.getElementById('lang-btn-en');
    const toggleKn = document.getElementById('lang-btn-kn');
    if (toggleEn && toggleKn) {
      const isKn = lang === 'kn';
      toggleEn.classList.toggle('is-active', !isKn);
      toggleEn.setAttribute('aria-pressed', !isKn ? 'true' : 'false');
      toggleKn.classList.toggle('is-active', isKn);
      toggleKn.setAttribute('aria-pressed', isKn ? 'true' : 'false');
    }
  }

  const exportsObj = {
    STORAGE_KEY,
    TEXT_MAP,
    getLang,
    setLang,
    onChange,
    t,
    getEverydayDepthLabel,
    getSeveritySimpleLabel,
    getSeverityStatusText,
    getSeverityDescriptionText,
    getVehicleStatusLabel,
    getVehicleDisplayName,
    getVehicleAdvisoryText,
    getPriorityLabel,
    applyDomTranslations
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  } else if (root) {
    root.HydroWatchI18n = exportsObj;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
