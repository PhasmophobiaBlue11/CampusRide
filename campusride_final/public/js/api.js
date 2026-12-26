// CampusRide — Client API & Real-time Event System
const API_BASE = window.location.origin;

class ApiClient {
  constructor() {
    this.token = this.getToken();
    this.user = null;
    this.sse = null;
    this.listeners = new Map();
    if (this.token) {
      this.connectSSE();
    }
  }

  getTokenKey() {
    // 1. Role-locked HTML wrapper (driver.html, parent.html, staff.html, admin.html)
    if (window.CAMPUSRIDE_LOCKED_ROLE) {
      return `campusride_${window.CAMPUSRIDE_LOCKED_ROLE}_token`;
    }
    // 2. URL Path / Hash / Subdomain check
    const p = (window.location.pathname + window.location.hash).toLowerCase();
    const h = window.location.hostname.toLowerCase();
    if (h.startsWith('driver.') || h.includes('-driver') || p.includes('/driver')) return 'campusride_driver_token';
    if (h.startsWith('parent.') || h.includes('-parent') || p.includes('/parent')) return 'campusride_parent_token';
    if (h.startsWith('staff.') || h.includes('-staff') || p.includes('/staff')) return 'campusride_staff_token';
    if (h.startsWith('admin.') || h.includes('-admin') || p.includes('/admin')) return 'campusride_admin_token';

    // If no role is specified in URL, do NOT load role-specific tokens
    return 'campusride_token';
  }

  getToken() {
    const key = this.getTokenKey();
    return localStorage.getItem(key) || null;
  }

  setToken(token) {
    const key = this.getTokenKey();
    this.token = token;
    if (token) {
      localStorage.setItem(key, token);
      try {
        localStorage.removeItem('cr_sec_lock_until');
        if (window.CampusRideSecurity) window.CampusRideSecurity.clearCooldown();
      } catch {}
      this.connectSSE();
    } else {
      localStorage.removeItem(key);
      if (this.sse) {
        this.sse.close();
        this.sse = null;
      }
    }
  }

