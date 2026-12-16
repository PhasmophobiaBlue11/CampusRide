/* CampusRide Anti-Inspect, Anti-Tamper & Session Security Guard */
(function () {
  if (window.__crSecurityGuardActive) return;
  window.__crSecurityGuardActive = true;

  const LOCK_KEY = 'cr_sec_lock_until';
  const LOCK_DURATION_MS = 45000;
  const ROLE_LIST = ['admin', 'staff', 'driver', 'parent'];

  function isNativeApkWebView() {
    try {
      if (window.CampusRideAndroid) return true;
      const ua = navigator.userAgent || '';
      if (/;\s*wv\)/i.test(ua)) return true;
    } catch {}
    return false;
  }

  // Lock role immediately so console overrides cannot elevate /staff or /driver to /admin
  const lockedRole = window.CAMPUSRIDE_LOCKED_ROLE
    ? String(window.CAMPUSRIDE_LOCKED_ROLE).toLowerCase()
    : null;
  if (lockedRole) {
    try {
      Object.defineProperty(window, 'CAMPUSRIDE_LOCKED_ROLE', {
        value: lockedRole,
        writable: false,
        configurable: false,
        enumerable: true
      });
    } catch {}
  }

  let kicked = false;
  let probeTimer = null;
  let observer = null;

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function collectTokens() {
    const tokens = [];
    try {
      for (const r of ROLE_LIST) {
        const t = localStorage.getItem(`campusride_${r}_token`);
        if (t && tokens.indexOf(t) === -1) tokens.push(t);
      }
      const fallback = localStorage.getItem('campusride_token');
      if (fallback && tokens.indexOf(fallback) === -1) tokens.push(fallback);
    } catch {}
    return tokens;
  }

  function revokeOnServer(reason, tokens) {
    const payload = JSON.stringify({
      reason: String(reason || 'Inspect / Tamper attempt'),
      role: lockedRole || 'portal',
      path: (location && location.pathname) || '/',
      timestamp: new Date().toISOString()
    });

    try {
      if (tokens.length > 0 && typeof fetch === 'function') {
        for (const tok of tokens) {
          fetch('/api/security-alert', {
            method: 'POST',
            keepalive: true,
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + tok
            },
            body: payload
          }).catch(function () {});
        }
      } else if (navigator && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon('/api/security-alert', blob);
      }
    } catch {}
  }

  function clearAllSessionData(setCooldown) {
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('campusride_')) toRemove.push(k);
      }
      for (const k of toRemove) localStorage.removeItem(k);
      if (setCooldown) {
        localStorage.setItem(LOCK_KEY, String(Date.now() + LOCK_DURATION_MS));
      }
    } catch {}
    try {
      sessionStorage.clear();
    } catch {}
  }

  function renderLockoutScreen(reason, untilTs) {
    const secs = Math.max(1, Math.ceil((untilTs - Date.now()) / 1000));
    const safeReason = escapeHtml(reason || 'Inspection or code modification attempt detected.');
    const targetUrl = lockedRole ? `/${lockedRole}` : '/';

    const html = `
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>Access Blocked — CampusRide Security</title>
        <style>
          * { box-sizing: border-box; user-select: none; }
          html, body {
            margin: 0; padding: 0; min-height: 100vh;
            background: radial-gradient(circle at top, #1f0a14 0%, #060913 65%);
            color: #f8fafc;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            display: flex; align-items: center; justify-content: center;
          }
          .card {
            width: min(92vw, 460px);
            background: rgba(15, 23, 42, 0.92);
            border: 1px solid rgba(239, 68, 68, 0.45);
            border-radius: 22px;
            padding: 28px 24px;
            text-align: center;
            box-shadow: 0 25px 60px rgba(0, 0, 0, 0.65);
          }
          .badge {
            width: 64px; height: 64px; margin: 0 auto 16px;
            border-radius: 18px;
            background: rgba(239, 68, 68, 0.16);
            border: 1px solid rgba(248, 113, 113, 0.5);
            display: flex; align-items: center; justify-content: center;
            color: #f87171;
          }
          h1 { margin: 0 0 8px; font-size: 20px; font-weight: 800; color: #fecaca; }
          p { margin: 0 0 14px; font-size: 13.5px; line-height: 1.55; color: #cbd5e1; }
          .reason {
            background: rgba(239, 68, 68, 0.12);
            border: 1px solid rgba(239, 68, 68, 0.3);
            color: #fca5a5;
            border-radius: 12px;
            padding: 10px 12px;
            font-size: 12px;
            font-weight: 700;
            margin-bottom: 16px;
          }
          .timer { font-size: 12px; color: #94a3b8; font-weight: 600; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="badge">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </div>
          <h1>Session Kicked — Security Alert</h1>
          <p>Inspecting Developer Tools, using auto-clickers, spamming Entry/Exit, or modifying the CampusRide page is strictly prohibited. Your session has been terminated and logged.</p>
          <div class="reason">${safeReason}</div>
          <div class="timer" id="cr-sec-cd">Stop DevTools / automation. Access resets in ${secs}s...</div>
        </div>
      </body>
    `;

    try {
      if (document.documentElement) {
        document.documentElement.innerHTML = html;
      }
      const cdEl = document.getElementById('cr-sec-cd');
      const iv = setInterval(function () {
        const left = Math.ceil((untilTs - Date.now()) / 1000);
        if (left <= 0) {
          clearInterval(iv);
          try {
            localStorage.removeItem(LOCK_KEY);
            window.location.replace(targetUrl);
          } catch {}
          return;
        }
        if (cdEl) cdEl.textContent = 'Close Developer Tools. Access resets in ' + left + 's...';
      }, 1000);
    } catch {}
  }

  function kickUser(reason) {
    if (kicked) return;
    kicked = true;

    try { if (probeTimer) clearInterval(probeTimer); } catch {}
    try { if (observer) observer.disconnect(); } catch {}

    const tokens = collectTokens();
    revokeOnServer(reason, tokens);
    clearAllSessionData(true);

    try {
      document.querySelectorAll('video, audio').forEach(function (m) {
        try { m.pause(); m.src = ''; } catch {}
      });
    } catch {}
    try { window.history.replaceState(null, '', '/security-blocked'); } catch {}

    const untilTs = Date.now() + LOCK_DURATION_MS;
    if (document.documentElement) {
      renderLockoutScreen(reason, untilTs);
    } else {
      window.addEventListener('DOMContentLoaded', function () {
        renderLockoutScreen(reason, untilTs);
      });
    }
  }

  try {
    Object.defineProperty(window, '__crKickUser', {
      value: kickUser,
      writable: false,
      configurable: false
    });
  } catch {
    window.__crKickUser = kickUser;
  }

  // Enforce active cooldown immediately on page reload
  if (!isNativeApkWebView()) {
    try {
      const existingLock = Number(localStorage.getItem(LOCK_KEY) || '0');
      if (existingLock > Date.now()) {
        kicked = true;
        try { window.history.replaceState(null, '', '/security-blocked'); } catch {}
        if (document.documentElement) {
          renderLockoutScreen('Security cooldown active after DevTools / tamper attempt.', existingLock);
        } else {
          window.addEventListener('DOMContentLoaded', function () {
            renderLockoutScreen('Security cooldown active after DevTools / tamper attempt.', existingLock);
          });
        }
        return;
      } else if (existingLock > 0) {
        localStorage.removeItem(LOCK_KEY);
      }
    } catch {}
  }

  // 1. Disable non-input text selection & drag-and-drop
  try {
    const style = document.createElement('style');
    style.id = 'cr-sec-style';
    style.textContent =
      'body *:not(input):not(textarea):not(select):not([data-allow-select="true"]) { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; } ' +
      'input, textarea, select, [data-allow-select="true"] { -webkit-user-select: text !important; user-select: text !important; -webkit-touch-callout: default !important; }';
    (document.head || document.documentElement).appendChild(style);
  } catch {}

  function isEditableTarget(el) {
    if (!el || !el.tagName) return false;
    const tag = el.tagName.toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  // 2. Block right-click Inspect context menu & drag
  window.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    e.stopPropagation();
  }, true);

  window.addEventListener('dragstart', function (e) {
    if (!isEditableTarget(e.target)) e.preventDefault();
  }, true);

  window.addEventListener('selectstart', function (e) {
    if (!isEditableTarget(e.target)) e.preventDefault();
  }, true);

  // 3. Block Developer Tools, View Source & Save shortcuts -> Immediate Kick
  window.addEventListener('keydown', function (e) {
    const key = (e.key || '').toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    if (key === 'F12' || e.keyCode === 123) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      kickUser('Blocked F12 Developer Tools shortcut.');
      return false;
    }
    if (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || key === 'K' || key === 'E')) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      kickUser('Blocked DevTools Inspect shortcut (Ctrl/Cmd+Shift+' + key + ').');
      return false;
    }
    if (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U')) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      kickUser('Blocked macOS DevTools Inspect shortcut.');
      return false;
    }
    if (ctrlOrMeta && (key === 'U' || key === 'S')) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      kickUser(key === 'U' ? 'Blocked View Source (Ctrl+U).' : 'Blocked Save Page (Ctrl+S).');
      return false;
    }
  }, true);

  // 4. DOM & Script Integrity Watcher (stops injected scripts, designMode, role override, or removing security guard)
  function startDomGuard() {
    if (!window.MutationObserver || kicked) return;
    observer = new MutationObserver(function (mutations) {
      if (kicked) return;
      for (const m of mutations) {
        if (m.removedNodes && m.removedNodes.length) {
          for (const rn of m.removedNodes) {
            if (rn && (rn.id === 'cr-security-guard' || rn.id === 'cr-sec-style')) {
              kickUser('Attempted to remove page security guard.');
              return;
            }
          }
        }
        if (m.addedNodes && m.addedNodes.length) {
          for (const an of m.addedNodes) {
            if (an && an.nodeType === 1 && an.tagName === 'SCRIPT' && an.id !== 'cr-security-guard') {
              kickUser('Unauthorized <script> injection detected.');
              return;
            }
          }
        }
      }
      if (document.designMode === 'on' || (document.body && document.body.isContentEditable)) {
        kickUser('Browser DOM editing mode detected.');
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['contenteditable']
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startDomGuard, { once: true });
  } else {
    startDomGuard();
  }

  // 5. Runtime DevTools / Debugger Detector (non-APK browsers only — avoids soft-keyboard false positives)
  if (!isNativeApkWebView()) {
    const checkDebugger = Function('debugger');
    probeTimer = setInterval(function () {
      if (kicked) return;
      try {
        if (document.designMode === 'on' || (document.body && document.body.isContentEditable)) {
          kickUser('Page editing mode enabled.');
          return;
        }
        if (lockedRole) {
          const curRole = (localStorage.getItem('campusride_app_role') || '').toLowerCase();
          if (curRole && curRole !== lockedRole) {
            kickUser('App role tampering detected (' + curRole + ' vs ' + lockedRole + ').');
            return;
          }
        }
        if (document.visibilityState === 'visible') {
          const t0 = performance.now();
          checkDebugger();
          const dt = performance.now() - t0;
          if (dt > 120) {
            kickUser('Developer Tools / Debugger paused execution.');
            return;
          }
        }
      } catch {}
    }, 950);
  }
})();
