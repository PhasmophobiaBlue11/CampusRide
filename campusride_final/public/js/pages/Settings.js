// CampusRide — Settings & Preferences (§7.13, §8.6)
class SettingsPage {
  static currentLat = null;
  static currentLng = null;
  static hasConfirmedPin = false;
  static pinMap = null;
  static pinMarker = null;
  static pinLayerMode = 'satellite';
  static pinBaseLayers = [];

  static async render(user) {
    const isParent = Boolean(user.parentProfile);
    const isStaffAccount = Boolean(user.role !== 'admin' && (user.role === 'staff' || user.staffProfile));
    const parentAddress = user.parentProfile?.address || '';
    const savedLat = Number(user.parentProfile?.address_lat);
    const savedLng = Number(user.parentProfile?.address_lng);
    const hasSaved = Number.isFinite(savedLat) && Number.isFinite(savedLng) && !(savedLat === 0 && savedLng === 0);
    SettingsPage.hasConfirmedPin = hasSaved;
    SettingsPage.currentLat = hasSaved ? savedLat : 21.1458;
    SettingsPage.currentLng = hasSaved ? savedLng : 79.0882;

    return `
      <div class="max-w-2xl mx-auto px-4 py-6 space-y-4">
        <!-- Back Button -->
        <div>
          <button type="button" onclick="window.goBack()" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
            <span class="text-base font-black">←</span> <span>Back</span>
          </button>
        </div>

        <div>
          <h1 class="text-2xl font-black text-slate-900 dark:text-white">Settings & Preferences</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Configure language, visual theme, pickup location, and account profile.</p>
        </div>

        <!-- Language Settings (§18) -->
        <div class="cr-card p-6 space-y-3">
          <h2 class="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <span>🌐</span> Language / भाषा
          </h2>
          <div class="grid grid-cols-3 gap-2">
            <button class="settings-lang-btn cr-btn ${window.i18n.lang === 'en' ? 'cr-btn-primary' : 'cr-btn-secondary'} text-xs py-2" data-lang="en">
              🇬🇧 English
            </button>
            <button class="settings-lang-btn cr-btn ${window.i18n.lang === 'mr' ? 'cr-btn-primary' : 'cr-btn-secondary'} text-xs py-2" data-lang="mr">
              🇮🇳 मराठी
            </button>
            <button class="settings-lang-btn cr-btn ${window.i18n.lang === 'hi' ? 'cr-btn-primary' : 'cr-btn-secondary'} text-xs py-2" data-lang="hi">
              🇮🇳 हिन्दी
            </button>
          </div>
        </div>

        <!-- Account Profile & Security Settings -->
        ${isStaffAccount ? `
          <div class="cr-card p-6 space-y-4">
            <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h2 class="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <span>👤</span> Staff Account Information
              </h2>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 uppercase">
                Campus Staff
              </span>
            </div>
            <div class="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
              <span class="text-base shrink-0">🔒</span>
              <div>
                <div class="font-bold">Managed by System Administrator</div>
                <p class="text-[11px] opacity-90 mt-0.5">Staff account details, password, 4-digit PIN, and account deletion are controlled exclusively by the Administrator.</p>
              </div>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div class="text-[10px] font-bold uppercase text-slate-400">Account Username</div>
                <div class="font-mono font-bold text-slate-900 dark:text-white mt-0.5">${user.username || user.email || ''}</div>
              </div>
              <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800">
                <div class="text-[10px] font-bold uppercase text-slate-400">Display Name</div>
                <div class="font-bold text-slate-900 dark:text-white mt-0.5">${user.display_name || 'Campus Staff'}</div>
              </div>
            </div>
          </div>
        ` : `
          <div class="cr-card p-6 space-y-4">
            <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h2 class="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                <span>👤</span> Profile & Security Settings
              </h2>
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 uppercase">
                ${user.role === 'admin' ? 'Master Administrator' : user.driverProfile ? 'Transport Driver' : user.parentProfile ? 'Student Parent' : 'Campus Staff'}
              </span>
            </div>

            <form id="settings-profile-form" class="space-y-4">
              <!-- 1. Username: STRICTLY READ-ONLY (Cannot be edited by anyone) -->
              <div>
                <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1 flex items-center justify-between">
                  <span>Account Username</span>
                  <span class="text-[10px] text-amber-600 dark:text-amber-400 font-bold flex items-center gap-1">
                    <span>🔒</span> Cannot be changed
                  </span>
                </label>
                <div class="relative">
                  <input type="text" value="${user.username || user.email || ''}" disabled readonly class="cr-input bg-slate-100 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-mono text-sm cursor-not-allowed select-none pl-9 font-bold" />
                  <span class="absolute left-3 top-2.5 text-slate-400">🔒</span>
                </div>
                <p class="text-[10px] text-slate-400 mt-1">Your username is permanently linked to your system records and login identity.</p>
              </div>

              <!-- 2. Full Name: EDITABLE -->
              <div>
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name <span class="text-rose-500">*</span>
                </label>
                <input type="text" id="settings-name-input" value="${user.display_name || ''}" required class="cr-input font-semibold text-sm" placeholder="e.g. Ramesh Sharma" autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" />
                <p class="text-[10px] text-slate-400 mt-1">Both first name and last name are required (e.g. Ramesh Sharma).</p>
              </div>

              <!-- 3. Phone Number: EDITABLE -->
              <div>
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Registered Phone Number
                </label>
                <input type="tel" id="settings-phone-input" value="${user.phone || ''}" class="cr-input font-mono text-sm" placeholder="e.g. 9876543210" autocomplete="off" />
                <p class="text-[10px] text-slate-400 mt-1">Used for emergency contacts, SOS line, and password resets.</p>
              </div>

              <!-- 4. Password: EDITABLE -->
              <div class="pt-2 border-t border-slate-100 dark:border-slate-800">
                <label class="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Change Password (Optional)
                </label>
                <input type="password" id="settings-new-password-input" class="cr-input text-sm" placeholder="Enter new password (leave blank to keep current)" autocomplete="new-password" />
                <p class="text-[10px] text-slate-400 mt-1">Leave blank to keep your current password intact. Minimum 6 characters if changing.</p>
              </div>

              <div class="pt-2">
                <button type="submit" id="settings-save-profile-btn" class="cr-btn cr-btn-primary text-xs py-2.5 px-6 font-bold shadow-md cursor-pointer flex items-center gap-1.5">
                  <span>💾</span> <span>Save Profile Changes</span>
                </button>
              </div>
            </form>
          </div>
        `}

        <!-- Parent Address & Live GPS Location Update (§7.13) -->
        ${isParent ? `
          <div class="cr-card p-6 space-y-4">
            <h2 class="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <span>🏠</span> Add / Edit Home Pickup Address &amp; Location
            </h2>
            <form id="update-address-form" class="space-y-3">
              <div>
                <label class="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">Pickup Address</label>
                <input type="text" id="settings-address-input" value="${parentAddress}" required class="cr-input" placeholder="Enter home address" />
              </div>

              <div class="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 space-y-2.5">
                <div class="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2 flex-wrap">
                  <span>Exact Pickup Pin:</span>
                  <span id="settings-coords-display" class="font-mono text-xs font-bold ${SettingsPage.hasConfirmedPin ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}">
                    ${SettingsPage.hasConfirmedPin ? `✓ ${Number(SettingsPage.currentLat).toFixed(6)}, ${Number(SettingsPage.currentLng).toFixed(6)}` : '⚠️ Tap Detect GPS or tap your house on map'}
                  </span>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" id="settings-detect-gps-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 flex items-center gap-1.5 cursor-pointer">
                    <span>📍</span> Detect My GPS
                  </button>
                  <div class="inline-flex gap-1 bg-slate-200 dark:bg-slate-900 p-0.5 rounded-lg">
                    <button type="button" id="settings-pin-sat-btn" class="px-2.5 py-1 rounded-md text-[11px] font-bold bg-blue-600 text-white cursor-pointer">🛰️ Satellite</button>
                    <button type="button" id="settings-pin-str-btn" class="px-2.5 py-1 rounded-md text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">🗺️ Streets</button>
                  </div>
                </div>
                <div id="settings-home-pin-map" style="width:100%;height:260px;border-radius:14px;overflow:hidden;position:relative;" class="border border-slate-300 dark:border-slate-700 bg-slate-200 dark:bg-slate-800"></div>
                <p class="text-[11px] text-slate-500 dark:text-slate-400">
                  Drag the 🏠 pin (or tap directly on your building/gate on the Satellite map) so the driver gets exact Google Maps directions.
                </p>
              </div>

              <button type="submit" id="settings-save-address-btn" class="cr-btn cr-btn-primary text-xs py-2 px-5">
                Save Location Changes
              </button>
            </form>
          </div>
        ` : ''}



        <!-- User Reviews & Suggestions (Parent, Driver, Staff) -->
        ${user.role !== 'admin' ? `
          <div class="cr-card p-6 border-amber-200 dark:border-amber-900/40 bg-amber-50/20 dark:bg-amber-950/10 space-y-3">
            <h2 class="font-bold text-sm text-amber-700 dark:text-amber-400 flex items-center gap-2">
              <span>⭐</span> Send Review & Suggestions
            </h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">
              Rate your CampusRide experience or suggest improvements directly to the School Administrator.
            </p>
            <button type="button" id="settings-send-review-btn" class="cr-btn cr-btn-primary text-xs py-2 px-4 cursor-pointer">
              ⭐ Write a Review / Suggestion
            </button>
          </div>
        ` : ''}

        <!-- Account Self-Deletion (§8.6 — Hidden for Admin-controlled Staff accounts) -->
        ${!isStaffAccount && user.role !== 'admin' ? `
          <div class="cr-card p-6 border-rose-300 dark:border-rose-900/40 bg-rose-50/20 dark:bg-rose-950/20 space-y-3">
            <h2 class="font-bold text-sm text-rose-600 flex items-center gap-2">
              <span>⚠️</span> Danger Zone — Delete Account
            </h2>
            <p class="text-xs text-slate-500">
              Permanently clear your student profiles, request records, and deactivate your account from CampusRide.
            </p>
            <button id="delete-my-account-btn" class="cr-btn cr-btn-destructive text-xs py-2 px-4">
              Permanently Delete My Account
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }

