// CampusRide — Interactive First-Run Click-Through Tutorial (Auth + All 4 Apps, Arrow + Text only, zero human photos, 100% isolated Demo Sandbox)
(function () {
  class CampusTour {
    static isActive = false;
    static tourKind = 'app'; // 'auth' | 'app'
    static steps = [];
    static stepIndex = 0;
    static activeApp = null;
    static activeUser = null;
    static overlayEl = null;
    static origApiRequest = null;
    static resizeHandler = null;
    static prevTargetEl = null;
    static targetClickCleanup = null;
    static authWaitTimer = null;
    static scrollHandler = null;
    static origHtmlOverflow = '';
    static origBodyOverflow = '';

    static lockScroll() {
      try {
        CampusTour.origHtmlOverflow = document.documentElement.style.overflow || '';
        CampusTour.origBodyOverflow = document.body.style.overflow || '';
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
      } catch {}
    }

    static unlockScroll() {
      try {
        document.documentElement.style.overflow = CampusTour.origHtmlOverflow;
        document.body.style.overflow = CampusTour.origBodyOverflow;
      } catch {}
    }

    static getStorageKey(appRole, userId) {
      return `cr_tour_done_v2_${appRole || 'app'}_${userId || 'user'}`;
    }

    static getAuthStorageKey(appRole) {
      return `cr_auth_tour_done_v2_${appRole || 'app'}`;
    }

    static isCompleted(appRole, userId) {
      try { return localStorage.getItem(CampusTour.getStorageKey(appRole, userId)) === '1'; }
      catch { return false; }
    }

    static markCompleted(appRole, userId) {
      try { localStorage.setItem(CampusTour.getStorageKey(appRole, userId), '1'); } catch {}
    }

    static isAuthCompleted(appRole) {
      try { return localStorage.getItem(CampusTour.getAuthStorageKey(appRole)) === '1'; }
      catch { return false; }
    }

    static markAuthCompleted(appRole) {
      try { localStorage.setItem(CampusTour.getAuthStorageKey(appRole), '1'); } catch {}
    }

    static getAuthSteps(appRole) {
      const regSel = appRole === 'parent'
        ? 'a[href="#/register-parent"]'
        : appRole === 'driver'
          ? 'a[href="#/register-driver"]'
          : appRole === 'staff'
            ? 'a[href="#/register-staff"]'
            : null;

      const steps = [
        {
          selector: '#login-username, #pin-login-form, #login-form',
          title: '1. Sign In to Your Account',
          body: 'Already registered? Enter your Username or Email here (or your 4-digit PIN if saved on this device).',
          hint: 'Tap Next to continue'
        },
        {
          selector: '#login-password, #login-form',
          title: '2. Enter Password',
          body: 'Type your account password here. You can tap the eye icon to check what you typed.',
          hint: 'Forgot username/password links are right above the boxes'
        },
        {
          selector: '#login-submit-btn, #pin-submit-btn',
          title: '3. Tap Sign In',
          body: 'Once your username and password are filled, tap Sign In to open your dashboard.',
          hint: regSel ? 'Next: how to create a brand-new account' : 'Master Admin logs in directly here'
        }
      ];

      if (regSel) {
        steps.push({
          selector: regSel,
          title: '4. New User? Create Account Here',
          body: 'First time using CampusRide? Tap this link to fill your registration form and create your account in 30 seconds.',
          hint: 'After signing in, an interactive app tour will guide you!'
        });
      }
      return steps;
    }

    static getStepsForRole(appRole) {
      if (appRole === 'driver') {
        return [
          {
            selector: '#driver-start-journey-btn',
            title: 'Step 1: Tap Start Journey',
            body: 'Tap the highlighted Start Journey button now to begin your trip. (Demo mode: no real parents are notified!)',
            hint: 'Tap Start Journey to continue',
            requireClick: true
          },
          {
            selector: '#driver-gps-lock-pill',
            title: 'Step 2: Live GPS Active',
            body: 'Great! Live GPS turns on automatically so Parents and Staff can watch your van on the map every second.',
            hint: 'Tap Next to see how to stop a journey early'
          },
          {
            selector: '#driver-end-journey-btn',
            title: 'Step 3: End Journey Anytime',
            body: 'Started by mistake or finished early? Tap End Journey right here to stop live GPS immediately.',
            hint: 'Tap End Journey to continue',
            requireClick: true
          },
          {
            selector: '#driver-students-list',
            title: 'Step 4: Joined Students & Navigation',
            body: 'All students assigned to your van appear here with their address, 1-tap Navigate Google Maps directions, and live Absent Today badges.',
            hint: 'Use the search bar above to find any student'
          },
          {
            selector: '#driver-open-requests-btn',
            title: 'Step 5: Van Ride Requests & Seats',
            body: 'Tap Requests anytime to view parent ride requests, set your max Van Seat Capacity, and Approve or Decline.',
            hint: 'Keep your student list organized cleanly'
          },
          {
            selector: '#driver-show-gate-pass-btn',
            title: 'Step 6: Open Gate Pass QR',
            body: 'Tap Show Gate Pass QR to open your pass for the school gate scanner.',
            hint: 'Tap Show Gate Pass QR to preview it',
            requireClick: true
          },
          {
            selector: '#close-qr-pass-modal',
            title: 'Step 7: Your Gate Pass QR',
            body: 'Show this QR code to the gate staff scanner. Entry notifies parents "van reached campus"; Exit ends your journey and stops GPS automatically!',
            hint: 'Tap Next to close preview',
            onAfterStep: () => {
              const c = document.getElementById('close-qr-pass-modal');
              if (c) { try { c.click(); } catch {} }
            }
          },
          {
            selector: '#alerts-bell-btn',
            title: 'Step 8: Notification Control',
            body: 'Use this bell icon anytime to turn app alerts ON or OFF.',
            hint: 'Driver tour complete!'
          }
        ];
      }

      if (appRole === 'parent') {
        return [
          {
            selector: '#parent-manual-refresh-btn',
            title: 'Step 1: Live Status & Refresh',
            body: 'Check your child’s current van status here anytime and tap Refresh for an instant update.',
            hint: 'Tap Next to open the Live Map'
          },
          {
            selector: '#parent-open-live-map-card, #parent-jump-map-btn',
            title: 'Step 2: Open Live Bus Map',
            body: 'Tap the highlighted Live Bus Map button now to see the interactive street & satellite tracker.',
            hint: 'Tap Open Live Bus Map to continue',
            requireClick: true
          },
          {
            selector: '#staff-fleet-map-canvas',
            title: 'Step 3: Google-Style Live Map',
            body: 'Pan and zoom freely while watching your van update every 1 second! Bhavans School is permanently pinned, and you can tap Recenter anytime.',
            hint: 'Tap Next to return to Parent Home',
            onAfterStep: () => {
              if (window.location.hash !== '#/') window.location.hash = '#/';
            }
          },
          {
            selector: '#add-child-modal-btn',
            title: 'Step 4: Tap + Add Student',
            body: 'Tap + Add Student now to assign your child to a van—or send a ride request to all drivers if you have not decided a van yet.',
            hint: 'Tap + Add Student to open the form',
            requireClick: true
          },
          {
            selector: '#add-child-form',
            title: 'Step 5: Pick Van or Send Request',
            body: 'Type your child’s full name and pick a van—or tap "Not Decided Van? Send Request to All Drivers" to let drivers review your address and accept.',
            hint: 'Tap Next to close preview',
            onAfterStep: () => {
              const closeBtn = document.getElementById('close-child-modal');
              if (closeBtn) { try { closeBtn.click(); } catch {} }
            }
          },
          {
            selector: '#parent-board-tab-alerts, #pickup-drop-logs-list',
            title: 'Step 6: Alerts, Requests & 600m Notice',
            body: 'Switch cleanly between Journey & Gate Alerts and Van Requests here. You also get an automatic alert when your van is within 600m of your home, and can mark Absent Today on any child card!',
            hint: 'All alerts arrive automatically'
          },
          {
            selector: '#alerts-bell-btn',
            title: 'Step 7: Notification Bell',
            body: 'Tap this bell anytime to turn phone push notifications ON or OFF.',
            hint: 'Parent tour complete!'
          }
        ];
      }

      if (appRole === 'staff') {
        return [
          {
            selector: 'a[href="#/entry-exit-scanner"]',
            title: 'Step 1: Open Pass Scanner',
            body: 'Tap Pass Scanner now to open the school gate QR scanner.',
            hint: 'Tap Pass Scanner to continue',
            requireClick: true
          },
          {
            selector: '#scanner-mode-entry, main',
            title: 'Step 2: Gate Entry & Exit Scan',
            body: 'Scan Driver & Staff passes here. Scanning Entry notifies parents "van reached campus"; scanning Exit ends the journey and notifies "van left campus".',
            hint: 'Tap Next to explore the Live Fleet Map',
            onAfterStep: () => {
              if (window.location.hash !== '#/') window.location.hash = '#/';
            }
          },
          {
            selector: 'a[href="#/live-map"]',
            title: 'Step 3: Open Live Fleet Map',
            body: 'Tap Live Driver Fleet Map now to see all campus vans in real time.',
            hint: 'Tap Live Map to continue',
            requireClick: true
          },
          {
            selector: '#staff-fleet-map-canvas',
            title: 'Step 4: Track Every Van Live',
            body: 'Monitor all vans on street or satellite view with 1-second GPS updates.',
            hint: 'Tap Next to return to Gate Desk',
            onAfterStep: () => {
              if (window.location.hash !== '#/') window.location.hash = '#/';
            }
          },
          {
            selector: 'a[href="#/van-register"], a[href="#/directories"]',
            title: 'Step 5: Registers & Parent Navigation',
            body: 'Browse Daily Logs or open Campus Directory to see live Drivers, Staff, and Parent home addresses with 1-tap Navigate directions.',
            hint: 'Everything organized in one place'
          },
          {
            selector: '#alerts-bell-btn',
            title: 'Step 6: Bell & Sound Control',
            body: 'Tap the bell icon anytime to turn gate desk alerts ON or OFF.',
            hint: 'Staff tour complete!'
          }
        ];
      }

      // Admin
      return [
        {
          selector: '.cr-card',
          title: 'Step 1: Admin Overview',
          body: 'Monitor total Pending Staff, Approved Staff, and system security status right here.',
          hint: 'Master Administrator dashboard'
        },
        {
          selector: '#admin-download-logs-btn, #admin-pending-list, .cr-card',
          title: 'Step 2: Staff Controls & Log Backup',
          body: 'Manage the shared Gate Staff login & PIN, and tap Download Logs (CSV) anytime to save backups before the 3-month auto-cleanup.',
          hint: 'Admin receives automatic 7-day backup reminders'
        },
        {
          selector: 'a[href="#/settings"]',
          title: 'Step 3: Open Settings',
          body: 'Tap Settings now to see where you change language, theme, and your Admin password.',
          hint: 'Tap Settings to continue',
          requireClick: true
        },
        {
          selector: 'main',
          title: 'Step 4: Preferences & Security',
          body: 'Adjust language (English / मराठी / हिन्दी), theme colors, or password here.',
          hint: 'Tap Next to return to Admin Console',
          onAfterStep: () => {
            if (window.location.hash !== '#/admin') window.location.hash = '#/admin';
          }
        },
        {
          selector: '#alerts-bell-btn',
          title: 'Step 5: Notification Control',
          body: 'Use this bell icon anytime to mute or unmute alerts.',
          hint: 'Admin tour complete!'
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
          if (path.includes('/api/driver/journey/end')) {
            return {
              success: true,
              demo: true,
              journeyActive: false,
              journeyPhase: null
            };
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
      if (CampusTour.targetClickCleanup) {
        try { CampusTour.targetClickCleanup(); } catch {}
        CampusTour.targetClickCleanup = null;
      }
      if (CampusTour.prevTargetEl) {
        CampusTour.prevTargetEl.style.removeProperty('position');
        CampusTour.prevTargetEl.style.removeProperty('z-index');
        CampusTour.prevTargetEl = null;
      }
    }

    static maybeStartAuthTour(appRole) {
      if (!appRole || CampusTour.isActive) return;
      if (CampusTour.isAuthCompleted(appRole)) return;

      if (CampusTour.authWaitTimer) clearTimeout(CampusTour.authWaitTimer);
      const tryStart = () => {
        if (CampusTour.isActive || CampusTour.isAuthCompleted(appRole)) return;
        const langChosen = Boolean(localStorage.getItem('campusride_lang'));
        const introVisible = Boolean(document.getElementById('cr-intro-overlay'));
        if (!langChosen || document.getElementById('language-gate-modal') || introVisible) {
          CampusTour.authWaitTimer = setTimeout(tryStart, 450);
          return;
        }
        const steps = CampusTour.getAuthSteps(appRole).filter(s => Boolean(CampusTour.findTargetElement(s.selector)));
        if (steps.length === 0) return;
        CampusTour.tourKind = 'auth';
        CampusTour.isActive = true;
        CampusTour.activeApp = appRole;
        CampusTour.activeUser = null;
        CampusTour.steps = steps;
        CampusTour.stepIndex = 0;
        CampusTour.ensureStyles();
        CampusTour.renderStep();
        CampusTour.resizeHandler = () => { if (CampusTour.isActive) CampusTour.positionCurrentStep(); };
        CampusTour.scrollHandler = () => { if (CampusTour.isActive) CampusTour.positionCurrentStep(); };
        window.addEventListener('resize', CampusTour.resizeHandler);
        window.addEventListener('scroll', CampusTour.scrollHandler, true);
      };
      CampusTour.authWaitTimer = setTimeout(tryStart, 450);
    }

    static maybeStart(user, appRole) {
      if (!user || !user.id || !appRole) return;
      if (CampusTour.isActive) return;
      if (CampusTour.isCompleted(appRole, user.id)) return;
      if (!localStorage.getItem('campusride_lang') || document.getElementById('language-gate-modal') || document.getElementById('cr-intro-overlay')) {
        setTimeout(() => CampusTour.maybeStart(user, appRole), 450);
        return;
      }

      const steps = CampusTour.getStepsForRole(appRole);
      if (steps.length === 0) return;

      CampusTour.tourKind = 'app';
      CampusTour.isActive = true;
      CampusTour.activeUser = user;
      CampusTour.activeApp = appRole;
      CampusTour.steps = steps;
      CampusTour.stepIndex = 0;

      CampusTour.ensureStyles();
      CampusTour.enableDemoSandbox();

      setTimeout(() => {
        if (CampusTour.isActive) CampusTour.renderStep();
      }, 420);

      CampusTour.resizeHandler = () => {
        if (CampusTour.isActive) CampusTour.positionCurrentStep();
      };
      CampusTour.scrollHandler = () => {
        if (CampusTour.isActive) CampusTour.positionCurrentStep();
      };
      window.addEventListener('resize', CampusTour.resizeHandler);
      window.addEventListener('scroll', CampusTour.scrollHandler, true);
    }

    static advanceStep(currentStep) {
      if (currentStep && typeof currentStep.onAfterStep === 'function') {
        try { currentStep.onAfterStep(); } catch {}
      }
      CampusTour.stepIndex++;
      setTimeout(() => {
        if (CampusTour.isActive) CampusTour.renderStep();
      }, 550);
    }

    static renderStep(retries = 0) {
      if (!CampusTour.isActive) return;
      if (CampusTour.stepIndex >= CampusTour.steps.length) {
        CampusTour.finish(true);
        return;
      }
      const step = CampusTour.steps[CampusTour.stepIndex];
      const target = CampusTour.findTargetElement(step.selector);
      if (!target) {
        if (retries < 6) {
          setTimeout(() => CampusTour.renderStep(retries + 1), 260);
          return;
        }
        CampusTour.stepIndex++;
        CampusTour.renderStep(0);
        return;
      }

      CampusTour.clearPreviousHighlight();
      CampusTour.unlockScroll();
      try { target.scrollIntoView({ behavior: 'auto', block: 'center' }); } catch {}

      if (!CampusTour.overlayEl) {
        const root = document.createElement('div');
        root.id = 'cr-tour-root';
        root.innerHTML = `
          <div id="cr-tour-shield-top" style="position:fixed;z-index:9989;background:transparent;touch-action:none;"></div>
          <div id="cr-tour-shield-bottom" style="position:fixed;z-index:9989;background:transparent;touch-action:none;"></div>
          <div id="cr-tour-shield-left" style="position:fixed;z-index:9989;background:transparent;touch-action:none;"></div>
          <div id="cr-tour-shield-right" style="position:fixed;z-index:9989;background:transparent;touch-action:none;"></div>
          <div id="cr-tour-spotlight"></div>
          <div id="cr-tour-card"></div>
        `;
        document.body.appendChild(root);
        CampusTour.overlayEl = root;
      }

      setTimeout(() => {
        if (CampusTour.isActive) {
          CampusTour.positionCurrentStep();
          CampusTour.lockScroll();
        }
      }, 120);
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
      const sTop = Math.max(4, r.top - pad);
      const sLeft = Math.max(4, r.left - pad);
      const sWidth = Math.max(32, r.width + pad * 2);
      const sHeight = Math.max(32, r.height + pad * 2);
      const sRight = sLeft + sWidth;
      const sBottom = sTop + sHeight;

      spot.style.top = `${sTop}px`;
      spot.style.left = `${sLeft}px`;
      spot.style.width = `${sWidth}px`;
      spot.style.height = `${sHeight}px`;

      // Position 4 edge shields leaving a physical clickable hole over the highlighted target (bypasses CSS stacking contexts)
      const st = document.getElementById('cr-tour-shield-top');
      const sb = document.getElementById('cr-tour-shield-bottom');
      const sl = document.getElementById('cr-tour-shield-left');
      const sr = document.getElementById('cr-tour-shield-right');
      const blockAll = !step.requireClick;
      if (st && sb && sl && sr) {
        if (blockAll) {
          st.style.cssText = 'position:fixed;inset:0;z-index:9989;background:transparent;touch-action:none;';
          sb.style.cssText = 'display:none;';
          sl.style.cssText = 'display:none;';
          sr.style.cssText = 'display:none;';
        } else {
          st.style.cssText = `position:fixed;top:0;left:0;right:0;height:${sTop}px;z-index:9989;background:transparent;touch-action:none;`;
          sb.style.cssText = `position:fixed;top:${sBottom}px;left:0;right:0;bottom:0;z-index:9989;background:transparent;touch-action:none;`;
          sl.style.cssText = `position:fixed;top:${sTop}px;left:0;width:${sLeft}px;height:${sHeight}px;z-index:9989;background:transparent;touch-action:none;`;
          sr.style.cssText = `position:fixed;top:${sTop}px;left:${sRight}px;right:0;height:${sHeight}px;z-index:9989;background:transparent;touch-action:none;`;
        }
      }

      CampusTour.clearPreviousHighlight();
      if (step.requireClick) {
        const onClickAdvance = () => {
          setTimeout(() => {
            if (CampusTour.isActive) CampusTour.advanceStep(step);
          }, 520);
        };
        target.addEventListener('click', onClickAdvance, { once: true });
        CampusTour.targetClickCleanup = () => target.removeEventListener('click', onClickAdvance);
      }

      const roleTitle = CampusTour.tourKind === 'auth'
        ? `${(CampusTour.activeApp || 'App').toUpperCase()} Sign-In Guide`
        : CampusTour.activeApp === 'driver'
          ? 'Driver Guide (Demo)'
          : CampusTour.activeApp === 'parent'
            ? 'Parent Guide (Demo)'
            : CampusTour.activeApp === 'staff'
              ? 'Staff Guide (Demo)'
              : 'Admin Guide (Demo)';

      const isLast = CampusTour.stepIndex === CampusTour.steps.length - 1;
      const spaceBelow = window.innerHeight - (r.bottom + pad);
      const spaceAbove = r.top - pad;
      const placeBelow = spaceBelow >= spaceAbove;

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

      card.style.maxHeight = `${Math.max(180, window.innerHeight - 24)}px`;
      card.style.overflowY = 'auto';
      card.style.bottom = 'auto';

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
          ${step.requireClick
            ? `<span style="font-size:11px;font-weight:800;color:#93c5fd;">Tap highlighted button ↑</span>`
            : `<button type="button" id="cr-tour-next-btn" style="padding:9px 16px;border-radius:11px;border:none;background:#2563eb;color:#ffffff;font-size:12.5px;font-weight:900;cursor:pointer;box-shadow:0 6px 16px rgba(37,99,235,0.4);">${isLast ? 'Finish ✓' : 'Next →'}</button>`
          }
        </div>
        ${!placeBelow ? arrowDownSvg : ''}
      `;

      // Measure actual rendered card dimensions and clamp strictly inside the visible viewport
      const cRect = card.getBoundingClientRect();
      const cardW = cRect.width || Math.min(340, window.innerWidth - 24);
      const cardH = cRect.height || 230;
      const targetCenterX = r.left + r.width / 2;
      const clampedLeft = Math.max(12, Math.min(window.innerWidth - cardW - 12, targetCenterX - cardW / 2));
      card.style.left = `${clampedLeft}px`;

      let desiredTop;
      if (placeBelow && (r.bottom + pad + 8 + cardH <= window.innerHeight - 12)) {
        desiredTop = r.bottom + pad + 8;
      } else if (!placeBelow && (r.top - pad - 8 - cardH >= 12)) {
        desiredTop = r.top - pad - 8 - cardH;
      } else {
        // Tall target (e.g. full scanner/list): anchor cleanly near bottom/center inside screen bounds
        desiredTop = window.innerHeight - cardH - 16;
      }
      const clampedTop = Math.max(12, Math.min(window.innerHeight - cardH - 12, desiredTop));
      card.style.top = `${clampedTop}px`;

      const skipBtn = document.getElementById('cr-tour-skip-btn');
      const nextBtn = document.getElementById('cr-tour-next-btn');
      if (skipBtn) skipBtn.onclick = () => CampusTour.finish(true);
      if (nextBtn) nextBtn.onclick = () => CampusTour.advanceStep(step);
    }

    static finish(completed = true) {
      if (completed) {
        if (CampusTour.tourKind === 'auth' && CampusTour.activeApp) {
          CampusTour.markAuthCompleted(CampusTour.activeApp);
        } else if (CampusTour.activeApp && CampusTour.activeUser) {
          CampusTour.markCompleted(CampusTour.activeApp, CampusTour.activeUser.id);
        }
      }
      const wasAppTour = CampusTour.tourKind === 'app';
      const app = CampusTour.activeApp;
      CampusTour.isActive = false;
      CampusTour.clearPreviousHighlight();
      CampusTour.unlockScroll();
      CampusTour.disableDemoSandbox();
      if (CampusTour.resizeHandler) {
        window.removeEventListener('resize', CampusTour.resizeHandler);
        CampusTour.resizeHandler = null;
      }
      if (CampusTour.scrollHandler) {
        window.removeEventListener('scroll', CampusTour.scrollHandler, true);
        CampusTour.scrollHandler = null;
      }
      if (CampusTour.overlayEl) {
        try { CampusTour.overlayEl.remove(); } catch {}
        CampusTour.overlayEl = null;
      }
      if (wasAppTour) {
        const closeChild = document.getElementById('close-child-modal');
        if (closeChild) { try { closeChild.click(); } catch {} }
        const closeQr = document.getElementById('close-qr-pass-modal');
        if (closeQr) { try { closeQr.click(); } catch {} }
        if (app === 'driver' && window.DriverHomePage && window.DriverHomePage.refreshStudentsFromServer) {
          window.DriverHomePage.journeyActive = false;
          window.DriverHomePage.journeyPhase = null;
          if (window.DriverHomePage.stopGpsWatch) window.DriverHomePage.stopGpsWatch();
          window.DriverHomePage.refreshStudentsFromServer({ silentTransition: true }).then(() => {
            if (window.DriverHomePage.rerenderWholeConsole) window.DriverHomePage.rerenderWholeConsole();
          }).catch(() => {});
        } else if (window.location.hash !== '#/' && window.location.hash !== '#/admin') {
          window.location.hash = app === 'admin' ? '#/admin' : '#/';
        }
      }
    }
  }

  window.CampusTour = CampusTour;
})();