  async request(path, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (this.token) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    const method = String(options.method || 'GET').toUpperCase();
    // Instant offline return for cached GETs so app never hangs on dead/offline connections
    if (!navigator.onLine && method === 'GET') {
      if (path.startsWith('/api/auth/me')) {
        const netErr = new Error('Offline');
        netErr.isNetworkError = true;
        throw netErr;
      }
      try {
        const cached = localStorage.getItem(`campusride_cache_${path}`);
        if (cached) return JSON.parse(cached);
      } catch {}
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutMs = path.startsWith('/api/auth/me') ? 6000 : (method === 'GET' ? 15000 : 18000);
    const timerId = controller ? setTimeout(() => { try { controller.abort(new Error('Request timed out')); } catch {} }, timeoutMs) : null;

    try {
      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
        ...(controller ? { signal: controller.signal } : {})
      });
      if (timerId) clearTimeout(timerId);

      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const data = isJson ? await res.json() : await res.text();

      if (!res.ok) {
        const err = new Error(data && data.error ? data.error : `Request failed with status ${res.status}`);
        err.status = res.status;
        err.data = data;
        if (data && typeof data === 'object') {
          if (data.blurry !== undefined) err.blurry = data.blurry;
          if (data.plateDetected !== undefined) err.plateDetected = data.plateDetected;
        }
        throw err;
      }
      // Cache read-only GET responses for offline app opening
      if (method === 'GET' && isJson && data && typeof data === 'object' && !path.startsWith('/api/auth/me') && !path.startsWith('/api/scanner/anpr-status')) {
        try {
          localStorage.setItem(`campusride_cache_${path}`, JSON.stringify(data));
        } catch {}
      }
      return data;
    } catch (err) {
      if (timerId) clearTimeout(timerId);
      const isNetErr = !err.status && (!navigator.onLine || err.name === 'AbortError' || err.name === 'TypeError' || /fetch|network|load failed|aborted/i.test(String(err.message || '')));
      if (isNetErr) {
        err.isNetworkError = true;
        if (method === 'GET') {
          try {
            const cached = localStorage.getItem(`campusride_cache_${path}`);
            if (cached) return JSON.parse(cached);
          } catch {}
        }
      }
      console.warn(`[API] Error on ${path}:`, err.message);
      throw err;
    }
  }

  // Connect to Server-Sent Events for real-time live map & alerts
  connectSSE() {
    if (this.sse && this.sse.readyState !== 2) return;
    try {
      if (this.sse) {
        try { this.sse.close(); } catch {}
        this.sse = null;
      }
      const url = `${API_BASE}/api/events?token=${this.token || ''}`;
      this.sse = new EventSource(url);

      this.sse.addEventListener('message', (e) => {
        try {
          const event = JSON.parse(e.data);
          this.emit(event.type, event.payload);
          window.dispatchEvent(new CustomEvent('campusride_event', { detail: event }));
        } catch (err) {
          console.error('[SSE] Parse error:', err);
        }
      });

      this.sse.onerror = () => {
        // Automatically reconnects
      };
    } catch (e) {
      console.warn('[SSE] EventSource unavailable:', e);
    }
  }

  on(event, callback) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event).add(callback);
    return () => this.listeners.get(event).delete(callback);
  }

  emit(event, data) {
    if (this.listeners.has(event)) {
      for (const cb of this.listeners.get(event)) {
        try { cb(data); } catch (e) { console.error(e); }
      }
    }
  }

  // Auth methods
  async login(username, password, required_role, pin = null) {
    const res = await this.request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, email: username, password, pin, required_role })
    });
    // If double security 4-digit PIN is required, return response to trigger Step 2 in UI
    if (res && res.requiresPin) {
      return res;
    }
    if (required_role) {
      localStorage.setItem(`campusride_${required_role}_token`, res.token);
      localStorage.setItem('campusride_app_role', required_role);
    }
    this.setToken(res.token);
    this.user = res.user;
    return res.user;
  }

  async pinLogin(username, pin, required_role) {
    const res = await this.request('/api/auth/pin-login', {
      method: 'POST',
      body: JSON.stringify({ username, email: username, pin, required_role })
    });
    if (required_role) {
      localStorage.setItem(`campusride_${required_role}_token`, res.token);
      localStorage.setItem('campusride_app_role', required_role);
    }
    this.setToken(res.token);
    this.user = res.user;
    return res.user;
  }

  async fetchMe() {
    this.token = this.getToken();
    if (!this.token) return null;
    try {
      const res = await this.request('/api/auth/me');
      this.user = res.user;
      if (res.user) {
        try {
          const r = res.user.role === 'admin' ? 'admin' : res.user.driverProfile ? 'driver' : res.user.parentProfile ? 'parent' : 'staff';
          localStorage.setItem('campusride_cached_user', JSON.stringify(res.user));
          localStorage.setItem(`campusride_cached_user_${r}`, JSON.stringify(res.user));
        } catch {}
      }
      return res.user;
    } catch (err) {
      // Only clear token if server explicitly rejected it with 401 Unauthorized
      // NEVER clear on network failure, offline mode, 502/503/504 Render cold starts, or timeout
      if (err && err.status === 401) {
        console.warn('[Auth] Session invalidated by server.');
        this.setToken(null);
        this.user = null;
        for (const r of ['driver', 'parent', 'staff', 'admin']) {
          localStorage.removeItem(`campusride_${r}_token`);
          localStorage.removeItem(`campusride_saved_account_${r}`);
          localStorage.removeItem(`campusride_cached_user_${r}`);
          sessionStorage.removeItem(`campusride_pin_unlocked_${r}`);
        }
        localStorage.removeItem('campusride_cached_user');
        return null;
      }
      // If device is offline or network failed, boot immediately from cached user profile!
      if (!navigator.onLine || (err && err.isNetworkError)) {
        try {
          const activeRole = localStorage.getItem('campusride_app_role') || '';
          const raw = (activeRole && localStorage.getItem(`campusride_cached_user_${activeRole}`)) || localStorage.getItem('campusride_cached_user');
          if (raw) {
            const cachedUser = JSON.parse(raw);
            cachedUser._offline = true;
            this.user = cachedUser;
            return cachedUser;
          }
        } catch {}
      }
      console.warn('[Auth] Server is warming up or connection pending. Retaining session token.');
      return null;
    }
  }

  async logout() {
    try {
      await this.request('/api/auth/logout', { method: 'POST' });
    } catch {}
    const key = this.getTokenKey();
    localStorage.removeItem(key);
    for (const r of ['driver', 'parent', 'staff', 'admin']) {
      localStorage.removeItem(`campusride_${r}_token`);
      localStorage.removeItem(`campusride_saved_account_${r}`);
      sessionStorage.removeItem(`campusride_pin_unlocked_${r}`);
    }
    localStorage.removeItem('campusride_app_role');
    this.setToken(null);
    this.user = null;
    window.location.hash = '#/';
    window.location.reload();
  }
}

window.api = new ApiClient();

