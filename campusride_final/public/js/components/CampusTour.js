// CampusRide — Interactive First-Run Spotlight Tutorial (Arrow + Text only, zero human photos, 100% isolated Demo Sandbox)
(function () {
  class CampusTour {
    static isActive = false;
    static steps = [];
    static stepIndex = 0;
    static activeApp = null;
    static activeUser = null;
    static overlayEl = null;
    static origApiRequest = null;
    static origShowToast = null;
    static resizeHandler = null;
    static prevTargetEl = null;

    static getStorageKey(appRole, userId) {
      return `cr_tour_done_v1_${appRole || 'app'}_${userId || 'user'}`;
    }

    static isCompleted(appRole, userId) {
      try {
        return localStorage.getItem(CampusTour.getStorageKey(appRole, userId)) === '1';
      } catch {
        return false;
      }
    }

    static markCompleted(appRole, userId) {
      try {
        localStorage.setItem(CampusTour.getStorageKey(appRole, userId), '1');
      } catch {}
    }

    static getStepsForRole(appRole) {
      if (appRole === 'driver') {
        return [
          {
            selector: '#driver-start-journey-btn',
            title: 'Tap Start Journey',
            body: 'Before picking up or starting your trip, tap this big button. In demo mode you can tap it safely — no real parents are notified!',
            hint: 'Demo Sandbox Active: Tap the highlighted button or Next',
            interactive: true
          },
          {
            selector: '#driver-students-list',
            title: 'Joined Students List',
            body: 'All students assigned to your van appear here with their address. You do not need to mark Pick Up or Drop manually.',
            hint: 'Read-only roster for quick reference'
          },
          {
            selector: '#driver-show-gate-pass-btn',
            title: 'Show Gate Pass QR',
            body: 'Show this QR at the school gate. Entry notifies parents that the van reached campus; Exit ends your journey and turns off GPS automatically.',
            hint: 'Gate Exit automatically stops live GPS'
          },
          {
            selector: '#alerts-bell-btn',
            title: 'Notification Control',
            body: 'Use this bell icon anytime to turn app alerts ON or OFF.',
            hint: 'You are ready to drive!'
          }
        ];
      }

      if (appRole === 'parent') {
        return [
          {
            selector: '#parent-open-live-map-card, #parent-jump-map-btn',
            title: 'Open Live Bus Map',
            body: 'Tap here anytime to watch your child’s van moving live on the street or satellite map with 1-second updates.',
            hint: 'Supports multiple assigned vans'
          },
          {
            selector: '#add-child-modal-btn',
            title: 'Add or Manage Child',
            body: 'Tap + Add Student to link your child to their school van so you receive automatic trip & gate alerts.',
            hint: 'Demo Sandbox Active: Safe to explore'
          },
          {
            selector: '#pickup-drop-logs-list, #gate-logs-list',
            title: 'Live Campus & Trip Alerts',
            body: 'See instant timestamps when the van starts its journey, reaches campus, and leaves campus.',
            hint: 'Updates automatically in real time'
          },
          {
            selector: '#alerts-bell-btn',
            title: 'Notification Bell',
            body: 'Tap the bell icon anytime to turn push notifications ON or OFF.',
            hint: 'Tutorial complete!'
          }
        ];
      }

      if (appRole === 'staff') {
        return [
          {
            selector: 'a[href="#/entry-exit-scanner"]',
            title: 'Gate Pass Scanner',
            body: 'Tap here at the campus gate to scan Driver & Staff QR passes for Entry and Exit.',
            hint: 'Auto-notifies parents on Entry & Exit'
          },
          {
            selector: 'a[href="#/live-map"]',
            title: 'Live Driver Fleet Map',
            body: 'View every campus transit van moving live on the embedded street & satellite map.',
            hint: '1-second live GPS refresh'
          },
          {
            selector: 'a[href="#/van-register"], #dash-filter-all',
            title: 'Gate Registers & Logs',
            body: 'Check active vans inside campus, working staff attendance, and daily entry/exit logs.',
            hint: 'Everything organized in one desk'
          },
          {
            selector: '#alerts-bell-btn',
            title: 'Notification Bell',
            body: 'Tap the bell icon to mute or unmute sound & notification alerts anytime.',
            hint: 'Tutorial complete!'
          }
        ];
      }

      // Admin
      return [
        {
          selector: '.cr-card',
          title: 'Admin Approval Console',
          body: 'Review new gate staff registration requests here and approve or reject them securely.',
          hint: 'Master Administrator workspace'
        },
        {
          selector: 'a[href="#/settings"]',
          title: 'Settings & Security',
          body: 'Customize theme colors, dark mode, language, or update your administrator password here.',
          hint: 'Quick access from top bar or bottom nav'
        },
        {
          selector: '#alerts-bell-btn',
          title: 'Notification Bell',
          body: 'Toggle app alerts ON or OFF anytime with one tap.',
          hint: 'Tutorial complete!'
        }
      ];
    }

    static enableDemoSandbox() {
      if (CampusTour.origApiRequest || !window.api || typeof window.api.request !== 'function') return;
      CampusTour.origApiRequest = window.api.request.bind(window.api);
      window.api.request = async (url, opts = {}) => {
        const method = String((opts && opts.method) || 'GET').toUpperCase();
        const path = String(url || '');
        if (method !== 'GET') {
          if (path.includes('/api/driver/journey/start')) {
            return {
              success: true,
              demo: true,
              journeyActive: true,
              journeyPhase: 'morning',
              journeyStartedAt: new Date().toISOString()
            };
          }
          if (path.includes('/api/location/update')) {
            return { success: true, demo: true };
          }
          return { success: true, demo: true };
        }
        return CampusTour.origApiRequest(url, opts);
      };
    }

    static disableDemoSandbox() {
      if (CampusTour.origApiRequest && window.api) {
        window.api.request = CampusTour.origApiRequest;
      }
      CampusTour.origApiRequest = null;
    }

    static ensureStyles() {
      if (document.getElementById('cr-tour-styles')) return;
      const st = document.createElement('style');
      st.id = 'cr-tour-styles';
      st.textContent = `
        @keyframes crTourPulse {
          0%, 100% { box-shadow: 0 0 0 9999px rgba(2, 6, 23, 0.78), 0 0 0 3px rgba(59, 130, 246, 0.95); }
          50% { box-shadow: 0 0 0 9999px rgba(2, 6, 23, 0.78), 0 0 0 8px rgba(96, 165, 250, 0.55); }
        }
        @keyframes crArrowBob {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-6px); }
        }
        #cr-tour-spotlight {
          position: fixed;
          z-index: 9990;
          border-radius: 16px;
          pointer-events: none;
          transition: top 0.25s ease, left 0.25s ease, width 0.25s ease, height 0.25s ease;
          animation: crTourPulse 1.6s infinite;
        }
        #cr-tour-card {
          position: fixed;
          z-index: 9995;
          width: min(340px, calc(100vw - 24px));
          background: #0f172a;
          color: #f8fafc;
          border: 1.5px solid rgba(96, 165, 250, 0.55);
          border-radius: 20px;
          padding: 16px;
          box-shadow: 0 22px 48px rgba(0, 0, 0, 0.55);
          font-family: 'Inter', system-ui, sans-serif;
        }
        .cr-tour-arrow-wrap {
          display: flex;
          justify-content: center;
          pointer-events: none;
          animation: crArrowBob 1s infinite ease-in-out;
        }
      `;
      document.head.appendChild(st);
    }

    static findTargetElement(selector) {
      if (!selector) return null;
      const parts = selector.split(',').map(s => s.trim()).filter(Boolean);
      for (const sel of parts) {
        const list = document.querySelectorAll(sel);
        for (const el of list) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return el;
        }
      }
      return null;
    }

    static clearPreviousHighlight() {
      if (CampusTour.prevTargetEl) {
        CampusTour.prevTargetEl.style.removeProperty('position');
        CampusTour.prevTargetEl.style.removeProperty('z-index');
        CampusTour.prevTargetEl = null;
      }
    }

    static maybeStart(user, appRole) {
      if (!user || !user.id || !appRole) return;
      if (CampusTour.isActive) return;
      if (CampusTour.isCompleted(appRole, user.id)) return;

      const steps = CampusTour.getStepsForRole(appRole).filter(s => Boolean(CampusTour.findTargetElement(s.selector)));
      if (steps.length === 0) return;

      CampusTour.isActive = true;
      CampusTour.activeUser = user;
      CampusTour.activeApp = appRole;
      CampusTour.steps = steps;
      CampusTour.stepIndex = 0;

      CampusTour.ensureStyles();
      CampusTour.enableDemoSandbox();

      setTimeout(() => {
        if (CampusTour.isActive) CampusTour.renderStep();
      }, 320);

      CampusTour.resizeHandler = () => {
        if (CampusTour.isActive) CampusTour.positionCurrentStep();
      };
      window.addEventListener('resize', CampusTour.resizeHandler);
    }

    static renderStep() {
      if (!CampusTour.isActive) return;
      if (CampusTour.stepIndex >= CampusTour.steps.length) {
        CampusTour.finish(true);
        return;
      }
      const step = CampusTour.steps[CampusTour.stepIndex];
      const target = CampusTour.findTargetElement(step.selector);
      if (!target) {
        CampusTour.stepIndex++;
        CampusTour.renderStep();
        return;
      }

      CampusTour.clearPreviousHighlight();
      try {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {}

      if (!CampusTour.overlayEl) {
        const root = document.createElement('div');
        root.id = 'cr-tour-root';
        root.innerHTML = `
          <div id="cr-tour-blocker" style="position:fixed;inset:0;z-index:9989;background:transparent;"></div>
          <div id="cr-tour-spotlight"></div>
          <div id="cr-tour-card"></div>
        `;
        document.body.appendChild(root);
        CampusTour.overlayEl = root;
      }

      setTimeout(() => {
        if (CampusTour.isActive) CampusTour.positionCurrentStep();
      }, 220);
    }

    static positionCurrentStep() {
      if (!CampusTour.isActive || !CampusTour.overlayEl) return;
      const step = CampusTour.steps[CampusTour.stepIndex];
      const target = CampusTour.findTargetElement(step && step.selector);
      if (!step || !target) return;

      const spot = document.getElementById('cr-tour-spotlight');
      const card = document.getElementById('cr-tour-card');
      if (!spot || !card) return;

      const r = target.getBoundingClientRect();
      const pad = 6;
      spot.style.top = `${Math.max(4, r.top - pad)}px`;
      spot.style.left = `${Math.max(4, r.left - pad)}px`;
      spot.style.width = `${Math.max(32, r.width + pad * 2)}px`;
      spot.style.height = `${Math.max(32, r.height + pad * 2)}px`;

      // Allow clicking ONLY the highlighted element when interactive
      CampusTour.clearPreviousHighlight();
      if (step.interactive) {
        const computed = window.getComputedStyle(target).position;
        if (computed === 'static') target.style.position = 'relative';
        target.style.zIndex = '9992';
        CampusTour.prevTargetEl = target;
      }

      const roleTitle = CampusTour.activeApp === 'driver'
        ? 'Driver Guide (Demo)'
        : CampusTour.activeApp === 'parent'
          ? 'Parent Guide (Demo)'
          : CampusTour.activeApp === 'staff'
            ? 'Staff Guide (Demo)'
            : 'Admin Guide (Demo)';

      const isLast = CampusTour.stepIndex === CampusTour.steps.length - 1;
      const spaceBelow = window.innerHeight - (r.bottom + pad);
      const placeBelow = spaceBelow >= 210 || r.top < 190;

      const arrowUpSvg = `
        <div class="cr-tour-arrow-wrap" style="margin-bottom:6px;">
          <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
            <path d="M14 2L14 20M14 2L6 10M14 2L22 10" stroke="#60a5fa" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
      `;
      const arrowDownSvg = `
        <div class="cr-tour-arrow-wrap" style="margin-top:6px;">
          <svg width="28" height="24" viewBox="0 0 28 24" fill="none">
            <path d="M14 22L14 4M14 22L6 14M14 22L22 14" stroke="#60a5fa" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
      `;

      card.innerHTML = `
        ${placeBelow ? arrowUpSvg : ''}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
          <span style="font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:0.06em;padding:3px 9px;border-radius:999px;background:rgba(59,130,246,0.22);color:#93c5fd;border:1px solid rgba(96,165,250,0.4);">
            ${roleTitle}
          </span>
          <span style="font-size:11px;font-weight:800;color:#94a3b8;">
            ${CampusTour.stepIndex + 1} / ${CampusTour.steps.length}
          </span>
        </div>
        <div style="font-size:16px;font-weight:900;color:#ffffff;line-height:1.25;">${step.title}</div>
        <p style="font-size:12.5px;color:#cbd5e1;line-height:1.5;margin:6px 0 10px 0;">${step.body}</p>
        <div style="font-size:10.5px;font-weight:700;color:#34d399;margin-bottom:12px;">➜ ${step.hint}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <button type="button" id="cr-tour-skip-btn" style="padding:8px 12px;border-radius:11px;border:1px solid rgba(148,163,184,0.35);background:transparent;color:#cbd5e1;font-size:12px;font-weight:700;cursor:pointer;">
            Skip
          </button>
          <button type="button" id="cr-tour-next-btn" style="padding:9px 16px;border-radius:11px;border:none;background:#2563eb;color:#ffffff;font-size:12.5px;font-weight:900;cursor:pointer;box-shadow:0 6px 16px rgba(37,99,235,0.4);">
            ${isLast ? 'Finish ✓' : 'Next →'}
          </button>
        </div>
        ${!placeBelow ? arrowDownSvg : ''}
      `;

      const cardWidth = Math.min(340, window.innerWidth - 24);
      const targetCenterX = r.left + r.width / 2;
      const clampedLeft = Math.max(12, Math.min(window.innerWidth - cardWidth - 12, targetCenterX - cardWidth / 2));
      card.style.left = `${clampedLeft}px`;

      if (placeBelow) {
        const topPos = Math.min(window.innerHeight - 230, r.bottom + pad + 8);
        card.style.top = `${Math.max(12, topPos)}px`;
        card.style.bottom = 'auto';
      } else {
        const bottomPos = Math.max(12, window.innerHeight - (r.top - pad - 8));
        card.style.top = 'auto';
        card.style.bottom = `${bottomPos}px`;
      }

      const skipBtn = document.getElementById('cr-tour-skip-btn');
      const nextBtn = document.getElementById('cr-tour-next-btn');
      if (skipBtn) skipBtn.onclick = () => CampusTour.finish(true);
      if (nextBtn) {
        nextBtn.onclick = () => {
          CampusTour.stepIndex++;
          CampusTour.renderStep();
        };
      }
    }

    static finish(completed = true) {
      if (completed && CampusTour.activeApp && CampusTour.activeUser) {
        CampusTour.markCompleted(CampusTour.activeApp, CampusTour.activeUser.id);
      }
      CampusTour.isActive = false;
      CampusTour.clearPreviousHighlight();
      CampusTour.disableDemoSandbox();
      if (CampusTour.resizeHandler) {
        window.removeEventListener('resize', CampusTour.resizeHandler);
        CampusTour.resizeHandler = null;
      }
      if (CampusTour.overlayEl) {
        try { CampusTour.overlayEl.remove(); } catch {}
        CampusTour.overlayEl = null;
      }
      // Restore clean real account state without leaving demo changes
      if (CampusTour.activeApp === 'driver' && window.DriverHomePage && window.DriverHomePage.refreshStudentsFromServer) {
        window.DriverHomePage.journeyActive = false;
        window.DriverHomePage.journeyPhase = null;
        if (window.DriverHomePage.stopGpsWatch) window.DriverHomePage.stopGpsWatch();
        window.DriverHomePage.refreshStudentsFromServer({ silentTransition: true }).then(() => {
          if (window.DriverHomePage.rerenderWholeConsole) window.DriverHomePage.rerenderWholeConsole();
        }).catch(() => {});
      }
    }
  }

  window.CampusTour = CampusTour;
})();
