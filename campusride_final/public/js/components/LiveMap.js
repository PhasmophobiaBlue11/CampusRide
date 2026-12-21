// CampusRide — Free Embedded Live Map Component (OpenStreetMap + Leaflet CDN, zero API keys & zero extra static files)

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
          .cr-van-pin {
            display: inline-flex; align-items: center; gap: 5px;
            padding: 4px 9px 4px 6px; border-radius: 999px;
            background: rgba(15, 23, 42, 0.92); color: #ffffff;
            border: 2px solid #f59e0b; box-shadow: 0 6px 16px rgba(0,0,0,0.32);
            font: 800 11px/1.1 'Inter', system-ui, sans-serif; white-space: nowrap;
            transform: translate(-50%, -50%);
            transition: transform 0.35s ease;
          }
          .cr-van-pin.live { border-color: #10b981; background: rgba(6, 78, 59, 0.95); }
          .cr-van-pin.focused { transform: translate(-50%, -50%) scale(1.12); box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.28), 0 8px 20px rgba(0,0,0,0.4); }
          .cr-van-pin-dot { width: 8px; height: 8px; border-radius: 50%; background: #94a3b8; flex-shrink: 0; }
          .cr-van-pin.live .cr-van-pin-dot { background: #34d399; box-shadow: 0 0 0 3px rgba(52, 211, 153, 0.35); animation: crPulseDot 1.6s infinite; }
          .cr-home-pin {
            display: inline-flex; align-items: center; gap: 4px;
            padding: 4px 8px; border-radius: 999px;
            background: #1d4ed8; color: #fff; border: 2px solid #fff;
            box-shadow: 0 4px 12px rgba(29,78,216,0.35);
            font: 800 10px/1 'Inter', system-ui, sans-serif; white-space: nowrap;
            transform: translate(-50%, -50%);
          }
          .leaflet-container { font-family: 'Inter', system-ui, sans-serif !important; z-index: 1 !important; }
          @keyframes crPulseDot { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
        `;
        document.head.appendChild(style);
      }

      const existingScript = document.getElementById('cr-leaflet-js');
      if (existingScript) {
        const poll = setInterval(() => {
          if (window.L && typeof window.L.map === 'function') {
            clearInterval(poll);
            resolve(window.L);
          }
        }, 80);
        setTimeout(() => { clearInterval(poll); resolve(window.L || null); }, 4500);
        return;
      }

      // Note: Leaflet <script id="cr-leaflet-js"> is loaded statically in HTML <head>.
      // Fallback dynamically only if absent (whitelisted in security-guard).
      const script = document.createElement('script');
      script.id = 'cr-leaflet-js';
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.crossOrigin = 'anonymous';
      script.async = true;
      script.onload = () => resolve(window.L || null);
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
      setTimeout(() => resolve(window.L || null), 5000);
    } catch {
      resolve(null);
    }
  });

  return _crLeafletLoadPromise;
}

function openMapsUrl(url) {
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (!win) {
    window.location.href = url;
  }
}

window.openGoogleMaps = function(lat, lng, label) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    if (window.showToast) window.showToast('GPS coordinates not available yet', 'warning');
    return;
  }
  const query = encodeURIComponent(`${lat},${lng}`);
  const url = `https://www.google.com/maps/search/?api=1&query=${query}`;
  openMapsUrl(url);
};

window.openDirectionsTo = function(lat, lng) {
  if (!lat || !lng) {
    if (window.showToast) window.showToast('GPS coordinates not saved yet', 'warning');
    return;
  }
  const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(lat + ',' + lng)}`;
  openMapsUrl(url);
};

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
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  return `${hr}h ago`;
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
    this.homeStop = null;
    this.homeMarker = null;
    this.routeLine = null;
    this.focusedVanId = null;
    this.hasFittedOnce = false;
    this.destroyed = false;
  }

  async init(initialCenter = [21.1458, 79.0882], zoom = 13) {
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
      attributionControl: true
    }).setView(initialCenter, zoom);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(this.map);

    setTimeout(() => {
      try { if (this.map && !this.destroyed) this.map.invalidateSize(); } catch {}
    }, 180);

    // Re-apply any data pushed while map was loading
    for (const loc of this.vanData.values()) {
      this._upsertLeafletVanMarker(loc);
    }
    if (this.homeStop) {
      this._upsertLeafletHomeMarker(this.homeStop);
    }
    this.fitBoundsIfNeeded();
    return true;
  }

  _buildVanIconHtml(loc, isFocused) {
    const isLive = Boolean(loc.live || loc.journey_active);
    const label = escapeMapHtml(loc.van_label || loc.driver_label || loc.label || 'Van');
    const phaseEmoji = loc.journey_phase === 'afternoon' || loc.active_journey_phase === 'afternoon' ? '🌇' : '🌅';
    return `
      <div class="cr-van-pin ${isLive ? 'live' : ''} ${isFocused ? 'focused' : ''}">
        <span class="cr-van-pin-dot"></span>
        <span>🚌 ${label}</span>
        ${isLive ? `<span style="font-size:10px;">${phaseEmoji}</span>` : ''}
      </div>
    `;
  }

  _buildVanPopupHtml(loc) {
    const isLive = Boolean(loc.live || loc.journey_active);
    const phase = loc.journey_phase || loc.active_journey_phase || loc.current_phase || '';
    const phaseLabel = phase === 'afternoon' ? 'Afternoon Trip' : phase === 'morning' ? 'Morning Trip' : 'Campus Transit';
    const speedKmh = Number.isFinite(Number(loc.speed)) && Number(loc.speed) > 0
      ? `${Math.round(Number(loc.speed) * 3.6)} km/h`
      : '';
    return `
      <div style="min-width:170px;font-family:Inter,system-ui,sans-serif;">
        <div style="font-weight:800;font-size:13px;color:#0f172a;">🚌 ${escapeMapHtml(loc.van_label || loc.driver_label || 'Van')}</div>
        <div style="font-size:11px;color:#475569;margin-top:2px;">Driver: <b>${escapeMapHtml(loc.driver_name || 'Assigned Driver')}</b></div>
        ${loc.van_no ? `<div style="font-size:11px;color:#64748b;font-family:monospace;">${escapeMapHtml(loc.van_no)}</div>` : ''}
        <div style="margin-top:6px;display:flex;align-items:center;gap:6px;font-size:11px;font-weight:700;color:${isLive ? '#059669' : '#64748b'};">
          <span>${isLive ? `🟢 LIVE • ${phaseLabel}` : '⚪ Idle / Parked'}</span>
          ${speedKmh ? `<span>• ${speedKmh}</span>` : ''}
        </div>
        <div style="font-size:10px;color:#64748b;margin-top:3px;">Updated ${escapeMapHtml(formatUpdatedAgo(loc.updated_at))}</div>
      </div>
    `;
  }

  _upsertLeafletVanMarker(loc) {
    if (!this.map || !this.L || !loc || !loc.van_id) return;
    const lat = Number(loc.lat);
    const lng = Number(loc.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;

    const isFocused = this.focusedVanId === loc.van_id;
    const icon = this.L.divIcon({
      className: 'cr-van-div-icon',
      html: this._buildVanIconHtml(loc, isFocused),
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

    let marker = this.vanMarkers.get(loc.van_id);
    if (marker) {
      marker.setLatLng([lat, lng]);
      marker.setIcon(icon);
      marker.setPopupContent(this._buildVanPopupHtml(loc));
    } else {
      marker = this.L.marker([lat, lng], { icon, zIndexOffset: isFocused ? 900 : 500 })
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

    if (this.homeStop) {
      this._updateRoutePolyline(loc);
    }
  }

  _upsertLeafletHomeMarker(stop) {
    if (!this.map || !this.L || !stop) return;
    const lat = Number(stop.lat);
    const lng = Number(stop.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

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
    if (![vLat, vLng, hLat, hLng].every(Number.isFinite)) return;

    const pts = [[vLat, vLng], [hLat, hLng]];
    if (this.routeLine) {
      this.routeLine.setLatLngs(pts);
    } else {
      this.routeLine = this.L.polyline(pts, {
        color: '#2563eb',
        weight: 3,
        opacity: 0.7,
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
      this._upsertLeafletVanMarker(merged);
      if (!this.hasFittedOnce) {
        this.fitBoundsIfNeeded();
      } else if (this.focusedVanId === merged.van_id && Number.isFinite(Number(merged.lat)) && Number.isFinite(Number(merged.lng))) {
        this.map.panTo([Number(merged.lat), Number(merged.lng)], { animate: true });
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
        this._upsertLeafletVanMarker(loc);
      }
      if (!this.hasFittedOnce) this.fitBoundsIfNeeded();
    } else {
      this.renderSvgFallback();
    }
  }

  plotStudentStops(stop) {
    const first = Array.isArray(stop) ? stop[0] : stop;
    if (!first || !Number.isFinite(Number(first.lat)) || !Number.isFinite(Number(first.lng))) return;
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
    const loc = this.vanData.get(vanId);
    if (this.map && this.L) {
      for (const v of this.vanData.values()) {
        this._upsertLeafletVanMarker(v);
      }
      if (loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng))) {
        this.map.flyTo([Number(loc.lat), Number(loc.lng)], 15, { duration: 0.7 });
        const marker = this.vanMarkers.get(vanId);
        if (marker) marker.openPopup();
      }
    } else {
      this.renderSvgFallback();
    }
  }

  fitBoundsIfNeeded() {
    if (!this.map || !this.L) return;
    const pts = [];
    for (const loc of this.vanData.values()) {
      const lat = Number(loc.lat);
      const lng = Number(loc.lng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
        pts.push([lat, lng]);
      }
    }
    if (this.homeStop) {
      pts.push([this.homeStop.lat, this.homeStop.lng]);
    }
    if (pts.length === 0) return;
    this.hasFittedOnce = true;
    if (pts.length === 1) {
      this.map.setView(pts[0], 15);
    } else {
      this.map.fitBounds(pts, { padding: [36, 36], maxZoom: 16 });
    }
  }

  renderSvgFallback() {
    if (!this.containerEl || this.map) return;
    const vans = [...this.vanData.values()].filter(v => Number.isFinite(Number(v.lat)) && Number.isFinite(Number(v.lng)));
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
        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Live Telemetry Grid</div>
        ${items}
      </div>
    `;
  }

  destroy() {
    this.destroyed = true;
    try { if (this.map) this.map.remove(); } catch {}
    this.map = null;
    this.vanMarkers.clear();
  }
}

window.CampusLiveMap = CampusLiveMap;
window.CampusMapUtils = { haversineKm, formatUpdatedAgo };
