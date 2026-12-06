// CampusRide — Parent Dashboard with Dedicated Notification Boards
// Board 1: Van Journey Activity (Started & Ended with date/time)
// Board 2: Campus Security Gate Activity (Entered & Exited campus with date/time)
// Zero Maps / GPS dependency
class ParentHomePage {
  static currentVanId = null;
  static hasAttachedSSE = false;
  static mobileTab = 'journey'; // 'journey' | 'gate' | 'students'

  static formatDateTime(isoString) {
    if (!isoString) return '--';
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    const datePart = d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
    const timePart = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return { date: datePart, time: timePart, full: `${datePart} at ${timePart}` };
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
      isJourneyActive: false,
      isCampusPresent: false,
      journeyLogs: [],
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
    try {
      const [cRes, vRes, bRes] = await Promise.all([
        window.api.request('/api/children'),
        window.api.request('/api/drivers?type=van'),
        window.api.request('/api/parent/boards')
      ]);
      children = cRes.children || [];
      vans = vRes.drivers || [];
      boards = bRes || boards;

      // Save to device storage
      ParentHomePage.saveDeviceParentData(user.id, { children, vans, boards });
    } catch (e) {
      console.warn('Network sync notice:', e.message);
    }

    const van = (children.length > 0 && boards.van) ? boards.van : null;
    ParentHomePage.currentVanId = van ? van.id : null;
    const isLive = Boolean(van && boards.isJourneyActive);
    const isInside = Boolean(van && boards.isCampusPresent);

    const vanName = van ? `${van.label} (${van.van_no || 'Campus Transit'})` : 'No Van Selected';
    const driverName = van ? (van.driver_name || 'Assigned Driver') : '';

    const journeyLogs = boards.journeyLogs || [];
    const gateLogs = boards.gateLogs || [];

    if (window.CAMPUSRIDE_MOBILE_MODE) {
      const mTab = children.length === 0 ? 'students' : (ParentHomePage.mobileTab || 'journey');
      ParentHomePage.mobileTab = mTab;
      return `
        <div class="space-y-3 animate-fade-in-up">
          <!-- Compact Mobile Transit Hero Card -->
          <div class="bg-gradient-to-r from-indigo-700 via-blue-700 to-indigo-900 text-white p-4 rounded-2xl shadow-lg space-y-2">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[10px] font-black uppercase tracking-wider">
                <span class="w-2 h-2 rounded-full ${!van ? 'bg-amber-300' : isLive ? 'bg-emerald-400 animate-ping' : isInside ? 'bg-blue-400' : 'bg-slate-300'}"></span>
                <span id="parent-hero-badge">${!van ? 'No Van Assigned' : isLive ? 'En Route Now' : isInside ? 'Inside Campus' : 'Van At Rest'}</span>
              </span>
              <span class="text-[10px] font-semibold text-indigo-100">🔒 Safe Transit</span>
            </div>
            <div>
              <h1 class="text-xl font-black leading-tight">${vanName}</h1>
              <p class="text-xs text-indigo-100 mt-0.5">
                ${van ? `Driver: <b>${driverName}</b> • ${children.map(c => c.name).join(', ')}` : 'Add your child below to select your driver / campus van.'}
              </p>
            </div>
          </div>

          ${children.length === 0 ? `
            <button type="button" id="add-child-quick-cta" class="w-full py-3.5 px-4 rounded-2xl bg-indigo-600 active:scale-[0.98] text-white font-black text-sm shadow-lg shadow-indigo-600/25 flex items-center justify-center gap-2 transition">
              <span>➕</span><span>Add Student & Search Van / Driver</span>
            </button>
          ` : ''}

          <!-- 3-Tab Native Segmented Control -->
          <div class="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 text-[11px] font-black">
            <button type="button" id="parent-mobile-tab-journey" class="py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${mTab === 'journey' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
              <span>🚌</span><span>Journey</span><span class="font-mono text-[10px] opacity-80">(${journeyLogs.length})</span>
            </button>
            <button type="button" id="parent-mobile-tab-gate" class="py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${mTab === 'gate' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
              <span>🏫</span><span>Gate</span><span class="font-mono text-[10px] opacity-80">(${gateLogs.length})</span>
            </button>
            <button type="button" id="parent-mobile-tab-students" class="py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${mTab === 'students' ? 'bg-slate-900 dark:bg-slate-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
              <span>🎒</span><span>Students</span><span class="font-mono text-[10px] opacity-80">(${children.length}/5)</span>
            </button>
          </div>

          <!-- PANE 1: JOURNEY TIMELINE -->
          <div id="parent-mobile-pane-journey" class="${mTab === 'journey' ? '' : 'hidden '}cr-card p-4 bg-white dark:bg-slate-900 space-y-3">
            ${isLive ? `
              <div class="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-2.5">
                <span class="text-xl">🚀</span>
                <div class="text-xs"><div class="font-bold">Trip Currently In Progress</div><div class="text-[11px] opacity-80">Van is actively on its route.</div></div>
              </div>
            ` : ''}
            <div id="journey-logs-list" class="space-y-2.5">
              ${journeyLogs.length === 0 ? `
                <div class="text-center py-8 text-slate-400 text-xs space-y-1">
                  <div class="text-2xl">⏳</div>
                  <div>No journey activity recorded yet.</div>
                </div>
              ` : journeyLogs.map(log => {
                const isStart = log.event_type === 'journey_start';
                const formatted = ParentHomePage.formatDateTime(log.timestamp);
                return `
                  <div class="p-3.5 rounded-2xl border ${isStart ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-blue-200 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20'} space-y-1">
                    <div class="flex items-center justify-between">
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black ${isStart ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}">
                        <span>${isStart ? '🚀' : '🏁'}</span>
                        <span>${isStart ? 'JOURNEY STARTED' : 'JOURNEY COMPLETED'}</span>
                      </span>
                      <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">${formatted.time}</span>
                    </div>
                    <div class="text-[11px] text-slate-500 flex items-center justify-between pt-0.5">
                      <span>${formatted.date}</span>
                      <span>Driver: ${log.driver_name || driverName}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- PANE 2: CAMPUS GATE ACTIVITY -->
          <div id="parent-mobile-pane-gate" class="${mTab === 'gate' ? '' : 'hidden '}cr-card p-4 bg-white dark:bg-slate-900 space-y-3">
            <div class="p-3 rounded-2xl ${isInside ? 'bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'} flex items-center gap-2.5">
              <span class="text-xl">${isInside ? '🏫' : '🚪'}</span>
              <div class="text-xs">
                <div class="font-bold">${isInside ? 'Inside Campus Grounds' : 'Outside Campus'}</div>
                <div class="text-[11px] opacity-80">${isInside ? 'Verified gate entry scan.' : 'Waiting for next campus gate scan.'}</div>
              </div>
            </div>
            <div id="gate-logs-list" class="space-y-2.5">
              ${gateLogs.length === 0 ? `
                <div class="text-center py-8 text-slate-400 text-xs space-y-1">
                  <div class="text-2xl">🛂</div>
                  <div>No security gate events logged yet.</div>
                </div>
              ` : gateLogs.map(log => {
                const isEntry = log.event_type === 'entry';
                const formatted = ParentHomePage.formatDateTime(log.timestamp);
                return `
                  <div class="p-3.5 rounded-2xl border ${isEntry ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/30 dark:bg-amber-950/20'} space-y-1">
                    <div class="flex items-center justify-between">
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black ${isEntry ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}">
                        <span>${isEntry ? '🟢' : '🟡'}</span>
                        <span>${isEntry ? 'ENTERED CAMPUS' : 'EXITED CAMPUS'}</span>
                      </span>
                      <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-200">${formatted.time}</span>
                    </div>
                    <div class="text-[11px] text-slate-500 flex items-center justify-between pt-0.5">
                      <span>${formatted.date}</span>
                      <span>By: ${log.scanned_by || 'Gate Staff'}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <!-- PANE 3: ASSIGNED STUDENTS -->
          <div id="parent-mobile-pane-students" class="${mTab === 'students' ? '' : 'hidden '}cr-card p-4 bg-white dark:bg-slate-900 space-y-3">
            <div class="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 class="font-bold text-sm text-slate-900 dark:text-white">Assigned Students (${children.length}/5)</h2>
                <p class="text-[11px] text-slate-500">Link student to their campus van</p>
              </div>
              ${children.length < 5 ? `
                <button id="add-child-modal-btn" class="cr-btn cr-btn-primary text-xs px-3 py-2 shadow-sm shrink-0">
                  + Add
                </button>
              ` : `<span class="text-[10px] text-slate-400 font-bold">Max 5</span>`}
            </div>

            <div class="space-y-2.5">
              ${children.length === 0 ? `
                <div class="text-center py-6 text-slate-400 text-xs">
                  No students added yet. Tap <b>+ Add</b> above to search drivers and select your van.
                </div>
              ` : children.map(c => `
                <div class="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/60 dark:bg-slate-800/40">
                  <div class="flex items-center gap-3 min-w-0">
                    <div class="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center shrink-0">🎒</div>
                    <div class="min-w-0">
                      <div class="font-bold text-sm text-slate-900 dark:text-white truncate">${c.name}</div>
                      <div class="text-xs text-blue-600 dark:text-blue-400 font-semibold truncate">${c.van_label || 'Van'}</div>
                    </div>
                  </div>
                  <button class="delete-child-btn w-10 h-10 rounded-xl text-slate-400 hover:text-rose-600 flex items-center justify-center shrink-0" data-id="${c.id}" title="Remove Student">
                    🗑️
                  </button>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="max-w-4xl mx-auto px-4 py-6 space-y-6">
        
        <!-- Live Status Hero Card -->
        <div class="bg-gradient-to-r from-indigo-700 via-blue-700 to-indigo-900 text-white p-6 sm:p-8 rounded-3xl shadow-xl space-y-4">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-xs font-semibold mb-2">
                <span class="w-2.5 h-2.5 rounded-full ${!van ? 'bg-amber-300' : isLive ? 'bg-emerald-400 animate-ping' : isInside ? 'bg-blue-400' : 'bg-slate-400'}"></span>
                <span id="parent-hero-badge">${!van ? 'NO VAN ASSIGNED YET' : isLive ? 'VAN CURRENTLY EN ROUTE' : isInside ? 'VAN INSIDE CAMPUS' : 'VAN AT REST / IDLE'}</span>
              </div>
              <h1 class="text-2xl sm:text-3xl font-black">${vanName}</h1>
              <p class="text-xs sm:text-sm text-indigo-100 mt-1">
                ${van ? `Driver: <b>${driverName}</b> • Student: <b>${children.map(c => c.name).join(', ')}</b>` : 'Tap <b>+ Add Student</b> below to search and select your campus van.'}
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              <span class="px-3 py-1.5 rounded-xl bg-white/10 text-white text-xs font-semibold border border-white/20">
                🔒 Safe Transit Monitoring
              </span>
            </div>
          </div>
        </div>

        <!-- TWO DEDICATED NOTIFICATION BOARDS -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">

          <!-- BOARD 1: Van Journey Activity (Started & Ended) -->
          <div class="cr-card p-5 sm:p-6 space-y-4 border-2 border-indigo-200 dark:border-indigo-900/60 bg-white dark:bg-slate-900">
            <div class="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2.5">
                <div class="w-10 h-10 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center text-xl shadow-sm">
                  🚌
                </div>
                <div>
                  <h2 class="font-bold text-base text-slate-900 dark:text-white leading-tight">Journey Activity Board</h2>
                  <p class="text-[11px] text-slate-500 dark:text-slate-400">Transit start and completion timeline</p>
                </div>
              </div>
              <span class="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40 px-2 py-0.5 rounded-lg border border-indigo-200 dark:border-indigo-800">
                ${journeyLogs.length} events
              </span>
            </div>

            <!-- Active Journey Pulse Banner -->
            ${isLive ? `
              <div class="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex items-center gap-3 animate-smooth-pulse">
                <span class="text-2xl">🚀</span>
                <div class="text-xs">
                  <div class="font-bold">Trip Currently In Progress</div>
                  <div class="text-[11px] opacity-80">Van is actively on its route. Parents will see completion when driver ends trip.</div>
                </div>
              </div>
            ` : ''}

            <!-- Journey Log Entries -->
            <div id="journey-logs-list" class="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              ${journeyLogs.length === 0 ? `
                <div class="text-center py-10 text-slate-400 text-xs space-y-1">
                  <div class="text-2xl">⏳</div>
                  <div>No journey activity recorded yet.</div>
                  <div class="text-[10px] text-slate-500">Events appear when the driver starts or ends transit.</div>
                </div>
              ` : journeyLogs.map(log => {
                const isStart = log.event_type === 'journey_start';
                const formatted = ParentHomePage.formatDateTime(log.timestamp);
                return `
                  <div class="p-3.5 rounded-2xl border ${isStart ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/30 dark:bg-emerald-950/20' : 'border-blue-200 dark:border-blue-900/60 bg-blue-50/30 dark:bg-blue-950/20'} board-item-enter space-y-1.5">
                    <div class="flex items-center justify-between">
                      <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${isStart ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800' : 'bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-blue-300 border border-blue-300 dark:border-blue-800'}">
                        <span>${isStart ? '🚀' : '🏁'}</span>
                        <span>${isStart ? 'JOURNEY STARTED' : 'JOURNEY COMPLETED'}</span>
                      </span>
                      <span class="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">${formatted.time}</span>
                    </div>
                    <div class="text-xs text-slate-600 dark:text-slate-300 flex items-center justify-between pt-0.5">
                      <span>${formatted.date}</span>
                      <span class="text-[11px] text-slate-500">Driver: ${log.driver_name || driverName}</span>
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
                      <span class="text-[11px] text-slate-500 font-medium">Checked by: ${log.scanned_by || 'Gate Staff'}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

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
            ` : children.map(c => `
              <div class="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50/50 dark:bg-slate-800/40">
                <div class="flex items-center gap-3">
                  <div class="w-9 h-9 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold flex items-center justify-center">
                    🎒
                  </div>
                  <div>
                    <div class="font-bold text-sm text-slate-900 dark:text-white">${c.name}</div>
                    <div class="text-xs text-blue-600 dark:text-blue-400 font-semibold mt-0.5">Assigned Van: ${c.van_label}</div>
                  </div>
                </div>
                <button class="delete-child-btn p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer" data-id="${c.id}" title="Remove Child">
                  🗑️
                </button>
              </div>
            `).join('')}
          </div>
        </div>

      </div>
    `;
  }

  static attachEvents() {
    // Add child modal
    const addBtn = document.getElementById('add-child-modal-btn');
    if (addBtn) {
      addBtn.onclick = () => ParentHomePage.openAddChildModal();
    }
    const quickAddBtn = document.getElementById('add-child-quick-cta');
    if (quickAddBtn) {
      quickAddBtn.onclick = () => ParentHomePage.openAddChildModal();
    }

    // Mobile Segmented Tab Switcher
    const pTabJ = document.getElementById('parent-mobile-tab-journey');
    const pTabG = document.getElementById('parent-mobile-tab-gate');
    const pTabS = document.getElementById('parent-mobile-tab-students');
    const pPaneJ = document.getElementById('parent-mobile-pane-journey');
    const pPaneG = document.getElementById('parent-mobile-pane-gate');
    const pPaneS = document.getElementById('parent-mobile-pane-students');
    const switchParentTab = (tab) => {
      ParentHomePage.mobileTab = tab;
      if (pPaneJ) pPaneJ.classList.toggle('hidden', tab !== 'journey');
      if (pPaneG) pPaneG.classList.toggle('hidden', tab !== 'gate');
      if (pPaneS) pPaneS.classList.toggle('hidden', tab !== 'students');
      if (pTabJ) pTabJ.className = `py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${tab === 'journey' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`;
      if (pTabG) pTabG.className = `py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${tab === 'gate' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`;
      if (pTabS) pTabS.className = `py-2.5 px-2 rounded-xl transition flex items-center justify-center gap-1 ${tab === 'students' ? 'bg-slate-900 dark:bg-slate-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`;
    };
    if (pTabJ) pTabJ.onclick = () => switchParentTab('journey');
    if (pTabG) pTabG.onclick = () => switchParentTab('gate');
    if (pTabS) pTabS.onclick = () => switchParentTab('students');

    // Delete child handlers
    document.querySelectorAll('.delete-child-btn').forEach(btn => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-id');
        if (!confirm('Remove this child from tracking?')) return;
        try {
          await window.api.request(`/api/children/${id}`, { method: 'DELETE' });
          window.showToast('Child removed', 'info');
          window.location.reload();
        } catch (err) {
          window.showToast(err.message, 'error');
        }
      };
    });

    // Real-Time SSE Listener
    if (!ParentHomePage.hasAttachedSSE && window.api.events) {
      ParentHomePage.hasAttachedSSE = true;

      window.api.events.addEventListener('journey_started', () => {
        window.showToast('🚀 Journey started! Van is now en route.', 'info');
        setTimeout(() => window.location.reload(), 800);
      });

      window.api.events.addEventListener('journey_ended', () => {
        window.showToast('🏁 Journey completed! Van reached destination.', 'info');
        setTimeout(() => window.location.reload(), 800);
      });

      window.api.events.addEventListener('scan_recorded', (e) => {
        try {
          const data = JSON.parse(e.data);
          const typeStr = data.event_type === 'entry' ? 'Entered Campus' : 'Exited Campus';
          window.showToast(`🛂 Security Gate: ${data.driver?.label || 'Van'} ${typeStr}`, 'info');
          setTimeout(() => window.location.reload(), 800);
        } catch {}
      });
    }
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
            <div id="modal-van-selected-pill" class="hidden p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-800 dark:text-indigo-200 font-semibold flex items-center justify-between">
              <span id="modal-van-selected-text"></span>
              <button type="button" id="modal-van-clear-sel" class="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline ml-2 cursor-pointer">Change</button>
            </div>

            <!-- Scrollable Matching Driver Cards -->
            <div id="modal-van-list" class="max-h-48 overflow-y-auto space-y-1.5 pr-1 border border-slate-200 dark:border-slate-800 rounded-xl p-2 bg-slate-50/60 dark:bg-slate-900/60">
            </div>
          </div>

          <button type="submit" id="modal-child-submit-btn" class="cr-btn cr-btn-primary w-full py-2.5 text-xs font-bold mt-2 cursor-pointer">
            Save Student
          </button>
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
                  class="modal-van-option w-full text-left p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${isSelected ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 ring-2 ring-indigo-500/20' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-700'}"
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
            <span class="text-xs font-black shrink-0 ${isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-300 dark:text-slate-600'}">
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

    const form = modal.querySelector('#add-child-form');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const name = modal.querySelector('#modal-child-name').value.trim();
      const vanId = hiddenVanInput.value.trim();

      // Student Full Name Validation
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
