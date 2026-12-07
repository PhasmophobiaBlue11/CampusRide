// CampusRide — Driver Console & Student Pickup / Drop Tracker
// Students list prioritized at top with Search Bar and strict Picked Up -> Dropped flow
class DriverHomePage {
  static currentVanId = null;
  static currentVanLabel = null;
  static currentVanPlate = null;
  static driverName = null;
  static cachedStudents = [];
  static searchQuery = '';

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

    return filtered.map((s, idx) => {
      const isPickedUp = s.last_event === 'picked_up';
      const isDropped = s.last_event === 'dropped';
      const canPickUp = !isPickedUp;
      const canDrop = isPickedUp; // Strict rule: CANNOT mark Dropped if not currently Picked Up

      const pickedTime = DriverHomePage.formatTimeShort(s.picked_up_at || (isPickedUp ? s.last_event_time : ''));
      const droppedTime = DriverHomePage.formatTimeShort(s.dropped_at || (isDropped ? s.last_event_time : ''));

      let statusBadge = '';
      if (isPickedUp) {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <span>🟢</span>
            <span>PICKED UP${pickedTime ? ` • ${pickedTime}` : ''}</span>
          </span>
        `;
      } else if (isDropped) {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
            <span>🏁</span>
            <span>DROPPED${droppedTime ? ` • ${droppedTime}` : ''}</span>
          </span>
        `;
      } else {
        statusBadge = `
          <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <span>⏳</span>
            <span>NOT PICKED UP</span>
          </span>
        `;
      }

      const cardPadding = isMobile ? 'p-3.5' : 'p-4';

      return `
        <div class="${cardPadding} rounded-2xl border ${isPickedUp ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/10' : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'} transition space-y-3" data-student-card="${DriverHomePage.escapeHtml(s.id)}">
          <div class="flex items-start justify-between gap-2.5">
            <div class="flex items-start gap-2.5 min-w-0">
              <div class="w-9 h-9 rounded-xl ${isPickedUp ? 'bg-emerald-600 text-white' : isDropped ? 'bg-indigo-600 text-white' : 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400'} font-black flex items-center justify-center shrink-0 text-sm">
                ${idx + 1}
              </div>
              <div class="min-w-0">
                <div class="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                  ${DriverHomePage.escapeHtml(s.name)}
                </div>
                <div class="text-xs text-slate-500 dark:text-slate-400 flex items-start gap-1 mt-0.5 leading-snug">
                  <span class="shrink-0">📍</span>
                  <span class="break-words">${DriverHomePage.escapeHtml(s.address || 'Address not provided')}</span>
                </div>
              </div>
            </div>
            <div class="shrink-0">
              ${statusBadge}
            </div>
          </div>

          <!-- Individual Per-Child Action Buttons -->
          <div class="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              data-student-action="picked_up"
              data-child-id="${DriverHomePage.escapeHtml(s.id)}"
              ${canPickUp ? '' : 'disabled'}
              class="py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition ${
                canPickUp
                  ? 'bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white shadow-sm shadow-emerald-600/20 cursor-pointer'
                  : 'bg-emerald-100 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 opacity-65 cursor-not-allowed border border-emerald-200 dark:border-emerald-900'
              }"
            >
              <span>${isPickedUp ? '✓' : '🎒'}</span>
              <span>${isPickedUp ? 'Picked Up' : 'Mark Picked Up'}</span>
            </button>

            <button
              type="button"
              data-student-action="dropped"
              data-child-id="${DriverHomePage.escapeHtml(s.id)}"
              ${canDrop ? '' : 'disabled'}
              title="${canDrop ? 'Mark student dropped off' : 'Mark Picked Up first before marking Dropped'}"
              class="py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition ${
                canDrop
                  ? 'bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white shadow-sm shadow-indigo-600/20 cursor-pointer'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed border border-slate-300/70 dark:border-slate-700'
              }"
            >
              <span>${canDrop ? '🏠' : '🔒'}</span>
              <span>${canDrop ? 'Mark Dropped' : 'Pick Up First'}</span>
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  static getCountsSummary(students) {
    const total = students.length;
    const picked = students.filter(s => s.last_event === 'picked_up').length;
    const dropped = students.filter(s => s.last_event === 'dropped').length;
    return { total, picked, dropped };
  }

  static async render(user) {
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

    // Load students (device first, then server sync)
    let students = DriverHomePage.getDeviceStudents(vanId) || [];
    if (vanId) {
      try {
        const res = await window.api.request(`/api/my-students?vanId=${vanId}`);
        if (res && Array.isArray(res.students)) {
          students = res.students;
          DriverHomePage.saveDeviceStudents(vanId, students);
        }
      } catch (err) {
        console.warn('Offline mode for students:', err.message);
      }
    }
    DriverHomePage.cachedStudents = students;

    const counts = DriverHomePage.getCountsSummary(students);
    const isMobile = Boolean(window.CAMPUSRIDE_MOBILE_MODE);

    if (isMobile) {
      return `
        <div class="space-y-3 animate-fade-in-up">
          <!-- 1. TOP PRIORITY: Assigned Students + Search + Picked Up / Dropped Controls -->
          <div class="cr-card p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2 min-w-0">
                <div class="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-lg shrink-0">🎒</div>
                <div class="min-w-0">
                  <h2 class="font-extrabold text-sm text-slate-900 dark:text-white leading-tight truncate">Students in ${DriverHomePage.escapeHtml(vanLabel)}</h2>
                  <p class="text-[11px] text-slate-500 truncate">Mark Picked Up first, then Dropped</p>
                </div>
              </div>
              <button type="button" id="driver-refresh-students-btn" class="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                🔄 Refresh
              </button>
            </div>

            <!-- Live Stats Strip -->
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

            <!-- Live Student Search Bar -->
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

          <!-- 2. Vehicle Info & Security Gate QR Pass Card -->
          <div class="cr-card p-3.5 bg-gradient-to-br from-slate-900 to-slate-800 text-white border-none shadow-md">
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="text-base">🚌</span>
                  <h3 class="text-sm font-black truncate">${DriverHomePage.escapeHtml(vanLabel)}</h3>
                </div>
                <p class="text-[11px] text-slate-300 truncate">${DriverHomePage.escapeHtml(vanPlate)} • ${DriverHomePage.escapeHtml(user.display_name || user.username)}</p>
              </div>
              <button type="button" id="driver-show-gate-pass-btn" class="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shrink-0 flex items-center gap-1 cursor-pointer">
                <span>🪪</span>
                <span>Gate Pass QR</span>
              </button>
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="max-w-3xl mx-auto space-y-6 animate-fade-in-up">

        <!-- 1. TOP PRIORITY CARD: ASSIGNED STUDENTS + SEARCH + PICKED UP / DROPPED CONTROLS -->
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
                  Mark <b>Picked Up</b> at morning pickup, then <b>Dropped</b> at afternoon drop-off. Child must be picked up before dropping.
                </p>
              </div>
            </div>

            <button type="button" id="driver-refresh-students-btn" class="cr-btn cr-btn-secondary text-xs py-2 px-3 shrink-0 cursor-pointer">
              🔄 Refresh List
            </button>
          </div>

          <!-- Stats Row -->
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

          <!-- Live Search Input -->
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

          <!-- Student Cards Container -->
          <div id="driver-students-list" class="space-y-3">
            ${DriverHomePage.renderStudentRows(students, DriverHomePage.searchQuery, false)}
          </div>
        </div>

        <!-- 2. COMPACT DRIVER HEADER & GATE QR PASS -->
        <div class="cr-card p-5 bg-gradient-to-br from-slate-900 to-slate-800 text-white border-none shadow-lg">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="space-y-1">
              <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-400/30">
                <span>🚌</span> ASSIGNED VEHICLE
              </div>
              <h2 class="text-2xl font-extrabold tracking-tight">${DriverHomePage.escapeHtml(vanLabel)}</h2>
              <p class="text-slate-300 text-xs font-medium">${DriverHomePage.escapeHtml(vanPlate)} • Driver: ${DriverHomePage.escapeHtml(user.display_name || user.username)}</p>
            </div>

            <button type="button" id="driver-show-gate-pass-btn" class="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm shadow-lg shadow-amber-500/20 flex items-center gap-2 transition cursor-pointer">
              <span>🪪</span>
              <span>Show Gate Pass QR</span>
            </button>
          </div>
        </div>

      </div>
    `;
  }

  static updateStudentsDOM() {
    const listEl = document.getElementById('driver-students-list');
    const statsEl = document.getElementById('driver-student-stats');
    const isMobile = Boolean(window.CAMPUSRIDE_MOBILE_MODE);
    const students = DriverHomePage.cachedStudents || [];

    if (listEl) {
      listEl.innerHTML = DriverHomePage.renderStudentRows(students, DriverHomePage.searchQuery, isMobile);
      DriverHomePage.bindStudentActionButtons();
    }

    if (statsEl) {
      const counts = DriverHomePage.getCountsSummary(students);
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
        DriverHomePage.cachedStudents = res.students;
        DriverHomePage.saveDeviceStudents(vanId, res.students);
        DriverHomePage.updateStudentsDOM();
      }
    } catch (err) {
      window.showToast('Unable to refresh students right now.', 'error');
    }
  }

  static bindStudentActionButtons() {
    const listEl = document.getElementById('driver-students-list');
    if (!listEl) return;

    listEl.querySelectorAll('button[data-student-action]').forEach(btn => {
      btn.onclick = async () => {
        const childId = btn.getAttribute('data-child-id');
        const action = btn.getAttribute('data-student-action');
        if (!childId || !action) return;

        const student = (DriverHomePage.cachedStudents || []).find(s => s.id === childId);
        if (!student) return;

        // Strict frontend guard as backup to button disabled state & backend check
        if (action === 'dropped' && student.last_event !== 'picked_up') {
          window.showToast(`Mark ${student.name} Picked Up first before marking Dropped!`, 'warning');
          return;
        }
        if (action === 'picked_up' && student.last_event === 'picked_up') {
          window.showToast(`${student.name} is already marked Picked Up.`, 'info');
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
              vanId: DriverHomePage.currentVanId
            })
          });

          // Update cached student immediately
          student.last_event = action;
          student.last_event_time = res.timestamp || new Date().toISOString();
          if (action === 'picked_up') {
            student.picked_up_at = student.last_event_time;
          } else if (action === 'dropped') {
            student.dropped_at = student.last_event_time;
          }
          DriverHomePage.saveDeviceStudents(DriverHomePage.currentVanId, DriverHomePage.cachedStudents);
          DriverHomePage.updateStudentsDOM();

          if (action === 'picked_up') {
            window.showToast(`🎒 ${student.name} marked Picked Up! Parent notified.`, 'success');
          } else {
            window.showToast(`🏠 ${student.name} marked Dropped Off! Parent notified.`, 'success');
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
    DriverHomePage.bindStudentActionButtons();

    // Live student search input (updates list without recreating input element)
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

    // Manual Refresh button
    const refreshBtn = document.getElementById('driver-refresh-students-btn');
    if (refreshBtn) {
      refreshBtn.onclick = async () => {
        refreshBtn.disabled = true;
        await DriverHomePage.refreshStudentsFromServer();
        refreshBtn.disabled = false;
        window.showToast('Student list synced', 'info');
      };
    }

    // Show Gate Pass QR modal for Driver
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
