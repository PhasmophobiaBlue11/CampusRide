// CampusRide — Master Administrator Portal
// Strictly 3 Dedicated Works as per Administrator Specification:
// 1. Create and Delete the single common Staff account (with username, password, and 4-digit PIN)
// 2. See how many devices are connected to the Staff account
// 3. See the Daily Log register like staff
class AdminDashboardPage {
  static currentLogs = [];
  static activeFilter = 'all'; // 'all' | 'driver' | 'staff'
  static activeCategory = 'all'; // 'all' | 'entry_exit' | 'journey'
  static selectedDate = new Date().toISOString().slice(0, 10);
  static searchQuery = '';
  static loadSeq = 0;
  static displayLimit = 60;
  static mobileTab = 'access'; // 'access' | 'logs'

  static async render(user) {
    let staffData = { exists: false, staff: null, connectedDevices: 0 };
    let logs = [];
    let stats = { entry: 0, exit: 0, inside: 0, driver: { inside: 0, entry: 0, exit: 0 }, staff: { inside: 0, entry: 0, exit: 0 } };
    let reviewsData = { reviews: [], total: 0, avgRating: 0 };

    try {
      const [staffRes, logsRes, reviewsRes] = await Promise.all([
        window.api.request('/api/admin/staff-account').catch(() => ({ exists: false, staff: null, connectedDevices: 0 })),
        window.api.request(`/api/logs?date=${AdminDashboardPage.selectedDate}&limit=2500`).catch(() => ({ logs: [], stats })),
        window.api.request('/api/admin/reviews').catch(() => ({ reviews: [], total: 0, avgRating: 0 }))
      ]);

      staffData = staffRes;
      logs = logsRes.logs || [];
      stats = logsRes.stats || stats;
      reviewsData = reviewsRes || reviewsData;
      AdminDashboardPage.currentLogs = logs;
    } catch (err) {
      console.warn('Admin dashboard load error:', err.message);
    }

    const escRev = (str) => String(str || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const renderReviewsSection = (compact = false) => {
      const revList = reviewsData.reviews || [];
      const avg = reviewsData.avgRating || 0;
      const roleBadge = (r) => {
        if (r === 'driver') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">🚌 Driver</span>';
        if (r === 'staff') return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">👔 Staff</span>';
        return '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300">👨‍👩‍👧 Parent</span>';
      };
      return `
        <div class="cr-card ${compact ? 'p-4' : 'p-6'} space-y-3 border-amber-200/80 dark:border-amber-900/40">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-black ${compact ? 'text-sm' : 'text-lg'} text-slate-900 dark:text-white flex items-center gap-2">
                <span>⭐</span> User Reviews & Suggestions
              </h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">Feedback submitted by Parents, Drivers, and Gate Staff.</p>
            </div>
            <div class="flex items-center gap-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 px-3 py-1.5 rounded-2xl">
              <span class="text-amber-500 text-sm">⭐</span>
              <span class="text-sm font-black text-amber-700 dark:text-amber-300">${revList.length > 0 ? avg.toFixed(1) : '—'} / 5.0</span>
              <span id="admin-reviews-count-badge" class="text-[11px] font-bold text-slate-500 dark:text-slate-400">(${revList.length})</span>
            </div>
          </div>

          <div id="admin-reviews-list" class="space-y-2 max-h-96 overflow-y-auto pr-1">
            ${revList.length === 0 ? `
              <div class="text-center py-6 text-xs text-slate-400">
                No user reviews or suggestions submitted yet.
              </div>
            ` : revList.map(r => {
              const stars = '★'.repeat(Math.max(1, Math.min(5, Number(r.rating) || 5))) + '☆'.repeat(Math.max(0, 5 - (Number(r.rating) || 5)));
              const dt = r.created_at ? new Date(r.created_at).toLocaleDateString() : '';
              return `
                <div class="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 flex items-start justify-between gap-3" data-review-card="${escRev(r.id)}">
                  <div class="space-y-1 min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-bold text-xs text-slate-900 dark:text-white">${escRev(r.user_name || 'User')}</span>
                      ${roleBadge(r.user_role)}
                      <span class="text-amber-400 text-xs tracking-wider font-bold">${stars}</span>
                      <span class="text-[10px] text-slate-400">${escRev(dt)}</span>
                    </div>
                    ${r.comment ? `<p class="text-xs text-slate-600 dark:text-slate-300 break-words">${escRev(r.comment)}</p>` : `<p class="text-[11px] italic text-slate-400">No written comment</p>`}
                  </div>
                  <button type="button" class="admin-delete-review-btn text-xs text-slate-400 hover:text-rose-600 p-1 cursor-pointer shrink-0" data-review-id="${escRev(r.id)}" title="Delete review">🗑️</button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    };

    const driverInside = stats.driver ? (stats.driver.inside || 0) : Math.max(0, (stats.entry || 0) - (stats.exit || 0));
    const staffInside = stats.staff ? (stats.staff.inside || 0) : 0;
    const currentlyInside = driverInside + staffInside;

    if (window.CAMPUSRIDE_MOBILE_MODE) {
      const mTab = AdminDashboardPage.mobileTab || 'access';
      return `
        <div class="space-y-3 animate-fade-in-up">
          <!-- Mobile Top Segmented Switcher -->
          <div class="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700">
            <button type="button" id="admin-mobile-tab-access" class="py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${mTab === 'access' ? 'bg-purple-700 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
              <span>🛡️</span><span>Staff & Devices</span>
            </button>
            <button type="button" id="admin-mobile-tab-logs" class="py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${mTab === 'logs' ? 'bg-purple-700 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
              <span>📋</span><span id="admin-mobile-logs-label">Daily Logs (${logs.length})</span>
            </button>
          </div>

          <!-- MOBILE PANE 1: STAFF ACCESS & CONNECTED DEVICES -->
          <div id="admin-mobile-pane-access" class="${mTab === 'access' ? '' : 'hidden '}space-y-3">
            <!-- Connected Devices Live Card -->
            <div class="bg-gradient-to-r from-purple-900 via-indigo-900 to-slate-900 text-white p-4 rounded-2xl shadow-lg flex items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <div class="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl shrink-0">📱</div>
                <div>
                  <div class="text-[10px] font-bold uppercase tracking-wider text-purple-200 flex items-center gap-1.5">
                    <span class="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                    <span>Connected Staff Devices</span>
                  </div>
                  <div class="flex items-baseline gap-2 mt-0.5">
                    <span id="admin-connected-devices-count" class="text-3xl font-black">${staffData.connectedDevices || 0}</span>
                    <span class="text-xs text-purple-200">active</span>
                  </div>
                </div>
              </div>
              <button type="button" id="admin-refresh-devices-btn" class="px-3.5 py-2.5 rounded-xl bg-white/15 active:scale-95 text-white text-xs font-bold border border-white/20 flex items-center gap-1.5 shrink-0">
                <span>🔄</span><span>Ping</span>
              </button>
            </div>

            <!-- Common Staff Account Mobile Card -->
            <div class="cr-card p-4 space-y-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div class="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 class="text-base font-black text-slate-900 dark:text-white">Common Staff Account</h2>
                  <p class="text-[11px] text-slate-500">Shared gate & staff credentials</p>
                </div>
                <span class="text-[11px] font-bold px-2.5 py-1 rounded-full ${staffData.exists ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'}">
                  ${staffData.exists ? '● Active' : '○ None'}
                </span>
              </div>

              ${staffData.exists && staffData.staff ? `
                <div class="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div class="flex items-center justify-between">
                    <div>
                      <span class="text-[10px] text-slate-400 uppercase font-bold block">Username</span>
                      <span class="font-mono font-black text-lg text-blue-600 dark:text-blue-400">@${staffData.staff.username}</span>
                    </div>
                    <div class="text-right">
                      <span class="text-[10px] text-slate-400 uppercase font-bold block">4-Digit PIN</span>
                      <div class="flex items-center gap-2 justify-end">
                        <span id="admin-staff-pin-display" class="font-mono font-black text-lg text-slate-900 dark:text-white tracking-widest">••••</span>
                        <button type="button" id="admin-toggle-pin-btn" class="text-xs font-bold text-blue-600 dark:text-blue-400 px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50" data-pin="${staffData.staff.pin}">
                          Show
                        </button>
                      </div>
                    </div>
                  </div>
                  <div class="text-[11px] text-slate-500 flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-700">
                    <span>${staffData.staff.displayName || 'Campus Staff Desk'}</span>
                    <span>${new Date(staffData.staff.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <details class="text-xs">
                  <summary class="font-bold text-blue-600 dark:text-blue-400 py-2 cursor-pointer">
                    ✏️ Edit Credentials / Reset PIN
                  </summary>
                  <form id="admin-update-staff-form" class="mt-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 space-y-3">
                    <div>
                      <label class="block font-semibold mb-1">Username</label>
                      <input type="text" id="admin-edit-staff-username" required class="cr-input" value="${staffData.staff.username}" />
                    </div>
                    <div>
                      <label class="block font-semibold mb-1">New Password</label>
                      <div class="relative flex items-center">
                        <input type="password" id="admin-edit-staff-password" required minlength="4" class="cr-input pr-11" placeholder="Enter new password" />
                        <button type="button" id="toggle-admin-edit-password" class="absolute right-2.5 p-1.5 text-sm">👁️</button>
                      </div>
                    </div>
                    <div>
                      <label class="block font-semibold mb-1">4-Digit Security PIN</label>
                      <div class="relative flex items-center">
                        <input type="password" id="admin-edit-staff-pin" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" class="cr-input font-mono font-bold tracking-widest text-center pr-11" value="${staffData.staff.pin || ''}" />
                        <button type="button" id="toggle-admin-edit-pin" class="absolute right-2.5 p-1.5 text-sm">👁️</button>
                      </div>
                    </div>
                    <button type="submit" id="admin-save-staff-btn" class="cr-btn cr-btn-primary w-full font-bold">
                      Save Credentials
                    </button>
                  </form>
                </details>

                <button type="button" id="admin-delete-staff-btn" class="cr-btn cr-btn-destructive w-full font-bold shadow-sm">
                  🗑️ Delete Staff Account & Disconnect All
                </button>
              ` : `
                <form id="admin-create-staff-form" class="space-y-3 text-xs">
                  <div class="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-900/50 text-slate-700 dark:text-slate-300">
                    ⚠️ No common staff account exists. Create one below for all gate staff & teachers.
                  </div>
                  <div>
                    <label class="block font-semibold mb-1">Staff Username</label>
                    <input type="text" id="admin-new-staff-username" required minlength="3" class="cr-input" placeholder="e.g. Staff2026" />
                  </div>
                  <div>
                    <label class="block font-semibold mb-1">Password</label>
                    <div class="relative flex items-center">
                      <input type="password" id="admin-new-staff-password" required minlength="4" class="cr-input pr-11" placeholder="••••••••" />
                      <button type="button" id="toggle-admin-new-password" class="absolute right-2.5 p-1.5 text-sm">👁️</button>
                    </div>
                  </div>
                  <div>
                    <label class="block font-semibold mb-1">4-Digit PIN</label>
                    <div class="relative flex items-center">
                      <input type="password" id="admin-new-staff-pin" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" class="cr-input font-mono font-bold tracking-widest text-center pr-11" placeholder="••••" />
                      <button type="button" id="toggle-admin-new-pin" class="absolute right-2.5 p-1.5 text-sm">👁️</button>
                    </div>
                  </div>
                  <button type="submit" id="admin-create-staff-submit-btn" class="cr-btn cr-btn-primary w-full font-bold shadow-md">
                    ➕ Create Common Staff Account
                  </button>
                </form>
              `}
            </div>
            ${renderReviewsSection(true)}
          </div>

          <!-- MOBILE PANE 2: DAILY LOG FEED (COMPACT FILTER AT TOP + ZERO SCROLL BLOCKERS) -->
          <div id="admin-mobile-pane-logs" class="${mTab === 'logs' ? '' : 'hidden '}space-y-2.5">
            <!-- Date, Search & Filter Card Right at Top -->
            <div class="cr-card p-3 space-y-2 bg-white dark:bg-slate-900">
              <div class="flex items-center gap-2">
                <input type="date" id="admin-log-date-picker" class="cr-input flex-1 font-bold text-xs" value="${AdminDashboardPage.selectedDate}" />
                <button type="button" id="admin-refresh-all-btn" class="cr-btn cr-btn-secondary px-3 shrink-0" title="Refresh">🔄</button>
              </div>
              <div class="relative flex items-center">
                <span class="absolute left-3 text-slate-400 text-xs pointer-events-none">🔍</span>
                <input type="text" id="admin-log-search-input" class="cr-input pl-8 pr-8 w-full text-xs" placeholder="Search driver, staff name, or plate..." value="${AdminDashboardPage.searchQuery || ''}" autocomplete="off" />
                <button type="button" id="admin-log-search-clear" class="${AdminDashboardPage.searchQuery ? '' : 'hidden '}absolute right-2 p-1 text-xs font-bold text-slate-400 hover:text-rose-500">✕</button>
              </div>
              <div class="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-[11px] font-bold">
                <button type="button" id="admin-log-filter-all" class="py-1.5 rounded-lg ${AdminDashboardPage.activeFilter === 'all' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'}">All (${logs.length})</button>
                <button type="button" id="admin-log-filter-driver" class="py-1.5 rounded-lg ${AdminDashboardPage.activeFilter === 'driver' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'}">🚌 Vans</button>
                <button type="button" id="admin-log-filter-staff" class="py-1.5 rounded-lg ${AdminDashboardPage.activeFilter === 'staff' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'}">👔 Staff</button>
                <button type="button" id="admin-log-filter-visitor" class="py-1.5 rounded-lg ${AdminDashboardPage.activeFilter === 'visitor' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500'}">🚗 Visitors</button>
              </div>
              <div class="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                <button type="button" id="admin-delete-day-driver-logs-btn" class="py-2 px-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-[11px] font-bold flex items-center justify-center gap-1">
                  <span>📅</span><span>Delete Day Driver Logs</span>
                </button>
                <button type="button" id="admin-delete-day-staff-logs-btn" class="py-2 px-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-[11px] font-bold flex items-center justify-center gap-1">
                  <span>📅</span><span>Delete Day Staff Logs</span>
                </button>
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <button type="button" id="admin-delete-all-driver-logs-btn" class="py-2 px-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-[11px] font-black flex items-center justify-center gap-1">
                  <span>🗑️</span><span>Delete All Driver Logs</span>
                </button>
                <button type="button" id="admin-delete-all-staff-logs-btn" class="py-2 px-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 text-[11px] font-black flex items-center justify-center gap-1">
                  <span>🗑️</span><span>Delete All Staff Logs</span>
                </button>
              </div>
              <button type="button" id="admin-download-logs-btn" class="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer shadow-sm">
                <span>📥</span><span>Download Logs (CSV Backup)</span>
              </button>
            </div>

            <!-- Stacked Mobile Log Cards -->
            <div id="admin-logs-tbody" class="space-y-2 pb-4">
              ${AdminDashboardPage.renderLogRows(logs, AdminDashboardPage.activeFilter)}
            </div>
          </div>
        </div>
      `;
    }

    return `
      <div class="max-w-6xl mx-auto px-4 py-6 space-y-6 animate-fade-in-up">
        
        <!-- Header Banner -->
        <div class="bg-gradient-to-r from-purple-950 via-indigo-900 to-slate-900 text-white p-6 sm:p-8 rounded-3xl shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div class="space-y-1">
            <div class="flex items-center gap-2">
              <span class="text-[11px] font-bold uppercase tracking-wider bg-purple-500/30 px-3 py-0.5 rounded-full border border-purple-400/30">
                Master Administrator
              </span>
              <span class="text-xs text-purple-200">Parth • Admin2026</span>
            </div>
            <h1 class="text-2xl sm:text-3xl font-black tracking-tight">System Administrator Console</h1>
            <p class="text-xs sm:text-sm text-purple-200 max-w-xl leading-relaxed">
              Unified administration: Manage common staff access, monitor connected devices, and audit daily gate logs.
            </p>
          </div>
          <div class="flex items-center gap-2 self-start sm:self-auto shrink-0">
            <button type="button" id="admin-refresh-all-btn" class="cr-btn bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs py-2 px-3.5 rounded-xl font-bold transition flex items-center gap-1.5 cursor-pointer">
              <span>🔄</span> <span>Refresh State</span>
            </button>
          </div>
        </div>

        <!-- 3 DEDICATED WORKS GRID -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">

          <!-- ==================================================== -->
          <!-- WORK 1: Common Staff Account Management (Cols 1-7)    -->
          <!-- ==================================================== -->
          <div class="lg:col-span-7 cr-card p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 shadow-sm">
            <div class="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div class="flex items-center gap-2.5">
                <div class="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center text-xl font-bold">
                  👔
                </div>
                <div>
                  <h2 class="text-base font-black text-slate-900 dark:text-white">1. Common Staff Account</h2>
                  <p class="text-xs text-slate-500 dark:text-slate-400">Single shared account used by all gate staff & teachers.</p>
                </div>
              </div>
              <span class="text-xs font-bold px-2.5 py-1 rounded-full ${staffData.exists ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'}">
                ${staffData.exists ? '● Active Account' : '○ Not Created'}
              </span>
            </div>

            ${staffData.exists && staffData.staff ? `
              <!-- Active Staff Account Details -->
              <div class="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span class="text-slate-400 text-[11px] block">Username</span>
                    <span class="font-mono font-bold text-base text-blue-600 dark:text-blue-400">@${staffData.staff.username}</span>
                  </div>
                  <div>
                    <span class="text-slate-400 text-[11px] block">4-Digit Security PIN (Quick Unlock)</span>
                    <div class="flex items-center gap-2 mt-0.5">
                      <span id="admin-staff-pin-display" class="font-mono font-black text-base text-slate-900 dark:text-white tracking-widest">••••</span>
                      <button type="button" id="admin-toggle-pin-btn" class="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer" data-pin="${staffData.staff.pin}">
                        Show PIN
                      </button>
                    </div>
                  </div>
                  <div>
                    <span class="text-slate-400 text-[11px] block">Account Designation</span>
                    <span class="font-bold text-slate-800 dark:text-slate-200">${staffData.staff.displayName || 'Campus Staff Desk'}</span>
                  </div>
                  <div>
                    <span class="text-slate-400 text-[11px] block">Created Date</span>
                    <span class="font-medium text-slate-600 dark:text-slate-300">${new Date(staffData.staff.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <div class="pt-3 border-t border-slate-200 dark:border-slate-700/60 flex items-center justify-between gap-3">
                  <p class="text-[11px] text-slate-500">
                    All gate staff log in using these credentials and unlock on their phones using the 4-digit PIN.
                  </p>
                  <button type="button" id="admin-delete-staff-btn" class="cr-btn cr-btn-destructive text-xs py-2 px-3 font-bold whitespace-nowrap cursor-pointer shadow-sm">
                    🗑️ Delete Account
                  </button>
                </div>
              </div>

              <!-- Update Existing Account Form (Collapsible) -->
              <details class="text-xs group">
                <summary class="font-bold text-blue-600 dark:text-blue-400 cursor-pointer select-none hover:underline py-1">
                  ✏️ Edit Staff Account Credentials / Reset PIN
                </summary>
                <form id="admin-update-staff-form" class="mt-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
                  <div>
                    <label class="block font-semibold mb-1">Username</label>
                    <input type="text" id="admin-edit-staff-username" required class="cr-input" value="${staffData.staff.username}" />
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label class="block font-semibold mb-1">New Password</label>
                      <div class="relative flex items-center">
                        <input type="password" id="admin-edit-staff-password" required minlength="4" class="cr-input pr-10" placeholder="Enter new password" />
                        <button type="button" id="toggle-admin-edit-password" class="absolute right-2.5 p-1 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer select-none" title="Toggle password visibility">
                          👁️
                        </button>
                      </div>
                    </div>
                    <div>
                      <label class="block font-semibold mb-1">4-Digit Security PIN</label>
                      <div class="relative flex items-center">
                        <input type="password" id="admin-edit-staff-pin" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" class="cr-input font-mono font-bold tracking-widest text-center pr-10" value="${staffData.staff.pin || ''}" />
                        <button type="button" id="toggle-admin-edit-pin" class="absolute right-2.5 p-1 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer select-none" title="Toggle PIN visibility">
                          👁️
                        </button>
                      </div>
                    </div>
                  </div>
                  <button type="submit" id="admin-save-staff-btn" class="cr-btn cr-btn-primary w-full py-2 font-bold cursor-pointer shadow-sm">
                    Save Updated Credentials
                  </button>
                </form>
              </details>
            ` : `
              <!-- Create Single Staff Account Form -->
              <form id="admin-create-staff-form" class="space-y-3.5 text-xs">
                <div class="p-3 bg-amber-50 dark:bg-amber-950/30 rounded-xl border border-amber-200 dark:border-amber-900/50 text-slate-700 dark:text-slate-300">
                  ⚠️ No common staff account exists. Create one below. All teachers and security staff will share this single account.
                </div>

                <div>
                  <label class="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Staff Username</label>
                  <input type="text" id="admin-new-staff-username" required minlength="3" class="cr-input" placeholder="e.g. Staff2026 or campus_staff" />
                  <p class="text-[10px] text-slate-400 mt-0.5">Used by all staff members to log in.</p>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Account Password</label>
                    <div class="relative flex items-center">
                      <input type="password" id="admin-new-staff-password" required minlength="4" class="cr-input pr-10" placeholder="••••••••" />
                      <button type="button" id="toggle-admin-new-password" class="absolute right-2.5 p-1 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer select-none" title="Toggle password visibility">
                        👁️
                      </button>
                    </div>
                  </div>
                  <div>
                    <label class="block font-semibold text-slate-700 dark:text-slate-300 mb-1">4-Digit Security PIN</label>
                    <div class="relative flex items-center">
                      <input type="password" id="admin-new-staff-pin" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" class="cr-input font-mono font-bold tracking-widest text-center pr-10" placeholder="••••" />
                      <button type="button" id="toggle-admin-new-pin" class="absolute right-2.5 p-1 text-sm text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer select-none" title="Toggle PIN visibility">
                        👁️
                      </button>
                    </div>
                    <p class="text-[10px] text-slate-400 mt-0.5">Used for quick phone unlocking.</p>
                  </div>
                </div>

                <button type="submit" id="admin-create-staff-submit-btn" class="cr-btn cr-btn-primary w-full py-2.5 font-bold cursor-pointer shadow-md mt-2">
                  ➕ Create Common Staff Account
                </button>
              </form>
            `}
          </div>

          <!-- ==================================================== -->
          <!-- WORK 2: Connected Devices Counter (Cols 8-12)         -->
          <!-- ==================================================== -->
          <div class="lg:col-span-5 cr-card p-5 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div class="flex items-center gap-2.5">
                  <div class="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center text-xl font-bold">
                    📱
                  </div>
                  <div>
                    <h2 class="text-base font-black text-slate-900 dark:text-white">2. Connected Devices</h2>
                    <p class="text-xs text-slate-500 dark:text-slate-400">Active staff phone sessions.</p>
                  </div>
                </div>
                <button type="button" id="admin-refresh-devices-btn" class="text-xs font-bold text-purple-600 dark:text-purple-400 hover:underline cursor-pointer flex items-center gap-1">
                  <span>🔄</span> <span>Live Ping</span>
                </button>
              </div>

              <!-- Prominent Counter Display -->
              <div class="mt-6 text-center py-6 px-4 rounded-3xl bg-gradient-to-tr from-purple-500/10 via-indigo-500/5 to-transparent border border-purple-200/60 dark:border-purple-800/40">
                <div class="text-[11px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center justify-center gap-1.5 mb-1">
                  <span class="w-2 h-2 rounded-full bg-purple-500 animate-ping"></span>
                  <span>Active Device Sessions</span>
                </div>
                <div id="admin-connected-devices-count" class="text-5xl font-black text-slate-900 dark:text-white tracking-tight">
                  ${staffData.connectedDevices || 0}
                </div>
                <div class="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2">
                  ${staffData.connectedDevices === 1 ? '1 device currently connected' : `${staffData.connectedDevices || 0} devices currently connected`}
                </div>
              </div>
            </div>

            <div class="text-[11px] text-slate-400 bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl border border-slate-200 dark:border-slate-700/50">
              💡 Deleting the staff account from Work 1 will immediately terminate all ${staffData.connectedDevices || 0} active sessions across all devices.
            </div>
          </div>

        </div>

        <!-- ==================================================== -->
        <!-- WORK 3: Daily Logs Viewer (Identical to Staff Logs)   -->
        <!-- ==================================================== -->
        <div id="admin-daily-logs-card" class="cr-card p-4 sm:p-6 space-y-4 border border-slate-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
          
          <!-- Section Title & Filter Bar -->
          <div class="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div class="flex items-center gap-2.5">
              <div class="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center text-xl font-bold">
                📋
              </div>
              <div>
                <h2 class="text-base font-black text-slate-900 dark:text-white">3. Daily Log Register</h2>
                <p class="text-xs text-slate-500 dark:text-slate-400">Complete transit audit trail for Vans, Drivers & Staff.</p>
              </div>
            </div>

            <!-- Date Picker, Search & Filter Controls -->
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative flex items-center min-w-[210px]">
                <span class="absolute left-3 text-slate-400 text-xs pointer-events-none">🔍</span>
                <input type="text" id="admin-log-search-input" class="cr-input text-xs py-1.5 pl-8 pr-7 w-full" placeholder="Search driver, staff, plate..." value="${AdminDashboardPage.searchQuery || ''}" autocomplete="off" />
                <button type="button" id="admin-log-search-clear" class="${AdminDashboardPage.searchQuery ? '' : 'hidden '}absolute right-2 p-1 text-xs font-bold text-slate-400 hover:text-rose-500 cursor-pointer">✕</button>
              </div>
              <input type="date" id="admin-log-date-picker" class="cr-input text-xs py-1.5 px-3 max-w-[150px] font-bold" value="${AdminDashboardPage.selectedDate}" />
              
              <!-- Entity Filter Tabs -->
              <div class="flex items-center p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-bold">
                <button type="button" id="admin-log-filter-all" class="px-2.5 py-1 rounded-lg ${AdminDashboardPage.activeFilter === 'all' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-900'}">
                  All (${logs.length})
                </button>
                <button type="button" id="admin-log-filter-driver" class="px-2.5 py-1 rounded-lg ${AdminDashboardPage.activeFilter === 'driver' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-900'}">
                  🚌 Drivers
                </button>
                <button type="button" id="admin-log-filter-staff" class="px-2.5 py-1 rounded-lg ${AdminDashboardPage.activeFilter === 'staff' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-900'}">
                  👔 Staff
                </button>
                <button type="button" id="admin-log-filter-visitor" class="px-2.5 py-1 rounded-lg ${AdminDashboardPage.activeFilter === 'visitor' ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 hover:text-slate-900'}">
                  🚗 Visitors
                </button>
              </div>
              <button type="button" id="admin-download-logs-btn" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer transition flex items-center gap-1 shadow-sm">
                <span>📥</span><span>Download Logs</span>
              </button>
              <button type="button" id="admin-delete-day-driver-logs-btn" class="px-2.5 py-1.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-xs font-bold cursor-pointer transition">
                📅 Delete Day Driver Logs
              </button>
              <button type="button" id="admin-delete-day-staff-logs-btn" class="px-2.5 py-1.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50 text-xs font-bold cursor-pointer transition">
                📅 Delete Day Staff Logs
              </button>
              <button type="button" id="admin-delete-all-driver-logs-btn" class="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 text-xs font-bold cursor-pointer transition">
                🗑️ Delete All Driver Logs
              </button>
              <button type="button" id="admin-delete-all-staff-logs-btn" class="px-2.5 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50 text-xs font-bold cursor-pointer transition">
                🗑️ Delete All Staff Logs
              </button>
            </div>
          </div>

          <!-- Transit Stats Summary -->
          <div class="grid grid-cols-3 divide-x divide-slate-100 dark:divide-slate-800 text-center py-2 bg-slate-50 dark:bg-slate-800/40 rounded-2xl border border-slate-100 dark:border-slate-800">
            <div class="px-2">
              <div class="text-[11px] font-bold uppercase text-emerald-600 dark:text-emerald-400">🟢 In Campus</div>
              <div id="admin-stat-inside" class="text-2xl font-black text-slate-900 dark:text-white mt-0.5">${currentlyInside}</div>
            </div>
            <div class="px-2">
              <div class="text-[11px] font-bold uppercase text-blue-600 dark:text-blue-400">🔵 Gate Entries</div>
              <div id="admin-stat-entry" class="text-2xl font-black text-blue-600 dark:text-blue-400 mt-0.5">${stats.entry || 0}</div>
            </div>
            <div class="px-2">
              <div class="text-[11px] font-bold uppercase text-purple-600 dark:text-purple-400">🟣 Gate Exits</div>
              <div id="admin-stat-exit" class="text-2xl font-black text-purple-600 dark:text-purple-400 mt-0.5">${stats.exit || 0}</div>
            </div>
          </div>

          <!-- Logs Table -->
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead>
                <tr class="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase text-[10px] tracking-wider">
                  <th class="py-2.5 px-3">Time</th>
                  <th class="py-2.5 px-3">Entity</th>
                  <th class="py-2.5 px-3">Name / Label</th>
                  <th class="py-2.5 px-3">Vehicle Plate</th>
                  <th class="py-2.5 px-3">Event</th>
                  <th class="py-2.5 px-3">Gate Operator</th>
                  <th class="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody id="admin-logs-tbody" class="divide-y divide-slate-100 dark:divide-slate-800">
                ${AdminDashboardPage.renderLogRows(logs, AdminDashboardPage.activeFilter)}
              </tbody>
            </table>
          </div>

        </div>

        ${renderReviewsSection(false)}

      </div>
    `;
  }

  static renderLogRows(logs, filter, searchQuery = AdminDashboardPage.searchQuery || '') {
    let filtered = logs || [];
    if (filter === 'driver') {
      filtered = filtered.filter(l => l.entity_type === 'van' || (l.driver_label && !l.driver_label.startsWith('Staff')));
    } else if (filter === 'staff') {
      filtered = filtered.filter(l => l.entity_type === 'staff' || (l.driver_label && l.driver_label.startsWith('Staff')));
    } else if (filter === 'visitor') {
      filtered = filtered.filter(l => l.entity_type === 'visitor' || (l.driver_id && String(l.driver_id).startsWith('visitor_')));
    }

    const q = (searchQuery || '').trim().toLowerCase();
    if (q) {
      filtered = filtered.filter(l =>
        (l.driver_name && l.driver_name.toLowerCase().includes(q)) ||
        (l.driver_label && l.driver_label.toLowerCase().includes(q)) ||
        (l.van_no && l.van_no.toLowerCase().includes(q)) ||
        (l.scanned_by && l.scanned_by.toLowerCase().includes(q)) ||
        (l.event_type && l.event_type.toLowerCase().includes(q))
      );
    }

    if (!filtered || filtered.length === 0) {
      if (window.CAMPUSRIDE_MOBILE_MODE) {
        return `<div class="cr-card p-8 text-center text-slate-400 text-xs">No logs found for this date.</div>`;
      }
      return `<tr><td colspan="7" class="py-8 text-center text-slate-400">No logs found for this date.</td></tr>`;
    }

    const visible = filtered.slice(0, AdminDashboardPage.displayLimit);
    const remainingCount = Math.max(0, filtered.length - visible.length);

    let html = visible.map(l => {
      const isStaff = l.entity_type === 'staff' || (l.driver_label && l.driver_label.startsWith('Staff'));
      let badgeClass = 'cr-badge-pending';
      let badgeLabel = l.event_type.toUpperCase();

      if (l.event_type === 'entry') {
        badgeClass = 'cr-badge-approved';
        badgeLabel = '🟢 ENTRY';
      } else if (l.event_type === 'exit') {
        badgeClass = 'cr-badge-rejected';
        badgeLabel = '🔴 EXIT';
      }

      const timeStr = l.timestamp ? new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--:--';

      if (window.CAMPUSRIDE_MOBILE_MODE) {
        return `
          <div class="cr-card p-3.5 bg-white dark:bg-slate-900 space-y-2 border-l-4 ${isStaff ? 'border-l-emerald-500' : 'border-l-amber-500'}">
            <div class="flex items-center justify-between gap-2">
              <span class="cr-badge ${badgeClass} text-[10px] font-black">${badgeLabel}</span>
              <span class="font-mono text-xs font-bold text-slate-700 dark:text-slate-200">${timeStr}</span>
            </div>
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="font-bold text-sm text-slate-900 dark:text-white truncate">${l.driver_name || l.driver_label}</div>
                <div class="text-[11px] text-slate-500 font-mono truncate">${l.driver_label || ''} ${l.van_no ? `• ${l.van_no}` : ''}</div>
              </div>
              <span class="px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${isStaff ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'}">
                ${isStaff ? '👔 Staff' : '🚌 Van'}
              </span>
            </div>
            <div class="text-[11px] text-slate-400 pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span class="truncate">Operator: <b class="text-slate-600 dark:text-slate-300">${l.scanned_by || 'Gate Staff'}</b></span>
              <button type="button" class="admin-delete-log-btn px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-[11px] font-bold border border-rose-200 dark:border-rose-900/40 shrink-0" data-log-id="${l.id}" data-log-name="${(l.driver_name || l.driver_label || 'Log').replace(/"/g, '&quot;')}">
                🗑️ Delete
              </button>
            </div>
          </div>
        `;
      }

      return `
        <tr class="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
          <td class="py-2.5 px-3 font-mono text-[11px] text-slate-500">${timeStr}</td>
          <td class="py-2.5 px-3">
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${isStaff ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'}">
              <span>${isStaff ? '👔' : '🚌'}</span>
              <span>${isStaff ? 'Staff' : 'Driver'}</span>
            </span>
          </td>
          <td class="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
            ${l.driver_name || l.driver_label}
            <div class="text-[10px] text-slate-400 font-normal font-mono">${l.driver_label}</div>
          </td>
          <td class="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 font-bold">
            ${l.van_no || 'Staff Pass'}
          </td>
          <td class="py-2.5 px-3">
            <span class="cr-badge ${badgeClass} text-[10px] font-black">${badgeLabel}</span>
          </td>
          <td class="py-2.5 px-3 text-slate-500 text-[11px]">${l.scanned_by || 'Gate Staff'}</td>
          <td class="py-2.5 px-3 text-right">
            <button type="button" class="admin-delete-log-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 text-[11px] font-bold border border-rose-200 dark:border-rose-900/40 cursor-pointer transition" data-log-id="${l.id}" data-log-name="${(l.driver_name || l.driver_label || 'Log').replace(/"/g, '&quot;')}" title="Delete this log">
              <span>🗑️</span><span>Delete</span>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    if (remainingCount > 0) {
      if (window.CAMPUSRIDE_MOBILE_MODE) {
        html += `
          <button type="button" id="admin-load-more-logs-btn" class="w-full py-3 px-4 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700">
            ⬇️ Show 80 More Logs (${remainingCount} remaining)
          </button>
        `;
      } else {
        html += `
          <tr>
            <td colspan="7" class="py-4 text-center">
              <button type="button" id="admin-load-more-logs-btn" class="cr-btn cr-btn-secondary text-xs py-2 px-5 font-bold cursor-pointer">
                ⬇️ Show 80 More Logs (${remainingCount} remaining)
              </button>
            </td>
          </tr>
        `;
      }
    }

    return html;
  }

  static bindLoadMore() {
    const btn = document.getElementById('admin-load-more-logs-btn');
    if (btn) {
      btn.onclick = () => {
        AdminDashboardPage.displayLimit += 80;
        const tb = document.getElementById('admin-logs-tbody');
        if (tb) {
          tb.innerHTML = AdminDashboardPage.renderLogRows(AdminDashboardPage.currentLogs, AdminDashboardPage.activeFilter, AdminDashboardPage.searchQuery);
          AdminDashboardPage.bindLoadMore();
        }
      };
    }
  }

  static async downloadLogsCsv(btn = null) {
    const orig = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Downloading...'; }
    try {
      const token = (window.api && window.api.token) || localStorage.getItem('campusride_token') || '';
      const res = await fetch('/api/admin/logs-export', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Could not export logs');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `campusride_logs_${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      window.showToast('✓ Logs downloaded & backup recorded!', 'success');
      return true;
    } catch (err) {
      window.showToast(err.message || 'Download failed', 'error');
      return false;
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = orig; }
    }
  }

  static async checkRetentionWarning() {
    try {
      const st = await window.api.request('/api/admin/log-retention-status');
      if (!st || !st.needsBackupDownload) return;
      if (document.getElementById('admin-retention-warn-modal')) return;

      const modal = document.createElement('div');
      modal.id = 'admin-retention-warn-modal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:9995;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(2,6,23,0.78);backdrop-filter:blur(6px);';
      const isDark = document.documentElement.classList.contains('dark');
      modal.innerHTML = `
        <div style="width:100%;max-width:440px;border-radius:20px;padding:22px;background:${isDark ? '#0f172a' : '#ffffff'};color:${isDark ? '#f8fafc' : '#0f172a'};border:1px solid ${isDark ? '#334155' : '#e2e8f0'};box-shadow:0 24px 60px rgba(0,0,0,0.45);" class="space-y-4">
          <div class="flex items-center gap-3">
            <span class="w-11 h-11 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-2xl shrink-0">⚠️</span>
            <div>
              <h3 class="font-black text-base">3-Month Log Backup Reminder</h3>
              <p class="text-xs text-slate-500">Logs older than 90 days auto-delete in <b>${st.daysLeft} day${st.daysLeft === 1 ? '' : 's'}</b>.</p>
            </div>
          </div>
          <p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Download your CSV backup now to keep a copy before old logs are automatically deleted. This reminder will appear until you download.
          </p>
          <div class="flex items-center gap-2 pt-1">
            <button type="button" id="admin-warn-download-btn" class="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer">
              📥 Download Logs Now
            </button>
            <button type="button" id="admin-warn-later-btn" class="py-2.5 px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer">
              Later
            </button>
          </div>
        </div>
      `;
      document.body.appendChild(modal);
      modal.querySelector('#admin-warn-later-btn').onclick = () => modal.remove();
      modal.querySelector('#admin-warn-download-btn').onclick = async (e) => {
        const ok = await AdminDashboardPage.downloadLogsCsv(e.currentTarget);
        if (ok) modal.remove();
      };
    } catch {}
  }

  static attachEvents() {
    const dlBtn = document.getElementById('admin-download-logs-btn');
    if (dlBtn) dlBtn.onclick = () => AdminDashboardPage.downloadLogsCsv(dlBtn);
    AdminDashboardPage.checkRetentionWarning();

    // Eye toggles for PIN and Password visibility
    const setupEyeToggle = (btnId, inputId) => {
      const btn = document.getElementById(btnId);
      const input = document.getElementById(inputId);
      if (btn && input) {
        btn.onclick = () => {
          const isPass = input.type === 'password';
          input.type = isPass ? 'text' : 'password';
          btn.textContent = isPass ? '🙈' : '👁️';
        };
      }
    };
    setupEyeToggle('toggle-admin-new-password', 'admin-new-staff-password');
    setupEyeToggle('toggle-admin-new-pin', 'admin-new-staff-pin');
    setupEyeToggle('toggle-admin-edit-password', 'admin-edit-staff-password');
    setupEyeToggle('toggle-admin-edit-pin', 'admin-edit-staff-pin');

    // 1. Reveal PIN Toggle
    const pinBtn = document.getElementById('admin-toggle-pin-btn');
    const pinDisplay = document.getElementById('admin-staff-pin-display');
    if (pinBtn && pinDisplay) {
      pinBtn.onclick = () => {
        const pin = pinBtn.getAttribute('data-pin');
        const isHidden = pinDisplay.textContent.includes('•');
        pinDisplay.textContent = isHidden ? pin : '••••';
        pinBtn.textContent = isHidden ? 'Hide PIN' : 'Show PIN';
      };
    }

    // 2. Create Staff Account Form
    const createForm = document.getElementById('admin-create-staff-form');
    if (createForm) {
      createForm.onsubmit = async (e) => {
        e.preventDefault();
        const username = document.getElementById('admin-new-staff-username').value.trim();
        const password = document.getElementById('admin-new-staff-password').value;
        const pin = document.getElementById('admin-new-staff-pin').value.trim();
        const btn = document.getElementById('admin-create-staff-submit-btn');

        if (!/^\d{4}$/.test(pin)) {
          return window.showToast('Security PIN must be exactly 4 numeric digits (e.g. 1234)', 'error');
        }

        btn.disabled = true;
        btn.textContent = 'Creating Account...';

        try {
          await window.api.request('/api/admin/staff-account', {
            method: 'POST',
            body: JSON.stringify({ username, password, pin, displayName: 'Campus Staff Desk' })
          });
          window.showToast(`Common Staff account @${username} created with PIN ${pin}!`, 'success');
          window.location.reload();
        } catch (err) {
          window.showToast(err.message, 'error');
          btn.disabled = false;
          btn.textContent = '➕ Create Common Staff Account';
        }
      };
    }

    // 3. Update Staff Account Form
    const updateForm = document.getElementById('admin-update-staff-form');
    if (updateForm) {
      updateForm.onsubmit = async (e) => {
        e.preventDefault();
        const username = document.getElementById('admin-edit-staff-username').value.trim();
        const password = document.getElementById('admin-edit-staff-password').value;
        const pin = document.getElementById('admin-edit-staff-pin').value.trim();
        const btn = document.getElementById('admin-save-staff-btn');

        if (!/^\d{4}$/.test(pin)) {
          return window.showToast('Security PIN must be exactly 4 numeric digits (e.g. 1234)', 'error');
        }

        btn.disabled = true;
        btn.textContent = 'Saving...';

        try {
          await window.api.request('/api/admin/staff-account', {
            method: 'POST',
            body: JSON.stringify({ username, password, pin, displayName: 'Campus Staff Desk' })
          });
          window.showToast('Staff credentials updated successfully!', 'success');
          window.location.reload();
        } catch (err) {
          window.showToast(err.message, 'error');
          btn.disabled = false;
          btn.textContent = 'Save Updated Credentials';
        }
      };
    }

    // 4. Delete Staff Account
    const deleteBtn = document.getElementById('admin-delete-staff-btn');
    if (deleteBtn) {
      deleteBtn.onclick = async () => {
        const ok = await window.crConfirm({
          title: 'Delete Common Staff Account?',
          message: 'This will immediately disconnect and log out all connected staff devices.',
          confirmText: 'Delete Account',
          tone: 'danger',
          icon: '🔐',
          badge: 'Staff Access'
        });
        if (!ok) return;

        deleteBtn.disabled = true;
        try {
          await window.api.request('/api/admin/staff-account', { method: 'DELETE' });
          window.showToast('Common Staff account deleted and all sessions disconnected.', 'info');
          window.location.reload();
        } catch (err) {
          window.showToast(err.message, 'error');
          deleteBtn.disabled = false;
        }
      };
    }

    // 5. Refresh Devices Counter
    const refreshDevBtn = document.getElementById('admin-refresh-devices-btn');
    const devCountEl = document.getElementById('admin-connected-devices-count');
    if (refreshDevBtn && devCountEl) {
      refreshDevBtn.onclick = async () => {
        refreshDevBtn.classList.add('animate-spin');
        try {
          const res = await window.api.request('/api/admin/staff-account');
          devCountEl.textContent = res.connectedDevices || 0;
          window.showToast(`Refreshed: ${res.connectedDevices || 0} active staff sessions connected.`, 'info');
        } catch (e) {
          window.showToast(e.message, 'error');
        } finally {
          setTimeout(() => refreshDevBtn.classList.remove('animate-spin'), 600);
        }
      };
    }

    // 6. Refresh All Button
    const refreshAllBtn = document.getElementById('admin-refresh-all-btn');
    if (refreshAllBtn) {
      refreshAllBtn.onclick = () => window.location.reload();
    }

    // 7. Date picker & live search for logs
    const datePicker = document.getElementById('admin-log-date-picker');
    const searchInput = document.getElementById('admin-log-search-input');
    const searchClearBtn = document.getElementById('admin-log-search-clear');

    AdminDashboardPage.bindLoadMore();

    if (searchInput) {
      searchInput.oninput = () => {
        AdminDashboardPage.searchQuery = searchInput.value;
        AdminDashboardPage.displayLimit = 60;
        if (searchClearBtn) searchClearBtn.classList.toggle('hidden', !searchInput.value.trim());
        const tb = document.getElementById('admin-logs-tbody');
        if (tb) {
          tb.innerHTML = AdminDashboardPage.renderLogRows(AdminDashboardPage.currentLogs, AdminDashboardPage.activeFilter, AdminDashboardPage.searchQuery);
          AdminDashboardPage.bindLoadMore();
        }
      };
    }
    if (searchClearBtn && searchInput) {
      searchClearBtn.onclick = () => {
        searchInput.value = '';
        AdminDashboardPage.searchQuery = '';
        AdminDashboardPage.displayLimit = 60;
        searchClearBtn.classList.add('hidden');
        const tb = document.getElementById('admin-logs-tbody');
        if (tb) {
          tb.innerHTML = AdminDashboardPage.renderLogRows(AdminDashboardPage.currentLogs, AdminDashboardPage.activeFilter, '');
          AdminDashboardPage.bindLoadMore();
        }
      };
    }

    const reloadAdminLogs = async (showSpinner = true) => {
      const seq = ++AdminDashboardPage.loadSeq;
      AdminDashboardPage.displayLimit = 60;
      const tb = document.getElementById('admin-logs-tbody');
      const filterAllEl = document.getElementById('admin-log-filter-all');
      const mobileLogsLbl = document.getElementById('admin-mobile-logs-label');
      if (tb && showSpinner) {
        if (window.CAMPUSRIDE_MOBILE_MODE) {
          tb.innerHTML = `
            <div class="cr-card p-8 text-center text-slate-500 text-xs font-semibold flex flex-col items-center justify-center gap-2.5">
              <span class="w-6 h-6 border-2 border-purple-600 border-t-transparent rounded-full animate-spin"></span>
              <span>Loading logs...</span>
            </div>
          `;
        } else {
          tb.innerHTML = `
            <tr>
              <td colspan="7" class="py-10 text-center text-slate-500 text-xs font-semibold">
                <span class="inline-block w-4 h-4 border-2 border-purple-600 border-t-transparent rounded-full animate-spin align-middle mr-2"></span>
                <span>Loading logs...</span>
              </td>
            </tr>
          `;
        }
      }
      try {
        const logsRes = await window.api.request(`/api/logs?date=${AdminDashboardPage.selectedDate}&limit=2500`);
        if (seq !== AdminDashboardPage.loadSeq) return;
        AdminDashboardPage.currentLogs = logsRes.logs || [];
        const s = logsRes.stats || {};
        const dIn = s.driver ? (s.driver.inside || 0) : Math.max(0, (s.entry || 0) - (s.exit || 0));
        const stIn = s.staff ? (s.staff.inside || 0) : 0;
        const insideEl = document.getElementById('admin-stat-inside');
        const entryEl = document.getElementById('admin-stat-entry');
        const exitEl = document.getElementById('admin-stat-exit');
        if (insideEl) insideEl.textContent = dIn + stIn;
        if (entryEl) entryEl.textContent = s.entry || 0;
        if (exitEl) exitEl.textContent = s.exit || 0;
        if (filterAllEl) filterAllEl.textContent = `All (${AdminDashboardPage.currentLogs.length})`;
        if (mobileLogsLbl) mobileLogsLbl.textContent = `Daily Logs (${AdminDashboardPage.currentLogs.length})`;
        if (tb) {
          tb.innerHTML = AdminDashboardPage.renderLogRows(AdminDashboardPage.currentLogs, AdminDashboardPage.activeFilter, AdminDashboardPage.searchQuery);
          AdminDashboardPage.bindLoadMore();
        }
      } catch (err) {
        if (seq !== AdminDashboardPage.loadSeq) return;
        if (tb) {
          if (window.CAMPUSRIDE_MOBILE_MODE) {
            tb.innerHTML = `<div class="cr-card p-8 text-center text-rose-500 text-xs font-semibold">Failed to load logs: ${err.message || 'Network error'}</div>`;
          } else {
            tb.innerHTML = `<tr><td colspan="7" class="py-10 text-center text-rose-500 font-semibold">Failed to load logs: ${err.message || 'Network error'}</td></tr>`;
          }
        }
        window.showToast(err.message, 'error');
      }
    };

    if (datePicker) {
      datePicker.onchange = () => {
        AdminDashboardPage.selectedDate = datePicker.value;
        reloadAdminLogs(true);
      };
    }

    // Separate Selected-Day & All-Dates Delete Driver/Staff Logs buttons
    const bindAdminDeleteLogs = (btnId, entityType, entityLabel, selectedDayOnly = false) => {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      btn.onclick = async () => {
        const otherLabel = entityType === 'driver' ? 'Staff' : 'Driver';
        const targetDate = AdminDashboardPage.selectedDate || new Date().toISOString().slice(0, 10);
        const promptTitle = selectedDayOnly
          ? `Delete ${entityLabel} Logs (${targetDate})?`
          : `Delete ALL ${entityLabel} Logs?`;
        const promptMsg = selectedDayOnly
          ? `Other dates and ${otherLabel} logs will remain untouched. This action cannot be undone.`
          : `All ${entityLabel} logs across ALL dates will be erased while ${otherLabel} logs remain untouched. This action cannot be undone.`;
        const ok = await window.crConfirm({
          title: promptTitle,
          message: promptMsg,
          confirmText: selectedDayOnly ? 'Delete Day Logs' : 'Delete All Logs',
          tone: 'danger',
          icon: '🧹',
          badge: 'Log Cleanup'
        });
        if (!ok) return;
        try {
          const url = selectedDayOnly
            ? `/api/logs?entityType=${entityType}&date=${encodeURIComponent(targetDate)}`
            : `/api/logs?entityType=${entityType}`;
          const res = await window.api.request(url, { method: 'DELETE' });
          const suffix = selectedDayOnly ? ` for ${targetDate}` : '';
          window.showToast(`Deleted ${res.deletedCount ?? 0} ${entityLabel} log(s)${suffix}`, 'info');
          reloadAdminLogs(false);
        } catch (err) {
          window.showToast(err.message || `Failed to delete ${entityLabel} logs`, 'error');
        }
      };
    };
    bindAdminDeleteLogs('admin-delete-day-driver-logs-btn', 'driver', 'Driver', true);
    bindAdminDeleteLogs('admin-delete-day-staff-logs-btn', 'staff', 'Staff', true);
    bindAdminDeleteLogs('admin-delete-all-driver-logs-btn', 'driver', 'Driver', false);
    bindAdminDeleteLogs('admin-delete-all-staff-logs-btn', 'staff', 'Staff', false);

    // 8. Log filter buttons
    const filterAllBtn = document.getElementById('admin-log-filter-all');
    const filterDriverBtn = document.getElementById('admin-log-filter-driver');
    const filterStaffBtn = document.getElementById('admin-log-filter-staff');
    const filterVisitorBtn = document.getElementById('admin-log-filter-visitor');
    const tbody = document.getElementById('admin-logs-tbody');

    const updateFilterUi = (active) => {
      AdminDashboardPage.activeFilter = active;
      AdminDashboardPage.displayLimit = 60;
      const buttons = [
        { el: filterAllBtn, key: 'all' },
        { el: filterDriverBtn, key: 'driver' },
        { el: filterStaffBtn, key: 'staff' },
        { el: filterVisitorBtn, key: 'visitor' }
      ];
      buttons.forEach(b => {
        if (!b.el) return;
        const basePad = window.CAMPUSRIDE_MOBILE_MODE ? 'py-1.5 rounded-lg' : 'px-2.5 py-1 rounded-lg';
        if (b.key === active) {
          b.el.className = `${basePad} bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm`;
        } else {
          b.el.className = `${basePad} text-slate-500 hover:text-slate-900`;
        }
      });
      if (tbody) {
        tbody.innerHTML = AdminDashboardPage.renderLogRows(AdminDashboardPage.currentLogs, active);
        AdminDashboardPage.bindLoadMore();
      }
    };

    if (filterAllBtn) filterAllBtn.onclick = () => updateFilterUi('all');
    if (filterDriverBtn) filterDriverBtn.onclick = () => updateFilterUi('driver');
    if (filterStaffBtn) filterStaffBtn.onclick = () => updateFilterUi('staff');
    if (filterVisitorBtn) filterVisitorBtn.onclick = () => updateFilterUi('visitor');

    // Delegated single-log delete handler
    if (tbody) {
      tbody.onclick = async (e) => {
        const delBtn = e.target.closest('.admin-delete-log-btn');
        if (!delBtn) return;
        const logId = delBtn.getAttribute('data-log-id');
        const logName = delBtn.getAttribute('data-log-name') || 'this entry';
        if (!logId) return;
        const ok = await window.crConfirm({
          title: 'Delete This Log Entry?',
          message: `Remove this log entry for ${logName}? This action cannot be undone.`,
          confirmText: 'Delete Log',
          tone: 'danger',
          icon: '🗑️',
          badge: 'Single Log'
        });
        if (!ok) return;
        delBtn.disabled = true;
        try {
          await window.api.request(`/api/logs/${encodeURIComponent(logId)}`, { method: 'DELETE' });
          window.showToast('Log deleted successfully', 'info');
          reloadAdminLogs(false);
        } catch (err) {
          delBtn.disabled = false;
          window.showToast(err.message || 'Failed to delete log', 'error');
        }
      };
    }

    // Mobile Segmented Tab Switcher
    const mTabAccess = document.getElementById('admin-mobile-tab-access');
    const mTabLogs = document.getElementById('admin-mobile-tab-logs');
    const mPaneAccess = document.getElementById('admin-mobile-pane-access');
    const mPaneLogs = document.getElementById('admin-mobile-pane-logs');
    window.switchAdminMobileTab = (tab) => {
      AdminDashboardPage.mobileTab = tab;
      if (mPaneAccess) mPaneAccess.classList.toggle('hidden', tab !== 'access');
      if (mPaneLogs) mPaneLogs.classList.toggle('hidden', tab !== 'logs');
      if (mTabAccess) mTabAccess.className = `py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${tab === 'access' ? 'bg-purple-700 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`;
      if (mTabLogs) mTabLogs.className = `py-2.5 px-3 rounded-xl text-xs font-black transition flex items-center justify-center gap-1.5 ${tab === 'logs' ? 'bg-purple-700 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'}`;
      const bHome = document.getElementById('admin-mobile-home-tab');
      const bLogs = document.getElementById('admin-mobile-logs-tab');
      if (bHome) bHome.classList.toggle('active', tab === 'access');
      if (bLogs) bLogs.classList.toggle('active', tab === 'logs');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    if (mTabAccess) mTabAccess.onclick = () => window.switchAdminMobileTab('access');
    if (mTabLogs) mTabLogs.onclick = () => window.switchAdminMobileTab('logs');

    // Delete review buttons
    document.querySelectorAll('.admin-delete-review-btn').forEach(btn => {
      btn.onclick = async () => {
        const revId = btn.getAttribute('data-review-id');
        if (!revId) return;
        const ok = await window.crConfirm({
          title: 'Delete Review?',
          message: 'Remove this user review from the Admin console?',
          confirmText: 'Delete Review',
          tone: 'danger',
          icon: '🗑️',
          badge: 'User Review'
        });
        if (!ok) return;
        btn.disabled = true;
        try {
          await window.api.request(`/api/admin/reviews/${encodeURIComponent(revId)}`, { method: 'DELETE' });
          const card = btn.closest('[data-review-card]');
          if (card) card.remove();
          window.showToast('Review removed.', 'info');
        } catch (err) {
          btn.disabled = false;
          window.showToast(err.message || 'Failed to delete review', 'error');
        }
      };
    });
  }
}

window.AdminDashboardPage = AdminDashboardPage;
