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

    try {
      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers
      });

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
      return data;
    } catch (err) {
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
      return res.user;
    } catch (err) {
      // Only clear token if server explicitly rejected it with 401 Unauthorized
      // NEVER clear on network failure, 502/503/504 Render cold starts, or timeout
      if (err && err.status === 401) {
        console.warn('[Auth] Session invalidated by server.');
        this.setToken(null);
        this.user = null;
        for (const r of ['driver', 'parent', 'staff', 'admin']) {
          localStorage.removeItem(`campusride_${r}_token`);
          localStorage.removeItem(`campusride_saved_account_${r}`);
          sessionStorage.removeItem(`campusride_pin_unlocked_${r}`);
        }
        return null;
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
