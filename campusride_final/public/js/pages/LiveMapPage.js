// CampusRide — Embedded Live Map Page (Staff Fleet Map + Parent Assigned-Van Selector Live Map, 1-second updates)

class LiveMapPage {
  static liveMap = null;
  static vans = [];
  static locsMap = new Map();
  static pollTimer = null;
  static ageTickTimer = null;
  static isSyncing = false;
  static hasAttachedSSE = false;
  static isParentView = false;
  static selectedVanId = null;
  static parentStop = null;
  static myChildren = [];

  static escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  static destroy() {
    if (LiveMapPage.pollTimer) {
      clearInterval(LiveMapPage.pollTimer);
      LiveMapPage.pollTimer = null;
    }
    if (LiveMapPage.ageTickTimer) {
      clearInterval(LiveMapPage.ageTickTimer);
      LiveMapPage.ageTickTimer = null;
    }
    if (LiveMapPage.liveMap) {
      LiveMapPage.liveMap.destroy();
      LiveMapPage.liveMap = null;
    }
    LiveMapPage.isSyncing = false;
  }

  static async render(user) {
    const isParent = Boolean(user && user.parentProfile && user.role !== 'admin' && user.role !== 'staff');
    LiveMapPage.isParentView = isParent;
    LiveMapPage.selectedVanId = null;
    LiveMapPage.parentStop = null;
    LiveMapPage.myChildren = [];

    let vans = [];
    let locs = [];

    if (isParent) {
      try {
        const [bRes, lRes] = await Promise.all([
          window.api.request('/api/parent/boards'),
          window.api.request('/api/locations')
        ]);
        const myVanIds = new Set(Array.isArray(bRes && bRes.myVanIds) ? bRes.myVanIds : []);
        vans = (bRes && Array.isArray(bRes.vans)) ? bRes.vans : ((bRes && bRes.van) ? [bRes.van] : []);
        LiveMapPage.myChildren = (bRes && Array.isArray(bRes.children)) ? bRes.children : [];
        if (bRes && bRes.parentAddress && Number.isFinite(Number(bRes.parentAddress.address_lat)) && Number.isFinite(Number(bRes.parentAddress.address_lng))) {
          LiveMapPage.parentStop = {
            lat: Number(bRes.parentAddress.address_lat),
            lng: Number(bRes.parentAddress.address_lng),
            label: 'Home Stop'
          };
        }
        const allLocs = (lRes && Array.isArray(lRes.locations)) ? lRes.locations : [];
        locs = myVanIds.size > 0 ? allLocs.filter(l => myVanIds.has(l.van_id)) : allLocs.filter(l => vans.some(v => v.id === l.van_id));
      } catch {}
    } else {
      try {
        const [vRes, lRes] = await Promise.all([
          window.api.request('/api/drivers?type=van'),
          window.api.request('/api/locations')
        ]);
        vans = vRes.drivers || [];
        locs = lRes.locations || [];
      } catch {}
    }

    LiveMapPage.vans = vans;
    LiveMapPage.locsMap = new Map(locs.map(l => [l.van_id, l]));

    if (isParent && vans.length > 0) {
      const liveVan = vans.find(v => {
        const l = LiveMapPage.locsMap.get(v.id);
        return l && (l.live || l.journey_active);
      });
      LiveMapPage.selectedVanId = (liveVan || vans[0]).id;
    }

    const liveCount = locs.filter(l => l.live || l.journey_active).length;

    return `
      <div class="max-w-6xl mx-auto px-4 py-5 space-y-4 animate-fade-in-up">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <a href="#/" class="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 mb-1">
              <span>←</span><span>${isParent ? 'Back to Parent Home' : 'Back to Gate Desk'}</span>
            </a>
            <h1 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>🗺️</span><span>${isParent ? 'Live Van Location Tracker' : 'Live Driver Fleet Map'}</span>
            </h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              ${isParent
                ? `Choose any of your assigned vans below to watch live 1s GPS location (${vans.length} van${vans.length === 1 ? '' : 's'} assigned)`
                : `Real-time 1s GPS tracking across all campus transit vans (${vans.length} vans • <span id="staff-live-van-count" class="font-bold text-emerald-600 dark:text-emerald-400">${liveCount} live</span>)`}
            </p>
          </div>
          <div class="flex items-center gap-2">
            ${!isParent ? `
              <button type="button" id="staff-map-recenter-btn" class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer">
                🎯 Recenter
              </button>
              <button type="button" id="staff-map-fit-btn" class="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-sm cursor-pointer">
                🌐 Fit All Vans
              </button>
            ` : `
              <button type="button" id="parent-map-center-btn" class="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer">
                🎯 Recenter
              </button>
            `}
            <button type="button" id="staff-map-refresh-btn" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer">
              🔄 Refresh
            </button>
          </div>
        </div>

        ${isParent ? `
          <!-- Assigned Van Selector Tabs (for single or multiple assigned vans) -->
          <div id="parent-van-selector-bar" class="cr-card p-3 bg-white dark:bg-slate-900 border border-blue-200/80 dark:border-blue-900/60 space-y-2">
            <div class="flex items-center justify-between gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
              <span>🚌 Select Van to Track Live</span>
              <span id="parent-selected-van-meta" class="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Live 1s refresh</span>
            </div>
            <div id="parent-van-selector-grid" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              ${LiveMapPage.renderParentVanSelectorHtml()}
            </div>
          </div>
        ` : ''}

        <!-- Embedded Live Interactive Map -->
        <div class="cr-card p-2 sm:p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md">
          <div id="staff-fleet-map-canvas" style="width:100%;height:420px;min-height:420px;position:relative;border-radius:16px;overflow:hidden;" class="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"></div>
        </div>

        ${!isParent ? `
          <!-- Clickable Driver Fleet Telemetry Cards -->
          <div id="staff-fleet-cards-grid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            ${LiveMapPage.renderFleetCardsHtml()}
          </div>
        ` : ''}
      </div>
    `;
  }

