// CampusRide — Driver Console & Student Pickup / Drop Tracker
// Strict sequential lifecycle: Morning (Home -> School) auto-switches smoothly to Afternoon (School -> Home)
// when all active students are dropped at school, and stays locked in Afternoon until all active students are dropped at home.
class DriverHomePage {
  static currentVanId = null;
  static currentVanLabel = null;
  static currentVanPlate = null;
  static driverName = null;
  static currentUser = null;
  static currentUserId = null;
  static cachedStudents = [];
  static searchQuery = '';
  static tripMode = 'morning'; // 'morning' | 'afternoon' (server-enforced sequential lock)
  static absentChildIds = null;
  static isCampusPresent = false;
  static isTransitioning = false;
  static journeyActive = false;
  static journeyPhase = null;
  static journeyStartedAt = null;
  static gpsWatchId = null;
  static gpsCoarseWatchId = null;
  static gpsPulseTimer = null;
  static gpsFetchInFlight = false;
  static lastKnownCoords = null;
  static lastKnownAccAt = 0;
  static lastGpsSentAt = 0;
  static gpsStatus = 'idle'; // 'idle' | 'acquiring' | 'live' | 'denied' | 'error'
  static gpsErrorMsg = '';
  static hasAttachedSSE = false;

  static updateGpsBadgeUI() {
    const badgeEl = document.getElementById('driver-gps-lock-pill');
    const warnEl = document.getElementById('driver-gps-error-banner');
    if (badgeEl) {
      if (DriverHomePage.gpsStatus === 'live') {
        badgeEl.textContent = '📡 GPS Live';
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400/25 text-white text-[10px] font-black border border-emerald-200/50 shrink-0';
      } else if (DriverHomePage.gpsStatus === 'denied' || DriverHomePage.gpsStatus === 'error') {
        badgeEl.textContent = '⚠️ Enable GPS';
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500 text-white text-[10px] font-black border border-white/40 shrink-0 cursor-pointer';
      } else {
        badgeEl.textContent = '⏳ Getting GPS';
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 text-white text-[10px] font-black border border-white/30 shrink-0';
      }
    }
    if (warnEl) {
      const showWarn = DriverHomePage.journeyActive && (DriverHomePage.gpsStatus === 'denied' || DriverHomePage.gpsStatus === 'error');
      warnEl.classList.toggle('hidden', !showWarn);
      const msgEl = warnEl.querySelector('[data-gps-warn-text]');
      if (msgEl && DriverHomePage.gpsErrorMsg) {
        msgEl.textContent = DriverHomePage.gpsErrorMsg;
      }
    }
  }

  static transmitGpsCoords(coords, force = false) {
    if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
    if (coords.latitude === 0 && coords.longitude === 0) return;

    const now = Date.now();
    const acc = Number(coords.accuracy);
    // Do not downgrade recent precise (<60m) GPS fix with coarse (>150m) cell/IP fix
    if (DriverHomePage.lastKnownCoords && (now - DriverHomePage.lastKnownAccAt < 10000) && Number.isFinite(acc) && acc > 150) {
      if (!force) return;
    } else {
      DriverHomePage.lastKnownCoords = coords;
      if (Number.isFinite(acc) && acc <= 60) DriverHomePage.lastKnownAccAt = now;
    }

    if (!DriverHomePage.currentVanId || !DriverHomePage.journeyActive) return;
    if (!force && (now - DriverHomePage.lastGpsSentAt < 850)) return;
    DriverHomePage.lastGpsSentAt = now;
    DriverHomePage.gpsStatus = 'live';
    DriverHomePage.gpsErrorMsg = '';
    DriverHomePage.updateGpsBadgeUI();

    const activeCoords = DriverHomePage.lastKnownCoords || coords;
    window.api.request('/api/location/update', {
      method: 'POST',
      body: JSON.stringify({
        vanId: DriverHomePage.currentVanId,
        lat: activeCoords.latitude,
        lng: activeCoords.longitude,
        speed: activeCoords.speed || 0,
        heading: activeCoords.heading || 0
      })
    }).catch(() => {});
  }

  static primeGpsFromUserGesture() {
    if (window.CampusRideAndroid) {
      try {
        if (typeof window.CampusRideAndroid.requestLocationPermission === 'function') {
          window.CampusRideAndroid.requestLocationPermission();
        }
        if (typeof window.CampusRideAndroid.startNativeLocationUpdates === 'function') {
          window.CampusRideAndroid.startNativeLocationUpdates();
        }
        if (typeof window.CampusRideAndroid.getNativeLocationJson === 'function') {
          const nativeLoc = JSON.parse(window.CampusRideAndroid.getNativeLocationJson() || '{}');
          if (Number.isFinite(Number(nativeLoc.lat)) && Number.isFinite(Number(nativeLoc.lng)) && !(Number(nativeLoc.lat) === 0 && Number(nativeLoc.lng) === 0)) {
            DriverHomePage.lastKnownCoords = {
              latitude: Number(nativeLoc.lat),
              longitude: Number(nativeLoc.lng),
              speed: Number(nativeLoc.speed) || 0,
              heading: Number(nativeLoc.heading) || 0,
              accuracy: Number(nativeLoc.accuracy) || 20
            };
          }
        }
      } catch {}
    }
    if (!navigator.geolocation) {
      DriverHomePage.gpsStatus = 'denied';
      DriverHomePage.gpsErrorMsg = 'Geolocation is not supported on this device.';
      return;
    }
    DriverHomePage.gpsStatus = DriverHomePage.lastKnownCoords ? 'live' : 'acquiring';
    DriverHomePage.gpsErrorMsg = '';
    const acceptFix = (pos) => {
      if (pos && pos.coords) {
        DriverHomePage.lastKnownCoords = pos.coords;
        if (DriverHomePage.journeyActive) DriverHomePage.transmitGpsCoords(pos.coords, true);
      }
    };
    const onErr = (err) => {
      if (err && err.code === 1) {
        DriverHomePage.gpsStatus = 'denied';
        DriverHomePage.gpsErrorMsg = 'Location permission denied. Allow Location access in your phone/browser settings, then tap Retry GPS.';
        DriverHomePage.updateGpsBadgeUI();
      }
    };
    try {
      // Fast coarse/cached lock right inside user click gesture
      navigator.geolocation.getCurrentPosition(acceptFix, onErr, {
        enableHighAccuracy: false,
        maximumAge: 60000,
        timeout: 4000
      });
      // Precise GPS lock in parallel
      navigator.geolocation.getCurrentPosition(acceptFix, onErr, {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 12000
      });
    } catch {}
  }

  static startGpsWatch() {
    if (window.CampusRideAndroid && typeof window.CampusRideAndroid.startNativeLocationUpdates === 'function') {
      try { window.CampusRideAndroid.startNativeLocationUpdates(); } catch {}
    }
    window.__crNativeLocationGranted = () => {
      if (DriverHomePage.journeyActive) {
        DriverHomePage.gpsStatus = 'acquiring';
        DriverHomePage.gpsErrorMsg = '';
        DriverHomePage.updateGpsBadgeUI();
        DriverHomePage.startGpsWatch();
      }
    };
    if (!DriverHomePage.currentVanId || (!navigator.geolocation && !window.CampusRideAndroid)) {
      if (!navigator.geolocation) {
        DriverHomePage.gpsStatus = 'denied';
        DriverHomePage.gpsErrorMsg = 'Geolocation unavailable on this device.';
        DriverHomePage.updateGpsBadgeUI();
      }
      return;
    }
    DriverHomePage.gpsStatus = DriverHomePage.lastKnownCoords ? 'live' : 'acquiring';
    DriverHomePage.updateGpsBadgeUI();

    if (DriverHomePage.lastKnownCoords) {
      DriverHomePage.transmitGpsCoords(DriverHomePage.lastKnownCoords, true);
    }

    const onPos = (pos) => {
      if (pos && pos.coords) DriverHomePage.transmitGpsCoords(pos.coords, false);
    };

    const startCoarseWatcher = () => {
      if (DriverHomePage.gpsCoarseWatchId !== null) return;
      try {
        DriverHomePage.gpsCoarseWatchId = navigator.geolocation.watchPosition(
          onPos,
          () => {},
          { enableHighAccuracy: false, maximumAge: 10000, timeout: 10000 }
        );
      } catch {}
    };

    const onGeoErr = (err) => {
      if (!err) return;
      if (err.code === 1) {
        DriverHomePage.gpsStatus = 'denied';
        DriverHomePage.gpsErrorMsg = 'Location permission denied. Enable Location for CampusRide & tap Retry GPS.';
        DriverHomePage.updateGpsBadgeUI();
      } else {
        startCoarseWatcher();
        if (!DriverHomePage.lastKnownCoords) {
          DriverHomePage.gpsStatus = 'error';
          DriverHomePage.gpsErrorMsg = 'GPS signal blocked or Phone Location is OFF. Turn on GPS / Location Services & tap Retry.';
          DriverHomePage.updateGpsBadgeUI();
        }
      }
    };

    if (DriverHomePage.gpsWatchId === null) {
      try {
        // Immediate Tier-1 fast lock (works indoors & on laptops/Android WebViews)
        navigator.geolocation.getCurrentPosition(
          (pos) => { if (pos && pos.coords) DriverHomePage.transmitGpsCoords(pos.coords, true); },
          onGeoErr,
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 4500 }
        );
        // Immediate Tier-2 precise road-level GPS
        navigator.geolocation.getCurrentPosition(
          (pos) => { if (pos && pos.coords) DriverHomePage.transmitGpsCoords(pos.coords, true); },
          onGeoErr,
          { enableHighAccuracy: true, maximumAge: 2000, timeout: 12000 }
        );
        DriverHomePage.gpsWatchId = navigator.geolocation.watchPosition(
          onPos,
          onGeoErr,
          { enableHighAccuracy: true, maximumAge: 1500, timeout: 12000 }
        );
      } catch {
        DriverHomePage.gpsStatus = 'denied';
        DriverHomePage.updateGpsBadgeUI();
      }
    }

