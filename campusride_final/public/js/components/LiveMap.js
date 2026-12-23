// CampusRide — Free Embedded Live Map Component (High-zoom OSM France Road Map + Esri Satellite Hybrid, smooth motion & live route trail)
const PERMANENT_SCHOOL_STOP = {
  label: 'Bhavans School',
  lat: 21.114166,
  lng: 79.036801
};

let _crLeafletLoadPromise = null;

function ensureLeafletLoaded() {
  if (typeof window !== 'undefined' && window.L && typeof window.L.map === 'function') {
    return Promise.resolve(window.L);
  }
  if (_crLeafletLoadPromise) return _crLeafletLoadPromise;

  _crLeafletLoadPromise = new Promise((resolve) => {
    try {
      if (!document.getElementById('cr-leaflet-css')) {
        const link = document.createElement('link');
        link.id = 'cr-leaflet-css';
        link.rel = 'stylesheet';
        link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        link.crossOrigin = 'anonymous';
        document.head.appendChild(link);
      }

      if (!document.getElementById('cr-livemap-styles')) {
        const style = document.createElement('style');
        style.id = 'cr-livemap-styles';
        style.textContent = `
          .cr-van-div-icon { background: transparent !important; border: none !important; }
          .cr-van-marker-wrap {
            display: flex; flex-direction: column; align-items: center;
            transform: translate(-50%, -55%);
            transition: transform 0.25s ease;
            filter: drop-shadow(0 6px 12px rgba(0,0,0,0.38));
          }
          .cr-van-marker-wrap.focused {
            transform: translate(-50%, -55%) scale(1.14);
            filter: drop-shadow(0 0 8px rgba(16,185,129,0.75)) drop-shadow(0 8px 16px rgba(0,0,0,0.45));
          }
          .cr-van-live-badge {
            margin-top: 2px;
            display: inline-flex; align-items: center; gap: 4px;
            padding: 1px 6px; border-radius: 999px;
            background: rgba(15, 23, 42, 0.92); color: #ffffff;
            border: 1.5px solid #10b981;
            font: 800 9px/1.1 'Inter', system-ui, sans-serif; white-space: nowrap;
          }
          .cr-van-live-dot { width: 6px; height: 6px; border-radius: 50%; background: #34d399; animation: crPulseDot 1.2s infinite; }
          .cr-home-pin {
            display: inline-flex; align-items: center; gap: 4px;
            padding: 4px 8px; border-radius: 999px;
            background: #1d4ed8; color: #fff; border: 2px solid #fff;
            box-shadow: 0 4px 12px rgba(29,78,216,0.38);
            font: 800 10px/1 'Inter', system-ui, sans-serif; white-space: nowrap;
            transform: translate(-50%, -50%);
          }
          .cr-school-pin {
            display: inline-flex; align-items: center; gap: 5px;
            padding: 5px 10px; border-radius: 999px;
            background: #7c3aed; color: #fff; font: 800 11px/1 'Inter', system-ui, sans-serif;
            border: 2px solid #fff; box-shadow: 0 6px 16px rgba(124, 58, 237, 0.45);
            transform: translate(-50%, -100%); white-space: nowrap;
          }
          .leaflet-container { width: 100% !important; height: 100% !important; font-family: 'Inter', system-ui, sans-serif !important; z-index: 1 !important; }
          .cr-map-style-switch {
            position: absolute; top: 10px; right: 10px; z-index: 450;
            display: inline-flex; gap: 4px; padding: 3px;
            background: rgba(15, 23, 42, 0.88); backdrop-filter: blur(8px);
            border-radius: 12px; border: 1px solid rgba(255,255,255,0.16);
            box-shadow: 0 6px 16px rgba(0,0,0,0.28);
          }
          .cr-map-style-btn {
            border: none; border-radius: 9px; padding: 5px 9px;
            font: 800 11px/1.1 'Inter', system-ui, sans-serif;
            color: #cbd5e1; background: transparent; cursor: pointer;
            transition: background 0.15s ease, color 0.15s ease;
          }
          .cr-map-style-btn.active {
            background: #2563eb; color: #ffffff;
          }
          .cr-map-recenter-btn {
            position: absolute; bottom: 26px; right: 10px; z-index: 450;
            display: inline-flex; align-items: center; gap: 5px;
            padding: 7px 12px; border-radius: 12px;
            background: rgba(15, 23, 42, 0.9); color: #ffffff;
            border: 1px solid rgba(255,255,255,0.2);
            box-shadow: 0 6px 16px rgba(0,0,0,0.28);
            font: 800 11px/1.1 'Inter', system-ui, sans-serif;
            cursor: pointer; backdrop-filter: blur(8px);
          }
          .cr-map-recenter-btn:active { transform: scale(0.96); }
          .cr-map-google-clean .leaflet-tile-pane {
            filter: grayscale(72%) contrast(1.06) brightness(1.04);
          }
          @keyframes crPulseDot { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
        `;
        document.head.appendChild(style);
      }

      const tryLoadLeafletFromCdn = (cssUrl, jsUrl, onFail) => {
        if (!document.getElementById('cr-leaflet-css-fallback') && cssUrl.includes('jsdelivr')) {
          const fl = document.createElement('link');
          fl.id = 'cr-leaflet-css-fallback';
          fl.rel = 'stylesheet';
          fl.href = cssUrl;
          document.head.appendChild(fl);
        }
        const s = document.createElement('script');
        s.src = jsUrl;
        s.crossOrigin = 'anonymous';
        s.async = true;
        s.onload = () => {
          if (window.L && typeof window.L.map === 'function') resolve(window.L);
          else onFail();
        };
        s.onerror = onFail;
        document.head.appendChild(s);
      };

      const existingScript = document.getElementById('cr-leaflet-js');
      if (existingScript) {
        const startAt = Date.now();
        const poll = setInterval(() => {
          if (window.L && typeof window.L.map === 'function') {
            clearInterval(poll);
            resolve(window.L);
          } else if (Date.now() - startAt > 2500) {
            clearInterval(poll);
            tryLoadLeafletFromCdn(
              'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
              'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
              () => resolve(null)
            );
          }
        }, 70);
        return;
      }

      tryLoadLeafletFromCdn(
        'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
        'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
        () => tryLoadLeafletFromCdn(
          'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
          'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
          () => resolve(null)
        )
      );
    } catch {
      resolve(null);
    }
  });

  return _crLeafletLoadPromise;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatUpdatedAgo(isoStr) {
  if (!isoStr) return 'No GPS yet';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000));
  if (diffSec < 6) return 'Live now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

function escapeMapHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

class CampusLiveMap {
  constructor(containerOrId, options = {}) {
    this.containerEl = typeof containerOrId === 'string'
      ? document.getElementById(containerOrId)
      : containerOrId;
    this.options = options || {};
    this.map = null;
    this.L = null;
    this.vanMarkers = new Map();
    this.vanData = new Map();
    this.vanTrails = new Map();      // vanId -> [[lat, lng], ...]
    this.vanTrailLines = new Map(); // vanId -> L.polyline
    this.vanAnimFrames = new Map(); // vanId -> raf id
    this.homeStop = null;
    this.homeMarker = null;
    this.schoolMarker = null;
    this.routeLine = null;
    this.focusedVanId = null;
    this.followMode = Boolean(options.followMode);
    this.hasFittedOnce = false;
    this.destroyed = false;
    this.mapMode = 'street';
    this.activeBaseLayers = [];
    this.styleSwitchEl = null;
  }

  _setTileMode(mode) {
    if (!this.map || !this.L || this.destroyed) return;
    this.mapMode = mode === 'satellite' ? 'satellite' : 'street';
    for (const lyr of this.activeBaseLayers) {
      try { this.map.removeLayer(lyr); } catch {}
    }
    this.activeBaseLayers = [];

    if (this.mapMode === 'satellite') {
      try { this.containerEl.classList.remove('cr-map-google-clean'); } catch {}
      const satLayer = this.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 19,
        maxZoom: 21,
        attribution: '&copy; Esri World Imagery'
      }).addTo(this.map);
      const roadOverlay = this.L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 18,
        maxZoom: 21
      }).addTo(this.map);
      const labelsOverlay = this.L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
        maxNativeZoom: 18,
        maxZoom: 21
      }).addTo(this.map);
      this.activeBaseLayers.push(satLayer, roadOverlay, labelsOverlay);
    } else {
      try { this.containerEl.classList.add('cr-map-google-clean'); } catch {}
      const streetLayer = this.L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', {
        subdomains: 'abc',
        maxNativeZoom: 20,
        maxZoom: 21,
        attribution: '&copy; OpenStreetMap France • Road View'
      }).on('tileerror', () => {
        if (this._usingStreetFallback || !this.map || this.destroyed || this.mapMode !== 'street') return;
        this._usingStreetFallback = true;
        try {
          const deLayer = this.L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', {
            maxNativeZoom: 18,
            maxZoom: 21,
            attribution: '&copy; OpenStreetMap DE'
          }).addTo(this.map);
          this.activeBaseLayers.push(deLayer);
        } catch {}
      }).addTo(this.map);
      this.activeBaseLayers.push(streetLayer);
    }

    if (this.styleSwitchEl) {
      this.styleSwitchEl.querySelectorAll('.cr-map-style-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-map-style') === this.mapMode);
      });
    }
  }

  async init(initialCenter = [PERMANENT_SCHOOL_STOP.lat, PERMANENT_SCHOOL_STOP.lng], zoom = 14) {
    if (!this.containerEl || this.destroyed) return false;
    this.containerEl.innerHTML = `
      <div class="w-full h-full flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800/70 text-slate-500 dark:text-slate-300 text-xs font-semibold gap-2">
        <span class="text-2xl animate-bounce">🗺️</span>
        <span>Loading Live Map...</span>
      </div>
    `;

    const L = await ensureLeafletLoaded();
    if (this.destroyed || !this.containerEl) return false;

    if (!L) {
      this.L = null;
      this.renderSvgFallback();
      return false;
    }

    this.L = L;
    this.containerEl.innerHTML = '';

    this.map = L.map(this.containerEl, {
      zoomControl: true,
      attributionControl: true,
      maxZoom: 21
    }).setView(initialCenter, zoom);

    this._setTileMode('street');

    try {
      const sw = document.createElement('div');
      sw.className = 'cr-map-style-switch';
      sw.innerHTML = `
        <button type="button" class="cr-map-style-btn active" data-map-style="street">🗺️ Streets</button>
        <button type="button" class="cr-map-style-btn" data-map-style="satellite">🛰️ Satellite</button>
      `;
      sw.querySelectorAll('.cr-map-style-btn').forEach(btn => {
        btn.onclick = (e) => {
          e.stopPropagation();
          this._setTileMode(btn.getAttribute('data-map-style'));
        };
      });
      this.containerEl.appendChild(sw);
      this.styleSwitchEl = sw;
    } catch {}

    try {
      const rc = document.createElement('button');
      rc.type = 'button';
      rc.className = 'cr-map-recenter-btn';
      rc.innerHTML = '🎯 Recenter';
      rc.onclick = (e) => {
        e.stopPropagation();
        this.recenter();
      };
      this.containerEl.appendChild(rc);
      this.recenterBtnEl = rc;
    } catch {}

    // Pause follow mode immediately whenever user manually pans or zooms the map
    const stopFollowingOnUserInput = () => {
      this.hasFittedOnce = true;
      if (this.followMode || this.focusedVanId) {
        this.followMode = false;
        this.focusedVanId = null;
        if (typeof this.options.onFollowChange === 'function') {
          this.options.onFollowChange(false);
        }
      }
    };
    this.map.on('dragstart', stopFollowingOnUserInput);
    this.map.on('zoomstart', stopFollowingOnUserInput);

    setTimeout(() => {
      try { if (this.map && !this.destroyed) this.map.invalidateSize(); } catch {}
    }, 180);

    this._upsertLeafletSchoolMarker();
    for (const loc of this.vanData.values()) {
      this._upsertLeafletVanMarker(loc, false);
    }
    if (this.homeStop) {
      this._upsertLeafletHomeMarker(this.homeStop);
    }
    this.fitBoundsIfNeeded();
    return true;
  }

  setFollowMode(enabled) {
    this.followMode = Boolean(enabled);
    if (this.followMode && this.map) {
      const targetId = this.focusedVanId || this.vanData.keys().next().value;
      const loc = targetId ? this.vanData.get(targetId) : null;
      if (loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng))) {
        this.map.flyTo([Number(loc.lat), Number(loc.lng)], Math.max(this.map.getZoom(), 15), { duration: 0.6 });
      }
    }
  }

  _buildVanIconHtml(loc, isFocused) {
    const isLive = Boolean(loc.live || loc.journey_active);
    const label = escapeMapHtml(loc.van_label || loc.driver_label || loc.label || 'Van');
    const bodyFill = isLive ? '#f59e0b' : '#94a3b8';
    const roofFill = isLive ? '#d97706' : '#64748b';
    const stripeFill = isLive ? '#065f46' : '#334155';
    const speedKmh = Number.isFinite(Number(loc.speed)) && Number(loc.speed) > 0.4
      ? `${Math.round(Number(loc.speed) * 3.6)} km/h`
      : '';
    return `
      <div class="cr-van-marker-wrap ${isFocused ? 'focused' : ''}">
        <svg width="78" height="42" viewBox="0 0 78 42" fill="none" xmlns="http://www.w3.org/2000/svg">
          <!-- Van Body -->
          <path d="M6 12C6 8.686 8.686 6 12 6H49C53.2 6 56.5 8.2 59 12L67 20C70 21.2 72 23.8 72 27V31C72 32.657 70.657 34 69 34H9C7.343 34 6 32.657 6 31V12Z" fill="${bodyFill}" stroke="#0f172a" stroke-width="2.2"/>
          <!-- Roof accent -->
          <path d="M12 6H48C51.5 6 54.2 7.8 56 10.5H9.5C10.2 7.9 10.9 6 12 6Z" fill="${roofFill}"/>
          <!-- Windshield & Windows -->
          <path d="M51 11H57.5L64 19H51V11Z" fill="#e0f2fe" stroke="#0f172a" stroke-width="1.5" stroke-linejoin="round"/>
          <rect x="11" y="11" width="11" height="7" rx="1.8" fill="#e0f2fe" stroke="#0f172a" stroke-width="1.4"/>
          <rect x="24.5" y="11" width="11" height="7" rx="1.8" fill="#e0f2fe" stroke="#0f172a" stroke-width="1.4"/>
          <rect x="38" y="11" width="10" height="7" rx="1.8" fill="#e0f2fe" stroke="#0f172a" stroke-width="1.4"/>
          <!-- Side Label Banner ON the Van -->
          <rect x="9" y="20.5" width="43" height="10.5" rx="3" fill="${stripeFill}"/>
          <text x="30.5" y="28.1" text-anchor="middle" fill="#ffffff" font-family="Inter,system-ui,sans-serif" font-size="8.2" font-weight="900">${label}</text>
          <!-- Headlight -->
          <rect x="68" y="24" width="3.5" height="4" rx="1" fill="#fef08a"/>
          <!-- Wheels -->
          <circle cx="20" cy="34" r="6" fill="#1e293b" stroke="#ffffff" stroke-width="1.5"/>
          <circle cx="20" cy="34" r="2.2" fill="#cbd5e1"/>
          <circle cx="57" cy="34" r="6" fill="#1e293b" stroke="#ffffff" stroke-width="1.5"/>
          <circle cx="57" cy="34" r="2.2" fill="#cbd5e1"/>
        </svg>
        ${isLive ? `
          <div class="cr-van-live-badge">
            <span class="cr-van-live-dot"></span>
            <span>LIVE${speedKmh ? ` • ${speedKmh}` : ''}</span>
          </div>
        ` : ''}
      </div>
    `;
  }

  _buildVanPopupHtml(loc) {
    const isLive = Boolean(loc.live || loc.journey_active);
    const phase = loc.journey_phase || loc.active_journey_phase || loc.current_phase || '';
    const phaseLabel = phase === 'afternoon' ? 'Afternoon Trip' : phase === 'morning' ? 'Morning Trip' : 'Campus Transit';
    const speedKmh = Number.isFinite(Number(loc.speed)) && Number(loc.speed) > 0.4
      ? `${Math.round(Number(loc.speed) * 3.6)} km/h`
      : '';
    return `
      <div style="min-width:175px;font-family:Inter,system-ui,sans-serif;">
        <div style="font-weight:800;font-size:13px;color:#0f172a;">🚌 ${escapeMapHtml(loc.van_label || loc.driver_label || 'Van')}</div>
        <div style="font-size:11px;color:#475569;margin-top:2px;">Driver: <b>${escapeMapHtml(loc.driver_name || 'Assigned Driver')}</b></div>
        ${loc.van_no ? `<div style="font-size:11px;color:#64748b;font-family:monospace;">${escapeMapHtml(loc.van_no)}</div>` : ''}
        <div style="margin-top:6px;display:flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:${isLive ? '#059669' : '#64748b'};">
          <span>${isLive ? `🟢 LIVE • ${phaseLabel}` : '⚪ Parked / Ended'}</span>
          ${speedKmh ? `<span>• ${speedKmh}</span>` : ''}
        </div>
        <div style="font-size:10px;color:#64748b;margin-top:3px;">Updated ${escapeMapHtml(formatUpdatedAgo(loc.updated_at))}</div>
      </div>
    `;
  }

  _animateMarkerTo(vanId, marker, targetLatLng) {
    const prevRaf = this.vanAnimFrames.get(vanId);
    if (prevRaf) cancelAnimationFrame(prevRaf);

    const start = marker.getLatLng();
    const dLat = targetLatLng[0] - start.lat;
    const dLng = targetLatLng[1] - start.lng;
    if (Math.abs(dLat) < 1e-7 && Math.abs(dLng) < 1e-7) return;
    if (Math.abs(dLat) > 0.25 || Math.abs(dLng) > 0.25) {
      marker.setLatLng(targetLatLng);
      return;
    }

    const duration = 800;
    const t0 = performance.now();
    const step = (now) => {
      if (this.destroyed || !this.map) return;
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      marker.setLatLng([start.lat + dLat * ease, start.lng + dLng * ease]);
      if (p < 1) {
        this.vanAnimFrames.set(vanId, requestAnimationFrame(step));
      } else {
        this.vanAnimFrames.delete(vanId);
      }
    };
    this.vanAnimFrames.set(vanId, requestAnimationFrame(step));
  }

  _appendTrailPoint(vanId, lat, lng, isLive) {
    // Keep map clean: remove any old trail polylines (no green zig-zag line on map)
    const oldLine = this.vanTrailLines.get(vanId);
    if (oldLine) {
      try { oldLine.remove(); } catch {}
      this.vanTrailLines.delete(vanId);
    }
    this.vanTrails.delete(vanId);
  }

  _upsertLeafletVanMarker(loc, animate = true) {
    if (!this.map || !this.L || !loc || !loc.van_id) return;
    if (loc.lat == null || loc.lng == null) return;
    const lat = Number(loc.lat);
    const lng = Number(loc.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;

    const isFocused = this.focusedVanId === loc.van_id;
    const isLive = Boolean(loc.live || loc.journey_active);
    const icon = this.L.divIcon({
      className: 'cr-van-div-icon',
      html: this._buildVanIconHtml(loc, isFocused),
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

    let marker = this.vanMarkers.get(loc.van_id);
    if (marker) {
      if (animate) this._animateMarkerTo(loc.van_id, marker, [lat, lng]);
      else marker.setLatLng([lat, lng]);
      marker.setIcon(icon);
      marker.setZIndexOffset(isFocused ? 950 : isLive ? 700 : 400);
      marker.setPopupContent(this._buildVanPopupHtml(loc));
    } else {
      marker = this.L.marker([lat, lng], { icon, zIndexOffset: isFocused ? 950 : 600 })
        .addTo(this.map)
        .bindPopup(this._buildVanPopupHtml(loc));
      marker.on('click', () => {
        this.focusedVanId = loc.van_id;
        if (typeof this.options.onVanSelect === 'function') {
          this.options.onVanSelect(loc.van_id, loc);
        }
      });
      this.vanMarkers.set(loc.van_id, marker);
    }

    this._appendTrailPoint(loc.van_id, lat, lng, isLive);
    if (this.homeStop && (isFocused || this.vanData.size === 1)) {
      this._updateRoutePolyline(loc);
    }
  }

  _upsertLeafletSchoolMarker() {
    if (!this.map || !this.L) return;
    const { lat, lng, label } = PERMANENT_SCHOOL_STOP;
    const icon = this.L.divIcon({
      className: 'cr-van-div-icon',
      html: `<div class="cr-school-pin">🏫 ${escapeMapHtml(label)}</div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
    if (this.schoolMarker) {
      this.schoolMarker.setLatLng([lat, lng]);
      this.schoolMarker.setIcon(icon);
    } else {
      this.schoolMarker = this.L.marker([lat, lng], { icon, zIndexOffset: 500 })
        .addTo(this.map)
        .bindPopup(`<b>🏫 ${escapeMapHtml(label)}</b><br><span style="font-size:11px;color:#475569;">Permanent School Campus</span>`);
    }
  }

  _upsertLeafletHomeMarker(stop) {
    if (!this.map || !this.L || !stop) return;
    const lat = Number(stop.lat);
    const lng = Number(stop.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;

    const icon = this.L.divIcon({
      className: 'cr-van-div-icon',
      html: `<div class="cr-home-pin">🏠 ${escapeMapHtml(stop.label || 'Home')}</div>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });
    if (this.homeMarker) {
      this.homeMarker.setLatLng([lat, lng]);
      this.homeMarker.setIcon(icon);
    } else {
      this.homeMarker = this.L.marker([lat, lng], { icon, zIndexOffset: 200 })
        .addTo(this.map)
        .bindPopup(`<b>🏠 ${escapeMapHtml(stop.label || 'Pickup / Drop Location')}</b>`);
    }
  }

  _updateRoutePolyline(vanLoc) {
    if (!this.map || !this.L || !this.homeStop || !vanLoc) return;
    const vLat = Number(vanLoc.lat);
    const vLng = Number(vanLoc.lng);
    const hLat = Number(this.homeStop.lat);
    const hLng = Number(this.homeStop.lng);
    if (![vLat, vLng, hLat, hLng].every(Number.isFinite) || (hLat === 0 && hLng === 0) || (vLat === 0 && vLng === 0)) return;

    const pts = [[vLat, vLng], [hLat, hLng]];
    if (this.routeLine) {
      this.routeLine.setLatLngs(pts);
    } else {
      this.routeLine = this.L.polyline(pts, {
        color: '#2563eb',
        weight: 2.5,
        opacity: 0.6,
        dashArray: '6 8'
      }).addTo(this.map);
    }
  }

  updateVanLocation(loc) {
    if (!loc || !loc.van_id) return;
    const prev = this.vanData.get(loc.van_id) || {};
    const merged = { ...prev, ...loc };
    this.vanData.set(loc.van_id, merged);

    if (this.map && this.L) {
      this._upsertLeafletVanMarker(merged, true);
      if (!this.hasFittedOnce) {
        this.fitBoundsIfNeeded();
      } else if (this.followMode &&
                 (!this.focusedVanId || this.focusedVanId === merged.van_id) &&
                 merged.lat != null && merged.lng != null &&
                 Number.isFinite(Number(merged.lat)) && Number.isFinite(Number(merged.lng)) &&
                 !(Number(merged.lat) === 0 && Number(merged.lng) === 0)) {
        this.map.panTo([Number(merged.lat), Number(merged.lng)], { animate: true, duration: 0.5 });
      }
    } else {
      this.renderSvgFallback();
    }
  }

  setVans(list = []) {
    for (const item of list) {
      if (item && item.van_id) {
        this.vanData.set(item.van_id, { ...(this.vanData.get(item.van_id) || {}), ...item });
      }
    }
    if (this.map && this.L) {
      for (const loc of this.vanData.values()) {
        this._upsertLeafletVanMarker(loc, true);
      }
      if (!this.hasFittedOnce) this.fitBoundsIfNeeded();
    } else {
      this.renderSvgFallback();
    }
  }

  plotStudentStops(stop) {
    const first = Array.isArray(stop) ? stop[0] : stop;
    if (!first || !Number.isFinite(Number(first.lat)) || !Number.isFinite(Number(first.lng))) return;
    if (Number(first.lat) === 0 && Number(first.lng) === 0) return;
    this.homeStop = { lat: Number(first.lat), lng: Number(first.lng), label: first.label || 'Home' };
    if (this.map && this.L) {
      this._upsertLeafletHomeMarker(this.homeStop);
      const primaryVan = this.vanData.values().next().value;
      if (primaryVan) this._updateRoutePolyline(primaryVan);
      this.fitBoundsIfNeeded();
    } else {
      this.renderSvgFallback();
    }
  }

  focusVan(vanId) {
    this.focusedVanId = vanId;
    this.followMode = true;
    const loc = this.vanData.get(vanId);
    if (this.map && this.L) {
      for (const v of this.vanData.values()) {
        this._upsertLeafletVanMarker(v, false);
      }
      if (loc && loc.lat != null && loc.lng != null && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng)) && !(Number(loc.lat) === 0 && Number(loc.lng) === 0)) {
        this.map.flyTo([Number(loc.lat), Number(loc.lng)], 17, { duration: 0.7 });
        const marker = this.vanMarkers.get(vanId);
        if (marker) marker.openPopup();
      }
    } else {
      this.renderSvgFallback();
    }
  }

  recenter(preferredVanId = null) {
    if (!this.map || !this.L) return;
    const hasCoords = (l) => l && l.lat != null && l.lng != null &&
      Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lng)) &&
      !(Number(l.lat) === 0 && Number(l.lng) === 0);

    const allVans = [...this.vanData.values()];
    const liveVans = allVans.filter(l => (l.live || l.journey_active) && hasCoords(l));

    let target = null;
    if (preferredVanId) {
      const pref = this.vanData.get(preferredVanId);
      if (pref && (pref.live || pref.journey_active) && hasCoords(pref)) target = pref;
    }
    if (!target && this.focusedVanId) {
      const foc = this.vanData.get(this.focusedVanId);
      if (foc && (foc.live || foc.journey_active) && hasCoords(foc)) target = foc;
    }
    if (!target && liveVans.length === 1) {
      target = liveVans[0];
    }

    if (target) {
      this.focusedVanId = target.van_id;
      this.followMode = true;
      this.map.flyTo([Number(target.lat), Number(target.lng)], Math.max(this.map.getZoom(), 16), { duration: 0.6 });
      const marker = this.vanMarkers.get(target.van_id);
      if (marker) marker.openPopup();
      return;
    }

    if (liveVans.length > 1) {
      this.focusedVanId = null;
      this.followMode = false;
      this.map.fitBounds(liveVans.map(l => [Number(l.lat), Number(l.lng)]), { padding: [40, 40], maxZoom: 16 });
      return;
    }

    // No van tracking is going on -> recenter to permanent Bhavans School location
    this.focusedVanId = null;
    this.followMode = false;
    this.map.flyTo([PERMANENT_SCHOOL_STOP.lat, PERMANENT_SCHOOL_STOP.lng], 16, { duration: 0.6 });
    if (this.schoolMarker) this.schoolMarker.openPopup();
  }

  fitBoundsIfNeeded() {
    if (!this.map || !this.L) return;
    const pts = [];
    for (const loc of this.vanData.values()) {
      if (loc.lat == null || loc.lng == null) continue;
      const lat = Number(loc.lat);
      const lng = Number(loc.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
        pts.push([lat, lng]);
      }
    }
    if (this.homeStop && !(this.homeStop.lat === 0 && this.homeStop.lng === 0)) {
      pts.push([this.homeStop.lat, this.homeStop.lng]);
    }
    if (pts.length === 0) {
      this.map.setView([PERMANENT_SCHOOL_STOP.lat, PERMANENT_SCHOOL_STOP.lng], 15);
      return;
    }
    this.hasFittedOnce = true;
    if (pts.length === 1) {
      this.map.setView(pts[0], 15);
    } else {
      this.map.fitBounds(pts, { padding: [36, 36], maxZoom: 16 });
    }
  }

  renderSvgFallback() {
    if (!this.containerEl || this.map) return;
    const vans = [...this.vanData.values()].filter(v => v.lat != null && v.lng != null && Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng)) && !(Number(v.lat) === 0 && Number(v.lng) === 0));
    if (vans.length === 0) {
      this.containerEl.innerHTML = `
        <div class="w-full h-full flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 p-4 text-center">
          <div class="text-3xl mb-1.5">📡</div>
          <div class="font-bold text-xs text-slate-700 dark:text-slate-200">Waiting for Live GPS Signal</div>
          <p class="text-[11px] mt-1 opacity-80">Map will show the live moving bus as soon as the driver starts a journey.</p>
        </div>
      `;
      return;
    }
    const items = vans.map(v => {
      const isLive = Boolean(v.live || v.journey_active);
      return `
        <div class="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-xs">
          <div>
            <div class="font-extrabold text-slate-900 dark:text-white">🚌 ${escapeMapHtml(v.van_label || v.driver_label || 'Van')}</div>
            <div class="text-[10px] font-mono text-slate-500">${Number(v.lat).toFixed(5)}, ${Number(v.lng).toFixed(5)} • ${formatUpdatedAgo(v.updated_at)}</div>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${isLive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}">
            ${isLive ? '🟢 LIVE' : 'Idle'}
          </span>
        </div>
      `;
    }).join('');
    this.containerEl.innerHTML = `
      <div class="w-full h-full overflow-y-auto p-3 bg-slate-50 dark:bg-slate-800/50 space-y-2">
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Live Telemetry Feed</div>
        ${items}
      </div>
    `;
  }

  destroy() {
    this.destroyed = true;
    for (const raf of this.vanAnimFrames.values()) {
      try { cancelAnimationFrame(raf); } catch {}
    }
    this.vanAnimFrames.clear();
    try { if (this.map) this.map.remove(); } catch {}
    this.map = null;
    this.vanMarkers.clear();
    this.vanTrailLines.clear();
  }
}

