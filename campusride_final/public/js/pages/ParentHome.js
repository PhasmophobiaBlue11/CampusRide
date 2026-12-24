// CampusRide — Parent Dashboard with Dedicated Notification Boards
// Board 1: Student Picked Up & Dropped Notification Board (with child name, driver, date & time)
// Board 2: Campus Security Gate Activity (Entered & Exited campus with date/time)
// Section 3: Assigned Students (Always visible below notification boards, zero tabs)
class ParentHomePage {
  static currentVanId = null;
  static currentUserId = null;
  static myChildIds = new Set();
  static myVanIds = new Set();
  static seenSseIds = new Set();
  static hasAttachedSSE = false;
  static hasAttachedFcmListener = false;
  static liveMap = null;
  static latestLocations = new Map();
  static tripStates = [];
  static parentAddress = null;
  static locationPollTimer = null;

  static renderLiveMapCardHtml(isMobile, assignedVans = [], tripStates = []) {
    if (!assignedVans || assignedVans.length === 0) return '';
    const liveVan = assignedVans.find(v => {
      const ts = tripStates.find(t => t.van_id === v.id);
      return ts && ts.journey_active;
    });
    const activeTs = liveVan ? tripStates.find(t => t.van_id === liveVan.id) : (tripStates[0] || {});
    const isLive = Boolean(activeTs && activeTs.journey_active);
    const phase = (activeTs && (activeTs.journey_phase || activeTs.current_phase)) || 'morning';
    const vanSummary = assignedVans.length > 1
      ? `${assignedVans.length} vans assigned (${assignedVans.map(v => ParentHomePage.escapeHtml(v.label)).join(', ')}) — Tap to choose van`
      : `${ParentHomePage.escapeHtml(assignedVans[0].label || 'Assigned Van')} • Tap to open live map`;

    return `
      <a href="#/live-map" id="parent-open-live-map-card" style="background:linear-gradient(135deg,#1d4ed8 0%,#0f766e 100%);color:#ffffff;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:${isMobile ? '14px' : '18px 22px'};border-radius:20px;text-decoration:none;box-shadow:0 12px 28px rgba(29,78,216,0.22);" class="transition active:scale-[0.99]">
        <div class="flex items-center gap-3 min-w-0">
          <div style="width:44px;height:44px;border-radius:14px;background:rgba(255,255,255,0.18);display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0;">🗺️</div>
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span style="font-weight:900;font-size:${isMobile ? '14px' : '16px'};line-height:1.2;color:#ffffff;">Open Live Bus Map</span>
              <span id="parent-live-map-status" style="padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;${isLive ? 'background:#34d399;color:#052e16;' : 'background:rgba(255,255,255,0.2);color:#ffffff;'}">
                ${isLive ? (phase === 'afternoon' ? '🌇 Afternoon Journey Live' : '🌅 Morning Journey Live') : '📍 Ready'}
              </span>
            </div>
            <div style="font-size:11px;color:rgba(255,255,255,0.88);margin-top:3px;" class="truncate">${vanSummary}</div>
          </div>
        </div>
        <span style="font-weight:900;font-size:20px;color:#ffffff;flex-shrink:0;">→</span>
      </a>
    `;
  }

  static formatTransitMeta(eventType, locationType) {
    const loc = String(locationType || '').toLowerCase();
    if (eventType === 'picked_up') {
      if (loc === 'school') {
        return { icon: '🏫', badge: 'PICKED UP (SCHOOL)', status: 'Picked Up from School', shortStatus: 'On Van (From School)' };
      }
      if (loc === 'home') {
        return { icon: '🎒', badge: 'PICKED UP (HOME)', status: 'Picked Up from Home', shortStatus: 'On Van (From Home)' };
      }
      return { icon: '🎒', badge: 'PICKED UP', status: 'Picked Up', shortStatus: 'Picked Up' };
    }
    if (eventType === 'dropped') {
      if (loc === 'school') {
        return { icon: '🏫', badge: 'DROPPED AT SCHOOL', status: 'Dropped at School', shortStatus: 'Dropped at School' };
      }
      if (loc === 'home') {
        return { icon: '🏠', badge: 'DROPPED AT HOME', status: 'Dropped at Home', shortStatus: 'Dropped at Home' };
      }
      return { icon: '🏠', badge: 'DROPPED OFF', status: 'Dropped Off', shortStatus: 'Dropped Off' };
    }
    return { icon: '🧒', badge: 'WAITING', status: 'Waiting Pickup', shortStatus: 'Waiting Pickup' };
  }

  static formatDateTime(isoString) {
    if (!isoString) return { date: '--', time: '--', full: '--' };
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return { date: isoString, time: '--', full: isoString };
    const datePart = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    const timePart = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return { date: datePart, time: timePart, full: `${datePart} at ${timePart}` };
  }

  static escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- DEVICE-FIRST STORAGE & SYNC ---
  static getDeviceParentData(userId) {
    if (!userId) return null;
    try {
      const d = localStorage.getItem(`campusride_device_parent_data_${userId}`);
      return d ? JSON.parse(d) : null;
    } catch {
      return null;
    }
  }

  static saveDeviceParentData(userId, data) {
    if (!userId || !data) return;
    try {
      localStorage.setItem(`campusride_device_parent_data_${userId}`, JSON.stringify(data));
    } catch {}
  }

