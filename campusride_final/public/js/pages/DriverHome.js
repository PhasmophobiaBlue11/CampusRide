// CampusRide — Driver Console & Student Pickup / Drop Tracker
// Asks Morning vs Afternoon every time the app opens, and tracks Morning and Afternoon trip states independently
class DriverHomePage {
  static currentVanId = null;
  static currentVanLabel = null;
  static currentVanPlate = null;
  static driverName = null;
  static currentUser = null;
  static currentUserId = null;
  static cachedStudents = [];
  static searchQuery = '';
  static tripMode = null; // null (ask on every app open) | 'morning' | 'afternoon'
  static isCampusPresent = false;

  static getTodayKey() {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    } catch {
      return new Date().toISOString().slice(0, 10);
    }
  }

  static getAbsentSet(vanId) {
    if (!vanId) return new Set();
    try {
      const raw = localStorage.getItem(`campusride_absent_${vanId}_${DriverHomePage.getTodayKey()}`);
      return new Set(raw ? JSON.parse(raw) : []);
    } catch {
      return new Set();
    }
  }

  static saveAbsentSet(vanId, setObj) {
    if (!vanId) return;
    try {
      localStorage.setItem(`campusride_absent_${vanId}_${DriverHomePage.getTodayKey()}`, JSON.stringify([...setObj]));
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

    return filtered.map((s, idx) => {
      const tripState = DriverHomePage.getStudentTripState(s, mode);
      const isPickedUp = tripState.event === 'picked_up';
      const isDropped = tripState.event === 'dropped';
      const isAbsent = mode === 'afternoon' && !isPickedUp && absentSet.has(s.id);
      const canPickUp = !isPickedUp;
      const canDrop = isPickedUp;

      const pickedTime = DriverHomePage.formatTimeShort(tripState.pickedAt);
      const droppedTime = DriverHomePage.formatTimeShort(tripState.droppedAt);
      const pickedLabel = mode === 'afternoon' ? 'School' : 'Home';
      const droppedLabel = mode === 'afternoon' ? 'Home' : 'School';

      let statusBadge = '';
      if (isPickedUp) {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <span>🟢</span>
            <span>ON VAN (${pickedLabel})${pickedTime ? ` • ${pickedTime}` : ''}</span>
          </span>
        `;
      } else if (isDropped) {
        const dropEmoji = mode === 'morning' ? '🏫' : '🏠';
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
            <span>${dropEmoji}</span>
            <span>DROPPED (${droppedLabel.toUpperCase()})${droppedTime ? ` • ${droppedTime}` : ''}</span>
          </span>
        `;
      } else if (isAbsent) {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <span>🚫</span>
            <span>ABSENT TODAY</span>
          </span>
        `;
      } else {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <span>⏳</span>
            <span>WAITING</span>
          </span>
        `;
      }

      const cardPadding = isMobile ? 'p-3.5' : 'p-4';

      return `
        <div class="${cardPadding} rounded-2xl border ${isPickedUp ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/10' : isAbsent ? 'border-rose-200/80 dark:border-rose-900/50 bg-rose-50/30 dark:bg-rose-950/10 opacity-80' : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'} transition space-y-2.5" data-student-card="${DriverHomePage.escapeHtml(s.id)}">
          <div class="flex items-start justify-between gap-2.5">
            <div class="flex items-start gap-2.5 min-w-0">
              <div class="w-9 h-9 rounded-xl ${isPickedUp ? 'bg-emerald-600 text-white' : isDropped ? 'bg-indigo-600 text-white' : isAbsent ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300' : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'} font-black flex items-center justify-center shrink-0 text-sm">
                ${idx + 1}
              </div>
              <div class="min-w-0">
                <div class="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate" data-no-i18n="1">
                  ${DriverHomePage.escapeHtml(s.name)}
                </div>
                <div class="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1 mt-0.5 leading-snug" data-no-i18n="1">
                  <span class="shrink-0">📍</span>
                  <span class="break-words">${DriverHomePage.escapeHtml(s.address || 'Address not provided')}</span>
                </div>
              </div>
            </div>
            <div class="shrink-0 flex flex-col items-end gap-1">
              ${statusBadge}
              ${mode === 'afternoon' && !isPickedUp ? `
                <button type="button" data-toggle-absent="${DriverHomePage.escapeHtml(s.id)}" class="text-[10px] font-bold px-2 py-0.5 rounded-md border transition cursor-pointer ${isAbsent ? 'bg-rose-600 text-white border-rose-600' : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700 hover:border-rose-300 hover:text-rose-600'}">
                  ${isAbsent ? '✓ Absent (Undo)' : '🚫 Absent Today'}
                </button>
              ` : ''}
            </div>
          </div>

          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-student-action="picked_up"
              data-location-type="${labels.pickupLoc}"
              data-child-id="${DriverHomePage.escapeHtml(s.id)}"
              ${canPickUp ? '' : 'disabled'}
              class="py-2.5 px-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition ${
                canPickUp
                  ? 'bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-sm shadow-emerald-600/20 cursor-pointer'
                  : 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 opacity-65 cursor-not-allowed border border-emerald-200 dark:border-emerald-900'
              }"
            >
              <span>${isPickedUp ? '✓' : labels.pickupIcon}</span>
              <span>${isPickedUp ? 'On Van' : labels.pickupBtn}</span>
            </button>

            <button
              type="button"
              data-student-action="dropped"
              data-location-type="${labels.dropLoc}"
              data-child-id="${DriverHomePage.escapeHtml(s.id)}"
              ${canDrop ? '' : 'disabled'}
              title="${canDrop ? `Mark student ${labels.dropBtn}` : 'Mark Picked Up first before marking Dropped'}"
              class="py-2.5 px-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition ${
                canDrop
                  ? 'bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white shadow-sm shadow-indigo-600/20 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300/70 dark:border-slate-700'
              }"
            >
              <span>${canDrop ? labels.dropIcon : '🔒'}</span>
              <span>${canDrop ? labels.dropBtn : 'Pick Up First'}</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  static renderTripBulkPanelHtml(isMobile = false) {
    const mode = DriverHomePage.tripMode || 'morning';
    const students = DriverHomePage.cachedStudents || [];
    const absentSet = DriverHomePage.getAbsentSet(DriverHomePage.currentVanId);
    const pickedCount = students.filter(s => DriverHomePage.getStudentTripState(s, mode).event === 'picked_up').length;
    const eligibleAfternoonPickupCount = students.filter(s => DriverHomePage.getStudentTripState(s, 'afternoon').event !== 'picked_up' && !absentSet.has(s.id)).length;
    const absentCount = students.filter(s => DriverHomePage.getStudentTripState(s, 'afternoon').event !== 'picked_up' && absentSet.has(s.id)).length;

    const tabBtnCls = (active, color) => {
      const pad = isMobile ? 'py-2 px-2 text-[11px]' : 'py-2 px-3 text-xs';
      if (active) {
        return `${pad} rounded-xl font-black transition shadow-sm flex items-center justify-center gap-1 cursor-pointer ${color === 'amber' ? 'bg-amber-500 text-slate-950' : 'bg-indigo-600 text-white'}`;
      }
      return `${pad} rounded-xl font-bold text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-700/60 transition flex items-center justify-center gap-1 cursor-pointer`;
    };

    const actionCard = mode === 'morning'
      ? `
        <div class="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-2">
          <div class="text-[11px] text-amber-950 dark:text-amber-200 leading-snug">
            <b>Morning Guide:</b> Tap <b>🏠 Pick Up (Home)</b> at each stop. At school, Gate Entry QR automatically drops everyone — or tap below:
          </div>
          <button
            type="button"
            id="driver-bulk-drop-school-btn"
            ${pickedCount > 0 ? '' : 'disabled'}
            class="w-full py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition ${
              pickedCount > 0
                ? 'bg-indigo-600 hover:bg-indigo-500 active:scale-[0.99] text-white shadow-md shadow-indigo-600/20 cursor-pointer'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
            }"
          >
            <span>🏫</span>
            <span>${pickedCount > 0 ? `Reached School — Drop All On Van (${pickedCount})` : 'Reached School — No Students On Van Yet'}</span>
          </button>
        </div>
      `
      : `
        <div class="p-3 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 space-y-2">
          <div class="text-[11px] text-indigo-950 dark:text-indigo-200 leading-snug">
            <b>Afternoon Guide:</b> Mark any missing child <b>🚫 Absent Today</b>${absentCount > 0 ? ` (${absentCount} skipped)` : ''}, tap <b>Pick Up All at School</b> once, then tap <b>🏠 Drop at Home</b> at each house:
          </div>
          <div class="grid grid-cols-1 ${pickedCount > 0 ? 'sm:grid-cols-2' : ''} gap-2">
            <button
              type="button"
              id="driver-bulk-pickup-school-btn"
              ${eligibleAfternoonPickupCount > 0 ? '' : 'disabled'}
              class="w-full py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition ${
                eligibleAfternoonPickupCount > 0
                  ? 'bg-emerald-600 hover:bg-emerald-500 active:scale-[0.99] text-white shadow-md shadow-emerald-600/20 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
              }"
            >
              <span>🏫</span>
              <span>${eligibleAfternoonPickupCount > 0 ? `Pick Up All at School (${eligibleAfternoonPickupCount})` : 'All Present Students Already On Van'}</span>
            </button>
            ${pickedCount > 0 ? `
              <button
                type="button"
                id="driver-bulk-drop-home-btn"
                class="w-full py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 bg-white dark:bg-slate-900 hover:bg-indigo-100 dark:hover:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-700 cursor-pointer transition"
              >
                <span>🏠</span>
                <span>Drop All Remaining Home (${pickedCount})</span>
              </button>
            ` : ''}
          </div>
        </div>
      `;

    return `
      <div class="space-y-2">
        <div class="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl">
          <button type="button" id="driver-mode-morning-btn" class="${tabBtnCls(mode === 'morning', 'amber')}">
            <span>🌅</span><span>Morning (Home → School)</span>
          </button>
          <button type="button" id="driver-mode-afternoon-btn" class="${tabBtnCls(mode === 'afternoon', 'indigo')}">
            <span>🌇</span><span>Afternoon (School → Home)</span>
          </button>
        </div>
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
            <button type="button" id="driver-show-gate-pass-btn" class="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shrink-0 flex items-center gap-1 cursor-pointer">
              <span>🪪</span>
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

          <button type="button" id="driver-show-gate-pass-btn" class="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/20 flex items-center gap-2 transition cursor-pointer">
            <span>🪪</span>
            <span>Show Gate Pass QR</span>
          </button>
        </div>
      </div>
    `;
  }

  static renderTripPromptHtml(user, isMobile) {
    const vanLabel = DriverHomePage.currentVanLabel || 'Van 1';
    const students = DriverHomePage.cachedStudents || [];
    const mCounts = DriverHomePage.getCountsSummary(students, 'morning');
    const aCounts = DriverHomePage.getCountsSummary(students, 'afternoon');

    return `
      <div class="${isMobile ? 'space-y-3' : 'max-w-2xl mx-auto space-y-5'} animate-fade-in-up">
        <div class="cr-card ${isMobile ? 'p-4' : 'p-6 sm:p-8'} bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-lg space-y-5 text-center">
          <div class="space-y-1.5">
            <div class="w-14 h-14 mx-auto rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-3xl shadow-sm">
              🚌
            </div>
            <h1 class="${isMobile ? 'text-lg' : 'text-2xl'} font-black text-slate-900 dark:text-white">
              Select Your Trip
            </h1>
            <p class="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Choose Morning or Afternoon trip to open student pickup and drop controls
            </p>
            <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200" data-no-i18n="1">
              <span>${DriverHomePage.escapeHtml(vanLabel)}</span>
              <span>•</span>
              <span>${students.length} Students</span>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
            <button type="button" id="driver-choose-morning-btn" class="p-4 sm:p-5 rounded-2xl border-2 border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 hover:border-amber-500 hover:shadow-md active:scale-[0.98] transition cursor-pointer space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-3xl">🌅</span>
                <span class="text-amber-600 font-black text-lg">→</span>
              </div>
              <div>
                <div class="text-base sm:text-lg font-black text-slate-900 dark:text-white">Morning Trip</div>
                <div class="text-xs font-semibold text-amber-800 dark:text-amber-300 mt-0.5">Pick Up from Home → Drop at School</div>
              </div>
              <div class="text-[11px] font-bold text-slate-600 dark:text-slate-300 pt-1 border-t border-amber-200/70 dark:border-amber-800/50">
                ${mCounts.picked} On Van • ${mCounts.dropped} At School
              </div>
            </button>

            <button type="button" id="driver-choose-afternoon-btn" class="p-4 sm:p-5 rounded-2xl border-2 border-indigo-300 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 hover:border-indigo-500 hover:shadow-md active:scale-[0.98] transition cursor-pointer space-y-2.5">
              <div class="flex items-center justify-between">
                <span class="text-3xl">🌇</span>
                <span class="text-indigo-600 font-black text-lg">→</span>
              </div>
              <div>
                <div class="text-base sm:text-lg font-black text-slate-900 dark:text-white">Afternoon Trip</div>
                <div class="text-xs font-semibold text-indigo-800 dark:text-indigo-300 mt-0.5">Pick Up from School → Drop at Home</div>
              </div>
              <div class="text-[11px] font-bold text-slate-600 dark:text-slate-300 pt-1 border-t border-indigo-200/70 dark:border-indigo-800/50">
                ${aCounts.picked} On Van • ${aCounts.dropped} At Home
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
      return DriverHomePage.renderTripPromptHtml(user, isMobile);
    }

    const vanLabel = DriverHomePage.currentVanLabel || 'Van 1';
    const students = DriverHomePage.cachedStudents || [];
    const counts = DriverHomePage.getCountsSummary(students, DriverHomePage.tripMode);

    if (isMobile) {
      return `
        <div class="space-y-3 animate-fade-in-up">
          <div class="cr-card p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <div class="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-lg shrink-0">🎒</div>
                <div class="min-w-0">
                  <h2 class="font-extrabold text-sm text-slate-900 dark:text-white leading-tight truncate">Students in ${DriverHomePage.escapeHtml(vanLabel)}</h2>
                  <p class="text-[11px] text-slate-500 truncate">${DriverHomePage.tripMode === 'morning' ? 'Morning: Home → School' : 'Afternoon: School → Home'}</p>
                </div>
              </div>
              <button type="button" id="driver-refresh-students-btn" class="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                🔄 Refresh
              </button>
            </div>

            <div id="driver-trip-bulk-panel">
              ${DriverHomePage.renderTripBulkPanelHtml(true)}
            </div>

            <div id="driver-student-stats" class="grid grid-cols-3 gap-2 text-center">
              <div class="p-2 rounded-xl bg-slate-100 dark:bg-slate-800">
                <div class="text-[10px] font-bold text-slate-500 uppercase">Total</div>
                <div class="text-base font-black text-slate-900 dark:text-white">${counts.total}</div>
              </div>
              <div class="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/50">
                <div class="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">Picked Up</div>
                <div class="text-base font-black text-emerald-700 dark:text-emerald-300">${counts.picked}</div>
              </div>
              <div class="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-900/50">
                <div class="text-[10px] font-bold text-indigo-700 dark:text-indigo-400 uppercase">Dropped</div>
                <div class="text-base font-black text-indigo-700 dark:text-indigo-300">${counts.dropped}</div>
              </div>
            </div>

            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none">🔍</span>
              <input
                type="text"
                id="driver-student-search"
                value="${DriverHomePage.escapeHtml(DriverHomePage.searchQuery)}"
                placeholder="Search child name or address..."
                class="w-full pl-9 pr-9 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button type="button" id="driver-student-search-clear" class="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 px-1.5 py-0.5 ${DriverHomePage.searchQuery ? '' : 'hidden'}">✕</button>
            </div>

            <div id="driver-students-list" class="space-y-2.5">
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
                <h2 class="font-extrabold text-lg text-slate-900 dark:text-white leading-tight">
                  Students in ${DriverHomePage.escapeHtml(vanLabel)}
                </h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">
                  ${DriverHomePage.tripMode === 'morning' ? 'Morning Trip: Pick Up from Home → Drop at School' : 'Afternoon Trip: Pick Up from School → Drop at Home'}
                </p>
              </div>
            </div>

            <button type="button" id="driver-refresh-students-btn" class="cr-btn cr-btn-secondary text-xs py-2 px-3 shrink-0 cursor-pointer">
              🔄 Refresh List
            </button>
          </div>

          <div id="driver-trip-bulk-panel">
            ${DriverHomePage.renderTripBulkPanelHtml(false)}
          </div>

          <div id="driver-student-stats" class="grid grid-cols-3 gap-3 text-center">
            <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Assigned</div>
              <div class="text-xl font-black text-slate-900 dark:text-white mt-0.5">${counts.total}</div>
            </div>
            <div class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50">
              <div class="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Picked Up</div>
              <div class="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5">${counts.picked}</div>
            </div>
            <div class="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50">
              <div class="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">Dropped Off</div>
              <div class="text-xl font-black text-indigo-700 dark:text-indigo-300 mt-0.5">${counts.dropped}</div>
            </div>
          </div>

          <div class="relative">
            <span class="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none">🔍</span>
            <input
              type="text"
              id="driver-student-search"
              value="${DriverHomePage.escapeHtml(DriverHomePage.searchQuery)}"
              placeholder="Search child in your van by name or address..."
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
      DriverHomePage.tripMode = null;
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

    let students = DriverHomePage.getDeviceStudents(vanId) || [];
    let isCampusPresent = false;
    if (vanId) {
      try {
        const res = await window.api.request(`/api/my-students?vanId=${vanId}`);
        if (res && Array.isArray(res.students)) {
          students = res.students;
          isCampusPresent = Boolean(res.isCampusPresent);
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

  static rerenderWholeConsole() {
    const root = document.getElementById('driver-home-root');
    if (root && DriverHomePage.currentUser) {
      root.innerHTML = DriverHomePage.buildConsoleHtml(DriverHomePage.currentUser);
      DriverHomePage.attachEvents(DriverHomePage.currentUser);
      if (window.i18n) window.i18n.translateDOM();
    }
  }

  static updateStudentsDOM() {
    const listEl = document.getElementById('driver-students-list');
    const statsEl = document.getElementById('driver-student-stats');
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

    if (statsEl) {
      const counts = DriverHomePage.getCountsSummary(students, DriverHomePage.tripMode || 'morning');
      if (isMobile) {
        statsEl.innerHTML = `
          <div class="p-2 rounded-xl bg-slate-100 dark:bg-slate-800">
            <div class="text-[10px] font-bold text-slate-500 uppercase">Total</div>
            <div class="text-base font-black text-slate-900 dark:text-white">${counts.total}</div>
          </div>
          <div class="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-900/50">
            <div class="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">Picked Up</div>
            <div class="text-base font-black text-emerald-700 dark:text-emerald-300">${counts.picked}</div>
          </div>
          <div class="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-900/50">
            <div class="text-[10px] font-bold text-indigo-700 dark:text-indigo-400 uppercase">Dropped</div>
            <div class="text-base font-black text-indigo-700 dark:text-indigo-300">${counts.dropped}</div>
          </div>
        `;
      } else {
        statsEl.innerHTML = `
          <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
            <div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Assigned</div>
            <div class="text-xl font-black text-slate-900 dark:text-white mt-0.5">${counts.total}</div>
          </div>
          <div class="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50">
            <div class="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">Picked Up</div>
            <div class="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5">${counts.picked}</div>
          </div>
          <div class="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50">
            <div class="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wider">Dropped Off</div>
            <div class="text-xl font-black text-indigo-700 dark:text-indigo-300 mt-0.5">${counts.dropped}</div>
          </div>
        `;
      }
    }
  }

  static async refreshStudentsFromServer() {
    const vanId = DriverHomePage.currentVanId;
    if (!vanId) return;
    try {
      const res = await window.api.request(`/api/my-students?vanId=${vanId}`);
      if (res && Array.isArray(res.students)) {
        DriverHomePage.isCampusPresent = Boolean(res.isCampusPresent);
        DriverHomePage.cachedStudents = res.students;
        DriverHomePage.saveDeviceStudents(vanId, res.students);
        DriverHomePage.updateStudentsDOM();
      }
    } catch (err) {
      window.showToast('Unable to refresh students right now.', 'error');
    }
  }

  static async runBulkStudentAction(action, locationType, triggerBtn) {
    const vanId = DriverHomePage.currentVanId;
    const mode = DriverHomePage.tripMode || 'morning';
    if (!vanId) return;
    const absentSet = DriverHomePage.getAbsentSet(vanId);
    const excludeChildIds = (action === 'picked_up' && mode === 'afternoon') ? [...absentSet] : [];

    const confirmMsg = action === 'dropped' && locationType === 'school'
      ? 'Mark ALL students currently on the van as Dropped at School? Parents will be notified.'
      : action === 'picked_up' && locationType === 'school'
        ? `Mark all present students as Picked Up from School?${excludeChildIds.length > 0 ? ` (${excludeChildIds.length} absent skipped)` : ''}`
        : 'Mark all remaining students on the van as Dropped at Home? Parents will be notified.';

    if (!confirm(confirmMsg)) return;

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
      await DriverHomePage.refreshStudentsFromServer();
      const count = res.updatedCount || 0;
      if (action === 'dropped' && locationType === 'school') {
        window.showToast(`🏫 ${count} student(s) marked Dropped at School!`, 'success');
      } else if (action === 'picked_up' && locationType === 'school') {
        window.showToast(`🎒 ${count} student(s) marked Picked Up from School!`, 'success');
      } else {
        window.showToast(`🏠 ${count} student(s) marked Dropped at Home!`, 'success');
      }
    } catch (err) {
      window.showToast(err.message || 'Bulk update failed', 'error');
      if (triggerBtn) {
        triggerBtn.disabled = false;
        triggerBtn.innerHTML = origHtml;
      }
    }
  }

  static bindTripBulkControls() {
    const morningBtn = document.getElementById('driver-mode-morning-btn');
    const afternoonBtn = document.getElementById('driver-mode-afternoon-btn');
    const dropSchoolBtn = document.getElementById('driver-bulk-drop-school-btn');
    const pickupSchoolBtn = document.getElementById('driver-bulk-pickup-school-btn');
    const dropHomeBtn = document.getElementById('driver-bulk-drop-home-btn');

    if (morningBtn) {
      morningBtn.onclick = () => {
        DriverHomePage.tripMode = 'morning';
        DriverHomePage.updateStudentsDOM();
      };
    }
    if (afternoonBtn) {
      afternoonBtn.onclick = () => {
        DriverHomePage.tripMode = 'afternoon';
        DriverHomePage.updateStudentsDOM();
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
      btn.onclick = () => {
        const childId = btn.getAttribute('data-toggle-absent');
        if (!childId) return;
        const absentSet = DriverHomePage.getAbsentSet(DriverHomePage.currentVanId);
        if (absentSet.has(childId)) {
          absentSet.delete(childId);
        } else {
          absentSet.add(childId);
        }
        DriverHomePage.saveAbsentSet(DriverHomePage.currentVanId, absentSet);
        DriverHomePage.updateStudentsDOM();
      };
    });

    listEl.querySelectorAll('button[data-student-action]').forEach(btn => {
      btn.onclick = async () => {
        const childId = btn.getAttribute('data-child-id');
        const action = btn.getAttribute('data-student-action');
        const locationType = btn.getAttribute('data-location-type') || '';
        const mode = DriverHomePage.tripMode || 'morning';
        if (!childId || !action) return;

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

          if (action === 'picked_up' && mode === 'afternoon') {
            const absentSet = DriverHomePage.getAbsentSet(DriverHomePage.currentVanId);
            if (absentSet.has(childId)) {
              absentSet.delete(childId);
              DriverHomePage.saveAbsentSet(DriverHomePage.currentVanId, absentSet);
            }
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
          DriverHomePage.updateStudentsDOM();

          if (action === 'picked_up') {
            const locText = resolvedLoc === 'school' ? 'from School' : resolvedLoc === 'home' ? 'from Home' : '';
            window.showToast(`🎒 ${student.name} Picked Up ${locText}! Parent notified.`, 'success');
          } else {
            const locText = resolvedLoc === 'school' ? 'at School' : resolvedLoc === 'home' ? 'at Home' : 'Off';
            const icon = resolvedLoc === 'school' ? '🏫' : '🏠';
            window.showToast(`${icon} ${student.name} Dropped ${locText}! Parent notified.`, 'success');
          }
        } catch (err) {
          window.showToast(err.message || 'Action failed', 'error');
          btn.disabled = false;
          btn.innerHTML = originalHtml;
          DriverHomePage.refreshStudentsFromServer();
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
  }
}

window.DriverHomePage = DriverHomePage;