class CampusHomePinPicker {
  static mount(opts) {
    const {
      mapElId,
      coordsDisplayId,
      detectBtnId,
      satBtnId,
      strBtnId,
      initialLat = PERMANENT_SCHOOL_STOP.lat,
      initialLng = PERMANENT_SCHOOL_STOP.lng,
      hasSaved = false,
      onChange = () => {}
    } = opts || {};

    let mapInstance = null;
    let markerInstance = null;
    let baseLayers = [];
    let layerMode = 'street';
    let curLat = Number.isFinite(Number(initialLat)) && Number(initialLat) !== 0 ? Number(initialLat) : PERMANENT_SCHOOL_STOP.lat;
    let curLng = Number.isFinite(Number(initialLng)) && Number(initialLng) !== 0 ? Number(initialLng) : PERMANENT_SCHOOL_STOP.lng;

    const coordsDisplay = coordsDisplayId ? document.getElementById(coordsDisplayId) : null;
    const setPin = (lat, lng, label = '✓') => {
      curLat = Number(Number(lat).toFixed(6));
      curLng = Number(Number(lng).toFixed(6));
      if (coordsDisplay) {
        coordsDisplay.className = 'font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400';
        coordsDisplay.textContent = `${label} ${curLat}, ${curLng}`;
      }
      if (markerInstance) markerInstance.setLatLng([curLat, curLng]);
      if (mapInstance) mapInstance.panTo([curLat, curLng]);
      onChange(curLat, curLng);
    };

    const applyLayer = (mode) => {
      if (!mapInstance || !window.L) return;
      layerMode = mode === 'street' ? 'street' : 'satellite';
      for (const l of baseLayers) {
        try { mapInstance.removeLayer(l); } catch {}
      }
      baseLayers = [];
      if (layerMode === 'satellite') {
        try { mapEl.classList.remove('cr-map-google-clean'); } catch {}
        baseLayers.push(
          window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, maxZoom: 21 }).addTo(mapInstance),
          window.L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 21 }).addTo(mapInstance),
          window.L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 21 }).addTo(mapInstance)
        );
      } else {
        try { mapEl.classList.add('cr-map-google-clean'); } catch {}
        let usedFallback = false;
        const streetLyr = window.L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', { subdomains: 'abc', maxNativeZoom: 20, maxZoom: 21 });
        streetLyr.on('tileerror', () => {
          if (usedFallback || !mapInstance || layerMode !== 'street') return;
          usedFallback = true;
          try {
            baseLayers.push(window.L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxNativeZoom: 18, maxZoom: 21 }).addTo(mapInstance));
          } catch {}
        }).addTo(mapInstance);
        baseLayers.push(streetLyr);
      }
      const satBtn = satBtnId ? document.getElementById(satBtnId) : null;
      const strBtn = strBtnId ? document.getElementById(strBtnId) : null;
      if (satBtn && strBtn) {
        satBtn.className = `px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${layerMode === 'satellite' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`;
        strBtn.className = `px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${layerMode === 'street' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`;
      }
    };

    const mapEl = mapElId ? document.getElementById(mapElId) : null;
    if (mapEl) {
      ensureLeafletLoaded().then((L) => {
        if (!L || !document.getElementById(mapElId)) return;
        const m = L.map(mapElId, { maxZoom: 21 }).setView([curLat, curLng], hasSaved ? 18 : 14);
        mapInstance = m;
        applyLayer('street');
        const schoolPinIcon = L.divIcon({
          className: 'cr-van-div-icon',
          html: `<div class="cr-school-pin">🏫 ${escapeMapHtml(PERMANENT_SCHOOL_STOP.label)}</div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });
        L.marker([PERMANENT_SCHOOL_STOP.lat, PERMANENT_SCHOOL_STOP.lng], { icon: schoolPinIcon, zIndexOffset: 150 })
          .addTo(m)
          .bindPopup(`<b>🏫 ${escapeMapHtml(PERMANENT_SCHOOL_STOP.label)}</b>`);
        const pinIcon = L.divIcon({
          className: 'cr-van-div-icon',
          html: '<div style="display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border-radius:999px;background:#1d4ed8;color:#fff;border:2px solid #fff;box-shadow:0 6px 16px rgba(0,0,0,0.4);font:800 11px/1 Inter,system-ui,sans-serif;transform:translate(-50%,-90%);white-space:nowrap;">🏠 Home Pin</div>',
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });
        const marker = L.marker([curLat, curLng], { icon: pinIcon, draggable: true }).addTo(m);
        markerInstance = marker;
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          setPin(p.lat, p.lng, '✓ Pin Moved:');
        });
        m.on('click', (ev) => setPin(ev.latlng.lat, ev.latlng.lng, '✓ Pin Set:'));
        const satBtn = satBtnId ? document.getElementById(satBtnId) : null;
        const strBtn = strBtnId ? document.getElementById(strBtnId) : null;
        if (satBtn) satBtn.onclick = () => applyLayer('satellite');
        if (strBtn) strBtn.onclick = () => applyLayer('street');
        setTimeout(() => { try { m.invalidateSize(); } catch {} }, 200);
      });
    }

    const detectBtn = detectBtnId ? document.getElementById(detectBtnId) : null;
    if (detectBtn) {
      detectBtn.onclick = () => {
        if (window.CampusRideAndroid) {
          try {
            if (typeof window.CampusRideAndroid.requestLocationPermission === 'function') {
              window.CampusRideAndroid.requestLocationPermission();
            }
            if (typeof window.CampusRideAndroid.startNativeLocationUpdates === 'function') {
              window.CampusRideAndroid.startNativeLocationUpdates();
            }
          } catch {}
        }
        const tryNativeBridge = () => {
          if (!window.CampusRideAndroid || typeof window.CampusRideAndroid.getNativeLocationJson !== 'function') return null;
          try {
            const nl = JSON.parse(window.CampusRideAndroid.getNativeLocationJson() || '{}');
            if (Number.isFinite(Number(nl.lat)) && Number.isFinite(Number(nl.lng)) && !(Number(nl.lat) === 0 && Number(nl.lng) === 0)) {
              return { coords: { latitude: Number(nl.lat), longitude: Number(nl.lng) } };
            }
          } catch {}
          return null;
        };

        if (!navigator.geolocation && !window.CampusRideAndroid) {
          return window.showToast && window.showToast('Geolocation is not supported by your browser', 'error');
        }
        detectBtn.disabled = true;
        detectBtn.textContent = 'Locking High-Accuracy GPS...';
        let settled = false;
        const applyFix = (pos) => {
          if (settled) return;
          settled = true;
          const acc = Number(pos.coords.accuracy);
          const accLabel = (Number.isFinite(acc) && acc < 1000) ? ` (±${Math.round(acc)}m)` : '';
          setPin(pos.coords.latitude, pos.coords.longitude, `✓ GPS Locked${accLabel}:`);
          if (mapInstance) mapInstance.setView([curLat, curLng], 18);
          if (window.showToast) window.showToast(`GPS locked${accLabel}! Drag the 🏠 pin onto your exact house gate if needed.`, 'success');
          detectBtn.disabled = false;
          detectBtn.textContent = `✓ GPS Acquired${accLabel}`;
        };
        const onAllFailed = () => {
          if (settled) return;
          const nativePos = tryNativeBridge();
          if (nativePos) {
            applyFix(nativePos);
            return;
          }
          settled = true;
          if (window.showToast) window.showToast('Please allow Location permission or tap your house directly on the map!', 'warning');
          detectBtn.disabled = false;
          detectBtn.textContent = '📍 Detect My GPS';
        };

        detectBestGpsPosition({ onLock: applyFix, onFail: onAllFailed });
      };
    }

    return {
      destroy: () => { try { if (mapInstance) mapInstance.remove(); } catch {} mapInstance = null; }
    };
  }
}

function detectBestGpsPosition({ onLock, onFail }) {
  let bestPos = null;
  let bestAcc = Infinity;
  let finished = false;
  let watchId = null;
  let settleTimer = null;

  const cleanup = () => {
    if (watchId !== null && navigator.geolocation) {
      try { navigator.geolocation.clearWatch(watchId); } catch {}
      watchId = null;
    }
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = null;
    }
  };

  const finishWithBest = () => {
    if (finished) return;
    finished = true;
    cleanup();
    if (bestPos) {
      onLock(bestPos);
    } else if (window.CampusRideAndroid && typeof window.CampusRideAndroid.getNativeLocationJson === 'function') {
      try {
        const nl = JSON.parse(window.CampusRideAndroid.getNativeLocationJson() || '{}');
        if (Number.isFinite(Number(nl.lat)) && Number.isFinite(Number(nl.lng)) && !(Number(nl.lat) === 0 && Number(nl.lng) === 0)) {
          onLock({ coords: { latitude: Number(nl.lat), longitude: Number(nl.lng), accuracy: Number(nl.accuracy) || 20 } });
          return;
        }
      } catch {}
      onFail();
    } else {
      onFail();
    }
  };

  const considerPos = (pos) => {
    if (finished || !pos || !pos.coords) return;
    const lat = Number(pos.coords.latitude);
    const lng = Number(pos.coords.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;
    const acc = Number.isFinite(Number(pos.coords.accuracy)) && Number(pos.coords.accuracy) > 0
      ? Number(pos.coords.accuracy)
      : 100;
    if (acc <= bestAcc) {
      bestAcc = acc;
      bestPos = pos;
    }
    // Immediate lock once true satellite GPS accuracy (<= 15m) is achieved
    if (acc <= 15) {
      finishWithBest();
    }
  };

  if (navigator.geolocation) {
    settleTimer = setTimeout(finishWithBest, 3500);
    try {
      watchId = navigator.geolocation.watchPosition(
        considerPos,
        () => {},
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
      navigator.geolocation.getCurrentPosition(
        considerPos,
        () => {
          if (!bestPos) {
            navigator.geolocation.getCurrentPosition(
              considerPos,
              () => {},
              { enableHighAccuracy: false, maximumAge: 15000, timeout: 3000 }
            );
          }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }
      );
    } catch {
      finishWithBest();
    }
  } else {
    setTimeout(finishWithBest, 800);
  }
}

window.CampusLiveMap = CampusLiveMap;
window.CampusHomePinPicker = CampusHomePinPicker;
window.CampusMapUtils = { haversineKm, formatUpdatedAgo, ensureLeafletLoaded, detectBestGpsPosition };