  static async render(user) {
    let children = [];
    let vans = [];
    let boards = {
      van: null,
      children: [],
      isCampusPresent: false,
      pickupDropLogs: [],
      gateLogs: []
    };

    // 1. Device-first load
    const cached = ParentHomePage.getDeviceParentData(user.id);
    if (cached) {
      children = cached.children || [];
      vans = cached.vans || [];
      boards = cached.boards || boards;
    }

    // 2. Fetch authoritative data from server
    let vanRequests = [];
    try {
      const [cRes, vRes, bRes, reqRes] = await Promise.all([
        window.api.request('/api/children'),
        window.api.request('/api/drivers?type=van'),
        window.api.request('/api/parent/boards'),
        window.api.request('/api/van-requests').catch(() => ({ requests: [] }))
      ]);
      children = cRes.children || [];
      vans = vRes.drivers || [];
      boards = bRes || boards;
      vanRequests = Array.isArray(reqRes && reqRes.requests) ? reqRes.requests : [];

      // Enrich children with last_event from boards if present
      if (Array.isArray(boards.children) && boards.children.length > 0) {
        const statusById = new Map(boards.children.map(ch => [ch.id, ch]));
        children = children.map(c => {
          const match = statusById.get(c.id);
          return match ? {
            ...c,
            last_event: match.last_event,
            last_location_type: match.last_location_type || c.last_location_type || '',
            last_event_time: match.last_event_time
          } : c;
        });
      }

      ParentHomePage.saveDeviceParentData(user.id, { children, vans, boards });
    } catch (e) {
      console.warn('Network sync notice:', e.message);
    }

    const assignedVans = (children.length > 0 && Array.isArray(boards.vans) && boards.vans.length > 0)
      ? boards.vans
      : ((children.length > 0 && boards.van) ? [boards.van] : []);
    const van = assignedVans[0] || null;
    ParentHomePage.currentVanId = van ? van.id : null;
    ParentHomePage.currentUserId = user.id;
    window.__crParentChildren = children;
    if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge(children);
    ParentHomePage.myChildIds = new Set(children.map(c => c.id));
    ParentHomePage.myVanIds = new Set(
      (Array.isArray(boards.myVanIds) && boards.myVanIds.length > 0)
        ? boards.myVanIds
        : children.map(c => c.van_id).filter(Boolean)
    );
    const isInside = Boolean(van && boards.isCampusPresent);

    const pickupDropLogs = boards.pickupDropLogs || [];
    const gateLogs = boards.gateLogs || [];
    ParentHomePage.tripStates = Array.isArray(boards.tripStates) ? boards.tripStates : [];
    ParentHomePage.vanRequests = vanRequests;
    const boardAddr = boards.parentAddress;
    const profileAddr = user && user.parentProfile;
    const hasBoardPin = Boolean(boardAddr && Number(boardAddr.address_lat) && Number(boardAddr.address_lng));
    ParentHomePage.parentAddress = hasBoardPin ? boardAddr : (profileAddr || boardAddr || null);
    const pLat = Number(ParentHomePage.parentAddress && ParentHomePage.parentAddress.address_lat);
    const pLng = Number(ParentHomePage.parentAddress && ParentHomePage.parentAddress.address_lng);
    const hasHomePin = Boolean(
      ParentHomePage.parentAddress &&
      ParentHomePage.parentAddress.address_lat != null &&
      ParentHomePage.parentAddress.address_lng != null &&
      Number.isFinite(pLat) && Number.isFinite(pLng) && !(pLat === 0 && pLng === 0)
    );
    const homePinReminderHtml = !hasHomePin ? `
      <a href="#/settings" id="parent-set-pin-card" class="block no-underline rounded-2xl p-3.5 sm:p-4 bg-amber-50 dark:bg-amber-950/35 border-2 border-amber-300 dark:border-amber-700 shadow-sm hover:shadow-md transition">
        <div class="flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5 min-w-0">
            <span class="text-xl shrink-0">📍</span>
            <div class="min-w-0">
              <div class="font-black text-xs sm:text-sm text-amber-900 dark:text-amber-200">Confirm Your Exact Home Location on Map</div>
              <div class="text-[11px] text-amber-800/90 dark:text-amber-300/90 mt-0.5">Pin your house on the Satellite map in Settings so your driver gets exact Google Maps directions.</div>
            </div>
          </div>
          <span class="px-2.5 py-1 rounded-xl bg-amber-600 text-white text-[11px] font-black shrink-0">Set Pin →</span>
        </div>
      </a>
    ` : '';
    const pickedUpChildren = children.filter(c => c.last_event === 'picked_up');
    const anyPickedUp = pickedUpChildren.length > 0;

    const vanName = assignedVans.length > 1
      ? assignedVans.map(v => v.label).join(' • ')
      : (van ? `${van.label} (${van.van_no || 'Campus Transit'})` : 'No Van Selected');
    const driverName = assignedVans.length > 1
      ? assignedVans.map(v => `${v.label}: ${v.driver_name || 'Driver'}`).join(', ')
      : (van ? (van.driver_name || 'Assigned Driver') : '');

    if (window.CAMPUSRIDE_MOBILE_MODE) {
      return `
        <div class="space-y-2.5 animate-fade-in-up">
          <!-- 1. Compact Mobile Transit Hero Card -->
          <div class="bg-gradient-to-r from-blue-700 via-blue-600 to-blue-800 text-white p-3.5 rounded-2xl shadow-md space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black uppercase tracking-wider">
                <span class="w-2 h-2 rounded-full ${!van ? 'bg-amber-300' : anyPickedUp ? 'bg-emerald-400 animate-ping' : isInside ? 'bg-blue-400' : 'bg-slate-300'}"></span>
                <span id="parent-hero-badge">${!van ? 'No Van Assigned' : anyPickedUp ? 'Child Picked Up' : isInside ? 'Van Inside Campus' : 'Waiting / Safe'}</span>
              </span>
              <div class="flex items-center gap-1.5 shrink-0">
                ${assignedVans.length > 0 ? `
                  <a href="#/live-map" id="parent-jump-map-btn" class="px-2.5 py-1 rounded-full bg-emerald-400 text-slate-950 hover:bg-emerald-300 active:scale-95 text-[10px] font-black flex items-center gap-1 no-underline shadow-sm">
                    <span>🗺️</span><span>Live Map</span>
                  </a>
                ` : ''}
                <button type="button" id="parent-manual-refresh-btn" class="px-2.5 py-1 rounded-full bg-white/20 hover:bg-white/30 active:scale-95 text-[10px] font-bold text-white flex items-center gap-1 cursor-pointer shrink-0">
                  <span>🔄</span><span>Refresh</span>
                </button>
              </div>
            </div>
            <div>
              <h1 class="text-lg font-black leading-tight">${ParentHomePage.escapeHtml(vanName)}</h1>
              <p class="text-[11px] text-blue-100 mt-0.5 truncate">
                ${van ? `Driver: <b>${ParentHomePage.escapeHtml(driverName)}</b> • ${children.map(c => ParentHomePage.escapeHtml(c.name)).join(', ')}` : 'Tap + Add Student below to search and select your campus van.'}
              </p>
            </div>
          </div>

          <!-- Background Phone Push Notifications Banner -->
          <div id="parent-push-banner"></div>

          ${homePinReminderHtml}

          <!-- Embedded Live Van Location Map -->
          ${ParentHomePage.renderLiveMapCardHtml(true, assignedVans, ParentHomePage.tripStates)}

          <!-- Board Organizer Tabs -->
          ${ParentHomePage.renderBoardSwitcherHtml(true)}

          <div id="parent-board-panel-alerts" class="${ParentHomePage.activeBoardTab === 'requests' ? 'hidden ' : ''}space-y-3">
          <!-- 2. Student Picked Up & Dropped Notification Board -->
          <div class="cr-card p-3.5 bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-900/60 space-y-2.5">
            <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2">
                <span class="w-8 h-8 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center text-base">🎒</span>
                <div>
                  <h2 class="font-bold text-xs text-slate-900 dark:text-white leading-tight">Journey & Transit Alerts</h2>
                  <p class="text-[10px] text-slate-500">Trip start, campus arrival & departure updates</p>
                </div>
              </div>
              <span class="text-[10px] font-mono font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded-lg">${pickupDropLogs.length} events</span>
            </div>

            ${anyPickedUp ? `
              <div class="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <span class="text-lg">🎒</span>
                <div class="text-[11px]">
                  <div class="font-bold">Currently Picked Up (${pickedUpChildren.map(c => ParentHomePage.escapeHtml(c.name)).join(', ')})</div>
                  <div class="opacity-80">Driver has marked pickup; drop-off confirmation will appear next.</div>
                </div>
              </div>
            ` : ''}

            <div id="pickup-drop-logs-list" class="space-y-2 max-h-52 overflow-y-auto pr-0.5">
              ${pickupDropLogs.length === 0 ? `
                <div class="text-center py-4 text-slate-400 text-xs">
                  <span>⏳ No journey or transit alerts yet.</span>
                </div>
              ` : pickupDropLogs.map(log => {
                const isPickup = log.event_type === 'picked_up';
                const meta = ParentHomePage.formatTransitMeta(log.event_type, log.location_type);
                const formatted = ParentHomePage.formatDateTime(log.timestamp);
                return `
                  <div class="p-2.5 rounded-xl border ${isPickup ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-blue-200 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20'} space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${isPickup ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300' : 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300'}">
                        <span>${meta.icon}</span>
                        <span>${meta.badge}</span>
                      </span>
                      <span class="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">${formatted.time}</span>
                    </div>
                    <div class="text-xs font-bold text-slate-900 dark:text-white truncate">${ParentHomePage.escapeHtml(log.child_name || 'Student')}</div>
                    <div class="text-[10px] text-slate-500 flex items-center justify-between">
                      <span>${formatted.date}</span>
                      <span>${ParentHomePage.escapeHtml(log.van_label || 'Van')} • ${ParentHomePage.escapeHtml(log.driver_name || driverName)}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- 3. Campus Gate Activity Notification Board -->
          <div class="cr-card p-3.5 bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/60 space-y-2.5">
            <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2">
                <span class="w-8 h-8 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center text-base">🏫</span>
                <div>
                  <h2 class="font-bold text-xs text-slate-900 dark:text-white leading-tight">Campus Gate Activity Board</h2>
                  <p class="text-[10px] text-slate-500">Security gate entry & exit records</p>
                </div>
              </div>
              <span class="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-lg">${gateLogs.length} events</span>
            </div>

            <div class="p-2.5 rounded-xl ${isInside ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'} flex items-center gap-2">
              <span class="text-lg">${isInside ? '🏫' : '🚪'}</span>
              <div class="text-[11px]">
                <div class="font-bold">${isInside ? 'Van Inside Campus Grounds' : 'Van Outside Campus'}</div>
                <div class="opacity-80">${isInside ? 'Verified gate entry scan.' : 'Waiting for next campus gate scan.'}</div>
              </div>
            </div>

            <div id="gate-logs-list" class="space-y-2 max-h-52 overflow-y-auto pr-0.5">
              ${gateLogs.length === 0 ? `
                <div class="text-center py-4 text-slate-400 text-xs">
                  <span>🛂 No security gate events logged yet.</span>
                </div>
              ` : gateLogs.map(log => {
                const isEntry = log.event_type === 'entry';
                const formatted = ParentHomePage.formatDateTime(log.timestamp);
                return `
                  <div class="p-2.5 rounded-xl border ${isEntry ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20'} space-y-1">
                    <div class="flex items-center justify-between gap-2">
                      <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${isEntry ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">
                        <span>${isEntry ? '🟢' : '🟡'}</span>
                        <span>${isEntry ? 'ENTERED CAMPUS' : 'EXITED CAMPUS'}</span>
                      </span>
                      <span class="text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200">${formatted.time}</span>
                    </div>
                    <div class="text-[10px] text-slate-500 flex items-center justify-between">
                      <span>${formatted.date}</span>
                      <span>By: ${ParentHomePage.escapeHtml(log.scanned_by || 'Gate Staff')}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
          </div>

          <div id="parent-board-panel-requests" class="${ParentHomePage.activeBoardTab === 'requests' ? '' : 'hidden '}">
            ${ParentHomePage.renderVanRequestsBoardHtml(true)}
          </div>

          <!-- 4. Assigned Students Section (Always Visible Right Below Boards) -->
          <div class="cr-card p-3.5 bg-white dark:bg-slate-900 space-y-2.5">
            <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-lg">🧒</span>
                <div class="min-w-0">
                  <h2 class="font-bold text-xs text-slate-900 dark:text-white leading-tight">Assigned Students (${children.length}/5)</h2>
                  <p class="text-[10px] text-slate-500 truncate">Assign your child to their campus van</p>
                </div>
              </div>
              ${children.length < 5 ? `
                <button id="add-child-modal-btn" class="cr-btn cr-btn-primary text-xs px-3 py-1.5 shadow-sm shrink-0">
                  + Add Student
                </button>
              ` : `<span class="text-[10px] text-slate-400 font-bold">Max 5 Reached</span>`}
            </div>

            <div class="space-y-2">
              ${children.length === 0 ? `
                <div class="text-center py-4 text-slate-400 text-xs">
                  No children added yet. Tap <b>+ Add Student</b> above to link your child with a van.
                </div>
              ` : children.map(c => {
                const isPicked = c.last_event === 'picked_up';
                const isDropped = c.last_event === 'dropped';
                const meta = ParentHomePage.formatTransitMeta(c.last_event, c.last_location_type);
                const tState = (ParentHomePage.tripStates || []).find(ts => ts.van_id === c.van_id);
                const absArr = tState && Array.isArray(tState.absentChildIds) ? tState.absentChildIds : [];
                const isAbsent = absArr.includes(c.id);
                return `
                  <div class="p-3 rounded-xl border ${isAbsent ? 'border-amber-300 bg-amber-50/50 dark:border-amber-800 dark:bg-amber-950/25' : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'} flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <div class="w-9 h-9 rounded-xl ${isAbsent ? 'bg-amber-100 text-amber-700' : isPicked ? 'bg-emerald-100 text-emerald-700' : isDropped ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-700'} font-bold flex items-center justify-center shrink-0">
                        ${isAbsent ? '🏖️' : meta.icon}
                      </div>
                      <div class="min-w-0">
                        <div class="font-bold text-xs text-slate-900 dark:text-white truncate">${ParentHomePage.escapeHtml(c.name)}</div>
                        <div class="text-[11px] ${isAbsent ? 'text-amber-700 dark:text-amber-300' : 'text-blue-600 dark:text-blue-400'} font-semibold truncate">
                          ${ParentHomePage.escapeHtml(c.van_label || 'Van')} • ${isAbsent ? 'Absent Today' : meta.shortStatus}
                        </div>
                      </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                      <button type="button" data-toggle-absent="${ParentHomePage.escapeHtml(c.id)}" data-van-id="${ParentHomePage.escapeHtml(c.van_id || '')}" data-absent="${isAbsent ? '1' : '0'}" class="px-2.5 py-1.5 rounded-xl text-[10px] font-black cursor-pointer transition ${isAbsent ? 'bg-amber-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-amber-100'}">
                        ${isAbsent ? '✓ Absent (Undo)' : '🏖️ Absent Today'}
                      </button>
                      <button class="delete-child-btn w-8 h-8 rounded-xl text-slate-400 hover:text-rose-600 flex items-center justify-center shrink-0" data-id="${ParentHomePage.escapeHtml(c.id)}" title="Remove Student">
                        🗑️
                      </button>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="max-w-4xl mx-auto px-4 py-6 space-y-6">
        
        <!-- Live Status Hero Card -->
        <div class="bg-gradient-to-r from-blue-700 via-blue-600 to-blue-800 text-white p-6 sm:p-8 rounded-3xl shadow-xl space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-semibold mb-2">
                <span class="w-2.5 h-2.5 rounded-full ${!van ? 'bg-amber-300' : anyPickedUp ? 'bg-emerald-400 animate-ping' : isInside ? 'bg-blue-400' : 'bg-slate-300'}"></span>
                <span id="parent-hero-badge">${!van ? 'NO VAN ASSIGNED YET' : anyPickedUp ? 'CHILD PICKED UP • IN TRANSIT' : isInside ? 'VAN INSIDE CAMPUS' : 'SAFE & WAITING'}</span>
              </div>
              <h1 class="text-2xl sm:text-3xl font-black">${ParentHomePage.escapeHtml(vanName)}</h1>
              <p class="text-xs sm:text-sm text-blue-100 mt-1">
                ${van ? `Driver: <b>${ParentHomePage.escapeHtml(driverName)}</b> • Student: <b>${children.map(c => ParentHomePage.escapeHtml(c.name)).join(', ')}</b>` : 'Tap <b>+ Add Student</b> below to search and select your campus van.'}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              ${assignedVans.length > 0 ? `
                <a href="#/live-map" id="parent-jump-map-btn" class="px-3.5 py-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 active:scale-95 text-slate-950 text-xs font-black no-underline flex items-center gap-1.5 shadow-md">
                  <span>🗺️</span><span>Open Live Bus Map</span>
                </a>
              ` : ''}
              <button type="button" id="parent-manual-refresh-btn" class="px-3 py-1.5 rounded-xl bg-white/20 hover:bg-white/30 active:scale-95 text-white text-xs font-bold border border-white/25 cursor-pointer flex items-center gap-1.5">
                <span>🔄</span><span>Refresh</span>
              </button>
              <span class="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-semibold border border-white/20">
                🔒 Student Transit Monitor
              </span>
            </div>
          </div>
        </div>

        <!-- Background Phone Push Notifications Banner -->
        <div id="parent-push-banner"></div>

        ${homePinReminderHtml}

        <!-- Embedded Live Van Location Map -->
        ${ParentHomePage.renderLiveMapCardHtml(false, assignedVans, ParentHomePage.tripStates)}

        <!-- Board Organizer Tabs -->
        ${ParentHomePage.renderBoardSwitcherHtml(false)}

        <!-- TWO DEDICATED NOTIFICATION BOARDS -->
        <div id="parent-board-panel-alerts" class="${ParentHomePage.activeBoardTab === 'requests' ? 'hidden ' : ''}grid grid-cols-1 md:grid-cols-2 gap-6">

          <!-- BOARD 1: Student Picked Up & Dropped Notifications -->
          <div class="cr-card p-5 sm:p-6 space-y-4 border-2 border-blue-200 dark:border-blue-900/60 bg-white dark:bg-slate-900">
            <div class="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2.5">
                <div class="w-10 h-10 rounded-2xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center text-xl shadow-sm">
                  🎒
                </div>
                <div>
                  <h2 class="font-bold text-base text-slate-900 dark:text-white leading-tight">Journey & Transit Alerts</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">Trip start, campus arrival & departure updates</p>
                </div>
              </div>
              <span class="text-xs font-mono font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 px-2 py-0.5 rounded-lg border border-blue-200 dark:border-blue-800">
                ${pickupDropLogs.length} events
              </span>
            </div>

            ${anyPickedUp ? `
              <div class="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-3">
                <span class="text-2xl">🎒</span>
                <div class="text-xs">
                  <div class="font-bold">Picked Up: ${pickedUpChildren.map(c => ParentHomePage.escapeHtml(c.name)).join(', ')}</div>
                  <div class="text-[11px] opacity-80">Driver marked pickup. Drop-off notification will appear once dropped off.</div>
                </div>
              </div>
            ` : `
              <div class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center gap-3">
                <span class="text-2xl">🏠</span>
                <div class="text-xs">
                  <div class="font-bold">Waiting for Next Pickup / Drop</div>
                  <div class="text-[11px] opacity-80">You will see instant updates here when the driver marks your child Picked Up or Dropped.</div>
                </div>
              </div>
            `}

            <!-- Pickup & Drop Log Entries -->
            <div id="pickup-drop-logs-list" class="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              ${pickupDropLogs.length === 0 ? `
                <div class="text-center py-10 text-slate-400 text-xs space-y-1">
                  <div class="text-2xl">⏳</div>
                  <div>No journey or transit alerts yet.</div>
                  <div class="text-[10px] text-slate-500">Updates appear here as soon as your van starts a trip or enters/exits campus.</div>
                </div>
              ` : pickupDropLogs.map(log => {
                const isPickup = log.event_type === 'picked_up';
                const meta = ParentHomePage.formatTransitMeta(log.event_type, log.location_type);
                const formatted = ParentHomePage.formatDateTime(log.timestamp);
                return `
                  <div class="p-3.5 rounded-2xl border ${isPickup ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-blue-200 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20'} board-item-enter space-y-1.5">
                    <div class="flex items-center justify-between">
                      <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isPickup ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800' : 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800'}">
                        <span>${meta.icon}</span>
                        <span>${meta.badge}</span>
                      </span>
                      <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">${formatted.time}</span>
                    </div>
                    <div class="text-xs font-extrabold text-slate-900 dark:text-white">${ParentHomePage.escapeHtml(log.child_name || 'Student')}</div>
                    <div class="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between pt-0.5">
                      <span>${formatted.date}</span>
                      <span class="text-[11px] text-slate-500 font-medium">${ParentHomePage.escapeHtml(log.van_label || 'Van')} • ${ParentHomePage.escapeHtml(log.driver_name || driverName)}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- BOARD 2: Campus Security Gate Activity (Entered & Exited) -->
          <div class="cr-card p-5 sm:p-6 space-y-4 border-2 border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900">
            <div class="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2.5">
                <div class="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center text-xl shadow-sm">
                  🏫
                </div>
                <div>
                  <h2 class="font-bold text-base text-slate-900 dark:text-white leading-tight">Campus Gate Activity Board</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">Security gate entrance & exit records</p>
                </div>
              </div>
              <span class="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-lg border border-emerald-200 dark:border-emerald-800">
                ${gateLogs.length} events
              </span>
            </div>

            <!-- Current Gate Status Banner -->
            <div class="p-3.5 rounded-2xl ${isInside ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'} flex items-center gap-3">
              <span class="text-2xl">${isInside ? '🏫' : '🚪'}</span>
              <div class="text-xs">
                <div class="font-bold">${isInside ? 'Van Is Currently Inside Campus Grounds' : 'Van Is Outside Campus'}</div>
                <div class="text-[11px] opacity-80">${isInside ? 'Verified entry scan by security guard at school entrance.' : 'Waiting for next campus gate pass check-in.'}</div>
              </div>
            </div>

            <!-- Gate Log Entries -->
            <div id="gate-logs-list" class="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              ${gateLogs.length === 0 ? `
                <div class="text-center py-10 text-slate-400 text-xs space-y-1">
                  <div class="text-2xl">🛂</div>
                  <div>No security gate events logged yet.</div>
                  <div class="text-[10px] text-slate-500">Security scans QR pass at campus gate upon entry & exit.</div>
                </div>
              ` : gateLogs.map(log => {
                const isEntry = log.event_type === 'entry';
                const formatted = ParentHomePage.formatDateTime(log.timestamp);
                return `
                  <div class="p-3.5 rounded-2xl border ${isEntry ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20'} board-item-enter space-y-1.5">
                    <div class="flex items-center justify-between">
                      <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isEntry ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800' : 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800'}">
                        <span>${isEntry ? '🟢' : '🟡'}</span>
                        <span>${isEntry ? 'ENTERED CAMPUS' : 'EXITED CAMPUS'}</span>
                      </span>
                      <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">${formatted.time}</span>
                    </div>
                    <div class="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between pt-0.5">
                      <span>${formatted.date}</span>
                      <span class="text-[11px] text-slate-500 font-medium">Checked by: ${ParentHomePage.escapeHtml(log.scanned_by || 'Gate Staff')}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

        </div>

        <div id="parent-board-panel-requests" class="${ParentHomePage.activeBoardTab === 'requests' ? '' : 'hidden '}">
          ${ParentHomePage.renderVanRequestsBoardHtml(false)}
        </div>

        <!-- Children Management Section -->
        <div class="cr-card p-6 space-y-4">
          <div class="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div class="flex items-center gap-2">
              <span class="text-2xl">🧒</span>
              <div>
                <h2 class="font-bold text-base text-slate-900 dark:text-white">Assigned Students (${children.length}/5)</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">Assign your child to their campus transit van</p>
              </div>
            </div>
            ${children.length < 5 ? `
              <button id="add-child-modal-btn" class="cr-btn cr-btn-primary text-xs py-2 px-3.5 shadow-md">
                + Add Student
              </button>
            ` : `
              <span class="text-[10px] text-slate-400 font-semibold">Max 5 Reached</span>
            `}
          </div>

          <div class="space-y-3">
            ${children.length === 0 ? `
              <div class="text-center py-8 text-slate-400 text-xs">
                No children added yet. Tap "+ Add Student" to link your child with their campus van.
              </div>
            ` : children.map(c => {
              const isPicked = c.last_event === 'picked_up';
              const isDropped = c.last_event === 'dropped';
              const meta = ParentHomePage.formatTransitMeta(c.last_event, c.last_location_type);
              const tState = (ParentHomePage.tripStates || []).find(ts => ts.van_id === c.van_id);
              const absArr = tState && Array.isArray(tState.absentChildIds) ? tState.absentChildIds : [];
              const isAbsent = absArr.includes(c.id);
              return `
                <div class="p-3.5 rounded-2xl border ${isAbsent ? 'border-amber-300 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/25' : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'} flex items-center justify-between gap-2">
                  <div class="flex items-center gap-3 min-w-0">
                    <div class="w-9 h-9 rounded-xl ${isAbsent ? 'bg-amber-100 text-amber-700' : isPicked ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300' : isDropped ? 'bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-600'} font-bold flex items-center justify-center shrink-0">
                      ${isAbsent ? '🏖️' : meta.icon}
                    </div>
                    <div class="min-w-0">
                      <div class="font-bold text-sm text-slate-900 dark:text-white truncate">${ParentHomePage.escapeHtml(c.name)}</div>
                      <div class="text-xs ${isAbsent ? 'text-amber-700 dark:text-amber-300' : 'text-blue-600 dark:text-blue-400'} font-semibold mt-0.5">
                        Assigned Van: ${ParentHomePage.escapeHtml(c.van_label)} • ${isAbsent ? '🏖️ Absent Today' : (isPicked ? `🟢 ${meta.status}` : isDropped ? `${meta.icon} ${meta.status}` : '⏳ Waiting')}
                      </div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <button type="button" data-toggle-absent="${ParentHomePage.escapeHtml(c.id)}" data-van-id="${ParentHomePage.escapeHtml(c.van_id || '')}" data-absent="${isAbsent ? '1' : '0'}" class="px-3 py-1.5 rounded-xl text-xs font-black cursor-pointer transition ${isAbsent ? 'bg-amber-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-amber-100'}">
                      ${isAbsent ? '✓ Absent Today (Undo)' : '🏖️ Absent Today'}
                    </button>
                    <button class="delete-child-btn p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer" data-id="${ParentHomePage.escapeHtml(c.id)}" title="Remove Child">
                      🗑️
                    </button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

      </div>
    `;
  }

  static urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  static async subscribeDevicePush(sendTest = false) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      throw new Error('Background push notifications are not supported in this browser.');
    }

    let reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) {
      reg = await navigator.serviceWorker.register('/sw.js');
    }
    await navigator.serviceWorker.ready;

    const keyRes = await window.api.request('/api/push/vapid-public-key');
    const publicKey = keyRes && keyRes.publicKey;
    if (!publicKey) throw new Error('Missing VAPID public key from server');

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: ParentHomePage.urlBase64ToUint8Array(publicKey)
      });
    }

    await window.api.request('/api/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription: sub.toJSON ? sub.toJSON() : sub })
    });

