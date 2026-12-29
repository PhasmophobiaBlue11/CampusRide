// CampusRide — Single Page Application (SPA) Master Controller & Router
(function() {
  // Initialize Theme from role-aware defaults (Staff -> Green/forest, Parent -> Royal Blue/ocean)
  const bootPath = (window.location.pathname || '').toLowerCase();
  const bootRole = window.CAMPUSRIDE_LOCKED_ROLE ||
                   (bootPath.includes('/staff') ? 'staff' :
                    bootPath.includes('/parent') ? 'parent' :
                    (localStorage.getItem('campusride_app_role') || '').toLowerCase());
  const savedTheme = bootRole === 'staff' ? (localStorage.getItem('campusride-theme-staff') || 'forest') :
                     bootRole === 'parent' ? (localStorage.getItem('campusride-theme-parent') || 'ocean') :
                     (localStorage.getItem('campusride-theme') || 'ocean');
  const savedDark = localStorage.getItem('campusride-dark') === 'true';

  document.documentElement.setAttribute('data-theme', savedTheme);
  if (savedDark) {
    document.documentElement.classList.add('dark');
  }

  // Purge legacy device keys set erroneously during login in previous versions
  try {
    localStorage.removeItem('campusride_device_parent_username');
    localStorage.removeItem('campusride_device_driver_username');
    localStorage.removeItem('campusride_device_staff_username');
  } catch {}

  const appEl = document.getElementById('app');

  // Global GoBack handler for all pages
  window.goBack = function() {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      const roleParam = new URLSearchParams(window.location.hash.split('?')[1] || '').get('role') || localStorage.getItem('campusride_app_role') || '';
      window.location.hash = roleParam ? `#/${roleParam}` : '#/';
    }
  };

  function detectAppRole() {
    // 0. Hard lock from dedicated HTML wrapper (driver.html, parent.html, staff.html, admin.html)
    if (window.CAMPUSRIDE_LOCKED_ROLE) return window.CAMPUSRIDE_LOCKED_ROLE;

    const host = window.location.hostname.toLowerCase();
    const pathname = window.location.pathname.toLowerCase();
    const hash = window.location.hash.toLowerCase();

    // 1. Subdomain / Hostname: supports driver.*, campusride-driver.*, *.driver, xyz.parent, etc.
    if (host.startsWith('driver.') || host.includes('-driver') || host.endsWith('.driver') || host.includes('.driver.')) return 'driver';
    if (host.startsWith('parent.') || host.includes('-parent') || host.endsWith('.parent') || host.includes('.parent.')) return 'parent';
    if (host.startsWith('staff.') || host.includes('-staff') || host.endsWith('.staff') || host.includes('.staff.')) return 'staff';
    if (host.startsWith('admin.') || host.includes('-admin') || host.endsWith('.admin') || host.includes('.admin.')) return 'admin';

    // 2. Pathname: /driver, /parent, /staff, /admin
    if (pathname === '/driver' || pathname.startsWith('/driver/') || pathname === '/driver.html') return 'driver';
    if (pathname === '/parent' || pathname.startsWith('/parent/') || pathname === '/parent.html') return 'parent';
    if (pathname === '/staff' || pathname.startsWith('/staff/') || pathname === '/staff.html') return 'staff';
    if (pathname === '/admin' || pathname.startsWith('/admin/') || pathname === '/admin.html') return 'admin';

    // 3. Hash: #/driver, #/parent, #/staff, #/admin
    if (hash === '#/driver' || hash.startsWith('#/driver')) return 'driver';
    if (hash === '#/parent' || hash.startsWith('#/parent')) return 'parent';
    if (hash === '#/staff' || hash.startsWith('#/staff')) return 'staff';
    if (hash === '#/admin' || hash.startsWith('#/admin')) return 'admin';

    // 4. Query parameter (?role=...)
    const qRole = (new URLSearchParams(window.location.search || '').get('role') || '').toLowerCase();
    if (qRole === 'driver' || qRole === 'parent' || qRole === 'staff' || qRole === 'admin') return qRole;

    // 5. Generic /mobile route: use previously selected role if present
    if (pathname === '/mobile' || pathname === '/mobile/') {
      const savedRole = (localStorage.getItem('campusride_app_role') || '').toLowerCase();
      if (savedRole === 'driver' || savedRole === 'parent' || savedRole === 'staff' || savedRole === 'admin') {
        return savedRole;
      }
      const tokenRoles = ['driver', 'parent', 'staff', 'admin'].filter(r => Boolean(localStorage.getItem(`campusride_${r}_token`)));
      if (tokenRoles.length === 1) return tokenRoles[0];
    }

    // Strictly DO NOT guess role from localStorage on root /: Role MUST be explicitly specified in URL or locked HTML
    return null;
  }

  async function route() {
    try {
      const hash = window.location.hash.slice(1) || '/';
      const path = hash.split('?')[0];
      const activeApp = detectAppRole();
      const pathnameLower = window.location.pathname.toLowerCase();
      const searchParams = new URLSearchParams(window.location.search || '');
      const viewOverride = (searchParams.get('view') || '').toLowerCase();
      const detectedPhone = (() => {
        try {
          if (viewOverride === 'desktop' || searchParams.get('desktop') === '1') return false;
          if (viewOverride === 'mobile' || searchParams.get('mobile') === '1') return true;
          if (window.WebToApk || window.AppMint || window.Capacitor) return true;
          if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') {
            return navigator.userAgentData.mobile;
          }
          const ua = navigator.userAgent || '';
          if (/iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
            return true;
          }
          const smallViewport = window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
          const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
          return Boolean(smallViewport && hasTouch);
        } catch {
          return false;
        }
      })();
      window.CAMPUSRIDE_DEVICE_TYPE = detectedPhone ? 'mobile' : 'desktop';

      const explicitMobile = Boolean(window.CAMPUSRIDE_MOBILE_MODE) || pathnameLower.includes('/mobile') || pathnameLower.includes('-mobile.html');
      const isMobileMode = viewOverride === 'desktop' || searchParams.get('desktop') === '1'
        ? false
        : (explicitMobile || detectedPhone);

      if (isMobileMode) {
        window.CAMPUSRIDE_MOBILE_MODE = true;
        document.documentElement.classList.add('cr-mobile-mode');
        if (activeApp) document.documentElement.classList.add(`cr-mobile-${activeApp}`);
        if (document.body) document.body.classList.add('cr-mobile-body');
        if (!document.querySelector('link[href*="/css/mobile.css"]')) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = '/css/mobile.css?v=2026-12-06';
          document.head.appendChild(link);
        }
      }

      // STRICT ROLE SPECIFICATION REQUIREMENT:
      // When root URL is accessed without specifying /driver, /parent, /staff, /admin:
      // DO NOT open any role or dashboard! Show "Please Specify Role" screen.
      if (!activeApp) {
        if (path === '/register-driver') {
          appEl.innerHTML = window.DriverRegisterPage.render();
          window.DriverRegisterPage.attachEvents();
          if (window.i18n) window.i18n.translateDOM();
          return;
        }
        if (path === '/register-parent') {
          appEl.innerHTML = window.ParentRegisterPage.render();
          window.ParentRegisterPage.attachEvents();
          if (window.i18n) window.i18n.translateDOM();
          return;
        }
        if (path === '/register-staff') {
          appEl.innerHTML = window.StaffRegisterPage.render();
          window.StaffRegisterPage.attachEvents();
          if (window.i18n) window.i18n.translateDOM();
          return;
        }
        if (path === '/forgot-password') {
          appEl.innerHTML = window.ForgotPasswordPage.render();
          window.ForgotPasswordPage.attachEvents();
          if (window.i18n) window.i18n.translateDOM();
          return;
        }
        if (path === '/forgot-username') {
          appEl.innerHTML = window.ForgotUsernamePage.render();
          window.ForgotUsernamePage.attachEvents();
          if (window.i18n) window.i18n.translateDOM();
          return;
        }

        // Clear stored role from previous sessions so it never defaults to admin or any role
        localStorage.removeItem('campusride_app_role');
        const linkSuffix = (pathnameLower === '/mobile' || pathnameLower === '/mobile/') ? '/mobile' : '';

        appEl.innerHTML = `
          <div class="min-h-screen flex items-center justify-center p-4 relative z-10">
            <div class="cr-card w-full max-w-md p-6 sm:p-8 text-center animate-fade-in-up space-y-6">
              <div class="w-16 h-16 mx-auto rounded-3xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-3xl shadow-sm border border-slate-200 dark:border-slate-700">
                🔒
              </div>
              <div class="space-y-1.5">
                <h1 class="text-2xl font-black text-slate-900 dark:text-white tracking-tight">Please Specify Role</h1>
                <p class="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
                  No role was specified in the URL. Please specify your role in the URL or select a portal below to open the site:
                </p>
              </div>

              <div class="space-y-3 text-left">
                <a href="/driver${linkSuffix}" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,#f59e0b 0%,#d97706 100%);color:#ffffff;text-decoration:none;border:1px solid rgba(253,224,71,0.5);border-bottom:4px solid #92400e;box-shadow:0 8px 18px rgba(217,119,6,0.28);" class="active:scale-[0.98] transition group">
                  <div class="flex items-center gap-3 min-w-0">
                    <span style="width:40px;height:40px;border-radius:11px;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">🚌</span>
                    <div class="min-w-0">
                      <div class="text-sm font-black text-white leading-tight">Driver Portal</div>
                      <div class="text-[11px] text-amber-50 font-semibold mt-0.5">Students pickup & drop console</div>
                    </div>
                  </div>
                  <span style="background:rgba(0,0,0,0.18);color:#ffffff;padding:4px 9px;border-radius:8px;font-size:11px;font-weight:800;font-family:monospace;white-space:nowrap;">/driver${linkSuffix} →</span>
                </a>

                <a href="/parent${linkSuffix}" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,#2563eb 0%,#1d4ed8 100%);color:#ffffff;text-decoration:none;border:1px solid rgba(147,197,253,0.45);border-bottom:4px solid #1e3a8a;box-shadow:0 8px 18px rgba(37,99,235,0.28);" class="active:scale-[0.98] transition group">
                  <div class="flex items-center gap-3 min-w-0">
                    <span style="width:40px;height:40px;border-radius:11px;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">👨‍👩‍👧</span>
                    <div class="min-w-0">
                      <div class="text-sm font-black text-white leading-tight">Parent Portal</div>
                      <div class="text-[11px] text-blue-100 font-semibold mt-0.5">Student transit status & safety</div>
                    </div>
                  </div>
                  <span style="background:rgba(0,0,0,0.18);color:#ffffff;padding:4px 9px;border-radius:8px;font-size:11px;font-weight:800;font-family:monospace;white-space:nowrap;">/parent${linkSuffix} →</span>
                </a>

                <a href="/staff${linkSuffix}" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,#10b981 0%,#059669 100%);color:#ffffff;text-decoration:none;border:1px solid rgba(110,231,183,0.45);border-bottom:4px solid #065f46;box-shadow:0 8px 18px rgba(5,150,105,0.28);" class="active:scale-[0.98] transition group">
                  <div class="flex items-center gap-3 min-w-0">
                    <span style="width:40px;height:40px;border-radius:11px;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">🛂</span>
                    <div class="min-w-0">
                      <div class="text-sm font-black text-white leading-tight">Gate Security & Staff</div>
                      <div class="text-[11px] text-emerald-50 font-semibold mt-0.5">Entry/exit pass scanning</div>
                    </div>
                  </div>
                  <span style="background:rgba(0,0,0,0.18);color:#ffffff;padding:4px 9px;border-radius:8px;font-size:11px;font-weight:800;font-family:monospace;white-space:nowrap;">/staff${linkSuffix} →</span>
                </a>

                <a href="/admin${linkSuffix}" style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-radius:14px;background:linear-gradient(135deg,#9333ea 0%,#7e22ce 100%);color:#ffffff;text-decoration:none;border:1px solid rgba(216,180,254,0.45);border-bottom:4px solid #581c87;box-shadow:0 8px 18px rgba(126,34,206,0.28);" class="active:scale-[0.98] transition group">
                  <div class="flex items-center gap-3 min-w-0">
                    <span style="width:40px;height:40px;border-radius:11px;background:rgba(255,255,255,0.2);display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0;">🛡️</span>
                    <div class="min-w-0">
                      <div class="text-sm font-black text-white leading-tight">Master Administrator</div>
                      <div class="text-[11px] text-purple-100 font-semibold mt-0.5">System administration</div>
                    </div>
                  </div>
                  <span style="background:rgba(0,0,0,0.18);color:#ffffff;padding:4px 9px;border-radius:8px;font-size:11px;font-weight:800;font-family:monospace;white-space:nowrap;">/admin${linkSuffix} →</span>
                </a>
              </div>
            </div>
          </div>
        `;
        if (window.i18n) window.i18n.translateDOM();
        return;
      }

    // Dedicated Registration Routes
    if (path === '/register-driver') {
      localStorage.setItem('campusride_app_role', 'driver');
      appEl.innerHTML = window.DriverRegisterPage.render();
      window.DriverRegisterPage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      return;
    }
    if (path === '/register-parent') {
      localStorage.setItem('campusride_app_role', 'parent');
      appEl.innerHTML = window.ParentRegisterPage.render();
      window.ParentRegisterPage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      return;
    }
    if (path === '/register-staff') {
      localStorage.setItem('campusride_app_role', 'staff');
      appEl.innerHTML = window.StaffRegisterPage.render();
      window.StaffRegisterPage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      return;
    }
    if (path === '/forgot-password') {
      appEl.innerHTML = window.ForgotPasswordPage.render();
      window.ForgotPasswordPage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      return;
    }
    if (path === '/forgot-username') {
      appEl.innerHTML = window.ForgotUsernamePage.render();
      window.ForgotUsernamePage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      return;
    }

    // Launchpad Directory Route
    if (path === '/launchpad') {
      localStorage.removeItem('campusride_app_role');
      appEl.innerHTML = window.AppLaunchpadPage.render();
      window.AppLaunchpadPage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      return;
    }

    // 4-Digit Security PIN Gate for Returning Devices (§Quick Unlock)
    // ONLY triggered if user has an active authenticated session for this role
    const activeRoleToken = localStorage.getItem(`campusride_${activeApp}_token`) || 
                            (localStorage.getItem('campusride_app_role') === activeApp ? localStorage.getItem('campusride_token') : null);
    const savedAccountJson = localStorage.getItem(`campusride_saved_account_${activeApp}`);

    if (activeApp && activeRoleToken && savedAccountJson && !window.LoginPage.isPasswordMode) {
      const isPinUnlocked = sessionStorage.getItem(`campusride_pin_unlocked_${activeApp}`) === 'true';
      if (!isPinUnlocked) {
        localStorage.setItem('campusride_app_role', activeApp);
        appEl.innerHTML = window.LoginPage.render(activeApp);
        window.LoginPage.attachEvents();
        if (window.i18n) window.i18n.translateDOM();
        return;
      }
    } else if (activeApp && !activeRoleToken && savedAccountJson) {
      // Purge orphaned saved account when no token exists so user lands directly on Login page
      localStorage.removeItem(`campusride_saved_account_${activeApp}`);
    }

    // Check Authentication with Warmup Resilience
    let user = null;
    const token = window.api.getToken();
    if (token) {
      user = await window.api.fetchMe();
      // If token still exists but user is null, server is cold booting (Render free tier wake-up)
      if (!user && window.api.getToken()) {
        const warmupGradient = activeApp === 'driver' ? 'from-amber-500 to-orange-600 shadow-amber-500/25' :
                               activeApp === 'parent' ? 'from-blue-700 to-blue-600 shadow-blue-500/25' :
                               activeApp === 'admin' ? 'from-purple-700 to-indigo-700 shadow-purple-500/25' :
                               'from-emerald-600 to-green-600 shadow-emerald-500/25';
        const warmupTitle = activeApp === 'driver' ? 'Connecting to Driver Console...' :
                            activeApp === 'parent' ? 'Connecting to Parent Portal...' :
                            activeApp === 'admin' ? 'Connecting to Admin Suite...' :
                            'Connecting to Campus Gate Operations...';
        const warmupLogo = activeApp === 'driver' ? `
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="4" width="18" height="15" rx="3"></rect><line x1="3" y1="10" x2="21" y2="10"></line>
            <circle cx="7.5" cy="19" r="2"></circle><circle cx="16.5" cy="19" r="2"></circle>
          </svg>
        ` : activeApp === 'parent' ? `
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
          </svg>
        ` : activeApp === 'admin' ? `
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 2L2 7l10 5 10-5-10-5z"></path><path d="M2 17l10 5 10-5"></path><path d="M2 12l10 5 10-5"></path>
          </svg>
        ` : `
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path>
          </svg>
        `;

        appEl.innerHTML = `
          <div class="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
            <div class="w-16 h-16 rounded-2xl bg-gradient-to-tr ${warmupGradient} flex items-center justify-center text-white shadow-xl animate-pulse">
              ${warmupLogo}
            </div>
            <div class="space-y-1">
              <h3 class="font-bold text-slate-900 dark:text-white text-base">${warmupTitle}</h3>
              <p class="text-xs text-slate-500 dark:text-slate-400">Restoring your transit session. Please hold on...</p>
            </div>
            <div class="w-36 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-full overflow-hidden">
              <div class="h-full bg-blue-600 rounded-full animate-pulse"></div>
            </div>
          </div>
        `;
        setTimeout(route, 2000);
        return;
      }
    }

    // If Unauthenticated: Render ONLY that app's dedicated login (NO tabs)
    if (!user) {
      if (activeApp) {
        localStorage.setItem('campusride_app_role', activeApp);
        appEl.innerHTML = window.LoginPage.render(activeApp);
        window.LoginPage.attachEvents();
        if (window.i18n) window.i18n.translateDOM();
        if (window.CampusTour && typeof window.CampusTour.maybeStartAuthTour === 'function') {
          window.CampusTour.maybeStartAuthTour(activeApp);
        }
        return;
      }

      // Root without specific role displays the App Directory Launchpad
      appEl.innerHTML = window.AppLaunchpadPage.render();
      window.AppLaunchpadPage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      return;
    }

    // Determine actual role of authenticated user
    const userRole = user.role === 'admin' ? 'admin' :
                     user.driverProfile ? 'driver' :
                     user.parentProfile ? 'parent' : 'staff';

    // STRICT APP ROLE MISMATCH GUARD:
    // If user is currently in a dedicated app (e.g. Driver App) but logged into a different role (e.g. Admin, Parent, Staff):
    // Disconnect that cross-role session and show the dedicated login for this app!
    if (activeApp && activeApp !== userRole) {
      window.api.setToken(null);
      localStorage.setItem('campusride_app_role', activeApp);
      appEl.innerHTML = window.LoginPage.render(activeApp);
      window.LoginPage.attachEvents();
      if (window.i18n) window.i18n.translateDOM();
      if (window.CampusTour && typeof window.CampusTour.maybeStartAuthTour === 'function') {
        window.CampusTour.maybeStartAuthTour(activeApp);
      }
      return;
    }

    // Set active app role in storage to match the user's logged-in identity
    window.currentUser = user;
    localStorage.setItem('campusride_app_role', userRole);
    if (window.syncCampusRideNativeBridge) {
      window.syncCampusRideNativeBridge();
    }

    // Indestructible Staff Registry Auto-Sync:
    // If device holds personally added staff passes, ensure server and database are synced
    if (typeof window.syncPersistentStaffRegistry === 'function') {
      window.syncPersistentStaffRegistry();
    }

    const isDriver = userRole === 'driver';
    const isParent = userRole === 'parent';
    const isAdmin = userRole === 'admin';
    const isStaff = userRole === 'staff';

    // Strict Role-Based Routing & App Isolation Guards
    // 1. Driver App Isolation: Only console & settings allowed
    if (isDriver) {
      if (path !== '/' && path !== '' && path !== '/settings') {
        window.location.hash = '#/';
        return;
      }
    }

    // 2. Parent App Isolation: Child tracking, Live Map, & settings allowed
    if (isParent) {
      if (path !== '/' && path !== '' && path !== '/settings' && path !== '/live-map') {
        window.location.hash = '#/';
        return;
      }
    }

    // 3. Gate Staff Isolation: Cannot access master admin suite
    if (isStaff && path === '/admin') {
      window.location.hash = '#/';
      return;
    }

    // 4. Admin Isolation: Admin can ONLY access Staff Approvals (#/admin) and Settings (#/settings)
    // Admin CANNOT access parent accounts, gate pass scanner, drivers directory, or pass registers
    if (isAdmin) {
      const allowedAdminPaths = ['/', '', '/admin', '/settings'];
      if (!allowedAdminPaths.includes(path)) {
        window.showToast('Administrator access is restricted to Staff Approvals only.', 'info');
        window.location.hash = '#/admin';
        return;
      }
    }

    // Pending Staff Gate Screen (§2, §4.1)
    if (user.role !== 'admin' && !user.driverProfile && !user.parentProfile && user.staffStatus !== 'approved') {
      appEl.innerHTML = `
        ${window.HeaderComponent.render(user)}
        <div class="min-h-[80vh] flex items-center justify-center p-4">
          <div class="cr-card max-w-md p-8 text-center animate-fade-in-up space-y-4">
            <div class="w-16 h-16 mx-auto rounded-3xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center text-3xl">
              ⏳
            </div>
            <h2 class="text-xl font-bold text-slate-900 dark:text-white">Awaiting Administrator Approval</h2>
            <p class="text-xs text-slate-500 leading-relaxed">
              Your staff registration request for <b>${user.display_name || user.email}</b> is currently under review by the Campus Transit Admin.
            </p>
            <div class="p-3 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs text-slate-600 dark:text-slate-300">
              Status: <span class="cr-badge cr-badge-pending text-[10px]">${user.staffStatus.toUpperCase()}</span>
            </div>
          </div>
        </div>
      `;
      window.HeaderComponent.attachEvents();
      return;
    }

    // Determine Main Dashboard based on Role (§4.1)
    let pageHtml = '';
    let attachCallback = null;

    if (path === '/' || path === '') {
      if (activeApp === 'driver') {
        pageHtml = await window.DriverHomePage.render(user);
        attachCallback = () => window.DriverHomePage.attachEvents(user);
      } else if (activeApp === 'parent') {
        if (window.ParentHomePage && window.ParentHomePage.ensurePushBootstrapped) {
          window.ParentHomePage.ensurePushBootstrapped(user);
        }
        pageHtml = await window.ParentHomePage.render(user);
        attachCallback = () => window.ParentHomePage.attachEvents(user);
      } else if (activeApp === 'admin' && user.role === 'admin') {
        pageHtml = await window.AdminDashboardPage.render(user);
        attachCallback = () => window.AdminDashboardPage.attachEvents(user);
      } else if (activeApp === 'staff') {
        pageHtml = await window.StaffHomePage.render(user);
        attachCallback = () => window.StaffHomePage.attachEvents(user);
      }
    } else if (path === '/admin') {
      if (user.role !== 'admin') {
        window.location.hash = '#/';
        return;
      }
      pageHtml = await window.AdminDashboardPage.render(user);
      attachCallback = () => window.AdminDashboardPage.attachEvents(user);
    } else if (path === '/entry-exit-scanner') {
      pageHtml = window.EntryExitScannerPage.render(user);
      attachCallback = () => window.EntryExitScannerPage.attachEvents(user);
    } else if (path === '/plate-scanner') {
      if (user.role === 'admin') {
        window.location.hash = '#/';
        return;
      }
      if (!window.PlateScannerPage) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = '/js/pages/PlateScanner.js?v=2026-12-25-23';
          s.onload = resolve;
          s.onerror = () => reject(new Error('Failed to load PlateScanner'));
          document.head.appendChild(s);
        });
      }
      pageHtml = window.PlateScannerPage.render(user);
      attachCallback = () => window.PlateScannerPage.attachEvents(user);
    } else if (path === '/info-scanner') {
      pageHtml = window.InfoScannerPage.render(user);
      attachCallback = () => window.InfoScannerPage.attachEvents(user);
    } else if (path === '/registration-scanner') {
      pageHtml = window.RegistrationScannerPage.render(user);
      attachCallback = () => window.RegistrationScannerPage.attachEvents(user);
    } else if (path === '/van-register' || path === '/daily-log' || path === '/daily-logs' || path === '/logs') {
      pageHtml = await window.VanRegisterPage.render(user);
      attachCallback = () => window.VanRegisterPage.attachEvents(user);
    } else if (path === '/drivers') {
      pageHtml = await window.DriversRegistryPage.render(user);
      attachCallback = () => window.DriversRegistryPage.attachEvents(user);
    } else if (path === '/live-map') {
      if (activeApp === 'driver' || user.role === 'admin') {
        window.location.hash = '#/';
        return;
      }
      pageHtml = await window.LiveMapPage.render(user);
      attachCallback = () => window.LiveMapPage.attachEvents(user);
    } else if (path === '/working-staff') {
      pageHtml = await window.WorkingStaffPage.render(user);
      attachCallback = () => window.WorkingStaffPage.attachEvents(user);
    } else if (path === '/directories' || path === '/parents') {
      pageHtml = await window.DirectoriesPage.render(user);
      attachCallback = () => window.DirectoriesPage.attachEvents(user);
    } else if (path === '/settings') {
      pageHtml = await window.SettingsPage.render(user);
      attachCallback = () => window.SettingsPage.attachEvents(user);
    } else {
      pageHtml = `
        <div class="min-h-[70vh] flex items-center justify-center p-4">
          <div class="cr-card p-8 text-center max-w-sm">
            <span class="text-4xl">🔍</span>
            <h2 class="text-xl font-bold mt-2">Page Not Found</h2>
            <p class="text-xs text-slate-400 mt-1">The requested screen does not exist.</p>
            <a href="#/" class="cr-btn cr-btn-primary text-xs py-2 px-4 mt-4 inline-block">Return Home</a>
          </div>
        </div>
      `;
    }

    // Build Role-Specific Mobile Bottom Navigation Bar (§7.1)
    let bottomNavHtml = '';

    if (isMobileMode) {
      if (isDriver) {
        bottomNavHtml = `
          <nav class="cr-mobile-bottom-nav">
            <a href="#/" class="cr-nav-tab ${path === '/' || path === '' ? 'active' : ''}">
              <span class="cr-nav-ico">🚌</span>
              <span>Drive</span>
            </a>
            <a href="#/settings" class="cr-nav-tab ${path === '/settings' ? 'active' : ''}">
              <span class="cr-nav-ico">⚙️</span>
              <span>Settings</span>
            </a>
          </nav>
        `;
      } else if (isParent) {
        bottomNavHtml = `
          <nav class="cr-mobile-bottom-nav">
            <a href="#/" class="cr-nav-tab ${path === '/' || path === '' ? 'active' : ''}">
              <span class="cr-nav-ico">👨‍👩‍👧</span>
              <span>Status</span>
            </a>
            <a href="#/live-map" class="cr-nav-tab ${path === '/live-map' ? 'active' : ''}">
              <span class="cr-nav-ico">🗺️</span>
              <span>Live Map</span>
            </a>
            <a href="#/settings" class="cr-nav-tab ${path === '/settings' ? 'active' : ''}">
              <span class="cr-nav-ico">⚙️</span>
              <span>Settings</span>
            </a>
          </nav>
        `;
      } else if (isAdmin) {
        const isLogsMobile = (path === '/' || path === '' || path === '/admin') && window.AdminDashboardPage && window.AdminDashboardPage.mobileTab === 'logs';
        const isHomeMobile = (path === '/' || path === '' || path === '/admin') && !isLogsMobile;
        bottomNavHtml = `
          <nav class="cr-mobile-bottom-nav">
            <a href="#/admin" id="admin-mobile-home-tab" class="cr-nav-tab ${isHomeMobile ? 'active' : ''}">
              <span class="cr-nav-ico">🛡️</span>
              <span>Console</span>
            </a>
            <button type="button" id="admin-mobile-logs-tab" class="cr-nav-tab ${isLogsMobile ? 'active' : ''}">
              <span class="cr-nav-ico">📋</span>
              <span>Daily Logs</span>
            </button>
            <a href="#/settings" class="cr-nav-tab ${path === '/settings' ? 'active' : ''}">
              <span class="cr-nav-ico">⚙️</span>
              <span>Settings</span>
            </a>
          </nav>
        `;
      } else {
        bottomNavHtml = `
          <nav class="cr-mobile-bottom-nav">
            <a href="#/" class="cr-nav-tab ${path === '/' || path === '' ? 'active' : ''}">
              <span class="cr-nav-ico">🏢</span>
              <span>Desk</span>
            </a>
            <a href="#/entry-exit-scanner" class="cr-nav-tab ${path === '/entry-exit-scanner' ? 'active' : ''}">
              <span class="cr-nav-ico">📷</span>
              <span>Scan</span>
            </a>
            <a href="#/live-map" class="cr-nav-tab ${path === '/live-map' ? 'active' : ''}">
              <span class="cr-nav-ico">🗺️</span>
              <span>Map</span>
            </a>
            <a href="#/directories" class="cr-nav-tab ${path === '/directories' || path === '/parents' || path === '/drivers' ? 'active' : ''}">
              <span class="cr-nav-ico">👥</span>
              <span>Directory</span>
            </a>
            <a href="#/settings" class="cr-nav-tab ${path === '/settings' ? 'active' : ''}">
              <span class="cr-nav-ico">⚙️</span>
              <span>Settings</span>
            </a>
          </nav>
        `;
      }
    } else if (isDriver) {
      // 🚌 Driver App Navigation: Console, Settings
      bottomNavHtml = `
        <nav class="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 px-8 py-2.5 flex items-center justify-around text-[11px] font-bold text-slate-500 shadow-lg">
          <a href="#/" class="flex flex-col items-center gap-1 ${path === '/' || path === '' ? 'text-amber-600 dark:text-amber-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-xl">🚌</span>
            <span>Driver Console</span>
          </a>
          <a href="#/settings" class="flex flex-col items-center gap-1 ${path === '/settings' ? 'text-amber-600 dark:text-amber-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-xl">⚙️</span>
            <span>Settings</span>
          </a>
        </nav>
      `;
    } else if (isParent) {
      // 👨‍👩‍👧 Parent App Navigation: Transit Status, Live Map, Settings
      bottomNavHtml = `
        <nav class="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 px-8 py-2.5 flex items-center justify-around text-[11px] font-bold text-slate-500 shadow-lg">
          <a href="#/" class="flex flex-col items-center gap-1 ${path === '/' || path === '' ? 'text-blue-600 dark:text-blue-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-xl">👨‍👩‍👧</span>
            <span>Transit Status</span>
          </a>
          <a href="#/live-map" class="flex flex-col items-center gap-1 ${path === '/live-map' ? 'text-blue-600 dark:text-blue-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-xl">🗺️</span>
            <span>Live Map</span>
          </a>
          <a href="#/settings" class="flex flex-col items-center gap-1 ${path === '/settings' ? 'text-blue-600 dark:text-blue-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-xl">⚙️</span>
            <span>Settings</span>
          </a>
        </nav>
      `;
    } else if (isAdmin) {
      // 🛡️ Admin Suite Navigation (Staff Approvals & Settings Only)
      bottomNavHtml = `
        <nav class="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center justify-around text-[10px] font-bold text-slate-500 shadow-lg">
          <a href="#/admin" class="flex flex-col items-center gap-1 ${path === '/' || path === '' || path === '/admin' ? 'text-purple-600 dark:text-purple-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-xl">🛡️</span>
            <span>Approvals</span>
          </a>
          <a href="#/settings" class="flex flex-col items-center gap-1 ${path === '/settings' ? 'text-purple-600 dark:text-purple-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-xl">⚙️</span>
            <span>Settings</span>
          </a>
        </nav>
      `;
    } else {
      // 🏢 Gate Staff Navigation (Dedicated Options for Drivers & Parents)
      bottomNavHtml = `
        <nav class="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border-t border-slate-200 dark:border-slate-800 px-2 py-2 flex items-center justify-around text-[10px] font-bold text-slate-500 shadow-lg">
          <a href="#/" class="flex flex-col items-center gap-1 ${path === '/' || path === '' ? 'text-emerald-600 dark:text-emerald-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-lg">🏢</span>
            <span>Gate Desk</span>
          </a>
          <a href="#/entry-exit-scanner" class="flex flex-col items-center gap-1 ${path === '/entry-exit-scanner' ? 'text-emerald-600 dark:text-emerald-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-lg">📷</span>
            <span>Scan Pass</span>
          </a>
          <a href="#/directories" class="flex flex-col items-center gap-1 ${path === '/directories' || path === '/parents' || path === '/drivers' ? 'text-emerald-600 dark:text-emerald-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-lg">👥</span>
            <span>Accounts</span>
          </a>
          <a href="#/settings" class="flex flex-col items-center gap-1 ${path === '/settings' ? 'text-emerald-600 dark:text-emerald-400' : 'hover:text-slate-900 dark:hover:text-white'}">
            <span class="text-lg">⚙️</span>
            <span>Settings</span>
          </a>
        </nav>
      `;
    }

    // Render Shell with Header, Page Content, and Role Mobile Bottom Navigation
    appEl.innerHTML = `
      ${window.HeaderComponent.render(user)}
      <main class="pb-24 sm:pb-12">
        ${pageHtml}
      </main>
      ${bottomNavHtml}
    `;

    if (isMobileMode) {
      const adminLogsTab = document.getElementById('admin-mobile-logs-tab');
      if (adminLogsTab) {
        adminLogsTab.onclick = () => {
          if (window.location.hash !== '#/admin' && window.location.hash !== '#/' && window.location.hash !== '') {
            if (window.AdminDashboardPage) window.AdminDashboardPage.mobileTab = 'logs';
            window.location.hash = '#/admin';
          } else if (typeof window.switchAdminMobileTab === 'function') {
            window.switchAdminMobileTab('logs');
          }
        };
      }
      const adminHomeTab = document.getElementById('admin-mobile-home-tab');
      if (adminHomeTab) {
        adminHomeTab.onclick = () => {
          if (window.AdminDashboardPage) window.AdminDashboardPage.mobileTab = 'access';
          if (typeof window.switchAdminMobileTab === 'function') window.switchAdminMobileTab('access');
        };
      }
    }

    window.HeaderComponent.attachEvents(user);
    if (attachCallback) attachCallback();
    if (window.i18n) window.i18n.translateDOM();
    if (window.CampusTour && typeof window.CampusTour.maybeStart === 'function' && (path === '/' || path === '' || path === '/admin')) {
      window.CampusTour.maybeStart(user, activeApp);
    }
    if (typeof window.maybePromptUserReview === 'function' && (path === '/' || path === '' || path === '/admin')) {
      window.maybePromptUserReview(user);
    }
  } catch (err) {
    console.error('[CampusRide Routing Error]:', err);
    const activeApp = detectAppRole();
    if (window.LoginPage) {
      appEl.innerHTML = window.LoginPage.render(activeApp || 'staff');
      window.LoginPage.attachEvents();
    }
  }
}

  // User Reviews & Suggestions Modal (14-day initial prompt, 45-day snooze on reject, manual trigger in Settings)
  window.showReviewModal = function(user, isManual = false) {
    if (!user || document.getElementById('cr-review-modal')) return;
    const stateKey = `campusride_review_state_${user.id}`;
    const loadState = () => {
      try { return JSON.parse(localStorage.getItem(stateKey) || '{}') || {}; } catch { return {}; }
    };
    const saveState = (s) => {
      try { localStorage.setItem(stateKey, JSON.stringify(s)); } catch {}
    };

    const modal = document.createElement('div');
    modal.id = 'cr-review-modal';
    modal.className = 'cr-dialog-backdrop';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(2,6,23,0.72);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);';
    let selectedRating = 5;
    const labels = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very Good', 5: 'Excellent!' };

    modal.innerHTML = `
      <div class="cr-dialog-card p-6 space-y-4 relative" style="max-width:440px;width:100%;padding:24px;text-align:left;">
        <button type="button" id="cr-review-close-x" class="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-800 dark:hover:text-white font-bold flex items-center justify-center cursor-pointer">✕</button>
        <div class="text-center space-y-1.5 pt-1">
          <div class="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center text-2xl mx-auto">⭐</div>
          <h3 class="text-lg font-black text-slate-900 dark:text-white">How is CampusRide working for you?</h3>
          <p class="text-xs text-slate-500 dark:text-slate-400">Share your rating or suggestions — your feedback goes directly to the CampusRide Admin to improve the app.</p>
        </div>

        <div class="flex flex-col items-center gap-1.5 py-2">
          <div id="cr-review-stars" class="flex items-center gap-2">
            ${[1, 2, 3, 4, 5].map(n => `
              <button type="button" data-star="${n}" class="cr-star-btn text-3xl transition-transform hover:scale-110 cursor-pointer text-amber-400" title="${labels[n]}">★</button>
            `).join('')}
          </div>
          <span id="cr-review-rating-label" class="text-xs font-extrabold text-amber-600 dark:text-amber-400">5 / 5 — Excellent!</span>
        </div>

        <div class="space-y-1.5">
          <label class="block text-xs font-bold text-slate-600 dark:text-slate-300">Suggestions or Feedback (Optional)</label>
          <textarea id="cr-review-comment" rows="3" maxlength="800" class="cr-input w-full text-xs resize-none" placeholder="Tell us what you like or what we should improve..."></textarea>
        </div>

        <div class="flex items-center gap-2 pt-1">
          <button type="button" id="cr-review-later-btn" class="cr-btn cr-btn-secondary flex-1 text-xs py-2.5 font-bold cursor-pointer">
            Not Now
          </button>
          <button type="button" id="cr-review-submit-btn" class="cr-btn cr-btn-primary flex-1 text-xs py-2.5 font-black cursor-pointer">
            ⭐ Submit Review
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const updateStars = () => {
      modal.querySelectorAll('.cr-star-btn').forEach(btn => {
        const s = Number(btn.getAttribute('data-star'));
        btn.className = `cr-star-btn text-3xl transition-transform hover:scale-110 cursor-pointer ${s <= selectedRating ? 'text-amber-400' : 'text-slate-300 dark:text-slate-700'}`;
      });
      const lbl = document.getElementById('cr-review-rating-label');
      if (lbl) lbl.textContent = `${selectedRating} / 5 — ${labels[selectedRating] || ''}`;
    };

    modal.querySelectorAll('.cr-star-btn').forEach(btn => {
      btn.onclick = () => {
        selectedRating = Number(btn.getAttribute('data-star')) || 5;
        updateStars();
      };
    });

    const dismissAndSnooze = () => {
      const cur = loadState();
      if (!cur.firstSeenAt) cur.firstSeenAt = Date.now();
      if (!isManual) {
        // Snooze for 45 days (1.5 months) when user rejects/dismisses auto prompt
        cur.snoozeUntil = Date.now() + (45 * 86400000);
        saveState(cur);
      }
      modal.remove();
    };

    document.getElementById('cr-review-close-x').onclick = dismissAndSnooze;
    document.getElementById('cr-review-later-btn').onclick = dismissAndSnooze;
    modal.onclick = (e) => { if (e.target === modal) dismissAndSnooze(); };

    const submitBtn = document.getElementById('cr-review-submit-btn');
    submitBtn.onclick = async () => {
      const comment = (document.getElementById('cr-review-comment').value || '').trim();
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending...';
      try {
        await window.api.request('/api/reviews', {
          method: 'POST',
          body: JSON.stringify({ rating: selectedRating, comment })
        });
        const cur = loadState();
        if (!cur.firstSeenAt) cur.firstSeenAt = Date.now();
        cur.submittedAt = Date.now();
        delete cur.snoozeUntil;
        saveState(cur);
        modal.remove();
        window.showToast('Thank you for your review & suggestions! ⭐', 'success');
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = '⭐ Submit Review';
        window.showToast(err.message || 'Could not submit review', 'error');
      }
    };
  };

  window.maybePromptUserReview = function(user) {
    if (!user || user.role === 'admin') return;
    const stateKey = `campusride_review_state_${user.id}`;
    let state = {};
    try { state = JSON.parse(localStorage.getItem(stateKey) || '{}') || {}; } catch {}
    if (!state.firstSeenAt) {
      state.firstSeenAt = Date.now();
      try { localStorage.setItem(stateKey, JSON.stringify(state)); } catch {}
      return;
    }
    if (state.submittedAt) return;
    if (state.snoozeUntil && Date.now() < state.snoozeUntil) return;
    if (Date.now() - state.firstSeenAt < (14 * 86400000)) return;

    setTimeout(() => {
      if (document.getElementById('language-gate-modal') ||
          document.getElementById('parent-missing-address-modal') ||
          document.getElementById('campus-tour-overlay') ||
          document.getElementById('cr-review-modal')) return;
      if (window.DriverHomePage && window.DriverHomePage.journeyActive) return;
      window.showReviewModal(user, false);
    }, 1800);
  };

  // Background helper to ensure persistent staff passes and vehicle vault survive server redeployments (§Indestructible Staff & Vehicle Vault)
  window.syncPersistentStaffRegistry = async function() {
    try {
      const nowMs = Date.now();
      if (window._lastStaffRegistrySyncAt && (nowMs - window._lastStaffRegistrySyncAt) < 300000) {
        return;
      }
      window._lastStaffRegistrySyncAt = nowMs;
      const res = await window.api.request('/api/drivers');
      const serverStaff = (res.drivers || []).filter(d => d.type === 'staff');

      let vault = {};
      try {
        vault = JSON.parse(localStorage.getItem('campusride_staff_vehicle_vault') || '{}');
      } catch (e) {}

      let localStaff = [];
      try {
        localStaff = JSON.parse(localStorage.getItem('campusride_persistent_staff_registry') || '[]');
      } catch (e) {}

      if (serverStaff.length > 0) {
        let needsServerSync = false;
        const mergedStaff = serverStaff.map(s => {
          const sId = String(s.id || '').trim();
          const sName = String(s.driver_name || '').trim().toLowerCase();
          const sLabel = String(s.label || '').trim().toLowerCase();

          // Check vault first, then check localStaff
          const vaultItem = vault[sId] || vault[sName] || vault[sLabel];
          const localItem = Array.isArray(localStaff) ? localStaff.find(ls => (ls.id && ls.id === sId) || (ls.driver_name && ls.driver_name.toLowerCase() === sName)) : null;

          const savedVan = vaultItem?.van_no || localItem?.van_no;
          const savedType = vaultItem?.vehicle_type || localItem?.vehicle_type;
          const savedPhone = vaultItem?.phone || localItem?.phone;

          let changed = false;
          if (savedVan && savedVan !== 'STAFF PASS' && savedVan !== 'Staff Pass' && (!s.van_no || s.van_no === 'STAFF PASS' || s.van_no === 'Staff Pass')) {
            s.van_no = savedVan;
            changed = true;
          }
          if (savedType && savedType !== 'walk_in' && (!s.vehicle_type || s.vehicle_type === 'walk_in')) {
            s.vehicle_type = savedType;
            changed = true;
          }
          if (savedPhone && !s.phone) {
            s.phone = savedPhone;
            changed = true;
          }

          if (changed) {
            needsServerSync = true;
            // Ensure vault stays in sync
            vault[sId] = { van_no: s.van_no, vehicle_type: s.vehicle_type, phone: s.phone, label: s.label, name: s.driver_name, updated_at: Date.now() };
            if (sName) vault[sName] = vault[sId];
          }
          return s;
        });

        localStorage.setItem('campusride_persistent_staff_registry', JSON.stringify(mergedStaff));
        localStorage.setItem('campusride_staff_vehicle_vault', JSON.stringify(vault));

        if (needsServerSync) {
          await window.api.request('/api/drivers/sync', {
            method: 'POST',
            body: JSON.stringify({ staffList: mergedStaff })
          });
        }
        return;
      }

      // If server is completely empty (0 staff), restore from device storage
      if (Array.isArray(localStaff) && localStaff.length > 0) {
        const deletedArr = JSON.parse(localStorage.getItem('campusride_deleted_staff_ids') || '[]');
        const deletedSet = new Set(deletedArr);
        const validStaff = localStaff.filter(s => s && s.id && !deletedSet.has(s.id));
        if (validStaff.length > 0) {
          await window.api.request('/api/drivers/sync', {
            method: 'POST',
            body: JSON.stringify({ staffList: validStaff })
          });
        }
      }
    } catch (e) {
      // Non-blocking background sync
    }
  };

  function isInstalledAppEnv() {
    try {
      const ua = navigator.userAgent || '';
      const params = new URLSearchParams(window.location.search || '');
      if (params.get('app') === 'exe') {
        try { sessionStorage.setItem('campusride_exe_session', '1'); } catch {}
        return true;
      }
      if (params.get('app') === 'apk') {
        try { sessionStorage.setItem('campusride_apk_session', '1'); } catch {}
        return true;
      }
      try {
        if (sessionStorage.getItem('campusride_exe_session') === '1' || sessionStorage.getItem('campusride_apk_session') === '1') return true;
      } catch {}

      const isNativeOrWebView = Boolean(
        window.CampusRideAndroid ||
        /CampusRideNativeAPK/i.test(ua) ||
        window.WebToApk ||
        window.AppMint ||
        window.Capacitor ||
        window.ReactNativeWebView ||
        /; wv\)|\bwv\b/i.test(ua)
      );
      const isStandaloneApp = Boolean(
        (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        (window.matchMedia && window.matchMedia('(display-mode: minimal-ui)').matches) ||
        window.navigator.standalone === true ||
        String(document.referrer || '').startsWith('android-app://')
      );
      return isNativeOrWebView || isStandaloneApp;
    } catch {
      return false;
    }
  }

  function isDownloadPortalPath() {
    try {
      const p = window.location.pathname || '/';
      return (
        p === '/apk-9f4k2m7q8w3x5r1n6v' || p === '/apk-9f4k2m7q8w3x5r1n6v/' ||
        p === '/exe-7h3p8z2c9t4b6m1y5d' || p === '/exe-7h3p8z2c9t4b6m1y5d/' ||
        p.startsWith('/downloads/')
      );
    } catch {
      return false;
    }
  }

  function isMobileBrowserDevice() {
    try {
      const ua = navigator.userAgent || '';
      if (navigator.userAgentData && typeof navigator.userAgentData.mobile === 'boolean') {
        return navigator.userAgentData.mobile;
      }
      if (/iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
        return true;
      }
      const smallViewport = window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
      const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      return Boolean(smallViewport && hasTouch);
    } catch {
      return false;
    }
  }

  function ensureFloatingBrowserDownloadBtn() {
    const existing = document.getElementById('cr-browser-download-fab');
    if (isInstalledAppEnv() || isDownloadPortalPath()) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;

    const isMobile = isMobileBrowserDevice();
    const targetUrl = isMobile ? '/apk-9f4k2m7q8w3x5r1n6v' : '/exe-7h3p8z2c9t4b6m1y5d';

    const fab = document.createElement('button');
    fab.type = 'button';
    fab.id = 'cr-browser-download-fab';
    fab.setAttribute('aria-label', isMobile ? 'Download CampusRide Mobile App' : 'Download CampusRide PC App');
    fab.className = [
      'fixed',
      isMobile ? 'bottom-20 right-3.5' : 'bottom-5 right-5',
      'z-[75] inline-flex items-center gap-2 px-3.5 py-2.5 rounded-full',
      'bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white',
      'text-xs font-black tracking-tight shadow-xl shadow-indigo-600/35',
      'border border-indigo-400/40 cursor-pointer transition-all'
    ].join(' ');
    fab.innerHTML = `
      <span class="text-sm leading-none">${isMobile ? '📱' : '💻'}</span>
      <span>${isMobile ? 'Download App' : 'Download PC App'}</span>
    `;
    fab.onclick = () => {
      window.location.href = targetUrl;
    };

    document.body.appendChild(fab);
    if (window.i18n) window.i18n.translateDOM(fab);
  }

  function maybeShowBrowserDownloadPrompt() {
    if (isInstalledAppEnv() || isDownloadPortalPath()) return;
    if (document.getElementById('language-gate-modal')) {
      setTimeout(maybeShowBrowserDownloadPrompt, 450);
      return;
    }

    const isMobile = isMobileBrowserDevice();
    try {
      if (sessionStorage.getItem('campusride_app_download_dismissed') === '1') return;
      if (!isMobile && localStorage.getItem('campusride_pc_download_never') === '1') return;
    } catch {}
    if (document.getElementById('cr-mobile-browser-download-modal')) return;

    const targetUrl = isMobile ? '/apk-9f4k2m7q8w3x5r1n6v' : '/exe-7h3p8z2c9t4b6m1y5d';
    const titleText = isMobile ? 'Download CampusRide App?' : 'Download CampusRide PC App?';
    const descText = isMobile
      ? 'Want to download the CampusRide mobile app for faster access and instant alerts?'
      : 'Want to download the CampusRide Windows desktop app (.exe) for quick launch directly from your PC?';

    const modal = document.createElement('div');
    modal.id = 'cr-mobile-browser-download-modal';
    modal.className = 'cr-dialog-backdrop';
    modal.innerHTML = `
      <div class="cr-dialog-card cr-dialog-tone-parent">
        <div class="cr-dialog-bar"></div>
        <div class="cr-dialog-body">
          <div class="cr-dialog-icon">${isMobile ? '📱' : '💻'}</div>
          <span class="cr-dialog-badge">CampusRide App</span>
          <h3 class="cr-dialog-title">${titleText}</h3>
          <p class="cr-dialog-msg">${descText}</p>
          ${!isMobile ? `
            <label style="display:flex;align-items:center;justify-content:center;gap:8px;font-size:12px;font-weight:600;margin-top:12px;cursor:pointer;opacity:0.85;">
              <input type="checkbox" id="cr-download-never-cb" style="width:16px;height:16px;cursor:pointer;" />
              <span>Don't show again for next time</span>
            </label>
          ` : ''}
          <div class="cr-dialog-actions">
            <button type="button" id="cr-download-no-btn" class="cr-dialog-btn-cancel">No, Stay Here</button>
            <button type="button" id="cr-download-yes-btn" class="cr-dialog-btn-ok">Yes, Download</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    if (window.i18n) window.i18n.translateDOM(modal);

    const persistPcNeverIfChecked = () => {
      if (isMobile) return;
      const neverCb = document.getElementById('cr-download-never-cb');
      if (neverCb && neverCb.checked) {
        try { localStorage.setItem('campusride_pc_download_never', '1'); } catch {}
      }
    };

    const noBtn = document.getElementById('cr-download-no-btn');
    const yesBtn = document.getElementById('cr-download-yes-btn');
    if (noBtn) {
      noBtn.onclick = () => {
        try { sessionStorage.setItem('campusride_app_download_dismissed', '1'); } catch {}
        persistPcNeverIfChecked();
        modal.remove();
      };
    }
    if (yesBtn) {
      yesBtn.onclick = () => {
        persistPcNeverIfChecked();
        window.location.href = targetUrl;
      };
    }
  }

  // Styled CampusRide Confirmation & Alert Modals (replaces ugly native confirm() / alert())
  window.crShowDialog = function(opts = {}) {
    return new Promise((resolve) => {
      const cfg = typeof opts === 'string' ? { message: opts } : (opts || {});
      const isAlert = cfg.mode === 'alert';
      const tone = cfg.tone || (isAlert ? 'primary' : 'danger');
      const role = detectAppRole() || (window.currentUser && window.currentUser.role) || localStorage.getItem('campusride_app_role') || 'parent';

      const escHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

      const defaults = {
        danger:  { toneCls: 'cr-dialog-tone-danger',  icon: '🗑️', badge: 'Confirm Action' },
        warning: { toneCls: 'cr-dialog-tone-warning', icon: '⚠️', badge: 'Please Note' },
        success: { toneCls: 'cr-dialog-tone-success', icon: '✅', badge: 'Confirm Update' },
        primary: {
          toneCls: ['staff', 'driver', 'admin', 'parent'].includes(role) ? `cr-dialog-tone-${role}` : 'cr-dialog-tone-parent',
          icon: '🚌',
          badge: 'CampusRide'
        }
      };

      const d = defaults[tone] || defaults.primary;
      const icon = cfg.icon || d.icon;
      const badge = cfg.badge || d.badge;
      const title = cfg.title || (isAlert ? 'Notice' : 'Are you sure?');
      const message = cfg.message || '';
      const confirmText = cfg.confirmText || (isAlert ? 'Got It' : (tone === 'danger' ? 'Yes, Delete' : 'Confirm'));
      const cancelText = cfg.cancelText || 'Cancel';

      const prev = document.getElementById('cr-styled-dialog');
      if (prev) prev.remove();

      const overlay = document.createElement('div');
      overlay.id = 'cr-styled-dialog';
      overlay.className = 'cr-dialog-backdrop';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = `
        <div class="cr-dialog-card ${d.toneCls}">
          <div class="cr-dialog-bar"></div>
          <div class="cr-dialog-body">
            <div class="cr-dialog-icon">${icon}</div>
            <span class="cr-dialog-badge">${escHtml(badge)}</span>
            <h3 class="cr-dialog-title">${escHtml(title)}</h3>
            <p class="cr-dialog-msg">${escHtml(message)}</p>
            <div class="cr-dialog-actions ${isAlert ? 'single' : ''}">
              ${isAlert ? '' : `
                <button type="button" id="cr-dialog-cancel-btn" class="cr-dialog-btn-cancel">
                  ${escHtml(cancelText)}
                </button>
              `}
              <button type="button" id="cr-dialog-ok-btn" class="cr-dialog-btn-ok">
                ${escHtml(confirmText)}
              </button>
            </div>
          </div>
        </div>
      `;

      document.body.appendChild(overlay);
      if (window.i18n) window.i18n.translateDOM(overlay);

      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        resolve(val);
      };

      const onKeyDown = (e) => {
        if (e.key === 'Escape') finish(isAlert ? true : false);
      };
      document.addEventListener('keydown', onKeyDown);

      overlay.onclick = (e) => {
        if (e.target === overlay) finish(isAlert ? true : false);
      };
      const cancelBtn = overlay.querySelector('#cr-dialog-cancel-btn');
      if (cancelBtn) cancelBtn.onclick = () => finish(false);
      const okBtn = overlay.querySelector('#cr-dialog-ok-btn');
      if (okBtn) {
        okBtn.onclick = () => finish(true);
        try { okBtn.focus(); } catch {}
      }
    });
  };

  window.crConfirm = function(opts) {
    const cfg = typeof opts === 'string' ? { message: opts } : (opts || {});
    return window.crShowDialog({ ...cfg, mode: 'confirm' });
  };

  window.crAlert = function(opts) {
    const cfg = typeof opts === 'string' ? { message: opts } : (opts || {});
    return window.crShowDialog({ ...cfg, mode: 'alert' });
  };

  function playStartupIntroThen(onIntroDone) {
    if (isDownloadPortalPath()) {
      onIntroDone();
      return;
    }
    if (window.CampusRideIntro && typeof window.CampusRideIntro.onDone === 'function') {
      window.CampusRideIntro.onDone(onIntroDone);
      return;
    }
    onIntroDone();
  }

  window.CampusRideNotif = {
    getRole() {
      try {
        const r = detectAppRole() || (window.currentUser && window.currentUser.role) || localStorage.getItem('campusride_app_role') || 'app';
        return String(r).toLowerCase();
      } catch {
        return 'app';
      }
    },
    isManualEnabled() {
      try {
        return localStorage.getItem('campusride_notif_enabled_' + this.getRole()) !== 'false';
      } catch {
        return true;
      }
    },
    hasSystemPermission() {
      try {
        if (window.CampusRideAndroid && typeof window.CampusRideAndroid.getNotificationState === 'function') {
          return String(window.CampusRideAndroid.getNotificationState() || '').toLowerCase() === 'granted';
        }
        const qs = new URLSearchParams(window.location.search || '');
        const isExe = Boolean(window.__crPcTrayActive || qs.get('app') === 'exe' || sessionStorage.getItem('campusride_exe_session') === '1');
        if (isExe) return true;
        if ('Notification' in window) {
          return Notification.permission === 'granted';
        }
        return true;
      } catch {
        return false;
      }
    },
    isEnabled() {
      return this.isManualEnabled() && this.hasSystemPermission();
    },
    syncBellButtons() {
      const enabled = this.isEnabled();
      window.__crLastNotifEnabled = enabled;
      const permitted = this.hasSystemPermission();
      const bellOnSvg = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
      const bellOffSvg = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5"/><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
      document.querySelectorAll('#alerts-bell-btn').forEach((btn) => {
        btn.innerHTML = enabled ? bellOnSvg : bellOffSvg;
        btn.classList.toggle('opacity-60', !enabled);
        btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
        btn.setAttribute(
          'title',
          enabled
            ? 'Notifications ON — Click to turn off'
            : (!permitted
                ? 'Notification permission not granted — Click to enable notifications'
                : 'Notifications OFF — Click to turn on')
        );
      });
    },
    syncSwNotifState(enabled) {
      try {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'SET_NOTIF_ENABLED', enabled: Boolean(enabled) });
        }
      } catch {}
    },
    async subscribeWebPush() {
      try {
        if (window.ParentHomePage && typeof window.ParentHomePage.subscribeDevicePush === 'function') {
          await window.ParentHomePage.subscribeDevicePush(false);
          return true;
        }
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
        let reg = await navigator.serviceWorker.getRegistration('/');
        if (!reg) reg = await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        const keyRes = await window.api.request('/api/push/vapid-public-key');
        const publicKey = keyRes && keyRes.publicKey;
        if (!publicKey) return false;
        const pad = '='.repeat((4 - (publicKey.length % 4)) % 4);
        const b64 = (publicKey + pad).replace(/-/g, '+').replace(/_/g, '/');
        const raw = window.atob(b64);
        const arr = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: arr });
        await window.api.request('/api/push/subscribe', {
          method: 'POST',
          body: JSON.stringify({ subscription: sub.toJSON ? sub.toJSON() : sub })
        });
        return true;
      } catch {
        return false;
      }
    },
    async unsubscribeAllDevicePush(pauseNotifications = false) {
      try {
        let sub = null;
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration('/');
          sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
        }
        const fcmTok = (() => { try { return localStorage.getItem('campusride_native_fcm_token') || ''; } catch { return ''; } })();
        const isApk = Boolean(window.CampusRideAndroid || window.WebToApk || window.AppMint || window.Capacitor);
        if (window.api && window.api.token) {
          await window.api.request('/api/push/unsubscribe', {
            method: 'POST',
            body: JSON.stringify({
              endpoint: sub ? sub.endpoint : undefined,
              token: fcmTok || undefined,
              clearPlatformSubs: isApk ? 'fcm' : 'web',
              pauseNotifications: Boolean(pauseNotifications)
            })
          }).catch(() => {});
        }
        if (sub) {
          try { await sub.unsubscribe(); } catch {}
        }
      } catch {}
    },
    async setEnabled(enabled) {
      const next = Boolean(enabled);
      const roleKey = 'campusride_notif_enabled_' + this.getRole();

      if (!next) {
        try { localStorage.setItem(roleKey, 'false'); } catch {}
        this.syncBellButtons();
        this.syncSwNotifState(false);
        if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
        await this.unsubscribeAllDevicePush(true);
        if (typeof window.showToast === 'function') {
          window.showToast('🔕 Notifications turned OFF — no alerts will be sent until turned on again', 'info');
        }
        return false;
      }

      // Turning ON: verify or request system/browser/APK notification permission first
      if (window.CampusRideAndroid && typeof window.CampusRideAndroid.requestNotificationPermission === 'function') {
        try {
          const getState = () => (typeof window.CampusRideAndroid.getNotificationState === 'function'
            ? String(window.CampusRideAndroid.getNotificationState() || '').toLowerCase()
            : 'granted');
          let st = getState();
          try { localStorage.setItem(roleKey, 'true'); } catch {}
          if (st !== 'granted') {
            window.CampusRideAndroid.requestNotificationPermission();
            // Re-check briefly in case the user approves the native dialog right away
            let rearmedOnce = false;
            [500, 1200, 2200, 3500].forEach((ms) => {
              setTimeout(async () => {
                if (!rearmedOnce && getState() === 'granted' && this.isManualEnabled()) {
                  rearmedOnce = true;
                  this.syncBellButtons();
                  this.syncSwNotifState(true);
                  if (window.api && window.api.token) {
                    await window.api.request('/api/push/preference', { method: 'POST', body: JSON.stringify({ enabled: true }) }).catch(() => {});
                  }
                  if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
                  if (window.ParentHomePage && window.currentUser) window.ParentHomePage.initPushBanner(window.currentUser);
                }
              }, ms);
            });
            this.syncBellButtons();
            if (typeof window.showToast === 'function') {
              window.showToast('🔔 Please tap Allow on the notification permission prompt to turn alerts ON.', 'info');
            }
            return this.isEnabled();
          }
          if (window.api && window.api.token) {
            await window.api.request('/api/push/preference', { method: 'POST', body: JSON.stringify({ enabled: true }) }).catch(() => {});
          }
          this.syncBellButtons();
          this.syncSwNotifState(true);
          if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
          if (window.ParentHomePage && window.currentUser) window.ParentHomePage.initPushBanner(window.currentUser);
          if (typeof window.showToast === 'function') window.showToast('🔔 Notifications turned ON', 'success');
          return true;
        } catch {}
      }

      if ('Notification' in window) {
        let perm = Notification.permission;
        if (perm === 'default') {
          try { perm = await Notification.requestPermission(); } catch {}
        }
        if (perm !== 'granted') {
          this.syncBellButtons();
          this.syncSwNotifState(false);
          if (perm === 'denied') {
            if (typeof window.crAlert === 'function') {
              window.crAlert({
                title: 'Notifications Blocked in Browser',
                message: 'You previously denied notifications. Tap the 🔒 Lock / Site Settings icon in your browser address bar, set Notifications to Allow, then tap the bell icon again.',
                tone: 'warning',
                icon: '🔕',
                badge: 'Permission Needed'
              });
            } else if (typeof window.showToast === 'function') {
              window.showToast('🔕 Notifications are blocked in browser settings — allow them to enable alerts.', 'warning');
            }
          } else if (typeof window.showToast === 'function') {
            window.showToast('🔕 Notification permission was not granted.', 'info');
          }
          return false;
        }
      }

      try { localStorage.setItem(roleKey, 'true'); } catch {}
      this.syncBellButtons();
      this.syncSwNotifState(true);
      if (window.api && window.api.token) {
        await window.api.request('/api/push/preference', { method: 'POST', body: JSON.stringify({ enabled: true }) }).catch(() => {});
      }
      if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
      await this.subscribeWebPush();
      if (typeof window.showToast === 'function') {
        window.showToast('🔔 Notifications turned ON', 'success');
      }
      return true;
    },
    toggle() {
      return this.setEnabled(!this.isEnabled());
    }
  };

  const PC_TRAY_PORTS = { parent: 47821, driver: 47822, staff: 47823, admin: 47824 };

  window.showDesktopToastNotification = function(title, body, tag = 'campusride') {
    try {
      if (window.CampusRideNotif && !window.CampusRideNotif.isEnabled()) return;
      if (window.CampusRideAndroid || window.WebToApk) return;
      const role = detectAppRole() || (window.currentUser && window.currentUser.role) || localStorage.getItem('campusride_app_role') || 'parent';
      const t = String(title || 'CampusRide Update');
      const b = String(body || '');
      const tg = String(tag || 'campusride');
      if (window.__crPcTrayActive && PC_TRAY_PORTS[role]) {
        fetch(`http://127.0.0.1:${PC_TRAY_PORTS[role]}/notify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: t, body: b, tag: tg, sem: tg })
        }).catch(() => {});
        return;
      }
      if ('Notification' in window && Notification.permission === 'granted') {
        const iconPath = `/assets/apple-icon-${role}.png`;
        new Notification(t, { body: b, icon: iconPath, tag: tg });
      }
    } catch {}
  };

  window.syncCampusRideNativeBridge = function(childrenArr) {
    try {
      const role = detectAppRole() || (window.currentUser && window.currentUser.role) || 'campus';
      const token = (window.api && window.api.token) || '';
      const user = window.currentUser || {};
      const notifEnabled = !window.CampusRideNotif || window.CampusRideNotif.isEnabled();
      const list = Array.isArray(childrenArr) ? childrenArr : (Array.isArray(window.__crParentChildren) ? window.__crParentChildren : []);
      const cIds = list.map(c => c && c.id).filter(Boolean);
      const cVans = list.map(c => c && c.van_id).filter(Boolean);
      const vanId = (user.driverProfile && user.driverProfile.selected_van_id) || (user.parentProfile && user.parentProfile.selected_van_id) || cVans[0] || '';

      // 1. Sync to Windows Desktop EXE Tray Agent (when running inside PC EXE)
      const isExeMode = (() => {
        try {
          const qs = new URLSearchParams(window.location.search || '');
          return qs.get('app') === 'exe' || sessionStorage.getItem('campusride_exe_session') === '1';
        } catch { return false; }
      })();
      if (isExeMode && PC_TRAY_PORTS[role]) {
        fetch(`http://127.0.0.1:${PC_TRAY_PORTS[role]}/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: String(role),
            userId: String(user.id || ''),
            token: String(token || ''),
            displayName: String(user.display_name || user.username || ''),
            vanId: String(vanId),
            childIds: cIds,
            childVanIds: cVans,
            notifEnabled: Boolean(notifEnabled)
          })
        }).then(r => {
          if (r && r.ok) window.__crPcTrayActive = true;
        }).catch(() => {});
      }

      // 2. Sync to Native Android APK Bridge (when running inside APK)
      const bridge = window.CampusRideAndroid;
      if (!bridge || typeof bridge.syncSession !== 'function') return;
      if (!token || !notifEnabled) {
        if (typeof bridge.clearSession === 'function') bridge.clearSession();
        return;
      }
      bridge.syncSession(
        String(role),
        String(user.id || ''),
        String(token),
        String(user.display_name || user.username || ''),
        JSON.stringify(cIds),
        String(vanId),
        JSON.stringify(cVans)
      );
    } catch {}
  };

  function initApp() {
    route();
    window.syncCampusRideNativeBridge();
    if (window.CampusRideNotif) {
      window.CampusRideNotif.syncBellButtons();
      window.CampusRideNotif.syncSwNotifState(window.CampusRideNotif.isEnabled());
    }
    playStartupIntroThen(() => {
      if (window.LanguageGate) window.LanguageGate.check();
      ensureFloatingBrowserDownloadBtn();
      maybeShowBrowserDownloadPrompt();
    });
  }

  const refreshNotifStateOnFocus = async () => {
    if (!window.CampusRideNotif) return;
    const prevEnabled = window.__crLastNotifEnabled;
    const nowEnabled = window.CampusRideNotif.isEnabled();
    const transitionedOn = prevEnabled === false && nowEnabled === true;
    window.CampusRideNotif.syncBellButtons();
    window.CampusRideNotif.syncSwNotifState(nowEnabled);
    if (transitionedOn && window.api && window.api.token) {
      await window.api.request('/api/push/preference', { method: 'POST', body: JSON.stringify({ enabled: true }) }).catch(() => {});
    }
    if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
    if (nowEnabled && window.api && window.api.token) {
      if (window.ParentHomePage && window.currentUser) {
        window.ParentHomePage.initPushBanner(window.currentUser);
      } else if (!window.CampusRideAndroid) {
        window.CampusRideNotif.subscribeWebPush().catch(() => {});
      }
    }
  };
  window.addEventListener('focus', refreshNotifStateOnFocus);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshNotifStateOnFocus();
  });

  window.addEventListener('campusride_event', () => {
    if (window.syncCampusRideNativeBridge) window.syncCampusRideNativeBridge();
  });

  window.addEventListener('hashchange', route);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

  window.addEventListener('campusride_lang_change', () => {
    if (window.i18n) window.i18n.translateDOM();
  });
})();
