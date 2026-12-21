// CampusRide — Staff Gate Coordinator Dashboard (§4.1, §8.4)
class StaffHomePage {
  static dashboardLogs = [];
  static activeFilter = 'all'; // 'all' | 'driver' | 'staff'
  static activeCategory = 'all'; // 'all' | 'entry_exit' | 'journey'

  // Device-First storage for gate staff
  static getDeviceStaffData(userId) {
    if (!userId) return null;
    try {
      const d = localStorage.getItem(`campusride_device_staff_data_${userId}`);
      return d ? JSON.parse(d) : null;
    } catch {
      return null;
    }
  }

  static saveDeviceStaffData(userId, data) {
    if (!userId || !data) return;
    try {
      localStorage.setItem(`campusride_device_staff_data_${userId}`, JSON.stringify(data));
    } catch {}
  }

  static async render(user) {
    let logs = [];
    let stats = { entry: 0, exit: 0, driver: { inside: 0, entry: 0, exit: 0 }, staff: { inside: 0, entry: 0, exit: 0 } };
    let driverCount = 0;
    let parentCount = 0;
    let staffCount = 0;

    // 1. Instant Device-First Load from phone storage
    const localData = StaffHomePage.getDeviceStaffData(user.id);
    if (localData) {
      logs = localData.logs || [];
      stats = localData.stats || stats;
      driverCount = localData.driverCount || 0;
      parentCount = localData.parentCount || 0;
      staffCount = localData.staffCount || 0;
      StaffHomePage.dashboardLogs = logs;
    }

    try {
      const today = new Date().toISOString().slice(0, 10);
      const [logsRes, dRes, pRes] = await Promise.all([
        window.api.request(`/api/logs?date=${today}&limit=30`),
        window.api.request('/api/drivers'),
        window.api.request('/api/directories/parents')
      ]);
      logs = logsRes.logs || [];
      stats = logsRes.stats || stats;
      StaffHomePage.dashboardLogs = logs;

      const allDrivers = dRes.drivers || [];
      driverCount = allDrivers.filter(d => d.type === 'van').length;
      staffCount = allDrivers.filter(d => d.type === 'staff').length;
      parentCount = (pRes.parents || []).length;

      // Save lightweight summary to device storage (avoid serializing thousands of rows on main thread)
      StaffHomePage.saveDeviceStaffData(user.id, { logs: logs.slice(0, 25), stats, driverCount, parentCount, staffCount });
    } catch {
      // Offline fallback: already loaded from phone's local storage
    }

    const driverInside = stats.driver ? (stats.driver.inside || 0) : Math.max(0, (stats.entry || 0) - (stats.exit || 0));
    const staffInside = stats.staff ? (stats.staff.inside || 0) : 0;
    const currentlyInside = driverInside + staffInside;

    if (window.CAMPUSRIDE_MOBILE_MODE) {
      return `
        <div class="space-y-3 animate-fade-in-up">
          <!-- Compact Gate Live Counter Strip -->
          <div class="cr-card p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div class="flex items-center justify-between text-[11px] font-bold pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
              <span class="flex items-center gap-1.5 text-slate-900 dark:text-white uppercase tracking-wider">
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Today at Gate</span>
              </span>
              <span class="text-slate-500 font-semibold">🚌 ${driverInside} Vans • 👔 ${staffInside} Staff</span>
            </div>
            <div class="grid grid-cols-3 gap-2 text-center">
              <div class="p-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
                <div class="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Inside</div>
                <div class="text-xl font-black text-slate-900 dark:text-white">${currentlyInside}</div>
              </div>
              <div class="p-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30">
                <div class="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-400">Entries</div>
                <div class="text-xl font-black text-blue-600 dark:text-blue-400">${stats.entry || 0}</div>
              </div>
              <div class="p-2 rounded-xl bg-purple-50/70 dark:bg-purple-950/30">
                <div class="text-[10px] font-bold uppercase text-purple-700 dark:text-purple-400">Exits</div>
                <div class="text-xl font-black text-purple-600 dark:text-purple-400">${stats.exit || 0}</div>
              </div>
            </div>
          </div>

          <!-- Primary Gate Guard Action CTA -->
          <a href="#/entry-exit-scanner" class="block no-underline rounded-2xl bg-gradient-to-r from-emerald-600 to-green-700 text-white p-4 shadow-lg shadow-emerald-600/25 active:scale-[0.98] transition">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3">
                <div class="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl shrink-0">📷</div>
                <div>
                  <div class="font-black text-base leading-tight">Scan Gate QR Pass</div>
                  <div class="text-[11px] text-emerald-100 mt-0.5">Record Van & Staff Entry / Exit</div>
                </div>
              </div>
              <span class="text-xl font-black">→</span>
            </div>
          </a>

          <!-- Primary Live Map CTA (Prominent on Mobile Top) -->
          <a href="#/live-map" class="block no-underline rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-600 text-white p-4 shadow-lg shadow-blue-600/25 active:scale-[0.98] transition">
            <div class="flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl shrink-0">🗺️</div>
                <div class="min-w-0">
                  <div class="flex items-center gap-2">
                    <span class="font-black text-base leading-tight">Live Fleet Map</span>
                    <span class="px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[9px] font-black uppercase">LIVE GPS</span>
                  </div>
                  <div class="text-[11px] text-blue-100 mt-0.5 truncate">Watch every driver moving live on map</div>
                </div>
              </div>
              <span class="text-xl font-black shrink-0">→</span>
            </div>
          </a>

          <!-- Compact 2x2 Quick Tool Grid -->
          <div class="grid grid-cols-2 gap-2.5">
            <a href="#/info-scanner" class="cr-card p-3.5 no-underline text-inherit flex items-center gap-2.5 active:scale-[0.98] transition">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center text-lg shrink-0">ℹ️</div>
              <div class="min-w-0">
                <div class="font-bold text-xs text-slate-900 dark:text-white truncate">Info Scanner</div>
                <div class="text-[10px] text-slate-500 truncate">Check van status</div>
              </div>
            </a>

            <a href="#/directories" class="cr-card p-3.5 no-underline text-inherit flex items-center gap-2.5 active:scale-[0.98] transition">
              <div class="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 flex items-center justify-center text-lg shrink-0">👥</div>
              <div class="min-w-0">
                <div class="font-bold text-xs text-slate-900 dark:text-white truncate">Directory</div>
                <div class="text-[10px] text-slate-500 truncate">${parentCount}P • ${driverCount}D • ${staffCount}S</div>
              </div>
            </a>

            <a href="#/working-staff" class="cr-card p-3.5 no-underline text-inherit flex items-center gap-2.5 active:scale-[0.98] transition">
              <div class="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center text-lg shrink-0">👔</div>
              <div class="min-w-0">
                <div class="font-bold text-xs text-slate-900 dark:text-white truncate">Working Staff</div>
                <div class="text-[10px] text-slate-500 truncate">Gate operators</div>
              </div>
            </a>

            <a href="#/van-register" class="cr-card p-3.5 no-underline text-inherit flex items-center gap-2.5 active:scale-[0.98] transition">
              <div class="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center text-lg shrink-0">📋</div>
              <div class="min-w-0">
                <div class="font-bold text-xs text-slate-900 dark:text-white truncate">Daily Register</div>
                <div class="text-[10px] text-slate-500 truncate">Full audit logs</div>
              </div>
            </a>
          </div>

          <!-- Recent Activity Feed (Zero-Scroll Mobile Cards) -->
          <div class="cr-card p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <h2 class="font-black text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>⏱️</span><span>Recent Gate Activity</span>
              </h2>
              <a href="#/van-register" class="text-xs font-bold text-emerald-600 dark:text-emerald-400">See All →</a>
            </div>

            <div class="grid grid-cols-3 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold">
              <button type="button" id="dash-filter-all" class="py-1.5 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm transition">All</button>
              <button type="button" id="dash-filter-driver" class="py-1.5 rounded-lg text-slate-600 dark:text-slate-400 transition">🚌 Vans</button>
              <button type="button" id="dash-filter-staff" class="py-1.5 rounded-lg text-slate-600 dark:text-slate-400 transition">👔 Staff</button>
            </div>

            <div id="dash-recent-tbody" class="space-y-2">
              ${StaffHomePage.renderDashboardRows(logs, 'all')}
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="max-w-6xl mx-auto px-4 py-6 space-y-6 animate-fade-in-up">
        <!-- Prominent Top Hero Action Bar: Live Fleet Map + Pass Scanner -->
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <a href="#/live-map" class="block no-underline rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-600 text-white p-5 shadow-xl shadow-blue-600/20 hover:opacity-95 transition flex items-center justify-between gap-3">
            <div class="flex items-center gap-3.5">
              <div class="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl shrink-0">🗺️</div>
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-black text-base sm:text-lg leading-tight">Open Live Driver Fleet Map</span>
                  <span class="px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-black uppercase">LIVE GPS</span>
                </div>
                <p class="text-xs text-blue-100 mt-0.5">Watch every driver moving live on the embedded campus map</p>
              </div>
            </div>
            <span class="text-2xl font-black shrink-0">→</span>
          </a>

          <a href="#/entry-exit-scanner" class="block no-underline rounded-2xl bg-gradient-to-r from-emerald-600 to-green-700 text-white p-5 shadow-xl shadow-emerald-600/20 hover:opacity-95 transition flex items-center justify-between gap-3">
            <div class="flex items-center gap-3.5">
              <div class="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl shrink-0">📷</div>
              <div>
                <div class="font-black text-base sm:text-lg leading-tight">Open Gate QR Scanner</div>
                <p class="text-xs text-emerald-100 mt-0.5">Scan Driver & Staff passes with auto-alternation check</p>
              </div>
            </div>
            <span class="text-2xl font-black shrink-0">→</span>
          </a>
        </div>

        <!-- Gate Transit Status Summary -->
        <div class="cr-card p-3 sm:p-4 border border-slate-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 rounded-2xl">
          <div class="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <h2 class="text-xs sm:text-sm font-black text-slate-900 dark:text-white uppercase tracking-wider">Gate Activity Today</h2>
            </div>
            <div class="flex items-center gap-2 text-[11px] font-semibold">
              <span class="text-amber-600 dark:text-amber-400 font-bold">🚌 ${driverInside} Vans inside</span>
              <span class="text-slate-300 dark:text-slate-700">|</span>
              <span class="text-emerald-600 dark:text-emerald-400 font-bold">👔 ${staffInside} Staff inside</span>
            </div>
          </div>
          <div class="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 text-center">
            <div class="px-2 py-1">
              <div class="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center justify-center gap-1">
                <span>🟢</span> In Campus
              </div>
              <div class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white mt-0.5">${currentlyInside}</div>
              <div class="text-[10px] text-slate-400 hidden sm:block">active on campus</div>
            </div>
            <div class="px-2 py-1">
              <div class="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400 flex items-center justify-center gap-1">
                <span>🔵</span> Entries
              </div>
              <div class="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400 mt-0.5">${stats.entry || 0}</div>
              <div class="text-[10px] text-slate-400 hidden sm:block">gate arrivals</div>
            </div>
            <div class="px-2 py-1">
              <div class="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center justify-center gap-1">
                <span>🟣</span> Exits
              </div>
              <div class="text-xl sm:text-2xl font-black text-purple-600 dark:text-purple-400 mt-0.5">${stats.exit || 0}</div>
              <div class="text-[10px] text-slate-400 hidden sm:block">gate departures</div>
            </div>
          </div>
        </div>

        <!-- 3-WAY DIRECTORY CARD: Parents, Drivers, and Staff -->
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <h2 class="text-base font-black text-slate-900 dark:text-white">Campus Directory</h2>
            <span class="text-xs text-slate-400">Registry directory view</span>
          </div>

          <a href="#/directories" class="cr-card p-5 no-underline text-inherit border-2 border-transparent hover:border-emerald-500 transition group flex items-center justify-between shadow-sm hover:shadow-md">
            <div class="flex items-center gap-4">
              <div class="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-3xl group-hover:scale-110 transition shadow-sm shrink-0">
                👥
              </div>
              <div>
                <div class="flex items-center gap-2">
                  <h3 class="font-bold text-base text-slate-900 dark:text-white">Campus Directory</h3>
                </div>
                <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Browse registered Parents, transport Drivers, and personally added Staff passes.
                </p>
                <div class="flex items-center gap-3 mt-2 text-xs font-semibold">
                  <span class="text-blue-600 dark:text-blue-400 flex items-center gap-1">
                    <span>👨‍👩‍👧</span> Parents
                  </span>
                  <span class="text-amber-600 dark:text-amber-400 flex items-center gap-1">
                    <span>🚌</span> Drivers
                  </span>
                  <span class="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <span>👔</span> Staff
                  </span>
                </div>
              </div>
            </div>
            <div class="text-emerald-600 dark:text-emerald-400 font-black text-2xl group-hover:translate-x-1.5 transition ml-2">
              →
            </div>
          </a>
        </div>

        <!-- Quick Access Feature Grid (4 Core Cards: Pass Scanner, Info QR Scanner, Working Staffs, Daily Log Register) -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <a href="#/entry-exit-scanner" class="cr-card p-5 no-underline text-inherit group hover:border-emerald-500 transition">
            <div class="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl mb-3 group-hover:scale-110 transition">
              📷
            </div>
            <h3 class="font-bold text-base text-slate-900 dark:text-white mb-1">Pass Scanner</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Scan driver and staff pass QRs with auto-alternation check.</p>
          </a>

          <a href="#/info-scanner" class="cr-card p-5 no-underline text-inherit group hover:border-indigo-500 transition">
            <div class="w-12 h-12 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center text-2xl mb-3 group-hover:scale-110 transition">
              ℹ️
            </div>
            <h3 class="font-bold text-base text-slate-900 dark:text-white mb-1">Info QR Scanner</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Scan driver info QR to verify if van arrived, left, or not yet entered.</p>
          </a>

          <a href="#/working-staff" class="cr-card p-5 no-underline text-inherit group hover:border-emerald-500 transition">
            <div class="w-12 h-12 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-2xl mb-3 group-hover:scale-110 transition">
              👔
            </div>
            <h3 class="font-bold text-base text-slate-900 dark:text-white mb-1">Working Staffs</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">View all account-based gate staff, security personnel, and active operators.</p>
          </a>

          <a href="#/van-register" class="cr-card p-5 no-underline text-inherit group hover:border-amber-500 transition">
            <div class="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-2xl mb-3 group-hover:scale-110 transition">
              📋
            </div>
            <h3 class="font-bold text-base text-slate-900 dark:text-white mb-1">Daily Log Register</h3>
            <p class="text-xs text-slate-500 dark:text-slate-400">Separated audit logs for Drivers & Staff (Entry/Exit and Journeys).</p>
          </a>
        </div>

        <!-- Live Fleet Map Access Card for Gate Staff -->
        <a href="#/live-map" class="cr-card p-5 no-underline text-inherit border-2 border-emerald-200/80 dark:border-emerald-900/60 hover:border-emerald-500 transition group flex items-center justify-between shadow-sm hover:shadow-md bg-gradient-to-r from-emerald-50/60 via-white to-teal-50/40 dark:from-emerald-950/30 dark:via-slate-900 dark:to-teal-950/20">
          <div class="flex items-center gap-4">
            <div class="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-3xl group-hover:scale-110 transition shadow-sm shrink-0">
              🗺️
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h3 class="font-black text-base text-slate-900 dark:text-white">Live Driver Fleet Map</h3>
                <span class="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-black uppercase tracking-wider">Live GPS</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-400 mt-1">
                View real-time GPS location of every driver & transit van on the embedded campus map.
              </p>
            </div>
          </div>
          <div class="text-emerald-600 dark:text-emerald-400 font-black text-2xl group-hover:translate-x-1.5 transition ml-2">
            →
          </div>
        </a>

        <!-- Recent Activity Stream with Entity Filter Tabs -->
        <div class="cr-card p-4 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div class="flex items-center gap-2">
              <span class="text-xl">⏱️</span>
              <h2 class="font-bold text-base text-slate-900 dark:text-white">Recent Activity Stream</h2>
            </div>

            <!-- Quick Filter Tabs on Dashboard -->
            <div class="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold">
              <button type="button" id="dash-filter-all" class="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm transition">
                All
              </button>
              <button type="button" id="dash-filter-driver" class="px-2.5 py-1 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 transition">
                🚌 Drivers
              </button>
              <button type="button" id="dash-filter-staff" class="px-2.5 py-1 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 transition">
                👔 Staff
              </button>
            </div>

            <a href="#/van-register" class="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline">
              View Complete Register →
            </a>
          </div>

          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                  <th class="py-2.5 px-2">Time</th>
                  <th class="py-2.5 px-2">Entity</th>
                  <th class="py-2.5 px-2">Name</th>
                  <th class="py-2.5 px-2">Event</th>
                  <th class="py-2.5 px-2">Gate / Operator</th>
                </tr>
              </thead>
              <tbody id="dash-recent-tbody" class="divide-y divide-slate-100 dark:divide-slate-800">
                ${StaffHomePage.renderDashboardRows(logs, 'all')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  static renderDashboardRows(logs, filter) {
    let filtered = logs;
    if (filter === 'driver') {
      filtered = logs.filter(l => l.entity_type === 'van' || (l.driver_label && !l.driver_label.startsWith('Staff')));
    } else if (filter === 'staff') {
      filtered = logs.filter(l => l.entity_type === 'staff' || (l.driver_label && l.driver_label.startsWith('Staff')));
    }

    if (!filtered || filtered.length === 0) {
      if (window.CAMPUSRIDE_MOBILE_MODE) {
        return `<div class="py-8 text-center text-slate-400 text-xs">No activity logged yet today.</div>`;
      }
      return `<tr><td colspan="5" class="py-8 text-center text-slate-400">No activity logged yet today.</td></tr>`;
    }

    return filtered.slice(0, 10).map(l => {
      const isStaff = l.entity_type === 'staff' || (l.driver_label && l.driver_label.startsWith('Staff'));
      let badgeClass = 'cr-badge-pending';
      let badgeLabel = l.event_type.toUpperCase();

      if (l.event_type === 'entry') {
        badgeClass = 'cr-badge-approved';
        badgeLabel = '🟢 ENTRY';
      } else if (l.event_type === 'exit') {
        badgeClass = 'cr-badge-rejected';
        badgeLabel = '🟣 EXIT';
      } else if (l.event_type === 'journey_start') {
        badgeClass = 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300';
        badgeLabel = '🚀 JOURNEY START';
      } else if (l.event_type === 'journey_end') {
        badgeClass = 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300';
        badgeLabel = '🏁 JOURNEY END';
      }

      const timeStr = new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      if (window.CAMPUSRIDE_MOBILE_MODE) {
        return `
          <div class="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="cr-badge ${badgeClass} text-[10px]">${badgeLabel}</span>
              <span class="font-mono text-xs font-bold text-slate-600 dark:text-slate-300">${timeStr}</span>
            </div>
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-sm text-slate-900 dark:text-white truncate">${l.driver_name || (isStaff ? 'Staff Member' : 'Driver')}</div>
                <div class="text-[11px] text-slate-500 truncate">${l.scanned_by || 'Gate Staff'}</div>
              </div>
              <span class="px-2 py-0.5 rounded-md font-mono font-bold text-[10px] shrink-0 ${isStaff ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'}">
                ${l.driver_label || (isStaff ? 'Staff' : 'Vehicle')}
              </span>
            </div>
          </div>
        `;
      }

      return `
        <tr class="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition">
          <td class="py-3 px-2 font-mono font-medium text-slate-600 dark:text-slate-300">
            ${new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </td>
          <td class="py-3 px-2">
            <span class="px-2 py-0.5 rounded-md font-mono font-bold text-xs ${isStaff ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'}">
              ${l.driver_label || (isStaff ? 'Staff' : 'Vehicle')}
            </span>
          </td>
          <td class="py-3 px-2 font-bold text-slate-900 dark:text-white">
            ${l.driver_name || (isStaff ? 'Staff Member' : 'Driver')}
          </td>
          <td class="py-3 px-2">
            <span class="cr-badge ${badgeClass} text-[10px]">
              ${badgeLabel}
            </span>
          </td>
          <td class="py-3 px-2 text-slate-500">${l.scanned_by || 'Gate Staff'}</td>
        </tr>
      `;
    }).join('');
  }

  static attachEvents() {
    const btnAll = document.getElementById('dash-filter-all');
    const btnDriver = document.getElementById('dash-filter-driver');
    const btnStaff = document.getElementById('dash-filter-staff');
    const tbody = document.getElementById('dash-recent-tbody');

    const updateBtns = (active) => {
      const clsBase = window.CAMPUSRIDE_MOBILE_MODE ? 'py-1.5 rounded-lg' : 'px-2.5 py-1 rounded-lg';
      [btnAll, btnDriver, btnStaff].forEach(b => {
        if (b) b.className = `${clsBase} text-slate-600 dark:text-slate-400 hover:text-slate-900 transition`;
      });
      if (active) active.className = `${clsBase} bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm transition font-bold`;
    };

    if (btnAll) {
      btnAll.onclick = () => {
        updateBtns(btnAll);
        if (tbody) tbody.innerHTML = StaffHomePage.renderDashboardRows(StaffHomePage.dashboardLogs, 'all');
      };
    }

    if (btnDriver) {
      btnDriver.onclick = () => {
        updateBtns(btnDriver);
        if (tbody) tbody.innerHTML = StaffHomePage.renderDashboardRows(StaffHomePage.dashboardLogs, 'driver');
      };
    }

    if (btnStaff) {
      btnStaff.onclick = () => {
        updateBtns(btnStaff);
        if (tbody) tbody.innerHTML = StaffHomePage.renderDashboardRows(StaffHomePage.dashboardLogs, 'staff');
      };
    }
  }
}

window.StaffHomePage = StaffHomePage;