// Toast helper
window.showToast = function(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  const icon = type === 'success' ? '✓' : type === 'error' ? '✕' : type === 'warning' ? '⚠' : 'ℹ';
  toast.innerHTML = `
    <span class="cr-toast-icon">${icon}</span>
    <div class="cr-toast-msg">${message}</div>
  `;
  toast.onclick = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px) scale(0.95)';
    toast.style.transition = 'all 0.2s ease';
    setTimeout(() => toast.remove(), 200);
  };

  container.appendChild(toast);

  // Audio cue
  if (window.sounds) {
    if (type === 'success') window.sounds.playSuccess();
    else if (type === 'error') window.sounds.playError();
  }

  // Vibration for alert / error
  if (type === 'error' || type === 'warning') {
    if (navigator.vibrate) navigator.vibrate([100, 50, 100]);
  }

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
};

// Offline Scan Queue & Auto-Sync Engine (works when gate loses internet temporarily)
window.CampusRideOffline = {
  QUEUE_KEY: 'campusride_offline_scan_queue',
  syncing: false,

  isNetworkError(err) {
    if (!navigator.onLine) return true;
    if (!err) return false;
    if (err.isNetworkError) return true;
    return !err.status && (err.name === 'TypeError' || /fetch|network|load failed/i.test(String(err.message || '')));
  },

  getQueue() {
    try {
      const q = JSON.parse(localStorage.getItem(this.QUEUE_KEY) || '[]');
      return Array.isArray(q) ? q : [];
    } catch {
      return [];
    }
  },

  saveQueue(q) {
    try {
      localStorage.setItem(this.QUEUE_KEY, JSON.stringify(q));
    } catch {}
    this.updateBanner();
  },

  enqueueScan(endpoint, body, meta = {}) {
    const q = this.getQueue();
    q.push({
      id: `off_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      endpoint,
      body,
      meta,
      queuedAt: new Date().toISOString()
    });
    this.saveQueue(q);
  },

  async syncQueue() {
    if (this.syncing || !navigator.onLine) return 0;
    const q = this.getQueue();
    if (q.length === 0) {
      this.updateBanner();
      return 0;
    }
    this.syncing = true;
    let syncedCount = 0;
    const remaining = [];
    for (let i = 0; i < q.length; i++) {
      const item = q[i];
      try {
        await window.api.request(item.endpoint, {
          method: 'POST',
          body: JSON.stringify(item.body)
        });
        syncedCount += 1;
      } catch (err) {
        if (this.isNetworkError(err)) {
          remaining.push(...q.slice(i));
          break;
        }
        // Server validation error (e.g. already inside/outside): drop so queue doesn't block
      }
    }
    this.syncing = false;
    this.saveQueue(remaining);
    if (syncedCount > 0 && typeof window.showToast === 'function') {
      window.showToast(`Synced ${syncedCount} offline scan(s) to server!`, 'success');
    }
    return syncedCount;
  },

  updateBanner() {
    try {
      const qLen = this.getQueue().length;
      const isOff = !navigator.onLine;
      let bar = document.getElementById('cr-offline-status-bar');
      if (!isOff && qLen === 0) {
        if (bar) bar.remove();
        return;
      }
      if (!bar && document.body) {
        bar = document.createElement('div');
        bar.id = 'cr-offline-status-bar';
        bar.style.cssText = 'position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:99990;padding:7px 14px;border-radius:999px;font-size:11px;font-weight:800;box-shadow:0 8px 24px rgba(0,0,0,0.28);display:flex;align-items:center;gap:8px;backdrop-filter:blur(8px);pointer-events:auto;';
        document.body.appendChild(bar);
      }
      if (bar) {
        if (isOff) {
          bar.style.background = 'rgba(180, 83, 9, 0.94)';
          bar.style.color = '#ffffff';
          bar.innerHTML = `<span>📴 Offline Mode</span>${qLen > 0 ? `<span style="background:rgba(0,0,0,0.25);padding:2px 8px;border-radius:999px;">${qLen} queued</span>` : '<span>• Scans saved locally</span>'}`;
        } else {
          bar.style.background = 'rgba(29, 78, 216, 0.94)';
          bar.style.color = '#ffffff';
          bar.innerHTML = `<span>🔄 Syncing ${qLen} offline scan(s)...</span>`;
        }
      }
    } catch {}
  }
};

window.addEventListener('online', () => {
  window.CampusRideOffline.updateBanner();
  window.CampusRideOffline.syncQueue();
});
window.addEventListener('offline', () => {
  window.CampusRideOffline.updateBanner();
});
setInterval(() => {
  if (navigator.onLine && window.CampusRideOffline.getQueue().length > 0) {
    window.CampusRideOffline.syncQueue();
  }
}, 15000);
setTimeout(() => {
  window.CampusRideOffline.updateBanner();
  if (navigator.onLine) window.CampusRideOffline.syncQueue();
}, 2500);
