/* CampusRide Anti-Inspect, Anti-Tamper & Session Security Guard */
(function () {
  if (window.__crSecurityGuardActive) return;
  window.__crSecurityGuardActive = true;

  const LOCK_KEY = 'cr_sec_lock_until';
  const LOCK_DURATION_MS = 30000; // Exact 30-second cooldown
  const ROLE_LIST = ['admin', 'staff', 'driver', 'parent'];

  function isNativeApkWebView() {
    try {
      if (window.CampusRideAndroid) return true;
      const ua = navigator.userAgent || '';
      if (/;\s*wv\)/i.test(ua) || /CampusRideNativeAPK/i.test(ua)) return true;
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
  let observer = null;
  let roleWatcher = null;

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
      } else {
        localStorage.removeItem(LOCK_KEY);
      }
    } catch {}
    try {
      sessionStorage.clear();
    } catch {}
  }

  // Expose helper so fresh login clears any old lockout state and never re-blocks without a new tamper attempt
  window.CampusRideSecurity = {
    clearCooldown: function () {
      try { localStorage.removeItem(LOCK_KEY); } catch {}
      kicked = false;
    }
  };

  function renderLockoutOverlay(reason, untilTs) {
    const secs = Math.max(1, Math.ceil((untilTs - Date.now()) / 1000));
    const safeReason = escapeHtml(reason || 'Inspecting or editing CampusRide code detected.');

    const mountOverlay = function () {
      try {
        const appEl = document.getElementById('app');
        if (appEl) appEl.style.display = 'none';
        const lgModal = document.getElementById('language-gate-modal');
        if (lgModal) lgModal.remove();
        const prev = document.getElementById('cr-security-lockout');
        if (prev) prev.remove();

        const overlay = document.createElement('div');
        overlay.id = 'cr-security-lockout';
        overlay.style.cssText =
          'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:16px;' +
          'background:radial-gradient(circle at top,#1f0a14 0%,#060913 70%);color:#f8fafc;' +
          'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;user-select:none;';
        overlay.innerHTML =
          '<div style="width:min(92vw,440px);background:rgba(15,23,42,0.96);border:1px solid rgba(239,68,68,0.45);border-radius:22px;padding:28px 24px;text-align:center;box-shadow:0 25px 60px rgba(0,0,0,0.7);">' +
            '<div style="width:60px;height:60px;margin:0 auto 14px;border-radius:16px;background:rgba(239,68,68,0.16);border:1px solid rgba(248,113,113,0.5);display:flex;align-items:center;justify-content:center;color:#f87171;">' +
              '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>' +
                '<line x1="12" y1="8" x2="12" y2="12"></line>' +
                '<line x1="12" y1="16" x2="12.01" y2="16"></line>' +
              '</svg>' +
            '</div>' +
            '<h1 style="margin:0 0 8px;font-size:20px;font-weight:800;color:#fecaca;">Session Blocked (30s)</h1>' +
            '<p style="margin:0 0 14px;font-size:13px;line-height:1.55;color:#cbd5e1;">Inspecting Developer Tools or attempting to edit CampusRide code is prohibited. You can sign in again once the 30-second cooldown finishes.</p>' +
            '<div style="background:rgba(239,68,68,0.12);border:1px solid rgba(239,68,68,0.3);color:#fca5a5;border-radius:12px;padding:10px 12px;font-size:12px;font-weight:700;margin-bottom:14px;">' + safeReason + '</div>' +
            '<div id="cr-sec-cd" style="font-size:12px;color:#94a3b8;font-weight:600;">Access resets in ' + secs + 's...</div>' +
          '</div>';
        (document.body || document.documentElement).appendChild(overlay);

        const cdEl = document.getElementById('cr-sec-cd');
        const iv = setInterval(function () {
          const left = Math.ceil((untilTs - Date.now()) / 1000);
          if (left <= 0) {
            clearInterval(iv);
            try { localStorage.removeItem(LOCK_KEY); } catch {}
            window.location.reload();
            return;
          }
          if (cdEl) cdEl.textContent = 'Access resets in ' + left + 's...';
        }, 1000);
      } catch {}
    };

    if (document.body) {
      mountOverlay();
    } else {
      window.addEventListener('DOMContentLoaded', mountOverlay, { once: true });
    }
  }

  function kickUser(reason) {
    if (kicked) return;
    kicked = true;

    try { if (roleWatcher) clearInterval(roleWatcher); } catch {}
    try { if (observer) observer.disconnect(); } catch {}

    const tokens = collectTokens();
    revokeOnServer(reason, tokens);
    clearAllSessionData(true);

    try {
      document.querySelectorAll('video, audio').forEach(function (m) {
        try { m.pause(); m.src = ''; } catch {}
      });
    } catch {}

    renderLockoutOverlay(reason, Date.now() + LOCK_DURATION_MS);
  }

  // Enforce active 30s cooldown on reload ONLY while cooldown timestamp is still in the future
  if (!isNativeApkWebView()) {
    try {
      const existingLock = Number(localStorage.getItem(LOCK_KEY) || '0');
      if (existingLock > Date.now() && (existingLock - Date.now()) <= LOCK_DURATION_MS + 2000) {
        kicked = true;
        renderLockoutOverlay('Security cooldown active (30s) after Inspect / code edit attempt.', existingLock);
        return;
      } else if (existingLock > 0) {
        localStorage.removeItem(LOCK_KEY);
      }
    } catch {}
  }

  // 1. Disable non-input text selection & drag-and-drop cleanly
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

  // 2. Block right-click context menu so user cannot click "Inspect" (only allow normal inputs if needed)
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

  // 3. Block Inspect / DevTools / View Source / Save shortcuts -> 30s kick
  window.addEventListener('keydown', function (e) {
    const key = (e.key || '').toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    if (key === 'F12' || e.keyCode === 123) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      kickUser('Blocked F12 Inspect / Developer Tools.');
      return false;
    }
    if (ctrlOrMeta && e.shiftKey && (key === 'I' || key === 'J' || key === 'C' || key === 'K' || key === 'E')) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      kickUser('Blocked Inspect shortcut (Ctrl/Cmd+Shift+' + key + ').');
      return false;
    }
    if (e.metaKey && e.altKey && (key === 'I' || key === 'J' || key === 'C' || key === 'U')) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      kickUser('Blocked macOS Inspect shortcut.');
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

  // Whitelisted runtime scripts/styles (our own assets + Leaflet map CDN)
  function isAllowedScriptNode(node) {
    if (!node || node.tagName !== 'SCRIPT') return true;
    const id = node.id || '';
    if (id === 'cr-security-guard' || id === 'cr-leaflet-js') return true;
    const src = (node.getAttribute && node.getAttribute('src')) || '';
    if (src.startsWith('/') || src.startsWith('https://unpkg.com/leaflet@')) return true;
    return false;
  }

  // 4. DOM & Code Tamper Watcher (ONLY triggers on deleting guard/style, injecting untrusted scripts, or enabling designMode/contentEditable)
  function startDomGuard() {
    if (!window.MutationObserver || kicked) return;
    observer = new MutationObserver(function (mutations) {
      if (kicked) return;
      for (const m of mutations) {
        if (m.removedNodes && m.removedNodes.length) {
          for (const rn of m.removedNodes) {
            if (rn && (rn.id === 'cr-security-guard' || rn.id === 'cr-sec-style')) {
              kickUser('Attempted to remove page security protection.');
              return;
            }
          }
        }
        if (m.addedNodes && m.addedNodes.length) {
          for (const an of m.addedNodes) {
            if (an && an.nodeType === 1 && an.tagName === 'SCRIPT' && !isAllowedScriptNode(an)) {
              kickUser('Unauthorized script injection detected.');
              return;
            }
          }
        }
      }
      if (document.designMode === 'on' || (document.body && document.body.isContentEditable)) {
        kickUser('Page code / DOM editing detected.');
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

  // Lightweight role lock check (no debugger timing loop that causes false kicks!)
  if (!isNativeApkWebView() && lockedRole) {
    roleWatcher = setInterval(function () {
      if (kicked) return;
      try {
        const curRole = (localStorage.getItem('campusride_app_role') || '').toLowerCase();
        if (curRole && curRole !== lockedRole) {
          kickUser('App role tampering detected (' + curRole + ' vs ' + lockedRole + ').');
        }
      } catch {}
    }, 1500);
  }
})();
