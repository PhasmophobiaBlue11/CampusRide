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
  static lastKnownAccuracy = Infinity;
  static lastKnownAccAt = 0;
  static lastGpsSentAt = 0;
  static gpsStatus = 'idle'; // 'idle' | 'acquiring' | 'live' | 'denied' | 'error'
  static gpsErrorMsg = '';
  static hasAttachedSSE = false;
  static vanRequests = [];
  static pendingRequestsCount = 0;
  static seatCapacity = 0;
  static currentJoinedCount = 0;

  static updateGpsBadgeUI() {
    const badgeEl = document.getElementById('driver-gps-lock-pill');
    if (badgeEl) {
      if (DriverHomePage.gpsStatus === 'live') {
        const acc = Number(DriverHomePage.lastKnownAccuracy);
        const accSuffix = (Number.isFinite(acc) && acc < 1000) ? ` (±${Math.round(acc)}m)` : '';
        badgeEl.textContent = `📡 GPS Live${accSuffix}`;
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400/25 text-white text-[10px] font-black border border-emerald-200/50 shrink-0';
      } else {
        badgeEl.textContent = '📡 GPS Active';
        badgeEl.className = 'inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 text-white text-[10px] font-black border border-white/30 shrink-0';
      }
    }
  }

  static _haversineMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  static transmitGpsCoords(coords, force = false) {
    if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) return;
    if (coords.latitude === 0 && coords.longitude === 0) return;

    const now = Date.now();
    const acc = Number.isFinite(Number(coords.accuracy)) && Number(coords.accuracy) > 0 ? Number(coords.accuracy) : 50;
    const prev = DriverHomePage.lastKnownCoords;
    const prevAcc = Number.isFinite(DriverHomePage.lastKnownAccuracy) ? DriverHomePage.lastKnownAccuracy : Infinity;
    const ageMs = now - DriverHomePage.lastKnownAccAt;

    let acceptNewFix = true;
    if (prev) {
      // Reject low-accuracy cell/Wi-Fi fixes (>35m) when we have a recent (<120s) accurate GPS fix
      if (prevAcc <= 35 && acc > 35 && ageMs < 120000) {
        acceptNewFix = false;
      } else if (ageMs < 20000 && acc > Math.max(25, prevAcc * 2.5)) {
        // Reject sudden accuracy degradation (>2.5x worse within 20s)
        acceptNewFix = false;
      } else if (ageMs < 12000) {
        // Anti-teleportation guard: reject impossible jumps (>150m with worse accuracy or >250m/s)
        const distM = DriverHomePage._haversineMeters(prev.latitude, prev.longitude, coords.latitude, coords.longitude);
        const dtSec = Math.max(0.5, ageMs / 1000);
        if ((distM / dtSec > 250) || (distM > 150 && acc > 30 && prevAcc <= 30)) {
          acceptNewFix = false;
        }
      }
    }

    if (!acceptNewFix) {
      if (!force) return;
    } else {
      DriverHomePage.lastKnownCoords = coords;
      DriverHomePage.lastKnownAccuracy = acc;
      if (acc <= 35 || !DriverHomePage.lastKnownAccAt) {
        DriverHomePage.lastKnownAccAt = now;
      }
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
      // Precise GPS lock first (zero stale cache)
      navigator.geolocation.getCurrentPosition(acceptFix, onErr, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 12000
      });
      // Coarse fallback ONLY if no accurate lock exists yet
      navigator.geolocation.getCurrentPosition((pos) => {
        if (!DriverHomePage.lastKnownCoords) acceptFix(pos);
      }, onErr, {
        enableHighAccuracy: false,
        maximumAge: 15000,
        timeout: 4000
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
        // Immediate Tier-1 coarse lock ONLY if no accurate fix exists yet
        navigator.geolocation.getCurrentPosition(
          (pos) => { if (pos && pos.coords && !DriverHomePage.lastKnownCoords) DriverHomePage.transmitGpsCoords(pos.coords, true); },
          onGeoErr,
          { enableHighAccuracy: false, maximumAge: 15000, timeout: 4500 }
        );
        // Immediate Tier-2 precise road-level GPS (fresh fix)
        navigator.geolocation.getCurrentPosition(
          (pos) => { if (pos && pos.coords) DriverHomePage.transmitGpsCoords(pos.coords, true); },
          onGeoErr,
          { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
        );
        DriverHomePage.gpsWatchId = navigator.geolocation.watchPosition(
          onPos,
          onGeoErr,
          { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 }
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
          try {
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                DriverHomePage.gpsFetchInFlight = false;
                if (pos && pos.coords) DriverHomePage.transmitGpsCoords(pos.coords, true);
              },
              (err) => {
                if (err && err.code === 1) {
                  DriverHomePage.gpsFetchInFlight = false;
                  onGeoErr(err);
                  return;
                }
                if (!DriverHomePage.lastKnownCoords) {
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      DriverHomePage.gpsFetchInFlight = false;
                      if (pos && pos.coords) DriverHomePage.transmitGpsCoords(pos.coords, true);
                    },
                    () => { DriverHomePage.gpsFetchInFlight = false; },
                    { enableHighAccuracy: false, maximumAge: 30000, timeout: 4000 }
                  );
                } else {
                  DriverHomePage.gpsFetchInFlight = false;
                }
              },
              { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 }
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
    DriverHomePage.lastKnownAccuracy = Infinity;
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
      const gradStyle = isAfternoon
        ? 'background:linear-gradient(135deg,#4338ca 0%,#6d28d9 60%,#7e22ce 100%);color:#ffffff;box-shadow:0 12px 26px rgba(67,56,202,0.34);'
        : 'background:linear-gradient(135deg,#047857 0%,#0f766e 60%,#15803d 100%);color:#ffffff;box-shadow:0 12px 26px rgba(4,120,87,0.32);';
      const endHint = 'Live GPS active • Ends on Gate Exit or tap End Journey';
      return `
        <div style="${gradStyle}display:flex;flex-direction:column;gap:12px;" class="p-4 rounded-2xl text-white shadow-lg">
          <div style="display:flex;align-items:center;gap:10px;width:100%;min-width:0;">
            <div class="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center text-xl shrink-0">
              <span class="animate-pulse">${isAfternoon ? '🌇' : '🌅'}</span>
            </div>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="font-black text-sm leading-tight">${isAfternoon ? 'Afternoon Journey Live' : 'Morning Journey Live'}</span>
                <span class="text-[10px] font-bold bg-white/20 px-2 py-0.5 rounded-full">Started ${startedTime}</span>
              </div>
              <p class="text-[11px] text-white/90 mt-1 leading-snug">${endHint}</p>
            </div>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;width:100%;padding-top:8px;border-top:1px solid rgba(255,255,255,0.18);">
            <span id="driver-gps-lock-pill" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full ${DriverHomePage.gpsStatus === 'live' ? 'bg-emerald-400/25 border-emerald-200/50' : 'bg-white/20 border-white/30'} text-white text-[11px] font-black border shrink-0">
              ${DriverHomePage.gpsStatus === 'live' ? '📡 GPS Live' : '📡 GPS Active'}
            </span>
            <button type="button" id="driver-end-journey-btn" style="background:#dc2626;color:#ffffff;border:1px solid rgba(255,255,255,0.35);padding:7px 14px;border-radius:12px;" class="active:scale-95 text-xs font-black shadow-sm cursor-pointer transition shrink-0">
              ⏹ End Journey
            </button>
          </div>
        </div>
      `;
    }

    const isAfternoon = mode === 'afternoon';
    const btnStyle = isAfternoon
      ? 'width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px;padding:20px 18px;border-radius:18px;background:linear-gradient(180deg,#4338ca 0%,#312e81 100%);color:#ffffff;border:1px solid rgba(165,180,252,0.45);border-bottom:5px solid #1e1b4b;box-shadow:0 12px 26px rgba(49,46,129,0.38);cursor:pointer;'
      : 'width:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:6px;padding:20px 18px;border-radius:18px;background:linear-gradient(180deg,#d97706 0%,#92400e 100%);color:#ffffff;border:1px solid rgba(253,224,71,0.45);border-bottom:5px solid #78350f;box-shadow:0 12px 26px rgba(146,64,14,0.38);cursor:pointer;';
    return `
      <button
        type="button"
        id="driver-start-journey-btn"
        data-journey-phase="${isAfternoon ? 'afternoon' : 'morning'}"
        style="${btnStyle}"
        class="active:scale-[0.98] transition"
      >
        <div style="display:flex;align-items:center;justify-content:center;gap:10px;">
          <span style="font-size:24px;line-height:1;">${isAfternoon ? '🌇' : '▶'}</span>
          <span style="font-size:18px;font-weight:900;letter-spacing:0.01em;line-height:1.2;color:#ffffff;">
            ${isAfternoon ? 'Start Afternoon Journey' : 'Start Morning Journey'}
          </span>
        </div>
        <span style="font-size:12px;font-weight:700;color:rgba(255,255,255,0.92);">
          ${isAfternoon
            ? 'Tap here to begin Afternoon trip & Live GPS'
            : 'Tap here to begin Morning trip & Live GPS'}
        </span>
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

    return filtered.map((s, idx) => {
      const isAbsent = absentSet.has(s.id);
      const cardPadding = isMobile ? 'p-4' : 'p-4 sm:p-5';
      const lat = Number(s.address_lat);
      const lng = Number(s.address_lng);
      const hasPin = s.address_lat != null && s.address_lng != null && Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
      const addrText = (s.address || '').trim();
      const navUrl = hasPin
        ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`
        : (addrText ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addrText)}&travelmode=driving` : '');

      return `
        <div class="${cardPadding} rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/40 transition space-y-2.5" data-student-card="${DriverHomePage.escapeHtml(s.id)}">
          <div class="flex items-center justify-between gap-2.5 min-w-0">
            <div class="flex items-center gap-3 min-w-0 flex-1">
              <div class="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 font-black flex items-center justify-center shrink-0 text-base">
                ${idx + 1}
              </div>
              <div class="flex-1 min-w-0">
                <div class="font-black text-base sm:text-lg text-slate-900 dark:text-white break-words leading-snug flex items-center gap-2 flex-wrap" data-no-i18n="1">
                  <span>${DriverHomePage.escapeHtml(s.name)}</span>
                  ${isAbsent ? '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">🏖️ Absent Today</span>' : ''}
                </div>
                <div class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-start gap-1 mt-0.5 leading-snug" data-no-i18n="1">
                  <span class="shrink-0">📍</span>
                  <span class="break-words">${DriverHomePage.escapeHtml(addrText || (hasPin ? 'Exact GPS Pin Saved' : 'Address not provided'))}</span>
                </div>
              </div>
            </div>
            ${navUrl ? `
              <a
                href="${navUrl}"
                target="_blank"
                rel="noopener noreferrer"
                data-driver-nav="${DriverHomePage.escapeHtml(s.id)}"
                style="background:${hasPin ? '#059669' : '#2563eb'};color:#ffffff;padding:8px 12px;border-radius:12px;text-decoration:none;font-weight:900;font-size:12px;display:inline-flex;align-items:center;gap:5px;flex-shrink:0;box-shadow:0 4px 12px rgba(5,150,105,0.25);"
                class="active:scale-95 transition"
              >
                <span>🧭</span><span>${hasPin ? 'Navigate' : 'Map'}</span>
              </a>
            ` : `
              <span class="px-2.5 py-1 rounded-xl bg-slate-200 dark:bg-slate-800 text-[10px] font-bold text-slate-500 shrink-0">No Pin</span>
            `}
          </div>
        </div>
      `;
    }).join('');
  }

  static renderTripBulkPanelHtml(isMobile = false) {
    const mode = DriverHomePage.tripMode || 'morning';
    const students = DriverHomePage.cachedStudents || [];

    const tabBtnCls = (active, color) => {
      const pad = isMobile ? 'py-3 px-2.5 text-sm' : 'py-3 px-4 text-sm';
      if (active) {
        return `${pad} rounded-xl font-black transition-all duration-300 shadow-sm flex items-center justify-center gap-1.5`;
      }
      return `${pad} rounded-xl font-bold text-slate-400 dark:text-slate-500 bg-slate-200/60 dark:bg-slate-800/70 flex items-center justify-center gap-1.5 cursor-not-allowed opacity-75`;
    };
    const morningTabStyle = mode === 'morning' ? 'background:#d97706;color:#ffffff;' : '';
    const afternoonTabStyle = mode === 'afternoon' ? 'background:#4338ca;color:#ffffff;' : '';

    return `
      <div class="space-y-3">
        ${DriverHomePage.renderJourneyControlHtml(mode)}
        <div class="grid grid-cols-2 gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-2xl">
          <button type="button" id="driver-mode-morning-btn" style="${morningTabStyle}" class="${tabBtnCls(mode === 'morning', 'amber')}">
            <span>${mode === 'morning' ? '🌅' : '🔒'}</span><span>Morning Trip</span>
          </button>
          <button type="button" id="driver-mode-afternoon-btn" style="${afternoonTabStyle}" class="${tabBtnCls(mode === 'afternoon', 'indigo')}">
            <span>${mode === 'afternoon' ? '🌇' : '🔒'}</span><span>Afternoon Trip</span>
          </button>
        </div>
        <div class="px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
          <span>👶 Joined Students in Van</span>
          <span class="px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-black">${students.length}</span>
        </div>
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
              <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" id="driver-open-requests-btn" class="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer shrink-0 flex items-center gap-1 shadow-sm">
                  <span>📩</span><span>Requests</span>
                  ${DriverHomePage.pendingRequestsCount > 0 ? `<span class="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">${DriverHomePage.pendingRequestsCount}</span>` : ''}
                </button>
                <button type="button" id="driver-refresh-students-btn" class="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-black text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                  🔄 Refresh
                </button>
              </div>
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

            <div class="flex items-center gap-2 shrink-0">
              <button type="button" id="driver-open-requests-btn" class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer shrink-0 flex items-center gap-1.5 shadow-sm">
                <span>📩</span><span>Van Requests</span>
                ${DriverHomePage.pendingRequestsCount > 0 ? `<span class="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-black">${DriverHomePage.pendingRequestsCount}</span>` : ''}
              </button>
              <button type="button" id="driver-refresh-students-btn" class="cr-btn cr-btn-secondary text-sm font-bold py-2.5 px-4 shrink-0 cursor-pointer">
                🔄 Refresh List
              </button>
            </div>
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
    await DriverHomePage.fetchVanRequests();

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
    const endJourneyBtn = document.getElementById('driver-end-journey-btn');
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

    if (endJourneyBtn) {
      endJourneyBtn.onclick = async () => {
        const vanId = DriverHomePage.currentVanId;
        if (!vanId) return;
        endJourneyBtn.disabled = true;
        endJourneyBtn.textContent = '⏳ Ending...';
        try {
          await window.api.request('/api/driver/journey/end', {
            method: 'POST',
            body: JSON.stringify({ vanId })
          });
          DriverHomePage.journeyActive = false;
          DriverHomePage.journeyPhase = null;
          DriverHomePage.stopGpsWatch();
          window.showToast('⏹ Journey ended & Live GPS turned off.', 'info');
          DriverHomePage.updateStudentsDOM();
        } catch (err) {
          window.showToast(err.message || 'Could not end journey', 'error');
          DriverHomePage.updateStudentsDOM();
        }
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

    const reqBtn = document.getElementById('driver-open-requests-btn');
    if (reqBtn) {
      reqBtn.onclick = () => DriverHomePage.openVanRequestsModal();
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

      window.api.on('trip_state_updated', (payload) => {
        if (!payload || (DriverHomePage.currentVanId && payload.vanId !== DriverHomePage.currentVanId)) return;
        if (Array.isArray(payload.absentChildIds) && DriverHomePage.currentVanId) {
          DriverHomePage.saveAbsentSet(DriverHomePage.currentVanId, new Set(payload.absentChildIds));
          DriverHomePage.updateStudentsDOM();
        }
      });

      window.api.on('van_request_created', (payload) => {
        DriverHomePage.fetchVanRequests().then(() => {
          DriverHomePage.updateRequestsBtnBadge();
          window.showToast(`📩 New Van Request: ${payload && payload.child_name ? payload.child_name : 'Student'}`, 'info');
        });
      });

      window.api.on('van_request_updated', () => {
        DriverHomePage.fetchVanRequests().then(() => {
          DriverHomePage.updateRequestsBtnBadge();
        });
      });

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

  static async fetchVanRequests() {
    try {
      const res = await window.api.request('/api/van-requests');
      const list = Array.isArray(res && res.requests) ? res.requests : [];
      DriverHomePage.vanRequests = list;
      DriverHomePage.pendingRequestsCount = list.filter(r => r.status === 'pending' && r.my_response === 'pending').length;
      DriverHomePage.seatCapacity = Number(res && res.seatCapacity) || 0;
      DriverHomePage.currentJoinedCount = Number(res && res.currentJoinedCount) || (DriverHomePage.cachedStudents || []).length;
    } catch {}
  }

  static updateRequestsBtnBadge() {
    const btn = document.getElementById('driver-open-requests-btn');
    if (!btn) return;
    const isMobile = Boolean(window.CAMPUSRIDE_MOBILE_MODE);
    const cnt = DriverHomePage.pendingRequestsCount || 0;
    btn.innerHTML = `<span>📩</span><span>${isMobile ? 'Requests' : 'Van Requests'}</span>${cnt > 0 ? `<span class="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">${cnt}</span>` : ''}`;
  }

  static async openVanRequestsModal() {
    await DriverHomePage.fetchVanRequests();
    DriverHomePage.updateRequestsBtnBadge();

    const old = document.getElementById('driver-van-requests-modal');
    if (old) old.remove();

    const modal = document.createElement('div');
    modal.id = 'driver-van-requests-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9990;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(2,6,23,0.75);backdrop-filter:blur(6px);';

    const renderList = () => {
      const list = DriverHomePage.vanRequests || [];
      if (list.length === 0) {
        return `
          <div class="text-center py-8 text-slate-400 text-xs space-y-1">
            <div class="text-3xl">📩</div>
            <div class="font-bold text-slate-600 dark:text-slate-300">No ride requests right now</div>
            <div>When parents without a van send a request, it will appear here.</div>
          </div>
        `;
      }
      return list.map(r => {
        const isPendingForMe = r.status === 'pending' && r.my_response === 'pending';
        const lat = Number(r.address_lat);
        const lng = Number(r.address_lng);
        const hasPin = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
        const addrText = (r.parent_address || '').trim();
        const navUrl = hasPin
          ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`
          : (addrText ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addrText)}&travelmode=driving` : '');
        const statusBadge = r.my_response === 'approved'
          ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black">✅ Approved by You</span>'
          : (r.my_response === 'declined'
            ? '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black">✕ Declined by You</span>'
            : (r.status === 'approved'
              ? `<span class="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-black">Taken by ${DriverHomePage.escapeHtml(r.approved_van_label || 'Another Van')}</span>`
              : '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">⏳ Needs Response</span>'));

        return `
          <div class="p-3.5 rounded-2xl border ${isPendingForMe ? 'border-indigo-300 dark:border-indigo-800 bg-indigo-50/40 dark:bg-indigo-950/20' : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'} space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="font-black text-sm text-slate-900 dark:text-white">${DriverHomePage.escapeHtml(r.child_name)}</div>
                <div class="text-xs font-semibold text-slate-600 dark:text-slate-300">Parent: ${DriverHomePage.escapeHtml(r.parent_name || 'Parent')}</div>
              </div>
              ${statusBadge}
            </div>
            <div class="text-xs text-slate-600 dark:text-slate-300 space-y-1">
              <div>📍 ${DriverHomePage.escapeHtml(addrText || (hasPin ? 'Exact GPS Pin Saved' : 'Address not provided'))}</div>
              <div>📞 ${DriverHomePage.escapeHtml(r.parent_phone || 'Not provided')}</div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-1">
              ${r.parent_phone ? `<a href="tel:${DriverHomePage.escapeHtml(r.parent_phone)}" class="px-2.5 py-1.5 rounded-xl bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-white text-[11px] font-bold no-underline">📞 Call</a>` : ''}
              ${navUrl ? `<a href="${navUrl}" target="_blank" rel="noopener noreferrer" class="px-2.5 py-1.5 rounded-xl bg-blue-600 text-white text-[11px] font-bold no-underline">🗺️ View Location</a>` : ''}
              ${isPendingForMe ? `
                ${(DriverHomePage.seatCapacity > 0 && DriverHomePage.currentJoinedCount >= DriverHomePage.seatCapacity) ? `
                  <span class="px-2.5 py-1.5 rounded-xl bg-amber-100 text-amber-800 text-[11px] font-black">Van Full (${DriverHomePage.currentJoinedCount}/${DriverHomePage.seatCapacity})</span>
                ` : `
                  <button type="button" data-req-approve="${DriverHomePage.escapeHtml(r.id)}" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black cursor-pointer">✓ Approve</button>
                `}
                <button type="button" data-req-decline="${DriverHomePage.escapeHtml(r.id)}" class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black cursor-pointer">✕ Decline</button>
              ` : ''}
            </div>
          </div>
        `;
      }).join('');
    };

    const rebuildContent = () => {
      const isDark = document.documentElement.classList.contains('dark');
      modal.innerHTML = `
        <div style="width:100%;max-width:520px;max-height:86vh;display:flex;flex-direction:column;border-radius:20px;padding:20px;background:${isDark ? '#0f172a' : '#ffffff'};color:${isDark ? '#f8fafc' : '#0f172a'};border:1px solid ${isDark ? '#1e293b' : '#e2e8f0'};box-shadow:0 24px 60px rgba(0,0,0,0.45);gap:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:10px;border-bottom:1px solid ${isDark ? '#1e293b' : '#f1f5f9'};">
            <div class="flex items-center gap-2">
              <span class="text-xl">📩</span>
              <div>
                <h3 class="font-black text-base text-slate-900 dark:text-white">Parent Van Requests</h3>
                <p class="text-[11px] text-slate-500">Approve to add student to your van, or decline</p>
              </div>
            </div>
            <button type="button" id="close-driver-req-modal" style="background:transparent;border:none;font-size:18px;font-weight:800;cursor:pointer;color:#94a3b8;padding:4px 8px;">✕</button>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 12px;border-radius:12px;background:${isDark ? '#1e293b' : '#f8fafc'};border:1px solid ${isDark ? '#334155' : '#e2e8f0'};font-size:11px;">
            <span class="font-bold">💺 Van Seats: <b>${DriverHomePage.currentJoinedCount}</b> / ${DriverHomePage.seatCapacity > 0 ? DriverHomePage.seatCapacity : 'Unlimited'}</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <input type="number" id="driver-seat-cap-input" min="0" max="80" value="${DriverHomePage.seatCapacity || ''}" placeholder="Max (0=∞)" style="width:82px;padding:4px 8px;border-radius:8px;border:1px solid #cbd5e1;font-size:11px;color:#0f172a;background:#ffffff;" />
              <button type="button" id="driver-save-cap-btn" class="px-2.5 py-1 rounded-lg bg-blue-600 text-white font-bold text-[11px] cursor-pointer">Save</button>
            </div>
          </div>
          <div style="overflow-y:auto;flex:1;padding-right:4px;" class="space-y-2.5">
            ${renderList()}
          </div>
        </div>
      `;
      modal.onclick = (e) => {
        if (e.target === modal) modal.remove();
      };
      const saveCapBtn = modal.querySelector('#driver-save-cap-btn');
      if (saveCapBtn) {
        saveCapBtn.onclick = async () => {
          const val = parseInt(modal.querySelector('#driver-seat-cap-input').value || '0', 10) || 0;
          saveCapBtn.disabled = true;
          try {
            const res = await window.api.request('/api/drivers/capacity', {
              method: 'POST',
              body: JSON.stringify({ seatCapacity: val })
            });
            DriverHomePage.seatCapacity = Number(res.seatCapacity) || 0;
            window.showToast(DriverHomePage.seatCapacity > 0 ? `Seat limit set to ${DriverHomePage.seatCapacity}` : 'Seat limit set to Unlimited', 'success');
            rebuildContent();
          } catch (err) {
            window.showToast(err.message || 'Could not update capacity', 'error');
            saveCapBtn.disabled = false;
          }
        };
      }
      modal.querySelector('#close-driver-req-modal').onclick = () => modal.remove();

      modal.querySelectorAll('button[data-req-approve]').forEach(btn => {
        btn.onclick = async () => {
          const id = btn.getAttribute('data-req-approve');
          btn.disabled = true;
          btn.textContent = 'Approving...';
          try {
            const res = await window.api.request(`/api/van-requests/${id}/respond`, {
              method: 'POST',
              body: JSON.stringify({ action: 'approve' })
            });
            window.showToast(res.message || 'Student approved and added!', 'success');
            await Promise.all([
              DriverHomePage.fetchVanRequests(),
              DriverHomePage.refreshStudentsFromServer({ silentTransition: true })
            ]);
            DriverHomePage.updateRequestsBtnBadge();
            rebuildContent();
          } catch (err) {
            window.showToast(err.message || 'Could not approve request', 'error');
            btn.disabled = false;
            btn.textContent = '✓ Approve';
          }
        };
      });

      modal.querySelectorAll('button[data-req-decline]').forEach(btn => {
        btn.onclick = async () => {
          const id = btn.getAttribute('data-req-decline');
          btn.disabled = true;
          btn.textContent = 'Declining...';
          try {
            await window.api.request(`/api/van-requests/${id}/respond`, {
              method: 'POST',
              body: JSON.stringify({ action: 'decline' })
            });
            window.showToast('Request declined.', 'info');
            await DriverHomePage.fetchVanRequests();
            DriverHomePage.updateRequestsBtnBadge();
            rebuildContent();
          } catch (err) {
            window.showToast(err.message || 'Could not decline request', 'error');
            btn.disabled = false;
            btn.textContent = '✕ Decline';
          }
        };
      });
    };

    document.body.appendChild(modal);
    rebuildContent();
  }
}

window.DriverHomePage = DriverHomePage;