  static renderParentVanSelectorHtml() {
    const vans = LiveMapPage.vans || [];
    if (vans.length === 0) {
      return `
        <div class="col-span-full p-4 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs text-slate-500 text-center">
          No van assigned yet. Add a student on the Parent Home screen first.
        </div>
      `;
    }
    return vans.map(v => {
      const isSelected = LiveMapPage.selectedVanId === v.id;
      const loc = LiveMapPage.locsMap.get(v.id);
      const isLive = Boolean(loc && (loc.live || loc.journey_active));
      const phase = (loc && (loc.journey_phase || loc.active_journey_phase || loc.current_phase)) || '';
      const childNames = LiveMapPage.myChildren.filter(c => c.van_id === v.id).map(c => c.name).join(', ');
      const ago = loc && window.CampusMapUtils ? window.CampusMapUtils.formatUpdatedAgo(loc.updated_at) : 'Waiting GPS';
      const selStyle = isSelected
        ? 'border:2px solid #2563eb;background:#eff6ff;color:#0f172a;box-shadow:0 4px 12px rgba(37,99,235,0.16);'
        : 'border:1px solid #cbd5e1;background:#ffffff;color:#0f172a;';
      return `
        <button type="button" data-select-parent-van="${LiveMapPage.escapeHtml(v.id)}" style="${selStyle}border-radius:14px;padding:10px 12px;text-align:left;cursor:pointer;" class="transition">
          <div class="flex items-center justify-between gap-2">
            <span class="font-black text-xs text-slate-900">🚌 ${LiveMapPage.escapeHtml(v.label || 'Van')}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${isLive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}">
              ${isLive ? `🟢 LIVE${phase === 'afternoon' ? ' • PM' : phase === 'morning' ? ' • AM' : ''}` : '⚪ Parked'}
            </span>
          </div>
          <div class="text-[11px] font-semibold text-slate-600 mt-1 truncate">
            ${LiveMapPage.escapeHtml(v.driver_name || 'Driver')}${childNames ? ` • ${LiveMapPage.escapeHtml(childNames)}` : ''}
          </div>
          <div class="text-[10px] font-mono text-slate-500 mt-0.5">${LiveMapPage.escapeHtml(ago)}</div>
        </button>
      `;
    }).join('');
  }

