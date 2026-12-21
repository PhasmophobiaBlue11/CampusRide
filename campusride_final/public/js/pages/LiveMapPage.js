// CampusRide — Live Fleet Map Page (Staff Embedded Interactive Map for All Drivers)

class LiveMapPage {
  static liveMap = null;
  static vans = [];
  static locsMap = new Map();
  static pollTimer = null;
  static hasAttachedSSE = false;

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
    if (LiveMapPage.liveMap) {
      LiveMapPage.liveMap.destroy();
      LiveMapPage.liveMap = null;
    }
  }

  static async render() {
    let vans = [];
    let locs = [];
    try {
      const [vRes, lRes] = await Promise.all([
        window.api.request('/api/drivers?type=van'),
        window.api.request('/api/locations')
      ]);
      vans = vRes.drivers || [];
      locs = lRes.locations || [];
    } catch {}

    LiveMapPage.vans = vans;
    LiveMapPage.locsMap = new Map(locs.map(l => [l.van_id, l]));

    const liveCount = locs.filter(l => l.live || l.journey_active).length;

    return `
      <div class="max-w-6xl mx-auto px-4 py-5 space-y-5 animate-fade-in-up">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <a href="#/" class="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 mb-1">
              <span>←</span><span>Back to Gate Desk</span>
            </a>
            <h1 class="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span>🗺️</span><span>Live Driver Fleet Map</span>
            </h1>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Real-time embedded GPS view of every campus transit van & driver (${vans.length} vans • <span id="staff-live-van-count" class="font-bold text-emerald-600 dark:text-emerald-400">${liveCount} live</span>)
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="staff-map-fit-btn" class="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-sm cursor-pointer">
              🌐 Fit All Vans
            </button>
            <button type="button" id="staff-map-refresh-btn" class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer">
              🔄 Sync GPS
            </button>
          </div>
        </div>

        <!-- Embedded Full Fleet OpenStreetMap -->
        <div class="cr-card p-2 sm:p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md">
          <div id="staff-fleet-map-canvas" class="w-full h-[360px] sm:h-[460px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800"></div>
        </div>

        <!-- Clickable Driver Fleet Telemetry Cards -->
        <div id="staff-fleet-cards-grid" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          ${LiveMapPage.renderFleetCardsHtml()}
        </div>
      </div>
    `;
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
      const hasCoords = Boolean(loc && Number.isFinite(Number(loc.lat)) && Number.isFinite(Number(loc.lng)) && !(Number(loc.lat) === 0 && Number(loc.lng) === 0));
      const phase = (loc && (loc.journey_phase || loc.active_journey_phase || loc.current_phase)) || '';
      const phaseText = phase === 'afternoon' ? 'Afternoon Journey' : phase === 'morning' ? 'Morning Journey' : 'Active';
      const ago = loc && window.CampusMapUtils ? window.CampusMapUtils.formatUpdatedAgo(loc.updated_at) : 'Waiting for GPS';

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
            <span class="font-mono">${hasCoords ? `${Number(loc.lat).toFixed(4)}, ${Number(loc.lng).toFixed(4)}` : 'GPS not sent yet'}</span>
            <span class="font-semibold text-slate-500">${LiveMapPage.escapeHtml(ago)}</span>
          </div>

          <div class="flex items-center gap-2">
            <button
              type="button"
              data-focus-van="${LiveMapPage.escapeHtml(v.id)}"
              ${hasCoords ? '' : 'disabled'}
              class="flex-1 py-2 px-3 rounded-xl text-xs font-bold transition ${hasCoords ? 'bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer' : 'bg-slate-200 dark:bg-slate-800 text-slate-400 cursor-not-allowed'}"
            >
              🎯 Locate on Map
            </button>
            ${hasCoords ? `
              <button
                type="button"
                onclick="window.openGoogleMaps(${Number(loc.lat)}, ${Number(loc.lng)}, '${LiveMapPage.escapeHtml(v.label || 'Van')}')"
                class="py-2 px-3 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Maps ↗
              </button>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  static refreshDomFromLocations(locs = []) {
    LiveMapPage.locsMap = new Map(locs.map(l => [l.van_id, l]));
    if (LiveMapPage.liveMap) {
      LiveMapPage.liveMap.setVans(locs.map(l => ({
        ...l,
        van_label: l.van_label || l.driver_label || (LiveMapPage.vans.find(v => v.id === l.van_id)?.label) || 'Van'
      })));
    }
    const countEl = document.getElementById('staff-live-van-count');
    if (countEl) {
      const liveCount = locs.filter(l => l.live || l.journey_active).length;
      countEl.textContent = `${liveCount} live`;
    }
    const grid = document.getElementById('staff-fleet-cards-grid');
    if (grid) {
      grid.innerHTML = LiveMapPage.renderFleetCardsHtml();
      LiveMapPage.bindCardFocusButtons();
    }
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
      LiveMapPage.liveMap = new window.CampusLiveMap('staff-fleet-map-canvas');
      await LiveMapPage.liveMap.init([21.1458, 79.0882], 12);
      LiveMapPage.refreshDomFromLocations([...LiveMapPage.locsMap.values()]);
    }

    LiveMapPage.bindCardFocusButtons();

    const syncNow = async () => {
      try {
        const res = await window.api.request('/api/locations');
        if (res && Array.isArray(res.locations)) {
          LiveMapPage.refreshDomFromLocations(res.locations);
        }
      } catch {}
    };

    const fitBtn = document.getElementById('staff-map-fit-btn');
    if (fitBtn) {
      fitBtn.onclick = () => {
        if (LiveMapPage.liveMap) {
          LiveMapPage.liveMap.focusedVanId = null;
          LiveMapPage.liveMap.hasFittedOnce = false;
          LiveMapPage.liveMap.fitBoundsIfNeeded();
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

    LiveMapPage.pollTimer = setInterval(() => {
      if (!document.getElementById('staff-fleet-map-canvas')) {
        LiveMapPage.destroy();
        return;
      }
      syncNow();
    }, 10000);

    // Silent SSE updates for Staff map markers ONLY (never triggers toast/push notifications for Staff)
    if (!LiveMapPage.hasAttachedSSE && window.api && typeof window.api.on === 'function') {
      LiveMapPage.hasAttachedSSE = true;
      window.api.connectSSE();

      window.api.on('location_update', (payload) => {
        if (!document.getElementById('staff-fleet-map-canvas')) return;
        if (!payload || !payload.van_id) return;
        const merged = { ...(LiveMapPage.locsMap.get(payload.van_id) || {}), ...payload };
        LiveMapPage.locsMap.set(payload.van_id, merged);
        if (LiveMapPage.liveMap) LiveMapPage.liveMap.updateVanLocation(merged);
        const grid = document.getElementById('staff-fleet-cards-grid');
        if (grid) {
          grid.innerHTML = LiveMapPage.renderFleetCardsHtml();
          LiveMapPage.bindCardFocusButtons();
        }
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