    // Active 1s live heartbeat ensures smooth 1-second GPS map updates without stalling
    if (DriverHomePage.gpsPulseTimer === null) {
      DriverHomePage.gpsPulseTimer = setInterval(() => {
        if (!DriverHomePage.journeyActive || !DriverHomePage.currentVanId) {
          DriverHomePage.stopGpsWatch();
          return;
        }
        if (window.CampusRideAndroid && typeof window.CampusRideAndroid.getNativeLocationJson === 'function') {
          try {
            const nl = JSON.parse(window.CampusRideAndroid.getNativeLocationJson() || '{}');
            if (nl.permission === 'denied') {
              DriverHomePage.gpsStatus = 'denied';
              DriverHomePage.gpsErrorMsg = 'Allow Location permission in CampusRide Driver, then tap Retry GPS.';
              DriverHomePage.updateGpsBadgeUI();
            } else if (nl.enabled === false) {
              DriverHomePage.gpsStatus = 'error';
              DriverHomePage.gpsErrorMsg = 'Turn ON Phone GPS / Location in Quick Settings, then tap Retry GPS.';
              DriverHomePage.updateGpsBadgeUI();
            } else if (Number.isFinite(Number(nl.lat)) && Number.isFinite(Number(nl.lng)) && !(Number(nl.lat) === 0 && Number(nl.lng) === 0)) {
              DriverHomePage.transmitGpsCoords({
                latitude: Number(nl.lat),
                longitude: Number(nl.lng),
                speed: Number(nl.speed) || 0,
                heading: Number(nl.heading) || 0,
                accuracy: Number(nl.accuracy) || 20
              }, true);
            }
          } catch {}
        }
        if (DriverHomePage.lastKnownCoords && (Date.now() - DriverHomePage.lastGpsSentAt >= 900)) {
          DriverHomePage.transmitGpsCoords(DriverHomePage.lastKnownCoords, true);
        }
        if (!DriverHomePage.gpsFetchInFlight) {
          DriverHomePage.gpsFetchInFlight = true;
          const useHighAcc = Boolean(DriverHomePage.lastKnownCoords);
          try {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                DriverHomePage.gpsFetchInFlight = false;
                if (pos && pos.coords) DriverHomePage.transmitGpsCoords(pos.coords, true);
              },
              (err) => {
                DriverHomePage.gpsFetchInFlight = false;
                if (err && err.code === 1) onGeoErr(err);
              },
              { enableHighAccuracy: useHighAcc, maximumAge: useHighAcc ? 2000 : 30000, timeout: 6000 }
            );
          } catch {
            DriverHomePage.gpsFetchInFlight = false;
          }
        }
      }, 1000);
    }
  }

  static stopGpsWatch() {
    if (window.CampusRideAndroid && typeof window.CampusRideAndroid.stopNativeLocationUpdates === 'function') {
      try { window.CampusRideAndroid.stopNativeLocationUpdates(); } catch {}
    }
    if (DriverHomePage.gpsWatchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(DriverHomePage.gpsWatchId); } catch {}
    }
    if (DriverHomePage.gpsCoarseWatchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(DriverHomePage.gpsCoarseWatchId); } catch {}
    }
    DriverHomePage.gpsWatchId = null;
    DriverHomePage.gpsCoarseWatchId = null;
    DriverHomePage.gpsFetchInFlight = false;
    if (DriverHomePage.gpsPulseTimer !== null) {
      clearInterval(DriverHomePage.gpsPulseTimer);
      DriverHomePage.gpsPulseTimer = null;
    }
    DriverHomePage.lastKnownCoords = null;
    DriverHomePage.lastKnownAccAt = 0;
    DriverHomePage.lastGpsSentAt = 0;
    DriverHomePage.gpsStatus = 'idle';
    DriverHomePage.gpsErrorMsg = '';
  }

  static renderJourneyControlHtml(mode) {
    if (DriverHomePage.journeyActive) {
      const activePhase = DriverHomePage.journeyPhase || mode || 'morning';
      const isAfternoon = activePhase === 'afternoon';
      const startedTime = DriverHomePage.formatTimeShort(DriverHomePage.journeyStartedAt) || 'Now';
      const gradCls = isAfternoon
        ? 'from-indigo-600 via-violet-600 to-purple-600 shadow-indigo-600/25'
        : 'from-emerald-600 via-teal-600 to-green-600 shadow-emerald-600/25';
      const endHint = isAfternoon
        ? 'Auto-picks up on Campus Exit • Ends when all dropped at Home'
        : 'Live on Parent & Staff maps • Ends automatically on Campus Exit';
      return `
        <div class="p-3.5 rounded-2xl bg-gradient-to-r ${gradCls} text-white shadow-lg flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <div class="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-xl shrink-0">
              <span class="animate-pulse">${isAfternoon ? '🌇' : '🌅'}</span>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="font-black text-sm leading-tight">${isAfternoon ? 'Afternoon Journey Live' : 'Morning Journey Live'}</span>
                <span class="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full">Started ${startedTime}</span>
              </div>
              <p class="text-[11px] text-white/90 mt-0.5 leading-snug">${endHint}</p>
            </div>
          </div>
          <span id="driver-gps-lock-pill" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${DriverHomePage.gpsStatus === 'live' ? 'bg-emerald-400/25 border-emerald-200/50' : (DriverHomePage.gpsStatus === 'denied' || DriverHomePage.gpsStatus === 'error') ? 'bg-rose-500 border-white/40 cursor-pointer' : 'bg-white/20 border-white/30'} text-white text-[10px] font-black border shrink-0">
            ${DriverHomePage.gpsStatus === 'live' ? '📡 GPS Live' : (DriverHomePage.gpsStatus === 'denied' || DriverHomePage.gpsStatus === 'error') ? '⚠️ Enable GPS' : '⏳ Getting GPS'}
          </span>
        </div>
        <div id="driver-gps-error-banner" class="${(DriverHomePage.gpsStatus === 'denied' || DriverHomePage.gpsStatus === 'error') ? '' : 'hidden'} mt-2 rounded-xl p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 flex items-center justify-between gap-2.5">
          <p class="text-xs font-bold text-rose-700 dark:text-rose-300 leading-snug" data-gps-warn-text>${DriverHomePage.escapeHtml(DriverHomePage.gpsErrorMsg || 'Turn on phone Location & allow access so Parents & Staff can track live on map.')}</p>
          <button type="button" id="driver-retry-gps-btn" class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shrink-0 cursor-pointer shadow-sm">
            📍 Retry GPS
          </button>
        </div>
      `;
    }

    const isAfternoon = mode === 'afternoon';
    const btnGrad = isAfternoon
      ? 'from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-indigo-600/25'
      : 'from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-500 shadow-amber-500/25';
    return `
      <button
        type="button"
        id="driver-start-journey-btn"
        data-journey-phase="${isAfternoon ? 'afternoon' : 'morning'}"
        class="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r ${btnGrad} text-white font-black shadow-lg active:scale-[0.99] transition flex items-center justify-between gap-3 cursor-pointer text-left"
      >
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-xl shrink-0">
            ${isAfternoon ? '🌇' : '🚀'}
          </div>
          <div class="min-w-0">
            <div class="text-sm sm:text-base font-black leading-tight">
              ${isAfternoon ? 'Start Afternoon Journey' : 'Start Morning Journey'}
            </div>
            <div class="text-[11px] font-semibold text-white/90 mt-0.5 truncate">
              ${isAfternoon
                ? 'Notify parents & share live GPS from School'
                : 'Tap before picking first child • Auto-ends on Exit'}
            </div>
          </div>
        </div>
        <span class="px-2.5 py-1 rounded-xl bg-white/20 text-xs font-black shrink-0">Start →</span>
      </button>
    `;
  }

  static getSavedPhase(vanId) {
    if (!vanId) return 'morning';
    try {
      const v = localStorage.getItem(`campusride_trip_phase_${vanId}`);
      return v === 'afternoon' ? 'afternoon' : 'morning';
    } catch {
      return 'morning';
    }
  }

  static savePhase(vanId, phase) {
    if (!vanId) return;
    try {
      localStorage.setItem(`campusride_trip_phase_${vanId}`, phase === 'afternoon' ? 'afternoon' : 'morning');
    } catch {}
  }

  static getTodayKey() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }

  static getAbsentSet(vanId) {
    if (Array.isArray(DriverHomePage.absentChildIds)) {
      return new Set(DriverHomePage.absentChildIds.map(String));
    }
    if (!vanId) return new Set();
    try {
      const raw = localStorage.getItem(`campusride_absent_${vanId}_${DriverHomePage.getTodayKey()}`);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  }

  static saveAbsentSet(vanId, setObj) {
    const arr = [...setObj].map(String);
    DriverHomePage.absentChildIds = arr;
    if (!vanId) return;
    try {
      localStorage.setItem(`campusride_absent_${vanId}_${DriverHomePage.getTodayKey()}`, JSON.stringify(arr));
    } catch {}
  }

  static getStudentTripState(s, mode) {
    if (mode === 'afternoon') {
      return {
        event: s.afternoon_event || null,
        pickedAt: s.afternoon_picked_up_at || '',
        droppedAt: s.afternoon_dropped_at || ''
      };
    }
    return {
      event: s.morning_event || null,
      pickedAt: s.morning_picked_up_at || '',
      droppedAt: s.morning_dropped_at || ''
    };
  }

  static getPickupDropLabels(mode) {
    if (mode === 'afternoon') {
      return {
        pickupLoc: 'school',
        dropLoc: 'home',
        pickupBtn: 'Pick Up (School)',
        pickupIcon: '🏫',
        dropBtn: 'Drop at Home',
        dropIcon: '🏠'
      };
    }
    return {
      pickupLoc: 'home',
      dropLoc: 'school',
      pickupBtn: 'Pick Up (Home)',
      pickupIcon: '🏠',
      dropBtn: 'Drop at School',
      dropIcon: '🏫'
    };
  }

  // --- DEVICE-FIRST STORAGE & SYNC ---
  static getDeviceStudents(vanId) {
    if (!vanId) return null;
    try {
      const data = localStorage.getItem(`campusride_device_students_${vanId}`);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  static saveDeviceStudents(vanId, students) {
    if (!vanId || !students) return;
    try {
      localStorage.setItem(`campusride_device_students_${vanId}`, JSON.stringify(students));
    } catch {}
  }

  static formatTimeShort(ts) {
    if (!ts) return '';
    try {
      return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  }

  static escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  static getCountsSummary(students, mode = DriverHomePage.tripMode || 'morning') {
    const total = students.length;
    const picked = students.filter(s => DriverHomePage.getStudentTripState(s, mode).event === 'picked_up').length;
    const dropped = students.filter(s => DriverHomePage.getStudentTripState(s, mode).event === 'dropped').length;
    return { total, picked, dropped };
  }

  static renderStudentRows(students, query = '', isMobile = false) {
    const q = (query || '').trim().toLowerCase();
    const filtered = !q
      ? students
      : students.filter(s =>
          (s.name && s.name.toLowerCase().includes(q)) ||
          (s.address && s.address.toLowerCase().includes(q))
        );

    if (!students || students.length === 0) {
      return `
        <div class="text-center py-8 px-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500">
          <div class="text-3xl mb-2">👶</div>
          <div class="text-sm font-bold text-slate-700 dark:text-slate-200">No students assigned yet</div>
          <p class="text-xs text-slate-400 mt-1">Students added by parents for ${DriverHomePage.escapeHtml(DriverHomePage.currentVanLabel || 'this vehicle')} will appear here.</p>
        </div>
      `;
    }

    if (filtered.length === 0) {
      return `
        <div class="text-center py-7 px-4 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500">
          <div class="text-2xl mb-1.5">🔍</div>
          <div class="text-sm font-bold text-slate-700 dark:text-slate-200">No matching students found</div>
          <p class="text-xs text-slate-400 mt-1">Try a different name or clear the search box.</p>
        </div>
      `;
    }

    const absentSet = DriverHomePage.getAbsentSet(DriverHomePage.currentVanId);
    const mode = DriverHomePage.tripMode || 'morning';
    const labels = DriverHomePage.getPickupDropLabels(mode);
    const journeyStarted = Boolean(
      DriverHomePage.journeyActive &&
      (!DriverHomePage.journeyPhase || DriverHomePage.journeyPhase === mode)
    );

    return filtered.map((s, idx) => {
      const tripState = DriverHomePage.getStudentTripState(s, mode);
      const isPickedUp = tripState.event === 'picked_up';
      const isDropped = tripState.event === 'dropped';
      const isAbsent = !isPickedUp && !isDropped && (Boolean(s.isAbsent) || absentSet.has(s.id));
      const canPickUp = journeyStarted && !isPickedUp && !isDropped;
      const canDrop = journeyStarted && isPickedUp;

      const pickedTime = DriverHomePage.formatTimeShort(tripState.pickedAt);
      const droppedTime = DriverHomePage.formatTimeShort(tripState.droppedAt);

      let statusBadge = '';
      if (isPickedUp) {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <span>✓</span>
            <span>On Van${pickedTime ? ` • ${pickedTime}` : ''}</span>
          </span>
        `;
      } else if (isDropped) {
        const dropEmoji = mode === 'morning' ? '🏫' : '🏠';
        const dropDoneLabel = mode === 'morning' ? 'At School' : 'At Home';
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
            <span>${dropEmoji}</span>
            <span>${dropDoneLabel}${droppedTime ? ` • ${droppedTime}` : ''}</span>
          </span>
        `;
      } else if (isAbsent) {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <span>🚫</span>
            <span>Absent Today</span>
          </span>
        `;
      } else {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <span>⏳</span>
            <span>Waiting</span>
          </span>
        `;
      }

      const cardPadding = isMobile ? 'p-4' : 'p-5';
      const pickupBtnLabel = isPickedUp
        ? 'On Van'
        : isDropped
          ? (mode === 'morning' ? 'At School ✓' : 'At Home ✓')
          : !journeyStarted
            ? 'Start Journey First'
            : labels.pickupBtn;

      return `
        <div class="${cardPadding} rounded-2xl border-2 ${isPickedUp ? 'border-emerald-400 dark:border-emerald-700 bg-emerald-50/40 dark:bg-emerald-950/10' : isDropped ? 'border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/30 dark:bg-indigo-950/10 opacity-90' : isAbsent ? 'border-rose-200/80 dark:border-rose-900/50 bg-rose-50/30 dark:bg-rose-950/10 opacity-80' : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'} transition space-y-3" data-student-card="${DriverHomePage.escapeHtml(s.id)}">
          <div class="flex items-start justify-between gap-2.5">
            <div class="flex items-start gap-3 flex-1 min-w-0">
              <div class="w-10 h-10 rounded-xl ${isPickedUp ? 'bg-emerald-600 text-white' : isDropped ? 'bg-indigo-600 text-white' : isAbsent ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300' : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'} font-black flex items-center justify-center shrink-0 text-base">
                ${idx + 1}
              </div>
              <div class="flex-1 min-w-0">
                <div class="font-black text-base sm:text-lg text-slate-900 dark:text-white break-words leading-snug" data-no-i18n="1">
                  ${DriverHomePage.escapeHtml(s.name)}
                </div>
                <div class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-start gap-1 mt-0.5 leading-snug" data-no-i18n="1">
                  <span class="shrink-0">📍</span>
                  <span class="break-words">${DriverHomePage.escapeHtml(s.address || 'Address not provided')}</span>
                </div>
              </div>
            </div>
            <div class="shrink-0 flex flex-col items-end gap-1.5">
              ${statusBadge}
            </div>
          </div>

          <div class="grid ${!isPickedUp && !isDropped ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'} gap-3">
            <button
              type="button"
              data-student-action="picked_up"
              data-location-type="${labels.pickupLoc}"
              data-child-id="${DriverHomePage.escapeHtml(s.id)}"
              ${canPickUp ? '' : 'disabled'}
              class="py-3.5 px-3 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 transition ${
                canPickUp
                  ? 'bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-md shadow-emerald-600/20 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 opacity-75 cursor-not-allowed border border-slate-300/70 dark:border-slate-700'
              }"
            >
              <span class="text-lg">${isPickedUp || isDropped ? '✓' : (!journeyStarted ? '🔒' : labels.pickupIcon)}</span>
              <span>${pickupBtnLabel}</span>
            </button>

            <button
              type="button"
              data-student-action="dropped"
              data-location-type="${labels.dropLoc}"
              data-child-id="${DriverHomePage.escapeHtml(s.id)}"
              ${canDrop ? '' : 'disabled'}
              class="py-3.5 px-3 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 transition ${
                canDrop
                  ? 'bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white shadow-md shadow-indigo-600/20 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300/70 dark:border-slate-700'
              }"
            >
              <span class="text-lg">${labels.dropIcon}</span>
              <span>${isDropped ? 'Dropped ✓' : labels.dropBtn}</span>
            </button>

            ${!isPickedUp && !isDropped ? `
              <button
                type="button"
                data-toggle-absent="${DriverHomePage.escapeHtml(s.id)}"
                class="col-span-2 sm:col-span-1 py-3.5 px-3 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer ${
                  isAbsent
                    ? 'bg-rose-600 hover:bg-rose-500 text-white border-2 border-rose-600 shadow-md shadow-rose-600/20'
                    : 'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/45 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border-2 border-rose-300 dark:border-rose-700 shadow-sm'
                }"
              >
                <span class="text-lg">${isAbsent ? '✓' : '🚫'}</span>
                <span>${isAbsent ? 'Absent (Undo)' : 'Mark Absent'}</span>
              </button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  static renderTripBulkPanelHtml(isMobile = false) {
    const mode = DriverHomePage.tripMode || 'morning';
    const journeyStarted = Boolean(
      DriverHomePage.journeyActive &&
      (!DriverHomePage.journeyPhase || DriverHomePage.journeyPhase === mode)
    );
    const students = DriverHomePage.cachedStudents || [];
    const absentSet = DriverHomePage.getAbsentSet(DriverHomePage.currentVanId);
    const activeStudents = students.filter(s => {
      const ev = DriverHomePage.getStudentTripState(s, mode).event;
      return ev === 'picked_up' || ev === 'dropped' || (!s.isAbsent && !absentSet.has(s.id));
    });
    const pickedCount = students.filter(s => DriverHomePage.getStudentTripState(s, mode).event === 'picked_up').length;
    const droppedCount = activeStudents.filter(s => DriverHomePage.getStudentTripState(s, mode).event === 'dropped').length;
    const totalActive = activeStudents.length;
    const progressPct = totalActive > 0 ? Math.min(100, Math.round((droppedCount / totalActive) * 100)) : 0;

    const eligibleAfternoonPickupCount = students.filter(s => {
      const ev = DriverHomePage.getStudentTripState(s, 'afternoon').event;
      return ev !== 'picked_up' && ev !== 'dropped' && !s.isAbsent && !absentSet.has(s.id);
    }).length;

    const tabBtnCls = (active, color) => {
      const pad = isMobile ? 'py-3 px-2.5 text-sm' : 'py-3 px-4 text-sm';
      if (active) {
        return `${pad} rounded-xl font-black transition-all duration-300 shadow-sm flex items-center justify-center gap-1.5 ${color === 'amber' ? 'bg-amber-500 text-slate-950' : 'bg-indigo-600 text-white'}`;
      }
      return `${pad} rounded-xl font-bold text-slate-400 dark:text-slate-500 bg-slate-200/60 dark:bg-slate-800/70 flex items-center justify-center gap-1.5 cursor-not-allowed opacity-75`;
    };

    const journeyLockNotice = !journeyStarted ? `
      <div class="rounded-xl px-3.5 py-2.5 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-300 text-xs sm:text-sm font-bold flex items-center gap-2">
        <span>🔒</span>
        <span>Tap <strong>Start ${mode === 'afternoon' ? 'Afternoon' : 'Morning'} Journey</strong> above first to unlock Pick Up & Drop buttons.</span>
      </div>
    ` : '';

    const canBulkDropSchool = journeyStarted && pickedCount > 0;
    const canBulkPickAfternoon = journeyStarted && eligibleAfternoonPickupCount > 0;
    const canBulkDropHome = journeyStarted && pickedCount > 0;

    const actionCard = mode === 'morning'
      ? `
        ${journeyLockNotice}
        <button
          type="button"
          id="driver-bulk-drop-school-btn"
          ${canBulkDropSchool ? '' : 'disabled'}
          class="w-full py-3.5 px-4 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 transition ${
            canBulkDropSchool
              ? 'bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] text-white shadow-md shadow-indigo-600/20 cursor-pointer'
              : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
          }"
        >
          <span class="text-lg">${journeyStarted ? '🏫' : '🔒'}</span>
          <span>${pickedCount > 0 ? `Drop All at School (${pickedCount})` : 'Drop All at School'}</span>
        </button>
      `
      : `
        ${journeyLockNotice}
        <div class="grid grid-cols-1 ${pickedCount > 0 ? 'sm:grid-cols-2' : ''} gap-2.5">
          <button
            type="button"
            id="driver-bulk-pickup-school-btn"
            ${canBulkPickAfternoon ? '' : 'disabled'}
            class="w-full py-3.5 px-4 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 transition ${
              canBulkPickAfternoon
                ? 'bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white shadow-md shadow-emerald-600/20 cursor-pointer'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
            }"
          >
            <span class="text-lg">${journeyStarted ? '🏫' : '🔒'}</span>
            <span>${eligibleAfternoonPickupCount > 0 ? `Pick Up All (${eligibleAfternoonPickupCount})` : 'All Picked Up'}</span>
          </button>
          ${pickedCount > 0 ? `
            <button
              type="button"
              id="driver-bulk-drop-home-btn"
              ${canBulkDropHome ? '' : 'disabled'}
              class="w-full py-3.5 px-4 rounded-2xl font-black text-sm sm:text-base flex items-center justify-center gap-2 transition ${
                canBulkDropHome
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
              }"
            >
              <span class="text-lg">${journeyStarted ? '🏠' : '🔒'}</span>
              <span>Drop All at Home (${pickedCount})</span>
            </button>
          ` : ''}
        </div>
      `;

    const progressMsg = mode === 'morning'
      ? `🏫 Dropped at School: ${droppedCount} / ${totalActive}`
      : `🏠 Dropped at Home: ${droppedCount} / ${totalActive}`;

    return `
      <div class="space-y-3">
        ${DriverHomePage.renderJourneyControlHtml(mode)}
        <div class="grid grid-cols-2 gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-2xl">
          <button type="button" id="driver-mode-morning-btn" class="${tabBtnCls(mode === 'morning', 'amber')}">
            <span>${mode === 'morning' ? '🌅' : '🔒'}</span><span>Morning Trip</span>
          </button>
          <button type="button" id="driver-mode-afternoon-btn" class="${tabBtnCls(mode === 'afternoon', 'indigo')}">
            <span>${mode === 'afternoon' ? '🌇' : '🔒'}</span><span>Afternoon Trip</span>
          </button>
        </div>
        ${totalActive > 0 ? `
          <div class="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-1.5">
            <div class="flex items-center justify-between text-xs font-extrabold text-slate-700 dark:text-slate-200">
              <span>${progressMsg}</span>
              <span class="${mode === 'morning' ? 'text-amber-600 dark:text-amber-400' : 'text-indigo-600 dark:text-indigo-400'}">${progressPct}%</span>
            </div>
            <div class="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div class="h-full rounded-full transition-all duration-500 ease-out ${mode === 'morning' ? 'bg-amber-500' : 'bg-indigo-600'}" style="width: ${progressPct}%"></div>
            </div>
            <div class="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              ${mode === 'morning'
                ? 'Drop all students at school to switch to Afternoon Trip automatically.'
                : 'Drop all students at home to complete the trip and return to Morning.'}
            </div>
          </div>
        ` : ''}
        ${actionCard}
      </div>
    `;
  }

  static renderGatePassCardHtml(user, isMobile) {
    const vanLabel = DriverHomePage.currentVanLabel || 'Van 1';
    const vanPlate = DriverHomePage.currentVanPlate || 'Transit Vehicle';
    if (isMobile) {
      return `
        <div class="cr-card p-3.5 bg-gradient-to-br from-slate-900 to-slate-800 text-white border-none shadow-md">
          <div class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="text-base">🚌</span>
                <h3 class="text-sm font-black truncate" data-no-i18n="1">${DriverHomePage.escapeHtml(vanLabel)}</h3>
              </div>
              <p class="text-[11px] text-slate-300 truncate" data-no-i18n="1">${DriverHomePage.escapeHtml(vanPlate)} • ${DriverHomePage.escapeHtml(user.display_name || user.username)}</p>
            </div>
            <button type="button" id="driver-show-gate-pass-btn" class="px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm shrink-0 flex items-center gap-1.5 cursor-pointer shadow-md">
              <span class="text-base">🪪</span>
              <span>Gate Pass QR</span>
            </button>
          </div>
        </div>
      `;
    }
    return `
      <div class="cr-card p-5 bg-gradient-to-br from-slate-900 to-slate-800 text-white border-none shadow-lg">
        <div class="flex flex-wrap items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-400/30">
              <span>🚌</span> <span>ASSIGNED VEHICLE</span>
            </div>
            <h2 class="text-2xl font-extrabold tracking-tight" data-no-i18n="1">${DriverHomePage.escapeHtml(vanLabel)}</h2>
            <p class="text-slate-300 text-xs font-medium" data-no-i18n="1">${DriverHomePage.escapeHtml(vanPlate)} • ${DriverHomePage.escapeHtml(user.display_name || user.username)}</p>
          </div>

          <button type="button" id="driver-show-gate-pass-btn" class="px-5 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base shadow-lg shadow-amber-500/20 flex items-center gap-2 transition cursor-pointer">
            <span class="text-lg">🪪</span>
            <span>Show Gate Pass QR</span>
          </button>
        </div>
      </div>
    `;
  }

  static renderTripPromptHtml(user, isMobile) {
    const vanLabel = DriverHomePage.currentVanLabel || 'Van 1';

    return `
      <div class="${isMobile ? 'space-y-3' : 'max-w-2xl mx-auto space-y-5'} animate-fade-in-up">
        <div class="cr-card ${isMobile ? 'p-5' : 'p-6 sm:p-8'} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-lg space-y-5 text-center">
          <div class="space-y-2">
            <div class="w-14 h-14 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-3xl shadow-sm">
              🚌
            </div>
            <h1 class="${isMobile ? 'text-xl' : 'text-2xl'} font-black text-slate-900 dark:text-white">
              Select Your Trip
            </h1>
            <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200" data-no-i18n="1">
              <span>${DriverHomePage.escapeHtml(vanLabel)}</span>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-left">
            <button type="button" id="driver-choose-morning-btn" class="p-5 sm:p-6 rounded-2xl border-2 border-amber-400 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/30 hover:border-amber-500 hover:shadow-md active:scale-[0.98] transition cursor-pointer space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-4xl">🌅</span>
                <span class="text-amber-600 font-black text-xl">→</span>
              </div>
              <div>
                <div class="text-lg sm:text-xl font-black text-slate-900 dark:text-white">Morning Trip</div>
                <div class="text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-300 mt-1">Pick Up from Home → Drop at School</div>
              </div>
            </button>

            <button type="button" id="driver-choose-afternoon-btn" class="p-5 sm:p-6 rounded-2xl border-2 border-indigo-400 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/30 hover:border-indigo-500 hover:shadow-md active:scale-[0.98] transition cursor-pointer space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-4xl">🌇</span>
                <span class="text-indigo-600 font-black text-xl">→</span>
              </div>
              <div>
                <div class="text-lg sm:text-xl font-black text-slate-900 dark:text-white">Afternoon Trip</div>
                <div class="text-xs sm:text-sm font-bold text-indigo-800 dark:text-indigo-300 mt-1">Pick Up from School → Drop at Home</div>
              </div>
            </button>
          </div>
        </div>

        ${DriverHomePage.renderGatePassCardHtml(user, isMobile)}
      </div>
    `;
  }

  static buildConsoleHtml(user) {
    const isMobile = Boolean(window.CAMPUSRIDE_MOBILE_MODE);
    if (!DriverHomePage.tripMode) {
      DriverHomePage.tripMode = DriverHomePage.getSavedPhase(DriverHomePage.currentVanId);
    }

    const vanLabel = DriverHomePage.currentVanLabel || 'Van 1';
    const students = DriverHomePage.cachedStudents || [];

    if (isMobile) {
      return `
        <div class="space-y-3 animate-fade-in-up">
          <div class="cr-card p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3.5">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2.5 min-w-0">
                <div class="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-xl shrink-0">🎒</div>
                <div class="min-w-0">
                  <h2 class="font-black text-base text-slate-900 dark:text-white leading-tight truncate">${DriverHomePage.escapeHtml(vanLabel)}</h2>
                  <p class="text-xs text-slate-500 truncate">${DriverHomePage.tripMode === 'morning' ? 'Home → School' : 'School → Home'}</p>
                </div>
              </div>
              <button type="button" id="driver-refresh-students-btn" class="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                🔄 Refresh
              </button>
            </div>

            <div id="driver-trip-bulk-panel">
              ${DriverHomePage.renderTripBulkPanelHtml(true)}
            </div>

            <div class="relative">
              <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none">🔍</span>
              <input
                type="text"
                id="driver-student-search"
                value="${DriverHomePage.escapeHtml(DriverHomePage.searchQuery)}"
                placeholder="Search student name..."
                class="w-full pl-10 pr-10 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button type="button" id="driver-student-search-clear" class="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 px-1.5 py-0.5 ${DriverHomePage.searchQuery ? '' : 'hidden'}">✕</button>
            </div>

            <div id="driver-students-list" class="space-y-3">
              ${DriverHomePage.renderStudentRows(students, DriverHomePage.searchQuery, true)}
            </div>
          </div>

          ${DriverHomePage.renderGatePassCardHtml(user, true)}
        </div>
      `;
    }

    return `
      <div class="max-w-3xl mx-auto space-y-6 animate-fade-in-up">
        <div class="cr-card p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div class="flex items-center gap-3">
              <div class="w-11 h-11 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-2xl shrink-0">
                🎒
              </div>
              <div>
                <h2 class="font-black text-lg text-slate-900 dark:text-white leading-tight">
                  ${DriverHomePage.escapeHtml(vanLabel)}
                </h2>
                <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  ${DriverHomePage.tripMode === 'morning' ? 'Pick Up from Home → Drop at School' : 'Pick Up from School → Drop at Home'}
                </p>
              </div>
            </div>

            <button type="button" id="driver-refresh-students-btn" class="cr-btn cr-btn-secondary text-sm font-bold py-2.5 px-4 shrink-0 cursor-pointer">
              🔄 Refresh List
            </button>
          </div>

          <div id="driver-trip-bulk-panel">
            ${DriverHomePage.renderTripBulkPanelHtml(false)}
          </div>

          <div class="relative">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none">🔍</span>
            <input
              type="text"
              id="driver-student-search"
              value="${DriverHomePage.escapeHtml(DriverHomePage.searchQuery)}"
              placeholder="Search student name..."
              class="w-full pl-10 pr-10 py-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button type="button" id="driver-student-search-clear" class="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-600 px-2 py-1 ${DriverHomePage.searchQuery ? '' : 'hidden'}">✕</button>
          </div>

          <div id="driver-students-list" class="space-y-3">
            ${DriverHomePage.renderStudentRows(students, DriverHomePage.searchQuery, false)}
          </div>
        </div>

        ${DriverHomePage.renderGatePassCardHtml(user, false)}
      </div>
    `;
  }

  static async render(user) {
    DriverHomePage.currentUser = user;
    if (DriverHomePage.currentUserId !== user.id) {
      DriverHomePage.currentUserId = user.id;
      DriverHomePage.tripMode = 'morning';
    }
    DriverHomePage.driverName = user.display_name || user.email;
    let vanId = user.driverProfile?.selected_van_id;
    let vanLabel = user.driverProfile?.selected_van_label || 'Van 1';
    let vanPlate = 'Transit Vehicle';

    try {
      const vansRes = await window.api.request('/api/drivers?type=van');
      const vans = vansRes.drivers || [];
      if (vanId) {
        const found = vans.find(v => v.id === vanId);
        if (found) {
          vanLabel = found.label;
          vanPlate = found.van_no || 'Campus Transit Pass';
        }
      } else if (vans.length > 0) {
        const match = vans.find(v =>
          (v.phone && user.phone && v.phone === user.phone) ||
          (v.driver_name && user.display_name && v.driver_name.toLowerCase() === user.display_name.toLowerCase())
        ) || vans[0];
        if (match) {
          vanId = match.id;
          vanLabel = match.label;
          vanPlate = match.van_no || 'Campus Transit Pass';
        }
      }
    } catch (e) {
      console.warn('Could not resolve van:', e);
    }

    DriverHomePage.currentVanId = vanId;
    DriverHomePage.currentVanLabel = vanLabel;
    DriverHomePage.currentVanPlate = vanPlate;
    DriverHomePage.tripMode = DriverHomePage.getSavedPhase(vanId);

    let students = DriverHomePage.getDeviceStudents(vanId) || [];
    let isCampusPresent = false;
    if (vanId) {
      try {
        const res = await window.api.request(`/api/my-students?vanId=${vanId}`);
        if (res && Array.isArray(res.students)) {
          students = res.students;
          isCampusPresent = Boolean(res.isCampusPresent);
          if (res.tripPhase === 'morning' || res.tripPhase === 'afternoon') {
            DriverHomePage.tripMode = res.tripPhase;
            DriverHomePage.savePhase(vanId, res.tripPhase);
          }
          DriverHomePage.journeyActive = Boolean(res.journeyActive);
          DriverHomePage.journeyPhase = res.journeyPhase || null;
          DriverHomePage.journeyStartedAt = res.journeyStartedAt || null;
          if (DriverHomePage.journeyActive) {
            DriverHomePage.startGpsWatch();
          } else {
            DriverHomePage.stopGpsWatch();
          }
          if (Array.isArray(res.absentChildIds)) {
            DriverHomePage.saveAbsentSet(vanId, new Set(res.absentChildIds));
          }
          DriverHomePage.saveDeviceStudents(vanId, students);
        }
      } catch (err) {
        console.warn('Offline mode for students:', err.message);
      }
    }
    DriverHomePage.isCampusPresent = isCampusPresent;
    DriverHomePage.cachedStudents = students;

    return `<div id="driver-home-root">${DriverHomePage.buildConsoleHtml(user)}</div>`;
  }

  static rerenderWholeConsole(withSlideAnimation = false) {
    const root = document.getElementById('driver-home-root');
    if (root && DriverHomePage.currentUser) {
      root.innerHTML = DriverHomePage.buildConsoleHtml(DriverHomePage.currentUser);
      if (withSlideAnimation && root.firstElementChild) {
        root.firstElementChild.classList.add('cr-console-slide-switch');
      }
      DriverHomePage.attachEvents(DriverHomePage.currentUser);
      if (window.i18n) window.i18n.translateDOM(root);
    }
  }

  static async playTripTransitionAnimation(transition) {
    if (!transition || DriverHomePage.isTransitioning) return;
    DriverHomePage.isTransitioning = true;
    const toPhase = transition.to === 'afternoon' ? 'afternoon' : 'morning';
    DriverHomePage.tripMode = toPhase;
    DriverHomePage.savePhase(DriverHomePage.currentVanId, toPhase);
    if (transition.endedJourneyPhase || toPhase === 'afternoon' || toPhase === 'morning') {
      DriverHomePage.journeyActive = false;
      DriverHomePage.journeyPhase = null;
      DriverHomePage.stopGpsWatch();
    }

    const existing = document.getElementById('driver-trip-transition-overlay');
    if (existing) existing.remove();

    const isToAfternoon = toPhase === 'afternoon';
    const overlay = document.createElement('div');
    overlay.id = 'driver-trip-transition-overlay';
    overlay.className = 'fixed inset-0 z-[95] flex items-center justify-center p-5 bg-slate-950/75 backdrop-blur-md cr-trip-overlay-enter';
    overlay.innerHTML = `
      <div class="w-full max-w-sm rounded-3xl p-7 text-center text-white shadow-2xl cr-trip-card-pop bg-gradient-to-br ${
        isToAfternoon
          ? 'from-amber-500 via-orange-500 to-indigo-600'
          : 'from-indigo-600 via-violet-600 to-emerald-500'
      }">
        <div class="w-20 h-20 mx-auto rounded-3xl bg-white/20 backdrop-blur-sm flex items-center justify-center text-4xl shadow-lg cr-trip-icon-morph mb-4">
          ${isToAfternoon ? '🌇' : '🌅'}
        </div>
        <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-[11px] font-black uppercase tracking-wider mb-2">
          <span>${isToAfternoon ? 'Morning → Afternoon' : 'Trip Completed'}</span>
        </div>
        <h3 class="text-xl font-black leading-tight">
          ${isToAfternoon ? 'All Students Dropped at School!' : 'All Students Dropped at Home!'}
        </h3>
        <p class="text-xs sm:text-sm font-semibold text-white/90 mt-2 leading-relaxed">
          ${isToAfternoon
            ? 'Automatically switching to Afternoon Trip (Pick Up from School → Drop at Home).'
            : 'All home drops finished cleanly. Returning to Morning Trip.'}
        </p>
        <div class="mt-5 h-2 w-full rounded-full bg-white/25 overflow-hidden">
          <div class="h-full rounded-full bg-white cr-trip-bar-fill"></div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    if (window.i18n) window.i18n.translateDOM(overlay);

    await DriverHomePage.refreshStudentsFromServer({ silentTransition: true });

    await new Promise(resolve => setTimeout(resolve, 1450));
    overlay.style.transition = 'opacity 0.32s ease, transform 0.32s ease';
    overlay.style.opacity = '0';
    overlay.style.transform = 'scale(1.03)';

    DriverHomePage.rerenderWholeConsole(true);

    setTimeout(() => {
      try { overlay.remove(); } catch {}
      DriverHomePage.isTransitioning = false;
    }, 340);
  }

  static updateStudentsDOM() {
    const listEl = document.getElementById('driver-students-list');
    const bulkPanelEl = document.getElementById('driver-trip-bulk-panel');
    const isMobile = Boolean(window.CAMPUSRIDE_MOBILE_MODE);
    const students = DriverHomePage.cachedStudents || [];

    if (bulkPanelEl) {
      bulkPanelEl.innerHTML = DriverHomePage.renderTripBulkPanelHtml(isMobile);
      DriverHomePage.bindTripBulkControls();
    }

    if (listEl) {
      listEl.innerHTML = DriverHomePage.renderStudentRows(students, DriverHomePage.searchQuery, isMobile);
      DriverHomePage.bindStudentActionButtons();
    }
    if (window.i18n) {
      if (bulkPanelEl) window.i18n.translateDOM(bulkPanelEl);
      if (listEl) window.i18n.translateDOM(listEl);
    }
  }

  static async refreshStudentsFromServer(opts = {}) {
    const vanId = DriverHomePage.currentVanId;
    if (!vanId) return;
    try {
      const prevPhase = DriverHomePage.tripMode || 'morning';
      const res = await window.api.request(`/api/my-students?vanId=${vanId}`);
      if (res && Array.isArray(res.students)) {
        DriverHomePage.isCampusPresent = Boolean(res.isCampusPresent);
        DriverHomePage.cachedStudents = res.students;
        DriverHomePage.journeyActive = Boolean(res.journeyActive);
        DriverHomePage.journeyPhase = res.journeyPhase || null;
        DriverHomePage.journeyStartedAt = res.journeyStartedAt || null;
        if (DriverHomePage.journeyActive) {
          DriverHomePage.startGpsWatch();
        } else {
          DriverHomePage.stopGpsWatch();
        }
        if (Array.isArray(res.absentChildIds)) {
          DriverHomePage.saveAbsentSet(vanId, new Set(res.absentChildIds));
        }
        DriverHomePage.saveDeviceStudents(vanId, res.students);

        if (res.tripPhase === 'morning' || res.tripPhase === 'afternoon') {
          const phaseChanged = prevPhase !== res.tripPhase;
          DriverHomePage.tripMode = res.tripPhase;
          DriverHomePage.savePhase(vanId, res.tripPhase);
          if (phaseChanged && !opts.silentTransition) {
            await DriverHomePage.playTripTransitionAnimation({ from: prevPhase, to: res.tripPhase });
            return;
          }
          if (phaseChanged) {
            DriverHomePage.rerenderWholeConsole(true);
            return;
          }
        }
        DriverHomePage.updateStudentsDOM();
      }
    } catch (err) {
      if (!opts.silentTransition) {
        window.showToast('Unable to refresh students right now.', 'error');
      }
    }
  }

  static async runBulkStudentAction(action, locationType, triggerBtn) {
    const vanId = DriverHomePage.currentVanId;
    const mode = DriverHomePage.tripMode || 'morning';
    if (!vanId) return;
    if (!DriverHomePage.journeyActive || (DriverHomePage.journeyPhase && DriverHomePage.journeyPhase !== mode)) {
      window.showToast(`Please tap "Start ${mode === 'afternoon' ? 'Afternoon' : 'Morning'} Journey" first before picking up or dropping students.`, 'warning');
      return;
    }
    const absentSet = DriverHomePage.getAbsentSet(vanId);
    const excludeChildIds = [...absentSet];

    const isSchoolDrop = action === 'dropped' && locationType === 'school';
    const isSchoolPick = action === 'picked_up' && locationType === 'school';
    const confirmTitle = isSchoolDrop
      ? 'Drop All Students at School?'
      : isSchoolPick
        ? 'Pick Up All Present Students?'
        : 'Drop Remaining Students at Home?';
    const confirmMsg = isSchoolDrop
      ? 'Mark ALL students currently on the van as Dropped at School? Parents will be notified.'
      : isSchoolPick
        ? `Mark all present students as Picked Up from School?${excludeChildIds.length > 0 ? ` (${excludeChildIds.length} absent skipped)` : ''}`
        : 'Mark all remaining students on the van as Dropped at Home? Parents will be notified.';

    const ok = await window.crConfirm({
      title: confirmTitle,
      message: confirmMsg,
      confirmText: isSchoolPick ? 'Yes, Pick Up All' : 'Yes, Mark Dropped',
      tone: isSchoolPick ? 'success' : 'primary',
      icon: isSchoolDrop ? '🏫' : isSchoolPick ? '🎒' : '🏠',
      badge: 'Bulk Student Update'
    });
    if (!ok) return;

    const origHtml = triggerBtn ? triggerBtn.innerHTML : '';
    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.innerHTML = `<span class="animate-spin">⏳</span><span>Updating students...</span>`;
    }

    try {
      const res = await window.api.request('/api/student-status/bulk', {
        method: 'POST',
        body: JSON.stringify({ vanId, action, locationType, tripMode: mode, excludeChildIds })
      });
      const count = res.updatedCount || 0;
      if (action === 'dropped' && locationType === 'school') {
        window.showToast(`🏫 ${count} student(s) marked Dropped at School!`, 'success');
      } else if (action === 'picked_up' && locationType === 'school') {
        window.showToast(`🎒 ${count} student(s) marked Picked Up from School!`, 'success');
      } else {
        window.showToast(`🏠 ${count} student(s) marked Dropped at Home!`, 'success');
      }

      if (res.journeyActive === false) {
        DriverHomePage.journeyActive = false;
        DriverHomePage.journeyPhase = null;
        DriverHomePage.stopGpsWatch();
      }
      if (res.transition) {
        await DriverHomePage.playTripTransitionAnimation(res.transition);
      } else {
        await DriverHomePage.refreshStudentsFromServer({ silentTransition: false });
      }
    } catch (err) {
      window.showToast(err.message || 'Bulk update failed', 'error');
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = origHtml;
      }
      await DriverHomePage.refreshStudentsFromServer({ silentTransition: true });
    }
  }

  static bindTripBulkControls() {
    const startJourneyBtn = document.getElementById('driver-start-journey-btn');
    const morningBtn = document.getElementById('driver-mode-morning-btn');
    const afternoonBtn = document.getElementById('driver-mode-afternoon-btn');
    const dropSchoolBtn = document.getElementById('driver-bulk-drop-school-btn');
    const pickupSchoolBtn = document.getElementById('driver-bulk-pickup-school-btn');
    const dropHomeBtn = document.getElementById('driver-bulk-drop-home-btn');

    if (startJourneyBtn) {
      startJourneyBtn.onclick = async () => {
        const vanId = DriverHomePage.currentVanId;
        const phase = startJourneyBtn.getAttribute('data-journey-phase') || DriverHomePage.tripMode || 'morning';
        if (!vanId) return;
        // Request GPS inside the direct click gesture so Android WebView / Safari / Chrome grants it smoothly
        DriverHomePage.primeGpsFromUserGesture();
        startJourneyBtn.disabled = true;
        startJourneyBtn.innerHTML = `<div class="flex items-center gap-2 font-black text-sm"><span class="animate-spin">⏳</span><span>Starting ${phase === 'afternoon' ? 'Afternoon' : 'Morning'} Journey...</span></div>`;
        try {
          if (!DriverHomePage.lastKnownCoords) {
            await new Promise(r => setTimeout(r, 380));
          }
          const payload = { vanId, phase };
          if (DriverHomePage.lastKnownCoords &&
              Number.isFinite(DriverHomePage.lastKnownCoords.latitude) &&
              Number.isFinite(DriverHomePage.lastKnownCoords.longitude)) {
            payload.lat = DriverHomePage.lastKnownCoords.latitude;
            payload.lng = DriverHomePage.lastKnownCoords.longitude;
            payload.speed = DriverHomePage.lastKnownCoords.speed || 0;
            payload.heading = DriverHomePage.lastKnownCoords.heading || 0;
          }
          const res = await window.api.request('/api/driver/journey/start', {
            method: 'POST',
            body: JSON.stringify(payload)
          });
          DriverHomePage.journeyActive = true;
          DriverHomePage.journeyPhase = res.journeyPhase || phase;
          DriverHomePage.journeyStartedAt = res.journeyStartedAt || new Date().toISOString();
          DriverHomePage.startGpsWatch();
          window.showToast(
            `${phase === 'afternoon' ? '🌇 Afternoon' : '🌅 Morning'} Journey Started! Parents notified & Live GPS active.`,
            'success'
          );
          DriverHomePage.updateStudentsDOM();
        } catch (err) {
          window.showToast(err.message || 'Could not start journey', 'error');
          DriverHomePage.updateStudentsDOM();
        }
      };
    }

    const retryGpsBtn = document.getElementById('driver-retry-gps-btn');
    const gpsPillBtn = document.getElementById('driver-gps-lock-pill');
    const handleRetryGps = () => {
      DriverHomePage.gpsStatus = 'acquiring';
      DriverHomePage.gpsErrorMsg = '';
      DriverHomePage.updateGpsBadgeUI();
      DriverHomePage.primeGpsFromUserGesture();
      DriverHomePage.startGpsWatch();
    };
    if (retryGpsBtn) retryGpsBtn.onclick = handleRetryGps;
    if (gpsPillBtn) {
      gpsPillBtn.onclick = () => {
        if (DriverHomePage.gpsStatus !== 'live') handleRetryGps();
      };
    }

    if (morningBtn) {
      morningBtn.onclick = () => {
        if (DriverHomePage.tripMode === 'afternoon') {
          window.showToast('Complete all student home drops in Afternoon Trip first.', 'warning');
        }
      };
    }
    if (afternoonBtn) {
      afternoonBtn.onclick = () => {
        if (DriverHomePage.tripMode === 'morning') {
          window.showToast('Drop all students at school in Morning Trip to switch to Afternoon.', 'info');
        }
      };
    }
    if (dropSchoolBtn) {
      dropSchoolBtn.onclick = () => DriverHomePage.runBulkStudentAction('dropped', 'school', dropSchoolBtn);
    }
    if (pickupSchoolBtn) {
      pickupSchoolBtn.onclick = () => DriverHomePage.runBulkStudentAction('picked_up', 'school', pickupSchoolBtn);
    }
    if (dropHomeBtn) {
      dropHomeBtn.onclick = () => DriverHomePage.runBulkStudentAction('dropped', 'home', dropHomeBtn);
    }
  }

  static bindStudentActionButtons() {
    const listEl = document.getElementById('driver-students-list');
    if (!listEl) return;

    listEl.querySelectorAll('button[data-toggle-absent]').forEach(btn => {
      btn.onclick = async () => {
        const childId = btn.getAttribute('data-toggle-absent');
        const vanId = DriverHomePage.currentVanId;
        if (!childId || !vanId) return;
        const absentSet = DriverHomePage.getAbsentSet(vanId);
        const nextAbsent = !absentSet.has(childId);
        btn.disabled = true;
        try {
          const res = await window.api.request('/api/van-trip/absent', {
            method: 'POST',
            body: JSON.stringify({ vanId, childId, absent: nextAbsent })
          });
          if (Array.isArray(res.absentChildIds)) {
            DriverHomePage.saveAbsentSet(vanId, new Set(res.absentChildIds));
          } else {
            if (nextAbsent) absentSet.add(childId);
            else absentSet.delete(childId);
            DriverHomePage.saveAbsentSet(vanId, absentSet);
          }
          if (res.transition) {
            await DriverHomePage.playTripTransitionAnimation(res.transition);
          } else {
            await DriverHomePage.refreshStudentsFromServer({ silentTransition: true });
          }
        } catch (err) {
          window.showToast(err.message || 'Could not update absent status', 'error');
          btn.disabled = false;
        }
      };
    });

    listEl.querySelectorAll('button[data-student-action]').forEach(btn => {
      btn.onclick = async () => {
        const childId = btn.getAttribute('data-child-id');
        const action = btn.getAttribute('data-student-action');
        const locationType = btn.getAttribute('data-location-type') || '';
        const mode = DriverHomePage.tripMode || 'morning';
        if (!childId || !action) return;
        if (!DriverHomePage.journeyActive || (DriverHomePage.journeyPhase && DriverHomePage.journeyPhase !== mode)) {
          window.showToast(`Please tap "Start ${mode === 'afternoon' ? 'Afternoon' : 'Morning'} Journey" first before picking up or dropping students.`, 'warning');
          return;
        }

        const student = (DriverHomePage.cachedStudents || []).find(s => s.id === childId);
        if (!student) return;

        const tripState = DriverHomePage.getStudentTripState(student, mode);
        if (action === 'dropped' && tripState.event !== 'picked_up') {
          window.showToast(`Mark ${student.name} Picked Up first before marking Dropped!`, 'warning');
          return;
        }
        if (action === 'picked_up' && tripState.event === 'picked_up') {
          window.showToast(`${student.name} is already marked Picked Up for this ${mode} trip.`, 'info');
          return;
        }
        if (action === 'picked_up' && tripState.event === 'dropped') {
          window.showToast(
            mode === 'morning'
              ? `${student.name} is already Dropped at School. Finish Afternoon home drops first.`
              : `${student.name} is already Dropped at Home for this trip.`,
            'warning'
          );
          return;
        }

        const originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="animate-spin">⏳</span><span>Saving...</span>`;

        try {
          const res = await window.api.request('/api/student-status', {
            method: 'POST',
            body: JSON.stringify({
              childId,
              action,
              locationType,
              tripMode: mode,
              vanId: DriverHomePage.currentVanId
            })
          });

          if (action === 'picked_up' && Array.isArray(res.absentChildIds)) {
            DriverHomePage.saveAbsentSet(DriverHomePage.currentVanId, new Set(res.absentChildIds));
          }

          const resolvedLoc = res.locationType || locationType;
          const ts = res.timestamp || new Date().toISOString();
          student.last_event = action;
          student.last_location_type = resolvedLoc;
          student.last_event_time = ts;
          if (mode === 'afternoon') {
            student.afternoon_event = action;
            if (action === 'picked_up') student.afternoon_picked_up_at = ts;
            else student.afternoon_dropped_at = ts;
          } else {
            student.morning_event = action;
            if (action === 'picked_up') student.morning_picked_up_at = ts;
            else student.morning_dropped_at = ts;
          }

          DriverHomePage.saveDeviceStudents(DriverHomePage.currentVanId, DriverHomePage.cachedStudents);

          if (action === 'picked_up') {
            const locText = resolvedLoc === 'school' ? 'from School' : resolvedLoc === 'home' ? 'from Home' : '';
            window.showToast(`🎒 ${student.name} Picked Up ${locText}! Parent notified.`, 'success');
          } else {
            const locText = resolvedLoc === 'school' ? 'at School' : resolvedLoc === 'home' ? 'at Home' : 'Off';
            const icon = resolvedLoc === 'school' ? '🏫' : '🏠';
            window.showToast(`${icon} ${student.name} Dropped ${locText}! Parent notified.`, 'success');
          }

          if (res.journeyActive === false) {
            DriverHomePage.journeyActive = false;
            DriverHomePage.journeyPhase = null;
            DriverHomePage.stopGpsWatch();
          }
          if (res.transition) {
            await DriverHomePage.playTripTransitionAnimation(res.transition);
          } else {
            DriverHomePage.updateStudentsDOM();
          }
        } catch (err) {
          window.showToast(err.message || 'Action failed', 'error');
          btn.disabled = false;
          btn.innerHTML = originalHtml;
          DriverHomePage.refreshStudentsFromServer({ silentTransition: false });
        }
      };
    });
  }

  static attachEvents(user) {
    // Startup Morning / Afternoon Selector buttons
    const chooseMorningBtn = document.getElementById('driver-choose-morning-btn');
    const chooseAfternoonBtn = document.getElementById('driver-choose-afternoon-btn');
    if (chooseMorningBtn) {
      chooseMorningBtn.onclick = () => {
        DriverHomePage.tripMode = 'morning';
        DriverHomePage.rerenderWholeConsole();
      };
    }
    if (chooseAfternoonBtn) {
      chooseAfternoonBtn.onclick = () => {
        DriverHomePage.tripMode = 'afternoon';
        DriverHomePage.rerenderWholeConsole();
      };
    }

    DriverHomePage.bindTripBulkControls();
    DriverHomePage.bindStudentActionButtons();

    const searchInput = document.getElementById('driver-student-search');
    const clearBtn = document.getElementById('driver-student-search-clear');
    if (searchInput) {
      searchInput.oninput = (e) => {
        DriverHomePage.searchQuery = e.target.value || '';
        if (clearBtn) {
          clearBtn.classList.toggle('hidden', !DriverHomePage.searchQuery);
        }
        DriverHomePage.updateStudentsDOM();
      };
    }
    if (clearBtn && searchInput) {
      clearBtn.onclick = () => {
        DriverHomePage.searchQuery = '';
        searchInput.value = '';
        clearBtn.classList.add('hidden');
        DriverHomePage.updateStudentsDOM();
        searchInput.focus();
      };
    }

    const refreshBtn = document.getElementById('driver-refresh-students-btn');
    if (refreshBtn) {
      refreshBtn.onclick = async () => {
        refreshBtn.disabled = true;
        await DriverHomePage.refreshStudentsFromServer();
        refreshBtn.disabled = false;
        window.showToast('Student list synced', 'info');
      };
    }

    const passBtn = document.getElementById('driver-show-gate-pass-btn');
    if (passBtn) {
      passBtn.onclick = () => {
        const vanId = DriverHomePage.currentVanId;
        if (window.showDriverPassQRModal) {
          window.showDriverPassQRModal({
            id: vanId,
            label: DriverHomePage.currentVanLabel || 'Campus Van Pass',
            name: DriverHomePage.driverName || 'Campus Van Driver',
            plate: DriverHomePage.currentVanPlate || 'Authorized Vehicle'
          });
        }
      };
    }

    if (!DriverHomePage.hasAttachedSSE && window.api && typeof window.api.on === 'function') {
      DriverHomePage.hasAttachedSSE = true;
      window.api.connectSSE();

      window.api.on('journey_ended', (payload) => {
        if (!payload || (DriverHomePage.currentVanId && payload.vanId !== DriverHomePage.currentVanId)) return;
        DriverHomePage.journeyActive = false;
        DriverHomePage.journeyPhase = null;
        DriverHomePage.stopGpsWatch();
        window.showToast('🏁 Campus Exit detected — Journey ended & GPS stopped automatically.', 'info');
        DriverHomePage.refreshStudentsFromServer({ silentTransition: true });
      });

      window.api.on('scan_recorded', (data) => {
        if (!data || !data.driver || !DriverHomePage.currentVanId || data.driver.id !== DriverHomePage.currentVanId) return;
        if (data.journeyEnded || data.event_type === 'exit' || data.event_type === 'entry') {
          if (data.journeyEnded) {
            DriverHomePage.journeyActive = false;
            DriverHomePage.journeyPhase = null;
            DriverHomePage.stopGpsWatch();
          }
          DriverHomePage.refreshStudentsFromServer({ silentTransition: Boolean(data.tripTransition) });
        }
      });
    }
  }
}

window.DriverHomePage = DriverHomePage;