  static renderFleetCardsHtml() {
    const vans = LiveMapPage.vans || [];
    if (vans.length === 0) {
      return `
        <div class="col-span-full cr-card p-8 text-center text-slate-400 text-sm">
          No transit vans registered yet.
        </div>
      `;
    }
    return vans.map(v => {
      const loc = LiveMapPage.locsMap.get(v.id);
      const isLive = Boolean(loc && (loc.live || loc.journey_active));
      const hasCoords = Boolean(
        loc && loc.lat != null && loc.lng != null &&
        Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng)) &&
        !(Number(loc.lat) === 0 && Number(loc.lng) === 0)
      );
      const phase = (loc && (loc.journey_phase || loc.active_journey_phase || loc.current_phase)) || '';
      const phaseText = phase === 'afternoon' ? 'Afternoon Journey' : phase === 'morning' ? 'Morning Journey' : 'Active';
      const ago = hasCoords && window.CampusMapUtils
        ? window.CampusMapUtils.formatUpdatedAgo(loc.updated_at)
        : (isLive ? 'Acquiring GPS...' : 'Waiting for journey');

      return `
        <div class="cr-card p-4 space-y-3 border ${isLive ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/20 dark:bg-emerald-950/15' : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'}">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="px-2 py-0.5 rounded-md text-[11px] font-black bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 font-mono">
                  ${LiveMapPage.escapeHtml(v.label || 'Van')}
                </span>
                <span class="font-extrabold text-sm text-slate-900 dark:text-white truncate">${LiveMapPage.escapeHtml(v.driver_name || 'Assigned Driver')}</span>
              </div>
              <div class="text-[11px] font-mono text-slate-500 mt-0.5">${LiveMapPage.escapeHtml(v.van_no || 'No Plate')}</div>
            </div>
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${isLive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}">
              ${isLive ? `🟢 LIVE • ${phaseText}` : '⚪ Idle'}
            </span>
          </div>

          <div class="text-[11px] text-slate-600 dark:text-slate-300 flex items-center justify-between bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2">
            <span class="font-mono">${hasCoords ? `${Number(loc.lat).toFixed(5)}, ${Number(loc.lng).toFixed(5)}` : (isLive ? '📡 Journey started — Locking GPS...' : 'No journey active')}</span>
            <span class="font-semibold text-slate-500">${LiveMapPage.escapeHtml(ago)}</span>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              data-focus-van="${LiveMapPage.escapeHtml(v.id)}"
              ${hasCoords ? '' : 'disabled'}
              class="flex-1 py-2 px-3 rounded-xl text-xs font-bold transition ${hasCoords ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer' : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'}"
            >
              🎯 Locate on Live Map
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  static updateSelectedVanTelemetryText() {
    const metaEl = document.getElementById('parent-selected-van-meta');
    if (!metaEl || !LiveMapPage.isParentView) return;
    const loc = LiveMapPage.selectedVanId ? LiveMapPage.locsMap.get(LiveMapPage.selectedVanId) : null;
    if (!loc || loc.lat == null || loc.lng == null || !Number.isFinite(Number(loc.lat)) || !Number.isFinite(Number(loc.lng)) || (Number(loc.lat) === 0 && Number(loc.lng) === 0)) {
      const isLive = Boolean(loc && (loc.live || loc.journey_active));
      metaEl.textContent = isLive
        ? '📡 Journey live — acquiring driver GPS coordinates... (1s sync active)'
        : '📡 Waiting for driver to start journey (1s sync active)';
      return;
    }
    const ago = window.CampusMapUtils ? window.CampusMapUtils.formatUpdatedAgo(loc.updated_at) : 'Live now';
    let dist = '';
    if (LiveMapPage.parentStop && window.CampusMapUtils) {
      const km = window.CampusMapUtils.haversineKm(Number(loc.lat), Number(loc.lng), LiveMapPage.parentStop.lat, LiveMapPage.parentStop.lng);
      dist = ` • ~${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} away`;
    }
    metaEl.textContent = `🟢 ${ago}${dist} (1s live)`;
  }

  static refreshDomFromLocations(allLocs = []) {
    const relevant = LiveMapPage.isParentView
      ? allLocs.filter(l => LiveMapPage.vans.some(v => v.id === l.van_id))
      : allLocs;
    LiveMapPage.locsMap = new Map(relevant.map(l => [l.van_id, l]));

    if (LiveMapPage.liveMap) {
      const listToShow = (LiveMapPage.isParentView && LiveMapPage.selectedVanId)
        ? relevant.filter(l => l.van_id === LiveMapPage.selectedVanId)
        : relevant;
      LiveMapPage.liveMap.setVans(listToShow.map(l => ({
        ...l,
        van_label: l.van_label || l.driver_label || (LiveMapPage.vans.find(v => v.id === l.van_id)?.label) || 'Van'
      })));
    }

    const countEl = document.getElementById('staff-live-van-count');
    if (countEl) {
      const liveCount = relevant.filter(l => l.live || l.journey_active).length;
      countEl.textContent = `${liveCount} live`;
    }

    if (LiveMapPage.isParentView) {
      const selGrid = document.getElementById('parent-van-selector-grid');
      if (selGrid) {
        selGrid.innerHTML = LiveMapPage.renderParentVanSelectorHtml();
        LiveMapPage.bindParentSelectorButtons();
      }
      LiveMapPage.updateSelectedVanTelemetryText();
    } else {
      const grid = document.getElementById('staff-fleet-cards-grid');
      if (grid) {
        grid.innerHTML = LiveMapPage.renderFleetCardsHtml();
        LiveMapPage.bindCardFocusButtons();
      }
    }
  }

  static bindParentSelectorButtons() {
    document.querySelectorAll('button[data-select-parent-van]').forEach(btn => {
      btn.onclick = () => {
        const vanId = btn.getAttribute('data-select-parent-van');
        if (!vanId) return;
        LiveMapPage.selectedVanId = vanId;
        if (LiveMapPage.liveMap) {
          // Clear markers/trails of previous van so map centers purely on chosen van + home stop
          for (const [vid, m] of LiveMapPage.liveMap.vanMarkers.entries()) {
            if (vid !== vanId) {
              try { m.remove(); } catch {}
              LiveMapPage.liveMap.vanMarkers.delete(vid);
            }
          }
          for (const [vid, tl] of LiveMapPage.liveMap.vanTrailLines.entries()) {
            if (vid !== vanId) {
              try { tl.remove(); } catch {}
              LiveMapPage.liveMap.vanTrailLines.delete(vid);
            }
          }
          LiveMapPage.liveMap.vanData.clear();
          const loc = LiveMapPage.locsMap.get(vanId);
          if (loc) {
            LiveMapPage.liveMap.updateVanLocation(loc);
            LiveMapPage.liveMap.focusVan(vanId);
          } else {
            LiveMapPage.liveMap.renderSvgFallback();
          }
        }
        LiveMapPage.refreshDomFromLocations([...LiveMapPage.locsMap.values()]);
      };
    });
  }

  static bindCardFocusButtons() {
    document.querySelectorAll('button[data-focus-van]').forEach(btn => {
      btn.onclick = () => {
        const vanId = btn.getAttribute('data-focus-van');
        if (vanId && LiveMapPage.liveMap) {
          LiveMapPage.liveMap.focusVan(vanId);
          const canvas = document.getElementById('staff-fleet-map-canvas');
          if (canvas) canvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      };
    });
  }

  static async attachEvents() {
    LiveMapPage.destroy();
    const container = document.getElementById('staff-fleet-map-canvas');
    if (container && window.CampusLiveMap) {
      LiveMapPage.liveMap = new window.CampusLiveMap('staff-fleet-map-canvas', { followMode: false });
      const initCenter = LiveMapPage.parentStop
        ? [LiveMapPage.parentStop.lat, LiveMapPage.parentStop.lng]
        : [21.1458, 79.0882];
      await LiveMapPage.liveMap.init(initCenter, LiveMapPage.isParentView ? 14 : 12);
      if (LiveMapPage.parentStop) {
        LiveMapPage.liveMap.plotStudentStops(LiveMapPage.parentStop);
      }
      LiveMapPage.refreshDomFromLocations([...LiveMapPage.locsMap.values()]);
    }

    LiveMapPage.bindCardFocusButtons();
    LiveMapPage.bindParentSelectorButtons();

    const syncNow = async () => {
      if (LiveMapPage.isSyncing) return;
      LiveMapPage.isSyncing = true;
      try {
        const res = await window.api.request('/api/locations');
        if (res && Array.isArray(res.locations)) {
          LiveMapPage.refreshDomFromLocations(res.locations);
        }
      } catch {
      } finally {
        LiveMapPage.isSyncing = false;
      }
    };

    const fitBtn = document.getElementById('staff-map-fit-btn');
    if (fitBtn) {
      fitBtn.onclick = () => {
        if (LiveMapPage.liveMap) {
          LiveMapPage.liveMap.focusedVanId = null;
          LiveMapPage.liveMap.followMode = false;
          LiveMapPage.liveMap.hasFittedOnce = false;
          LiveMapPage.liveMap.fitBoundsIfNeeded();
        }
      };
    }

    const staffRecenterBtn = document.getElementById('staff-map-recenter-btn');
    if (staffRecenterBtn) {
      staffRecenterBtn.onclick = () => {
        if (LiveMapPage.liveMap) {
          LiveMapPage.liveMap.recenter();
        }
      };
    }

    const parentCenterBtn = document.getElementById('parent-map-center-btn');
    if (parentCenterBtn) {
      parentCenterBtn.onclick = () => {
        if (LiveMapPage.liveMap) {
          LiveMapPage.liveMap.recenter(LiveMapPage.selectedVanId);
        }
      };
    }

    const refreshBtn = document.getElementById('staff-map-refresh-btn');
    if (refreshBtn) {
      refreshBtn.onclick = async () => {
        refreshBtn.disabled = true;
        await syncNow();
        refreshBtn.disabled = false;
      };
    }

    // 1-second automatic live refresh on the embedded map
    LiveMapPage.pollTimer = setInterval(() => {
      if (!document.getElementById('staff-fleet-map-canvas')) {
        LiveMapPage.destroy();
        return;
      }
      syncNow();
    }, 1000);

    // Silent real-time SSE listener (never fires Staff/Admin notifications or toasts)
    if (!LiveMapPage.hasAttachedSSE && window.api && typeof window.api.on === 'function') {
      LiveMapPage.hasAttachedSSE = true;
      window.api.connectSSE();

      window.api.on('location_update', (payload) => {
        if (!document.getElementById('staff-fleet-map-canvas')) return;
        if (!payload || !payload.van_id) return;
        if (LiveMapPage.isParentView && !LiveMapPage.vans.some(v => v.id === payload.van_id)) return;
        const merged = { ...(LiveMapPage.locsMap.get(payload.van_id) || {}), ...payload };
        LiveMapPage.locsMap.set(payload.van_id, merged);
        if (LiveMapPage.liveMap && (!LiveMapPage.isParentView || payload.van_id === LiveMapPage.selectedVanId)) {
          LiveMapPage.liveMap.updateVanLocation(merged);
        }
        LiveMapPage.updateSelectedVanTelemetryText();
      });

      window.api.on('journey_started', () => {
        if (document.getElementById('staff-fleet-map-canvas')) syncNow();
      });

      window.api.on('journey_ended', () => {
        if (document.getElementById('staff-fleet-map-canvas')) syncNow();
      });
    }
  }
}

window.LiveMapPage = LiveMapPage;