  static attachEvents(user) {
    // Language buttons
    document.querySelectorAll('.settings-lang-btn').forEach(btn => {
      btn.onclick = () => {
        const lang = btn.getAttribute('data-lang');
        document.querySelectorAll('.settings-lang-btn').forEach(b => {
          const active = b.getAttribute('data-lang') === lang;
          b.className = `settings-lang-btn cr-btn ${active ? 'cr-btn-primary' : 'cr-btn-secondary'} text-xs py-2`;
        });
        const headerSelect = document.getElementById('lang-selector');
        if (headerSelect) headerSelect.value = lang;
        window.i18n.setLanguage(lang);
      };
    });

    // Editable Profile Form (Name, Phone, Password — Username Locked)
    const profileForm = document.getElementById('settings-profile-form');
    if (profileForm) {
      profileForm.onsubmit = async (e) => {
        e.preventDefault();
        const fullName = (document.getElementById('settings-name-input').value || '').trim();
        const phone = (document.getElementById('settings-phone-input').value || '').trim();
        const newPassword = (document.getElementById('settings-new-password-input').value || '').trim();
        const saveBtn = document.getElementById('settings-save-profile-btn');

        // Full Name Validation (Both first and last name required, e.g. Ramesh Sharma)
        const parts = fullName.split(/\s+/).filter(Boolean);
        if (parts.length < 2 || parts[0].length < 2 || parts[1].length < 2) {
          window.showToast('Please enter full name (both first and last name, e.g. Ramesh Sharma)', 'error');
          return;
        }

        if (newPassword && newPassword.length < 6) {
          window.showToast('New password must be at least 6 characters long', 'error');
          return;
        }

        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving Profile Changes...';

        try {
          const res = await window.api.request('/api/auth/profile', {
            method: 'PUT',
            body: JSON.stringify({
              fullName,
              phone,
              newPassword: newPassword || undefined
            })
          });

          if (window.api && window.api.fetchMe) {
            await window.api.fetchMe();
          }

          window.showToast('✅ Profile information updated successfully!', 'success');

          const pwdInput = document.getElementById('settings-new-password-input');
          if (pwdInput) pwdInput.value = '';

          // Re-render settings screen with updated user object
          const updatedUser = res.user || user;
          const appEl = document.getElementById('app');
          if (appEl && window.HeaderComponent) {
            appEl.innerHTML = `
              ${window.HeaderComponent.render(updatedUser)}
              <main class="pb-24 sm:pb-12">
                ${await SettingsPage.render(updatedUser)}
              </main>
            `;
            window.HeaderComponent.attachEvents(updatedUser);
            SettingsPage.attachEvents(updatedUser);
          }
        } catch (err) {
          window.showToast(err.message || 'Failed to update profile', 'error');
        } finally {
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<span>💾</span> <span>Save Profile Changes</span>';
          }
        }
      };
    }