    if (sendTest) {
      await window.api.request('/api/push/test', { method: 'POST', body: '{}' });
    }
    return sub;
  }

  static showPushPromptModal(onAllow) {
    if (document.getElementById('parent-push-prompt-modal')) return;
    const modal = document.createElement('div');
    modal.id = 'parent-push-prompt-modal';
    modal.className = 'cr-dialog-backdrop';
    modal.innerHTML = `
      <div class="cr-dialog-card cr-dialog-tone-parent">
        <div class="cr-dialog-bar"></div>
        <div class="cr-dialog-body">
          <div class="cr-dialog-icon">🔔</div>
          <span class="cr-dialog-badge">Live Phone Alerts</span>
          <h3 class="cr-dialog-title">Enable Live Notifications?</h3>
          <p class="cr-dialog-msg">
            Get instant lock-screen alerts even when the app is closed whenever your child is <b>Picked Up</b>, <b>Dropped Off</b>, or the van <b>Enters / Leaves Campus</b>.
          </p>
          <div class="cr-dialog-actions stack">
            <button type="button" id="push-modal-allow-btn" class="cr-dialog-btn-ok" style="width:100%;">
              🔔 Allow Notifications Now
            </button>
            <button type="button" id="push-modal-later-btn" class="cr-dialog-btn-cancel" style="width:100%;">
              Maybe Later
            </button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelector('#push-modal-allow-btn').onclick = async () => {
      const btn = modal.querySelector('#push-modal-allow-btn');
      btn.disabled = true;
      btn.textContent = 'Allowing...';
      try {
        await onAllow();
        modal.remove();
      } catch (err) {
        btn.disabled = false;
        btn.textContent = '🔔 Allow Notifications Now';
      }
    };
    modal.querySelector('#push-modal-later-btn').onclick = () => {
      try { sessionStorage.setItem('campusride_push_prompt_dismissed', '1'); } catch {}
      modal.remove();
    };
  }

  static showNativeAndroidNotification(title, body, tag = 'campusride') {
    if (window.CampusRideNotif && !window.CampusRideNotif.isEnabled()) return;
    const N = window.CampusRideAndroid;
    const t = String(title || 'CampusRide Update');
    const b = String(body || '');
    const tg = String(tag || 'campusride');
    if (N) {
      try {
        if (typeof N.showNotification === 'function') {
          N.showNotification(t, b, tg);
          return;
        }
      } catch {}
    }
    const W = window.WebToApk;
    if (W) {
      try {
        if (typeof W.showNotification === 'function') {
          W.showNotification(t, b, '', tg, '');
          return;
        }
      } catch {}
      try {
        if (typeof W.notify === 'function') {
          W.notify(JSON.stringify({ title: t, body: b, tag: tg }));
          return;
        }
      } catch {}
    }
    if (!N && !W && typeof window.showDesktopToastNotification === 'function') {
      window.showDesktopToastNotification(t, b, tg);
    }
  }

  static ensurePushBootstrapped(user) {
    try {
      const uid = (user && user.id) || (window.currentUser && window.currentUser.id) || '';
      if (!uid) return;
      if (window.__crPushBootUid === uid && window.__crPushBootStartedAt && (Date.now() - window.__crPushBootStartedAt < 4000)) {
        return;
      }
      window.__crPushBootUid = uid;
      window.__crPushBootStartedAt = Date.now();
      ParentHomePage.initPushBanner(user);
    } catch {}
  }

  static async initNativeApkPush(container, user) {
    // Keep parent interface completely clean (no Test Alert, no Sync banner/button)
    if (container) container.innerHTML = '';
    const manualEnabled = !window.CampusRideNotif || window.CampusRideNotif.isManualEnabled();
    if (window.CampusRideNotif) window.CampusRideNotif.syncBellButtons();

    // If user manually turned notifications OFF, clear native session and stop background sync/FCM
    if (!manualEnabled) {
      if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
      if (window.CampusRideNotif) window.CampusRideNotif.unsubscribeAllDevicePush(false).catch(() => {});
      return;
    }

    // Native custom-coded CampusRide Android APK (direct Firebase + Render DB notification service)
    if (window.CampusRideAndroid) {
      if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
      try {
        const permState = String(window.CampusRideAndroid.getNotificationState() || '').toLowerCase();
        if (window.CampusRideNotif) window.CampusRideNotif.syncBellButtons();
        if (permState !== 'granted' && !sessionStorage.getItem('campusride_push_prompt_dismissed')) {
          ParentHomePage.showPushPromptModal(async () => {
            try {
              window.CampusRideAndroid.requestNotificationPermission();
              [600, 1500, 3000].forEach((ms) => setTimeout(() => {
                if (window.CampusRideNotif) window.CampusRideNotif.syncBellButtons();
                if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
              }, ms));
            } catch {}
          });
        }
      } catch {}
      return;
    }

    const getW = () => window.WebToApk;
    const getA = () => window.AppMint;
    const getCap = () => window.Capacitor;
    const isCapReady = (c) => Boolean(
      c &&
      typeof c.nativePromise === 'function' &&
      (typeof c.addListener === 'function' || (c.Plugins && c.Plugins.PushNotifications && typeof c.Plugins.PushNotifications.addListener === 'function'))
    );

    const uid = (user && user.id) || (window.currentUser && window.currentUser.id) || '';
    const bindPushUserIdentity = () => {
      const W = getW();
      const A = getA();
      if (!uid) return;
      try { if (A && typeof A.setPushUser === 'function') A.setPushUser(uid); } catch {}
      try { if (W && typeof W.setPushUser === 'function') W.setPushUser(uid); } catch {}
      try { if (W && typeof W.setPushTag === 'function') W.setPushTag('parent_id', uid); } catch {}
    };
    bindPushUserIdentity();

    let inflightSyncPromise = null;
    let lastRegError = '';
    let lastSyncError = '';
    let lastSyncOk = false;
    let channelReady = false;

    const ensureHighPriorityChannel = async (Cap) => {
      if (channelReady || !Cap) return channelReady;
      try {
        const chOpts = {
          id: 'campusride_alerts',
          name: 'CampusRide Alerts',
          description: 'Student pickup, drop-off & campus gate notifications',
          importance: 5,
          visibility: 1,
          vibration: true,
          lights: true
        };
        if (typeof Cap.nativePromise === 'function') {
          await Cap.nativePromise('PushNotifications', 'createChannel', chOpts);
          channelReady = true;
        } else if (Cap.Plugins?.PushNotifications?.createChannel) {
          await Cap.Plugins.PushNotifications.createChannel(chOpts);
          channelReady = true;
        }
      } catch {}
      return channelReady;
    };

    const syncFcmToken = async (rawToken) => {
      const token = rawToken && (rawToken.value || rawToken.token || (typeof rawToken === 'string' ? rawToken : ''));
      if (!token || token.length < 16) return null;
      if (inflightSyncPromise) return inflightSyncPromise;

      inflightSyncPromise = (async () => {
        try {
          localStorage.setItem('campusride_native_fcm_token', token);
        } catch {}
        try {
          const Cap = getCap();
          await ensureHighPriorityChannel(Cap);
          const platformTag = channelReady ? 'android-fcm-ch2' : 'android-fcm';
          const res = await window.api.request('/api/push/fcm-subscribe', {
            method: 'POST',
            body: JSON.stringify({ token, platform: platformTag })
          });
          if (res && res.success) {
            try {
              if (uid) localStorage.setItem('campusride_native_fcm_synced_uid', uid);
              localStorage.setItem('campusride_native_fcm_ch', platformTag);
            } catch {}
            lastSyncOk = true;
            lastSyncError = '';
            lastRegError = '';
          }
          return res;
        } catch (err) {
          lastSyncOk = false;
          lastSyncError = (err && err.message) || 'sync_failed';
          return null;
        } finally {
          inflightSyncPromise = null;
        }
      })();
      return inflightSyncPromise;
    };

    const getDevicePermissionDetails = async () => {
      let permA = 'none';
      let permW = 'none';
      let permCap = 'none';
      let resolved = 'unknown';
      try {
        const A = getA();
        const W = getW();
        const Cap = getCap();
        if (A && typeof A.getNotificationState === 'function') {
          permA = String(await A.getNotificationState() || '').toLowerCase();
          if (permA && permA !== 'unavailable' && resolved === 'unknown') resolved = permA;
        }
        if (W && typeof W.getNotificationState === 'function') {
          permW = String(await W.getNotificationState() || '').toLowerCase();
          if (permW && permW !== 'unavailable' && resolved === 'unknown') resolved = permW;
        }
        if (Cap && typeof Cap.nativePromise === 'function') {
          const perm = await Cap.nativePromise('PushNotifications', 'checkPermissions').catch(() => null);
          if (perm && perm.receive) {
            permCap = String(perm.receive).toLowerCase();
            if (resolved === 'unknown') resolved = permCap;
          }
        }
      } catch {}
      return { state: resolved, permA, permW, permCap };
    };

    window.__crNativePushHandlers = {
      onToken: async (tok) => {
        try {
          const res = await syncFcmToken(tok);
          sendSilentDiag({ stage: 'token_received', synced: Boolean(res && res.success) });
        } catch {}
      },
      onErr: (err) => {
        lastRegError = (err && (err.error || err.message || JSON.stringify(err))) || 'FCM registration error';
        console.warn('[FCM Registration Error]', err);
        sendSilentDiag({ stage: 'reg_error' });
      },
      onNotif: (notif) => {
        try {
          const title = (notif && (notif.title || notif.data?.title)) || 'CampusRide Update';
          const body = (notif && (notif.body || notif.data?.body)) || 'New pickup, drop, or gate update.';
          window.showToast(`${title}: ${body}`, 'info');
          ParentHomePage.showNativeAndroidNotification(title, body, 'campusride-push');
        } catch {}
      }
    };

    const attachCapListeners = async (Cap) => {
      if (!Cap || Cap.__campusridePushListenersAttached) return;
      const fireToken = (tok) => window.__crNativePushHandlers && window.__crNativePushHandlers.onToken(tok);
      const fireErr = (err) => window.__crNativePushHandlers && window.__crNativePushHandlers.onErr(err);
      const fireNotif = (n) => window.__crNativePushHandlers && window.__crNativePushHandlers.onNotif(n);

      try {
        if (typeof Cap.addListener === 'function') {
          Cap.__campusridePushListenersAttached = true;
          await Promise.allSettled([
            Promise.resolve(Cap.addListener('PushNotifications', 'registration', fireToken)),
            Promise.resolve(Cap.addListener('PushNotifications', 'registrationError', fireErr)),
            Promise.resolve(Cap.addListener('PushNotifications', 'pushNotificationReceived', fireNotif))
          ]);
          await new Promise(r => setTimeout(r, 150));
        } else if (Cap.Plugins && Cap.Plugins.PushNotifications && typeof Cap.Plugins.PushNotifications.addListener === 'function') {
          Cap.__campusridePushListenersAttached = true;
          await Promise.allSettled([
            Promise.resolve(Cap.Plugins.PushNotifications.addListener('registration', fireToken)),
            Promise.resolve(Cap.Plugins.PushNotifications.addListener('registrationError', fireErr)),
            Promise.resolve(Cap.Plugins.PushNotifications.addListener('pushNotificationReceived', fireNotif))
          ]);
          await new Promise(r => setTimeout(r, 150));
        }
      } catch (e) {
        lastRegError = (e && e.message) || 'listener attach failed';
      }
    };

    const registerCapacitorPush = async (requestPerm = false) => {
      let Cap = getCap();
      if (!isCapReady(Cap)) {
        for (let i = 0; i < 24; i++) {
          await new Promise(r => setTimeout(r, 250));
          Cap = getCap();
          if (isCapReady(Cap)) break;
        }
      }
      if (!isCapReady(Cap)) {
        lastRegError = Cap ? 'capacitor_incomplete' : 'capacitor_missing';
        return { supported: false };
      }

      await attachCapListeners(Cap);
      await ensureHighPriorityChannel(Cap);

      try {
        if (requestPerm) {
          if (typeof Cap.nativePromise === 'function') {
            const chk = await Cap.nativePromise('PushNotifications', 'checkPermissions').catch(() => null);
            if (!chk || chk.receive !== 'granted') {
              await Cap.nativePromise('PushNotifications', 'requestPermissions').catch(() => null);
            }
          } else if (Cap.Plugins?.PushNotifications?.requestPermissions) {
            await Cap.Plugins.PushNotifications.requestPermissions().catch(() => null);
          }
        }
        let regRes = null;
        if (typeof Cap.nativePromise === 'function') {
          regRes = await Cap.nativePromise('PushNotifications', 'register').catch((e) => {
            lastRegError = (e && (e.message || e.code)) || 'register failed';
            return null;
          });
        } else if (Cap.Plugins?.PushNotifications?.register) {
          regRes = await Cap.Plugins.PushNotifications.register().catch((e) => {
            lastRegError = (e && (e.message || e.code)) || 'register failed';
            return null;
          });
        }
        if (regRes && (regRes.value || regRes.token)) {
          await syncFcmToken(regRes);
        }
      } catch (e) {
        lastRegError = (e && e.message) || 'register exception';
      }
      return { supported: true };
    };

    const checkAndSyncCachedToken = async () => {
      const cachedToken = (() => { try { return localStorage.getItem('campusride_native_fcm_token') || ''; } catch { return ''; } })();
      const syncedUid = (() => { try { return localStorage.getItem('campusride_native_fcm_synced_uid') || ''; } catch { return ''; } })();
      const syncedCh = (() => { try { return localStorage.getItem('campusride_native_fcm_ch') || ''; } catch { return ''; } })();
      if (cachedToken.length < 16) return false;

      let serverSubscribed = false;
      try {
        const qs = new URLSearchParams({ token: cachedToken, bgCheck: '1' });
        const st = await window.api.request(`/api/push/status?${qs.toString()}`);
        serverSubscribed = Boolean(st && st.thisDeviceSubscribed);
      } catch {}

      if (serverSubscribed && syncedUid === uid && syncedCh === 'android-fcm-ch2') {
        lastSyncOk = true;
        return true;
      }

      const res = await syncFcmToken(cachedToken);
      return Boolean(res && res.success);
    };

    const sendSilentDiag = async (extra = {}) => {
      try {
        const perm = await getDevicePermissionDetails();
        const Cap = getCap();
        const tok = (() => { try { return localStorage.getItem('campusride_native_fcm_token') || ''; } catch { return ''; } })();
        let isAvail = false;
        try { isAvail = Boolean(Cap && typeof Cap.isPluginAvailable === 'function' && Cap.isPluginAvailable('PushNotifications')); } catch {}
        await window.api.request('/api/push/diag', {
          method: 'POST',
          body: JSON.stringify({
            uid,
            isApk: true,
            hasW: Boolean(getW()),
            hasA: Boolean(getA()),
            hasCap: Boolean(Cap),
            hasNativePromise: Boolean(Cap && typeof Cap.nativePromise === 'function'),
            hasPluginsPush: Boolean(Cap && Cap.Plugins && Cap.Plugins.PushNotifications),
            pushAvail: isAvail,
            permA: perm.permA,
            permW: perm.permW,
            permCap: perm.permCap,
            hasToken: tok.length >= 16,
            tokenLen: tok.length,
            syncOk: lastSyncOk,
            syncErr: lastSyncError,
            regErr: lastRegError,
            ...extra
          })
        });
      } catch {}
    };

    const retryTokenRegistration = async (requestPerm = false) => {
      const delays = [0, 800, 1800, 3500, 6000];
      for (let idx = 0; idx < delays.length; idx++) {
        if (delays[idx] > 0) await new Promise(r => setTimeout(r, delays[idx]));
        if (ParentHomePage.currentUserId && uid && ParentHomePage.currentUserId !== uid) break;

        if (await checkAndSyncCachedToken()) {
          await sendSilentDiag({ stage: 'synced', attempt: idx + 1 });
          return true;
        }

        const perm = await getDevicePermissionDetails();
        const isPermGranted = perm.state === 'granted' || perm.state === 'allowed' || perm.permCap === 'granted';
        await registerCapacitorPush(idx === 0 ? requestPerm : (isPermGranted && perm.permCap !== 'granted'));
        if (idx === 0 || idx === 2) {
          setTimeout(() => {
            if (!lastSyncOk) sendSilentDiag({ stage: `after_attempt_${idx + 1}` });
          }, 900);
        }
      }

      if (await checkAndSyncCachedToken()) {
        await sendSilentDiag({ stage: 'synced_final' });
        return true;
      }

      let fallbackWebPush = false;
      try {
        if ('serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          await ParentHomePage.subscribeDevicePush(false);
          fallbackWebPush = true;
        }
      } catch {}

      await sendSilentDiag({ stage: 'finished_unsubscribed', fallbackWebPush });
      return fallbackWebPush;
    };

    const enableAllNativePush = async () => {
      const A = getA();
      const W = getW();
      bindPushUserIdentity();
      try {
        if (A && typeof A.enableNotifications === 'function') {
          await A.enableNotifications();
        } else if (W && typeof W.requestNotificationPermission === 'function') {
          W.requestNotificationPermission();
        }
      } catch {}
      await retryTokenRegistration(true);
    };

    if (!window.__campusridePermListenerAttached) {
      window.__campusridePermListenerAttached = true;
      window.addEventListener('appmint:permissions-changed', () => {
        retryTokenRegistration(false).catch(() => {});
      });
    }

    // Report boot state, and ONLY register/sync FCM token when notification permission is actually granted & enabled!
    sendSilentDiag({ stage: 'apk_boot' });

    const permInit = await getDevicePermissionDetails();
    const initialGranted = permInit.state === 'granted' || permInit.state === 'allowed' || permInit.permCap === 'granted';

    if (initialGranted && manualEnabled) {
      retryTokenRegistration(false).catch(() => {});
    } else {
      if (window.CampusRideNotif) window.CampusRideNotif.unsubscribeAllDevicePush(false).catch(() => {});
      try {
        if (!sessionStorage.getItem('campusride_push_prompt_dismissed')) {
          let waitTries = 0;
          const tryShowPrompt = () => {
            if (document.getElementById('language-gate-modal') || document.getElementById('cr-mobile-browser-download-modal')) {
              if (++waitTries < 25) setTimeout(tryShowPrompt, 900);
              return;
            }
            ParentHomePage.showPushPromptModal(enableAllNativePush);
          };
          setTimeout(tryShowPrompt, 600);
        }
      } catch {}
    }
  }

  static async initPushBanner(user) {
    const container = document.getElementById('parent-push-banner');
    if (container) container.innerHTML = '';

    // 1. Native Android APK mode (Custom CampusRideAndroid / legacy adapters)
    if (window.CampusRideAndroid || window.WebToApk || window.AppMint || window.Capacitor) {
      return ParentHomePage.initNativeApkPush(container, user);
    }

    if (window.CampusRideNotif) {
      window.CampusRideNotif.syncBellButtons();
      if (!window.CampusRideNotif.isManualEnabled()) {
        window.CampusRideNotif.unsubscribeAllDevicePush(false).catch(() => {});
        return;
      }
    }

    const ua = navigator.userAgent || '';
    const isAndroid = /Android/i.test(ua);
    const isMobileHost = Boolean(window.CAMPUSRIDE_MOBILE_MODE);
    if (isAndroid && (/\bwv\b/i.test(ua) || isMobileHost)) {
      for (let i = 0; i < 16; i++) {
        await new Promise(r => setTimeout(r, 350));
        if (window.CampusRideAndroid || window.WebToApk || window.AppMint || window.Capacitor) {
          return ParentHomePage.initNativeApkPush(container, user);
        }
      }
    }

    const supportsPush = 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
    try {
      window.api.request('/api/push/diag', {
        method: 'POST',
        body: JSON.stringify({
          uid: (user && user.id) || '',
          isApk: false,
          stage: 'browser_fallback',
          isAndroid,
          isMobileHost,
          supportsPush,
          notifPerm: typeof Notification !== 'undefined' ? Notification.permission : 'none',
          hasW: Boolean(window.WebToApk),
          hasA: Boolean(window.AppMint),
          hasCap: Boolean(window.Capacitor)
        })
      }).catch(() => {});
    } catch {}
    if (!supportsPush || !container) {
      return;
    }

    const requestAndSubscribe = async () => {
      const permResult = await Notification.requestPermission();
      if (window.CampusRideNotif) window.CampusRideNotif.syncBellButtons();
      if (permResult !== 'granted') {
        window.showToast('🔕 Notifications kept OFF. Click the bell icon later if you want to allow them.', 'info');
        return;
      }
      await ParentHomePage.subscribeDevicePush(false);
      if (window.CampusRideNotif) {
        try { localStorage.setItem('campusride_notif_enabled_' + window.CampusRideNotif.getRole(), 'true'); } catch {}
        window.CampusRideNotif.syncBellButtons();
        window.CampusRideNotif.syncSwNotifState(true);
      }
      window.showToast('🔔 Phone notifications enabled!', 'success');
    };

    if (Notification.permission === 'granted') {
      ParentHomePage.subscribeDevicePush(false).catch((err) => {
        console.warn('[Push Sync]', err && err.message);
      });
    } else if (Notification.permission === 'denied') {
      if (window.CampusRideNotif) window.CampusRideNotif.unsubscribeAllDevicePush(false).catch(() => {});
    } else if (Notification.permission === 'default') {
      try {
        if (!sessionStorage.getItem('campusride_push_prompt_dismissed')) {
          setTimeout(() => {
            if (Notification.permission === 'default' && !document.getElementById('language-gate-modal') && !document.getElementById('cr-mobile-browser-download-modal')) {
              ParentHomePage.showPushPromptModal(requestAndSubscribe);
            }
          }, 600);
        }
      } catch {}
    }
  }

  static destroyLiveMap() {
    if (ParentHomePage.locationPollTimer) {
      clearInterval(ParentHomePage.locationPollTimer);
      ParentHomePage.locationPollTimer = null;
    }
    if (ParentHomePage.ageTickTimer) {
      clearInterval(ParentHomePage.ageTickTimer);
      ParentHomePage.ageTickTimer = null;
    }
    if (ParentHomePage.liveMap) {
      ParentHomePage.liveMap.destroy();
      ParentHomePage.liveMap = null;
    }
  }

  static updateLiveMapTelemetryBar() {
    const metaEl = document.getElementById('parent-live-map-meta');
    if (!metaEl) return;
    const primaryVanId = ParentHomePage.currentVanId || [...ParentHomePage.myVanIds][0];
    const loc = primaryVanId ? ParentHomePage.latestLocations.get(primaryVanId) : null;
    if (!loc || loc.lat == null || loc.lng == null || !Number.isFinite(Number(loc.lat)) || !Number.isFinite(Number(loc.lng)) || (Number(loc.lat) === 0 && Number(loc.lng) === 0)) {
      metaEl.textContent = '📡 Map ready — waiting for driver to start journey & share GPS.';
      return;
    }
    const ago = window.CampusMapUtils ? window.CampusMapUtils.formatUpdatedAgo(loc.updated_at) : 'Recently';
    const isLive = Boolean(loc.live || loc.journey_active);
    const speedPart = (isLive && Number.isFinite(Number(loc.speed)) && Number(loc.speed) > 0.4)
      ? ` • ${Math.round(Number(loc.speed) * 3.6)} km/h`
      : '';
    let distPart = '';
    const pAddr = ParentHomePage.parentAddress;
    if (pAddr && Number.isFinite(Number(pAddr.address_lat)) && Number.isFinite(Number(pAddr.address_lng)) &&
        !(Number(pAddr.address_lat) === 0 && Number(pAddr.address_lng) === 0) && window.CampusMapUtils) {
      const km = window.CampusMapUtils.haversineKm(Number(loc.lat), Number(loc.lng), Number(pAddr.address_lat), Number(pAddr.address_lng));
      distPart = ` • ~${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} from home`;
    }
    metaEl.textContent = `${isLive ? '🟢' : '📍'} ${ago}${speedPart}${distPart}`;
  }

  static syncJourneyStatusBadge(isActive, phase) {
    const badgeEl = document.getElementById('parent-live-map-status');
    if (!badgeEl) return;
    if (isActive) {
      badgeEl.style.cssText = 'padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;background:#34d399;color:#052e16;';
      badgeEl.textContent = phase === 'afternoon' ? '🌇 Afternoon Journey Live' : '🌅 Morning Journey Live';
    } else {
      badgeEl.style.cssText = 'padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;background:rgba(255,255,255,0.2);color:#ffffff;';
      badgeEl.textContent = '🏁 Journey Completed';
    }
  }

  static maybeShowMissingAddressPopup(user) {
    const isValidAddr = (a) => {
      if (!a || a.address_lat == null || a.address_lng == null) return false;
      const lat = Number(a.address_lat);
      const lng = Number(a.address_lng);
      return Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
    };
    if (isValidAddr(ParentHomePage.parentAddress) || isValidAddr(user && user.parentProfile)) return;
    const pAddr = ParentHomePage.parentAddress || (user && user.parentProfile) || {};

    const tryOpen = () => {
      if (document.getElementById('parent-missing-address-modal')) return;
      if (document.getElementById('language-gate-modal') || document.getElementById('cr-intro-overlay') || (window.CampusTour && window.CampusTour.isActive)) {
        setTimeout(tryOpen, 650);
        return;
      }

      const modal = document.createElement('div');
      modal.id = 'parent-missing-address-modal';
      modal.className = 'fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md animate-fade-in';
      modal.innerHTML = `
        <div class="cr-card w-full max-w-md max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-3.5 animate-scale-up bg-white dark:bg-slate-900">
          <div class="flex items-start justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 class="font-black text-base text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>📍</span><span>Set Your Home Pickup Location</span>
              </h3>
              <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Save your house address and exact map pin once so your van driver gets Google Maps directions to your door.
              </p>
            </div>
            <button type="button" id="popup-addr-later-btn" class="text-slate-400 hover:text-slate-600 text-lg font-bold cursor-pointer shrink-0" title="Close">✕</button>
          </div>
          <form id="popup-missing-address-form" class="space-y-3">
            <div>
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Home Pickup Address</label>
              <input type="text" id="popup-address-input" required value="${ParentHomePage.escapeHtml(pAddr.address || '')}" class="cr-input text-xs" placeholder="e.g. Flat 84, Sai Residency, Civil Lines" />
            </div>
            <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-2">
              <div class="flex items-center justify-between gap-2 flex-wrap text-xs font-semibold text-slate-700 dark:text-slate-300">
                <span>Exact Home Pin:</span>
                <span id="popup-coords-display" class="font-mono text-[11px] font-bold text-amber-600 dark:text-amber-400">⚠️ Tap Detect GPS or tap your house</span>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <button type="button" id="popup-detect-gps-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5 cursor-pointer">
                  <span>📍</span> Detect My GPS
                </button>
                <div class="inline-flex gap-1 bg-slate-200 dark:bg-slate-900 p-0.5 rounded-lg">
                  <button type="button" id="popup-pin-sat-btn" class="px-2.5 py-1 rounded-md text-[11px] font-bold bg-blue-600 text-white cursor-pointer">🛰️ Satellite</button>
                  <button type="button" id="popup-pin-str-btn" class="px-2.5 py-1 rounded-md text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">🗺️ Streets</button>
                </div>
              </div>
              <div id="popup-home-pin-map" style="width:100%;height:220px;border-radius:14px;overflow:hidden;position:relative;" class="border border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-800"></div>
            </div>
            <div class="flex items-center gap-2 pt-1">
              <button type="submit" id="popup-save-address-btn" class="cr-btn cr-btn-primary flex-1 py-2.5 text-xs font-black cursor-pointer">
                ✓ Save Home Location
              </button>
            </div>
          </form>
        </div>
      `;
      document.body.appendChild(modal);

      let chosenLat = null;
      let chosenLng = null;
      let picker = null;
      if (window.CampusHomePinPicker) {
        picker = window.CampusHomePinPicker.mount({
          mapElId: 'popup-home-pin-map',
          coordsDisplayId: 'popup-coords-display',
          detectBtnId: 'popup-detect-gps-btn',
          satBtnId: 'popup-pin-sat-btn',
          strBtnId: 'popup-pin-str-btn',
          hasSaved: false,
          onChange: (la, ln) => { chosenLat = la; chosenLng = ln; }
        });
      }

      const closePopup = () => {
        if (picker) { try { picker.destroy(); } catch {} }
        try { modal.remove(); } catch {}
      };
      const laterBtn = document.getElementById('popup-addr-later-btn');
      if (laterBtn) laterBtn.onclick = closePopup;

      const form = document.getElementById('popup-missing-address-form');
      if (form) {
        form.onsubmit = async (e) => {
          e.preventDefault();
          const addr = (document.getElementById('popup-address-input')?.value || '').trim();
          if (!addr) return window.showToast('Please enter your home address.', 'warning');
          if (!chosenLat || !chosenLng) {
            return window.showToast('Please tap "Detect My GPS" or tap your house on the map first!', 'warning');
          }
          const btn = document.getElementById('popup-save-address-btn');
          if (btn) { btn.disabled = true; btn.textContent = 'Saving...'; }
          try {
            await window.api.request('/api/parents/address', {
              method: 'POST',
              body: JSON.stringify({ address: addr, lat: chosenLat, lng: chosenLng })
            });
            ParentHomePage.parentAddress = { address: addr, address_lat: chosenLat, address_lng: chosenLng };
            if (window.api && window.api.fetchMe) await window.api.fetchMe();
            const reminder = document.getElementById('parent-set-pin-card');
            if (reminder) reminder.remove();
            window.showToast('✓ Home address and exact pin saved!', 'success');
            closePopup();
          } catch (err) {
            window.showToast(err.message || 'Could not save address', 'error');
            if (btn) { btn.disabled = false; btn.textContent = '✓ Save Home Location'; }
          }
        };
      }
    };

    setTimeout(tryOpen, 650);
  }

  static attachEvents(user) {
    // Board Organizer Tabs (Journey & Gate Alerts vs Van Requests)
    const alertsTabBtn = document.getElementById('parent-board-tab-alerts');
    const reqTabBtn = document.getElementById('parent-board-tab-requests');
    const alertsPanel = document.getElementById('parent-board-panel-alerts');
    const reqPanel = document.getElementById('parent-board-panel-requests');
    const setBoardTab = (tab) => {
      ParentHomePage.activeBoardTab = tab === 'requests' ? 'requests' : 'alerts';
      const isReq = ParentHomePage.activeBoardTab === 'requests';
      if (alertsPanel) alertsPanel.classList.toggle('hidden', isReq);
      if (reqPanel) reqPanel.classList.toggle('hidden', !isReq);
      if (alertsTabBtn) {
        alertsTabBtn.className = `py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${!isReq ? 'bg-blue-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'}`;
      }
      if (reqTabBtn) {
        reqTabBtn.className = `py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${isReq ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'}`;
      }
    };
    if (alertsTabBtn) alertsTabBtn.onclick = () => setBoardTab('alerts');
    if (reqTabBtn) reqTabBtn.onclick = () => setBoardTab('requests');

    document.querySelectorAll('button[data-toggle-absent]').forEach(btn => {
      btn.onclick = async () => {
        const childId = btn.getAttribute('data-toggle-absent');
        const vanId = btn.getAttribute('data-van-id');
        const nextAbsent = btn.getAttribute('data-absent') !== '1';
        if (!childId || !vanId) return window.showToast('Assign a van first.', 'warning');
        btn.disabled = true;
        try {
          await window.api.request('/api/van-trip/absent', {
            method: 'POST',
            body: JSON.stringify({ childId, vanId, absent: nextAbsent })
          });
          window.showToast(nextAbsent ? '🏖️ Marked absent today — driver notified!' : '✓ Marked present again.', 'success');
          window.location.reload();
        } catch (err) {
          window.showToast(err.message || 'Could not update absent status', 'error');
          btn.disabled = false;
        }
      };
    });

    document.querySelectorAll('button[data-cancel-van-req]').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-cancel-van-req');
        if (!id) return;
        btn.disabled = true;
        try {
          await window.api.request(`/api/van-requests/${id}`, { method: 'DELETE' });
          window.showToast('Request removed.', 'info');
          window.location.reload();
        } catch (err) {
          window.showToast(err.message || 'Could not remove request', 'error');
          btn.disabled = false;
        }
      };
    });

    // Initialize Phone Push Notification Banner & Sync (Native APK FCM + Browser Web Push)
    ParentHomePage.initPushBanner(user);
    ParentHomePage.destroyLiveMap();
    ParentHomePage.maybeShowMissingAddressPopup(user);

    // 3s backup location poll on ParentHome so 600m near-home alert fires even if SSE missed a beat
    if (ParentHomePage._nearPollTimer) {
      clearInterval(ParentHomePage._nearPollTimer);
      ParentHomePage._nearPollTimer = null;
    }
    const pollNearHomeOnce = async () => {
      try {
        if (!document.getElementById('parent-manual-refresh-btn') || ParentHomePage.myVanIds.size === 0) return;
        const pAddr = ParentHomePage.parentAddress;
        if (!pAddr || !Number(pAddr.address_lat) || !Number(pAddr.address_lng) || !window.CampusMapUtils) return;
        const res = await window.api.request('/api/locations');
        const locs = Array.isArray(res && res.locations) ? res.locations : [];
        for (const loc of locs) {
          if (!loc || !ParentHomePage.myVanIds.has(loc.van_id)) continue;
          if (!(loc.journey_active || loc.live) || !Number(loc.lat) || !Number(loc.lng)) continue;
          const distM = window.CampusMapUtils.haversineKm(Number(loc.lat), Number(loc.lng), Number(pAddr.address_lat), Number(pAddr.address_lng)) * 1000;
          if (distM <= 600) {
            const tKey = loc.tripKey || loc.journey_started_at || 'active';
            const nKey = `near:${loc.van_id}:${tKey}`;
            const lsKey = `campusride_near_${loc.van_id}_${tKey}`;
            let already = ParentHomePage.seenSseIds.has(nKey);
            try { if (localStorage.getItem(lsKey) === '1') already = true; } catch {}
            if (!already) {
              ParentHomePage.seenSseIds.add(nKey);
              try { localStorage.setItem(lsKey, '1'); } catch {}
              if (!window.CampusRideNotif || window.CampusRideNotif.isEnabled()) {
                const vLbl = loc.van_label || 'Van';
                const msg = `${vLbl} is within 600m of your home!`;
                window.showToast(`🚐 ${msg}`, 'success');
                ParentHomePage.showNativeAndroidNotification('🚐 Van Arriving Near Home!', msg, `campusride-near-${loc.van_id}`);
                if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && !window.CampusRideAndroid) {
                  try { new Notification('🚐 Van Arriving Near Home!', { body: msg }); } catch {}
                }
              }
            }
          }
        }
      } catch {}
    };
    setTimeout(pollNearHomeOnce, 1200);
    ParentHomePage._nearPollTimer = setInterval(pollNearHomeOnce, 3000);

    // Manual Refresh button (reloads only when user explicitly taps Refresh)
    const manualRefreshBtn = document.getElementById('parent-manual-refresh-btn');
    if (manualRefreshBtn) {
      manualRefreshBtn.onclick = () => {
        manualRefreshBtn.disabled = true;
        window.location.reload();
      };
    }

    // Add child modal
    const addBtn = document.getElementById('add-child-modal-btn');
    if (addBtn) {
      addBtn.onclick = () => ParentHomePage.openAddChildModal();
    }

    // Delete child handlers
    document.querySelectorAll('.delete-child-btn').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-id');
        const ok = await window.crConfirm({
          title: 'Remove Child from Tracking?',
          message: 'You will stop receiving pickup, drop-off, and gate notifications for this child.',
          confirmText: 'Yes, Remove',
          tone: 'danger',
          icon: '🗑️',
          badge: 'Child Tracking'
        });
        if (!ok) return;
        try {
          await window.api.request(`/api/children/${id}`, { method: 'DELETE' });
          window.showToast('Child removed', 'info');
          window.location.reload();
        } catch (err) {
          window.showToast(err.message, 'error');
        }
      };
    });

    // Real-Time SSE Listener via window.api.on() — NEVER auto-reloads page (prevents reload loops)
    if (!ParentHomePage.hasAttachedSSE && window.api && typeof window.api.on === 'function') {
      ParentHomePage.hasAttachedSSE = true;
      window.api.connectSSE();

      window.api.on('student_transit', (payload) => {
        try {
          if (!payload) return;
          if (ParentHomePage.myChildIds.size > 0 && payload.child_id && !ParentHomePage.myChildIds.has(payload.child_id)) {
            return;
          }
          if (ParentHomePage.currentUserId && payload.parent_id && payload.parent_id !== ParentHomePage.currentUserId) {
            return;
          }
          if (payload.id) {
            if (ParentHomePage.seenSseIds.has(payload.id)) return;
            ParentHomePage.seenSseIds.add(payload.id);
          }

          const name = payload.child_name || 'Student';
          const locType = payload.location_type || (payload.trip_period === 'afternoon'
            ? (payload.event_type === 'picked_up' ? 'school' : 'home')
            : (payload.event_type === 'picked_up' ? 'home' : 'school'));
          const meta = ParentHomePage.formatTransitMeta(payload.event_type, locType);
          const notifTag = `campusride-student-${payload.child_id || '1'}-${payload.event_type}-${locType}-${payload.id || Date.now()}`;
          if (!window.CampusRideNotif || window.CampusRideNotif.isEnabled()) {
            if (payload.event_type === 'picked_up') {
              window.showToast(`${meta.icon} ${name}: ${meta.status} (${payload.van_label || 'Van'}) — Tap Refresh to update list`, 'success');
              ParentHomePage.showNativeAndroidNotification(`${meta.icon} ${name} ${meta.status}`, `${name} was ${meta.status.toLowerCase()} by ${payload.van_label || 'Van'}.`, notifTag);
            } else if (payload.event_type === 'dropped') {
              window.showToast(`${meta.icon} ${name}: ${meta.status} safely! — Tap Refresh to update list`, 'info');
              ParentHomePage.showNativeAndroidNotification(`${meta.icon} ${name} ${meta.status}`, `${name} was ${meta.status.toLowerCase()} safely by ${payload.van_label || 'Van'}.`, notifTag);
            }
          }
        } catch {}
      });

      window.api.on('scan_recorded', (data) => {
        try {
          if (!data || !data.driver) return;
          const matchesMyVan = ParentHomePage.myVanIds.size > 0
            ? ParentHomePage.myVanIds.has(data.driver.id)
            : (ParentHomePage.currentVanId && data.driver.id === ParentHomePage.currentVanId);
          if (!matchesMyVan) return;
          const scanKey = `scan:${data.driver.id}:${data.event_type}:${data.timestamp || ''}`;
          if (ParentHomePage.seenSseIds.has(scanKey)) return;
          ParentHomePage.seenSseIds.add(scanKey);

          const typeStr = data.event_type === 'entry' ? 'Entered Campus' : 'Left Campus';
          if (!window.CampusRideNotif || window.CampusRideNotif.isEnabled()) {
            window.showToast(`🛂 Security Gate: ${data.driver.label || 'Van'} ${typeStr} — Tap Refresh to update list`, 'info');
            ParentHomePage.showNativeAndroidNotification(`🛂 ${data.driver.label || 'Van'} ${typeStr}`, `${data.driver.label || 'Van'} ${typeStr.toLowerCase()} safely.`, `campusride-gate-${data.driver.id || 'van'}-${data.event_type || 'scan'}`);
          }
          if (data.journeyEnded) {
            ParentHomePage.syncJourneyStatusBadge(false, data.journeyEnded.phase);
          }
        } catch {}
      });

      window.api.on('location_update', (payload) => {
        try {
          if (!payload || !payload.van_id) return;
          if (ParentHomePage.myVanIds.size > 0 && !ParentHomePage.myVanIds.has(payload.van_id)) return;
          ParentHomePage.latestLocations.set(payload.van_id, payload);
          if (ParentHomePage.liveMap) {
            ParentHomePage.liveMap.updateVanLocation(payload);
          }
          ParentHomePage.syncJourneyStatusBadge(Boolean(payload.journey_active ?? payload.live), payload.journey_phase);
          ParentHomePage.updateLiveMapTelemetryBar();

          // Client-side 600m geofence backup check (once per trip, only when <= 600m)
          const pAddr = ParentHomePage.parentAddress;
          if ((payload.journey_active || payload.live) && pAddr && Number(pAddr.address_lat) && Number(pAddr.address_lng) &&
              Number(payload.lat) && Number(payload.lng) && window.CampusMapUtils) {
            const distM = window.CampusMapUtils.haversineKm(Number(payload.lat), Number(payload.lng), Number(pAddr.address_lat), Number(pAddr.address_lng)) * 1000;
            if (distM <= 600) {
              const tKey = payload.tripKey || payload.journey_started_at || 'active';
              const nKey = `near:${payload.van_id}:${tKey}`;
              const lsKey = `campusride_near_${payload.van_id}_${tKey}`;
              let already = ParentHomePage.seenSseIds.has(nKey);
              try { if (localStorage.getItem(lsKey) === '1') already = true; } catch {}
              if (!already) {
                ParentHomePage.seenSseIds.add(nKey);
                try { localStorage.setItem(lsKey, '1'); } catch {}
                if (!window.CampusRideNotif || window.CampusRideNotif.isEnabled()) {
                  const vLbl = payload.van_label || 'Van';
                  const msg = `${vLbl} is within 600m of your home!`;
                  window.showToast(`🚐 ${msg}`, 'success');
                  ParentHomePage.showNativeAndroidNotification('🚐 Van Arriving Near Home!', msg, `campusride-near-${payload.van_id}`);
                }
              }
            }
          }
        } catch {}
      });

      window.api.on('van_near_home', (payload) => {
        try {
          if (!payload || (ParentHomePage.currentUserId && payload.parentId && payload.parentId !== ParentHomePage.currentUserId)) return;
          const tKey = payload.tripKey || 'active';
          const nKey = `near:${payload.vanId}:${tKey}`;
          const lsKey = `campusride_near_${payload.vanId}_${tKey}`;
          if (ParentHomePage.seenSseIds.has(nKey)) return;
          try { if (localStorage.getItem(lsKey) === '1') return; } catch {}
          ParentHomePage.seenSseIds.add(nKey);
          try { localStorage.setItem(lsKey, '1'); } catch {}
          if (!window.CampusRideNotif || window.CampusRideNotif.isEnabled()) {
            window.showToast(payload.body || '🚐 Van is within 600m of your home!', 'success');
            ParentHomePage.showNativeAndroidNotification(
              payload.title || '🚐 Van Arriving Near Home!',
              payload.body || 'Van is within 600m of your home.',
              `campusride-near-${payload.vanId}`
            );
          }
        } catch {}
      });

      window.api.on('journey_started', (payload) => {
        try {
          if (!payload || !payload.vanId) return;
          if (ParentHomePage.myVanIds.size > 0 && !ParentHomePage.myVanIds.has(payload.vanId)) return;
          const jKey = `jstart:${payload.vanId}:${payload.timestamp || ''}`;
          if (ParentHomePage.seenSseIds.has(jKey)) return;
          ParentHomePage.seenSseIds.add(jKey);

          ParentHomePage.syncJourneyStatusBadge(true, payload.phase);
          if (!window.CampusRideNotif || window.CampusRideNotif.isEnabled()) {
            window.showToast(payload.title || `🚌 ${payload.vanLabel || 'Van'} Started Journey!`, 'success');
            ParentHomePage.showNativeAndroidNotification(
              payload.title || `🚌 ${payload.vanLabel || 'Van'} Started Journey`,
              payload.body || 'Tap to view live van location on map.',
              `campusride-journey-${payload.vanId}-${payload.phase}-start`
            );
          }
        } catch {}
      });

      window.api.on('van_request_updated', (payload) => {
        try {
          if (!payload || (ParentHomePage.currentUserId && payload.parentId && payload.parentId !== ParentHomePage.currentUserId)) return;
          if (payload.status === 'approved') {
            window.showToast(`✅ ${payload.vanLabel || 'A driver'} accepted your van request!`, 'success');
          }
          setTimeout(() => { if (document.getElementById('parent-board-panel-requests')) window.location.reload(); }, 600);
        } catch {}
      });

      window.api.on('journey_ended', (payload) => {
        try {
          if (!payload || !payload.vanId) return;
          if (ParentHomePage.myVanIds.size > 0 && !ParentHomePage.myVanIds.has(payload.vanId)) return;
          const jKey = `jend:${payload.vanId}:${payload.timestamp || ''}`;
          if (ParentHomePage.seenSseIds.has(jKey)) return;
          ParentHomePage.seenSseIds.add(jKey);

          ParentHomePage.syncJourneyStatusBadge(false, payload.phase);
          const existing = ParentHomePage.latestLocations.get(payload.vanId);
          if (existing) {
            existing.live = 0;
            existing.journey_active = false;
            if (ParentHomePage.liveMap) ParentHomePage.liveMap.updateVanLocation(existing);
          }
          if (!window.CampusRideNotif || window.CampusRideNotif.isEnabled()) {
            window.showToast(payload.title || `🏁 ${payload.vanLabel || 'Van'} Completed Journey`, 'info');
            ParentHomePage.showNativeAndroidNotification(
              payload.title || `🏁 ${payload.vanLabel || 'Van'} Completed Journey`,
              payload.body || 'Van journey completed safely.',
              `campusride-journey-${payload.vanId}-${payload.phase}-end`
            );
          }
        } catch {}
      });
    }
  }

  static renderBoardSwitcherHtml(isMobile = false) {
    const reqs = Array.isArray(ParentHomePage.vanRequests) ? ParentHomePage.vanRequests : [];
    const pendingCnt = reqs.filter(r => r.status === 'pending').length;
    const isReq = ParentHomePage.activeBoardTab === 'requests';
    return `
      <div class="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
        <button type="button" id="parent-board-tab-alerts" class="py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${!isReq ? 'bg-blue-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'}">
          <span>🚌</span><span>Journey & Gate Alerts</span>
        </button>
        <button type="button" id="parent-board-tab-requests" class="py-2.5 px-3 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 ${isReq ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/60'}">
          <span>📩</span><span>Van Requests</span>
          ${reqs.length > 0 ? `<span class="px-1.5 py-0.5 rounded-full text-[10px] font-black ${isReq ? 'bg-white/25 text-white' : (pendingCnt > 0 ? 'bg-amber-500 text-white' : 'bg-slate-300 dark:bg-slate-700 text-slate-800 dark:text-slate-200')}">${reqs.length}</span>` : ''}
        </button>
      </div>
    `;
  }

  static renderVanRequestsBoardHtml(isMobile = false) {
    const reqs = Array.isArray(ParentHomePage.vanRequests) ? ParentHomePage.vanRequests : [];
    return `
      <div class="cr-card ${isMobile ? 'p-3.5' : 'p-5 sm:p-6'} bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-900/60 space-y-3">
        <div class="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div class="flex items-center gap-2.5">
            <span class="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center text-lg">📩</span>
            <div>
              <h2 class="font-bold ${isMobile ? 'text-xs' : 'text-base'} text-slate-900 dark:text-white leading-tight">Van Ride Requests Board</h2>
              <p class="text-[10px] text-slate-500">Live status across all campus van drivers</p>
            </div>
          </div>
          <span class="text-[10px] font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded-lg">${reqs.length} sent</span>
        </div>
        ${reqs.length === 0 ? `
          <div class="text-center py-6 text-slate-400 text-xs space-y-1">
            <div class="text-2xl">📩</div>
            <div>No van requests sent yet.</div>
            <div class="text-[10px]">Tap <b>+ Add Student</b> → <b>Not Decided Van? Send Request</b> to ask all drivers.</div>
          </div>
        ` : `
          <div class="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
            ${reqs.map(r => {
              const isApproved = r.status === 'approved';
              const isDeclinedAll = r.status === 'declined';
              const pendingCnt = Number(r.pendingCount || 0);
              const declinedCnt = Number(r.declinedCount || 0);
              const totalDrv = Number(r.totalDrivers || 0);
              const pillCls = isApproved
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                : (isDeclinedAll ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200');
              const statusText = isApproved
                ? `✅ Accepted by ${ParentHomePage.escapeHtml(r.approved_van_label || 'Van')} (${ParentHomePage.escapeHtml(r.approved_driver_name || 'Driver')})`
                : (isDeclinedAll
                  ? `✕ Declined by all ${declinedCnt} driver${declinedCnt === 1 ? '' : 's'}`
                  : `⏳ ${pendingCnt} Pending • ${declinedCnt} Declined (of ${totalDrv} drivers)`);
              return `
                <div class="p-3 rounded-xl border ${isApproved ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40'} space-y-1.5">
                  <div class="flex items-center justify-between gap-2 flex-wrap">
                    <span class="font-black text-xs sm:text-sm text-slate-900 dark:text-white">${ParentHomePage.escapeHtml(r.child_name)}</span>
                    <button type="button" data-cancel-van-req="${ParentHomePage.escapeHtml(r.id)}" class="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer">${isApproved ? 'Dismiss' : 'Cancel'}</button>
                  </div>
                  <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black ${pillCls}">
                    ${statusText}
                  </div>
                  <div class="text-[11px] text-slate-500 dark:text-slate-400">
                    📍 ${ParentHomePage.escapeHtml(r.parent_address || 'Address from profile')} • 📞 ${ParentHomePage.escapeHtml(r.parent_phone || '-')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `}
      </div>
    `;
  }

  static async openAddChildModal() {
    let vans = [];
    try {
      const res = await window.api.request('/api/drivers?type=van');
      vans = res.drivers || [];
    } catch {}

    const modal = document.createElement('div');
    modal.className = 'fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in';
    modal.innerHTML = `
      <div class="cr-card w-full max-w-md p-6 space-y-4 animate-scale-up">
        <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <h3 class="font-bold text-base text-slate-900 dark:text-white">Add Student</h3>
          <button id="close-child-modal" type="button" class="text-slate-400 hover:text-slate-600 text-lg cursor-pointer">✕</button>
        </div>
        <form id="add-child-form" class="space-y-3" autocomplete="off">
          <div>
            <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Student Full Name</label>
            <input type="text" id="modal-child-name" required class="cr-input text-xs" placeholder="e.g. Rahul Sharma" autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" />
          </div>

          <div class="space-y-2">
            <div class="flex items-center justify-between">
              <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300">Choose Driver / Van (${vans.length} Available)</label>
              <span id="modal-van-count" class="text-[10px] font-bold text-slate-400">${vans.length} shown</span>
            </div>

            <!-- Search Driver Name or Vehicle No. -->
            <div class="relative">
              <span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">🔍</span>
              <input type="text" id="modal-van-search" class="cr-input text-xs pl-8 pr-8" placeholder="Search driver name, vehicle no. (e.g. MH 31...), or Van no." autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" />
              <button type="button" id="modal-van-search-clear" class="hidden absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold cursor-pointer">✕</button>
            </div>

            <!-- Selected Van Indicator -->
            <input type="hidden" id="modal-child-van" value="" />
            <div id="modal-van-selected-pill" class="hidden p-2 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-xs text-blue-800 dark:text-blue-200 font-semibold flex items-center justify-between">
              <span id="modal-van-selected-text"></span>
              <button type="button" id="modal-van-clear-sel" class="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline ml-2 cursor-pointer">Change</button>
            </div>

            <!-- Scrollable Matching Driver Cards -->
            <div id="modal-van-list" class="max-h-48 overflow-y-auto space-y-1.5 pr-1 border border-slate-200 dark:border-slate-800 rounded-xl p-2 bg-slate-50/60 dark:bg-slate-900/60">
            </div>
          </div>

          <button type="submit" id="modal-child-submit-btn" class="cr-btn cr-btn-primary w-full py-2.5 text-xs font-bold mt-2 cursor-pointer">
            Save Student
          </button>

          <div class="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
            <div class="text-[11px] font-semibold text-slate-500 dark:text-slate-400 text-center">Not decided van yet?</div>
            <button type="button" id="modal-send-van-req-btn" style="display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:10px 14px;border-radius:12px;background:linear-gradient(135deg,#0f766e 0%,#0d9488 100%);color:#ffffff;font-weight:800;font-size:12px;border:1px solid rgba(94,234,212,0.4);border-bottom:3px solid #115e59;cursor:pointer;" class="active:scale-[0.98] transition">
              <span>📩</span><span>Not Decided Van? Send Request to All Drivers</span>
            </button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(modal);

    const closeBtn = modal.querySelector('#close-child-modal');
    closeBtn.onclick = () => modal.remove();

    const searchInput = modal.querySelector('#modal-van-search');
    const clearSearchBtn = modal.querySelector('#modal-van-search-clear');
    const vanListEl = modal.querySelector('#modal-van-list');
    const vanCountEl = modal.querySelector('#modal-van-count');
    const hiddenVanInput = modal.querySelector('#modal-child-van');
    const selectedPill = modal.querySelector('#modal-van-selected-pill');
    const selectedText = modal.querySelector('#modal-van-selected-text');
    const clearSelBtn = modal.querySelector('#modal-van-clear-sel');

    const escapeHtml = (str) => String(str || '').replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));

    const renderVanList = () => {
      const q = (searchInput.value || '').trim().toLowerCase();
      const qNoSpace = q.replace(/\s+/g, '');
      if (clearSearchBtn) {
        clearSearchBtn.classList.toggle('hidden', !q);
      }

      const filtered = vans.filter(v => {
        if (!q) return true;
        const name = (v.driver_name || '').toLowerCase();
        const label = (v.label || '').toLowerCase();
        const plate = (v.van_no || '').toLowerCase();
        const plateNoSpace = plate.replace(/\s+/g, '');
        const labelNoSpace = label.replace(/\s+/g, '');
        return name.includes(q) || label.includes(q) || plate.includes(q) || plateNoSpace.includes(qNoSpace) || labelNoSpace.includes(qNoSpace);
      });

      if (vanCountEl) {
        vanCountEl.textContent = `${filtered.length} of ${vans.length}`;
      }

      if (filtered.length === 0) {
        vanListEl.innerHTML = `
          <div class="py-6 text-center text-xs text-slate-400">
            ${vans.length === 0 ? 'No drivers registered yet.' : 'No driver matches your search. Try another name or vehicle number.'}
          </div>
        `;
        return;
      }

      const selectedId = hiddenVanInput.value;
      vanListEl.innerHTML = filtered.map(v => {
        const isSelected = v.id === selectedId;
        const labelSafe = escapeHtml(v.label || 'Van');
        const nameSafe = escapeHtml(v.driver_name || 'Driver');
        const plateSafe = escapeHtml(v.van_no || 'No Plate');
        return `
          <button type="button"
                  class="modal-van-option w-full text-left p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${isSelected ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 ring-2 ring-blue-500/20' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-700'}"
                  data-id="${escapeHtml(v.id)}">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-mono shrink-0">${labelSafe}</span>
                <span class="text-xs font-bold text-slate-900 dark:text-white truncate">${nameSafe}</span>
              </div>
              <div class="text-[11px] font-mono font-semibold text-slate-500 dark:text-slate-400 mt-0.5">
                🚘 ${plateSafe}
              </div>
            </div>
            <span class="text-xs font-black shrink-0 ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'}">
              ${isSelected ? '✓ Selected' : 'Select'}
            </span>
          </button>
        `;
      }).join('');

      vanListEl.querySelectorAll('.modal-van-option').forEach(btn => {
        btn.onclick = () => {
          const pickedId = btn.getAttribute('data-id');
          const pickedVan = vans.find(v => v.id === pickedId);
          hiddenVanInput.value = pickedId;
          if (pickedVan && selectedPill && selectedText) {
            selectedText.textContent = `✓ ${pickedVan.label} — ${pickedVan.driver_name} (${pickedVan.van_no})`;
            selectedPill.classList.remove('hidden');
          }
          renderVanList();
        };
      });
    };

    renderVanList();

    if (searchInput) {
      searchInput.addEventListener('input', renderVanList);
    }
    if (clearSearchBtn) {
      clearSearchBtn.onclick = () => {
        searchInput.value = '';
        renderVanList();
        searchInput.focus();
      };
    }
    if (clearSelBtn) {
      clearSelBtn.onclick = () => {
        hiddenVanInput.value = '';
        selectedPill.classList.add('hidden');
        renderVanList();
        searchInput.focus();
      };
    }

    const sendReqBtn = modal.querySelector('#modal-send-van-req-btn');
    if (sendReqBtn) {
      sendReqBtn.onclick = async () => {
        const name = modal.querySelector('#modal-child-name').value.trim();
        const nameParts = name.split(/\s+/).filter(Boolean);
        if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
          return window.showToast('Please enter the student\'s full name (both first and last name, e.g. Rahul Sharma)', 'error');
        }
        sendReqBtn.disabled = true;
        sendReqBtn.textContent = 'Sending Request to Drivers...';
        try {
          const res = await window.api.request('/api/van-requests', {
            method: 'POST',
            body: JSON.stringify({ child_name: name })
          });
          ParentHomePage.activeBoardTab = 'requests';
          window.showToast(res.message || 'Request sent to all drivers!', 'success');
          modal.remove();
          window.location.reload();
        } catch (err) {
          window.showToast(err.message || 'Failed to send request', 'error');
          sendReqBtn.disabled = false;
          sendReqBtn.innerHTML = '<span>📩</span><span>Not Decided Van? Send Request to All Drivers</span>';
        }
      };
    }

    const form = modal.querySelector('#add-child-form');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = modal.querySelector('#modal-child-name').value.trim();
      const vanId = hiddenVanInput.value.trim();

      const nameParts = name.split(/\s+/).filter(Boolean);
      if (nameParts.length < 2 || nameParts[0].length < 2 || nameParts[1].length < 2) {
        return window.showToast('Please enter the student\'s full name (both first and last name, e.g. Rahul Sharma)', 'error');
      }

      if (!vanId) {
        return window.showToast('Please search and select a Campus Van for your child.', 'error');
      }

      const submitBtn = modal.querySelector('#modal-child-submit-btn');
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';

      try {
        await window.api.request('/api/children', {
          method: 'POST',
          body: JSON.stringify({ name, vanId })
        });
        window.showToast('Student added successfully!', 'success');
        modal.remove();
        window.location.reload();
      } catch (err) {
        window.showToast(err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Save Student';
      }
    };
  }
}

window.ParentHomePage = ParentHomePage;