    // Embedded Interactive Satellite + Street Home Pin Picker (Parents)
    const pinMapEl = document.getElementById('settings-home-pin-map');
    const coordsDisplay = document.getElementById('settings-coords-display');
    const updatePinUI = (lat, lng, labelPrefix = '✓') => {
      SettingsPage.currentLat = Number(Number(lat).toFixed(6));
      SettingsPage.currentLng = Number(Number(lng).toFixed(6));
      SettingsPage.hasConfirmedPin = true;
      if (coordsDisplay) {
        coordsDisplay.className = 'font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400';
        coordsDisplay.textContent = `${labelPrefix} ${SettingsPage.currentLat}, ${SettingsPage.currentLng}`;
      }
      if (SettingsPage.pinMarker) {
        SettingsPage.pinMarker.setLatLng([SettingsPage.currentLat, SettingsPage.currentLng]);
      }
      if (SettingsPage.pinMap) {
        SettingsPage.pinMap.panTo([SettingsPage.currentLat, SettingsPage.currentLng]);
      }
    };

    const applyPinBaseLayer = (mode) => {
      if (!SettingsPage.pinMap || !window.L) return;
      SettingsPage.pinLayerMode = mode === 'street' ? 'street' : 'satellite';
      for (const l of SettingsPage.pinBaseLayers) {
        try { SettingsPage.pinMap.removeLayer(l); } catch {}
      }
      SettingsPage.pinBaseLayers = [];
      if (SettingsPage.pinLayerMode === 'satellite') {
        try { pinMapEl.classList.remove('cr-map-google-clean'); } catch {}
        const sat = window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 19, maxZoom: 21 }).addTo(SettingsPage.pinMap);
        const trn = window.L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 21 }).addTo(SettingsPage.pinMap);
        const lbl = window.L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 18, maxZoom: 21 }).addTo(SettingsPage.pinMap);
        SettingsPage.pinBaseLayers.push(sat, trn, lbl);
      } else {
        try { pinMapEl.classList.add('cr-map-google-clean'); } catch {}
        let usedFallback = false;
        const str = window.L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', { subdomains: 'abc', maxNativeZoom: 20, maxZoom: 21 });
        str.on('tileerror', () => {
          if (usedFallback || !SettingsPage.pinMap || SettingsPage.pinLayerMode !== 'street') return;
          usedFallback = true;
          try {
            SettingsPage.pinBaseLayers.push(window.L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxNativeZoom: 18, maxZoom: 21 }).addTo(SettingsPage.pinMap));
          } catch {}
        }).addTo(SettingsPage.pinMap);
        SettingsPage.pinBaseLayers.push(str);
      }
      const satBtn = document.getElementById('settings-pin-sat-btn');
      const strBtn = document.getElementById('settings-pin-str-btn');
      if (satBtn && strBtn) {
        satBtn.className = `px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${SettingsPage.pinLayerMode === 'satellite' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`;
        strBtn.className = `px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${SettingsPage.pinLayerMode === 'street' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`;
      }
    };

    if (pinMapEl && window.CampusMapUtils && typeof window.CampusMapUtils.ensureLeafletLoaded === 'function') {
      try { if (SettingsPage.pinMap) SettingsPage.pinMap.remove(); } catch {}
      SettingsPage.pinMap = null;
      SettingsPage.pinMarker = null;
      window.CampusMapUtils.ensureLeafletLoaded().then((L) => {
        if (!L || !document.getElementById('settings-home-pin-map')) return;
        const m = L.map('settings-home-pin-map', { maxZoom: 21 }).setView([SettingsPage.currentLat, SettingsPage.currentLng], SettingsPage.hasConfirmedPin ? 18 : 14);
        SettingsPage.pinMap = m;
        applyPinBaseLayer('street');
        const schoolPinIcon = L.divIcon({
          className: 'cr-van-div-icon',
          html: '<div class="cr-school-pin">🏫 Bhavans School</div>',
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });
        L.marker([21.114166, 79.036801], { icon: schoolPinIcon, zIndexOffset: 150 })
          .addTo(m)
          .bindPopup('<b>🏫 Bhavans School</b>');
        const pinIcon = L.divIcon({
          className: 'cr-van-div-icon',
          html: '<div style="display:inline-flex;align-items:center;gap:4px;padding:5px 10px;border-radius:999px;background:#1d4ed8;color:#fff;border:2px solid #fff;box-shadow:0 6px 16px rgba(0,0,0,0.4);font:800 11px/1 Inter,system-ui,sans-serif;transform:translate(-50%,-90%);white-space:nowrap;">🏠 Home Pin</div>',
          iconSize: [0, 0],
          iconAnchor: [0, 0]
        });
        const marker = L.marker([SettingsPage.currentLat, SettingsPage.currentLng], { icon: pinIcon, draggable: true }).addTo(m);
        SettingsPage.pinMarker = marker;
        marker.on('dragend', () => {
          const p = marker.getLatLng();
          updatePinUI(p.lat, p.lng, '✓ Pin Moved:');
        });
        m.on('click', (ev) => {
          updatePinUI(ev.latlng.lat, ev.latlng.lng, '✓ Pin Set:');
        });
        const satBtn = document.getElementById('settings-pin-sat-btn');
        const strBtn = document.getElementById('settings-pin-str-btn');
        if (satBtn) satBtn.onclick = () => applyPinBaseLayer('satellite');
        if (strBtn) strBtn.onclick = () => applyPinBaseLayer('street');
        setTimeout(() => { try { m.invalidateSize(); } catch {} }, 180);
      });
    }

    // Re-detect Live GPS in Settings (high-accuracy + coarse fallback, centers Satellite map for visual confirmation)
    const detectGpsBtn = document.getElementById('settings-detect-gps-btn');
    if (detectGpsBtn) {
      detectGpsBtn.onclick = () => {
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
        if (!navigator.geolocation && !window.CampusRideAndroid) {
          return window.showToast('Geolocation is not supported by your browser', 'error');
        }
        detectGpsBtn.disabled = true;
        detectGpsBtn.textContent = 'Locking High-Accuracy GPS...';

        const applyFix = (pos) => {
          const acc = Number(pos.coords.accuracy);
          const accLabel = (Number.isFinite(acc) && acc < 1000) ? ` (±${Math.round(acc)}m)` : '';
          updatePinUI(pos.coords.latitude, pos.coords.longitude, `✓ GPS Locked${accLabel}:`);
          if (SettingsPage.pinMap) {
            SettingsPage.pinMap.setView([SettingsPage.currentLat, SettingsPage.currentLng], 18);
          }
          window.showToast(`GPS locked${accLabel}! Drag the 🏠 pin onto your exact house gate if needed, then tap Save.`, 'success');
          detectGpsBtn.disabled = false;
          detectGpsBtn.textContent = `✓ GPS Acquired${accLabel}`;
        };

        const onFail = () => {
          window.showToast('Could not acquire GPS. Allow Location permission or tap your house directly on the map!', 'warning');
          detectGpsBtn.disabled = false;
          detectGpsBtn.textContent = '📍 Detect My GPS';
        };

        if (window.CampusMapUtils && typeof window.CampusMapUtils.detectBestGpsPosition === 'function') {
          window.CampusMapUtils.detectBestGpsPosition({ onLock: applyFix, onFail });
        } else {
          navigator.geolocation.getCurrentPosition(applyFix, onFail, { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });
        }
      };
    }

    // Address update
    const form = document.getElementById('update-address-form');
    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const address = document.getElementById('settings-address-input').value.trim();
        if (!SettingsPage.hasConfirmedPin) {
          window.showToast('Please tap "Detect My GPS" or tap your exact house on the map before saving!', 'warning');
          return;
        }
        const saveBtn = document.getElementById('settings-save-address-btn');
        if (saveBtn) {
          saveBtn.disabled = true;
          saveBtn.textContent = 'Saving...';
        }

        try {
          await window.api.request('/api/parents/address', {
            method: 'POST',
            body: JSON.stringify({
              address,
              lat: SettingsPage.currentLat,
              lng: SettingsPage.currentLng
            })
          });
          if (window.api && window.api.fetchMe) await window.api.fetchMe();
          window.showToast('✓ Exact home location and address saved!', 'success');
        } catch (err) {
          window.showToast(err.message, 'error');
        } finally {
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.textContent = 'Save Location Changes';
          }
        }
      };
    }



    // Send Review & Suggestions button
    const sendReviewBtn = document.getElementById('settings-send-review-btn');
    if (sendReviewBtn) {
      sendReviewBtn.onclick = () => {
        if (typeof window.showReviewModal === 'function') {
          window.showReviewModal(user, true);
        }
      };
    }

    // Self-delete
    const deleteBtn = document.getElementById('delete-my-account-btn');
    if (deleteBtn) {
      deleteBtn.onclick = async () => {
        const ok = await window.crConfirm({
          title: 'Delete Your Profile?',
          message: 'Are you absolutely sure? This will permanently delete your profile and log you out immediately.',
          confirmText: 'Delete Profile',
          tone: 'danger',
          icon: '⚠️',
          badge: 'Permanent Action'
        });
        if (!ok) return;
        try {
          await window.api.request('/api/auth/delete-account', { method: 'POST' });
          localStorage.removeItem('campusride_account_created_parent');
          localStorage.removeItem('campusride_account_created_driver');
          localStorage.removeItem('campusride_account_created_staff');
          localStorage.removeItem('campusride_device_parent_username');
          localStorage.removeItem('campusride_device_driver_username');
          localStorage.removeItem('campusride_device_staff_username');
          localStorage.removeItem('campusride_parent_token');
          localStorage.removeItem('campusride_driver_token');
          localStorage.removeItem('campusride_staff_token');
          window.api.logout();
          window.showToast('Account deleted successfully.', 'info');
        } catch (err) {
          window.showToast(err.message, 'error');
        }
      };
    }
  }
}

window.SettingsPage = SettingsPage;
