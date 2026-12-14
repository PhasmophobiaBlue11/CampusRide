// CampusRide — Gate Entry/Exit Pass Scanner (§7.4, §8.4)
// Dual-Mode Gate Station: Primary Vehicle Number Plate Scanner (ANPR) + Secondary QR Pass Scanner
// Features real-time spotlight motion tracking with selective background blur & zero-glitch mode switching.
class EntryExitScannerPage {
  static scanMethod = 'plate'; // 'plate' | 'qr'
  static currentMode = 'entry'; // 'entry' | 'exit'
  static allPasses = [];
  static passesReadyPromise = null;
  static engine = null;
  static ocrEngine = null;
  static lastScannedPayload = null;
  static lastScanTimestamp = 0;
  static recentPlateVotes = []; // Temporal voting for near-exact consecutive reads
  static lastVerifyPlate = '';
  static lastVerifyAt = 0;

  static getOcrEngine() {
    if (!EntryExitScannerPage.ocrEngine && window.CampusRidePlateCV) {
      EntryExitScannerPage.ocrEngine = new window.CampusRidePlateCV.PlateLocatorAndOcr();
    }
    return EntryExitScannerPage.ocrEngine;
  }

  static render() {
    const isEntry = EntryExitScannerPage.currentMode === 'entry';
    const isPlate = EntryExitScannerPage.scanMethod === 'plate';

    return `
      <div class="max-w-xl mx-auto px-4 py-5 space-y-3.5">
        
        <!-- Header & Back Navigation -->
        <div class="flex items-center justify-between">
          <button type="button" onclick="EntryExitScannerPage.cleanup(); window.goBack();" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
            <span class="text-base font-black">←</span> <span>Back</span>
          </button>
          <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">Gate Pass Station</span>
        </div>

        <!-- Scan Method Switcher ABOVE Entry/Exit: Number Plate (Primary) vs QR Pass (Secondary) -->
        <div class="cr-card cr-scan-method-card bg-slate-100/85 dark:bg-slate-800/85 border border-slate-200 dark:border-slate-700">
          <div class="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-400 px-2 pb-1.5">
            <span>Pass Scanner Method</span>
            <span>Number Plate Primary • QR Secondary</span>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" id="scanner-type-plate-btn" class="py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${isPlate ? 'cr-scan-method-active-plate' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}">
              <span>🪪</span>
              <span>Number Plate</span>
              <span class="text-[9px] px-1.5 py-0.5 rounded-full font-black uppercase ${isPlate ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300'}">Primary</span>
            </button>
            <button type="button" id="scanner-type-qr-btn" class="py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${!isPlate ? 'cr-scan-method-active-qr' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}">
              <span>📷</span>
              <span>QR Pass</span>
              <span class="text-[9px] px-1.5 py-0.5 rounded-full font-black uppercase ${!isPlate ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300'}">Backup</span>
            </button>
          </div>
        </div>

        <!-- Mode Switcher: Entry <-> Exit (Seamless switch without closing camera) -->
        <div class="cr-card p-2 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <div class="grid grid-cols-2 gap-2">
            <button type="button" id="scanner-mode-entry-btn" class="py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${isEntry ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>🟢</span>
              <span>Campus Entry</span>
            </button>
            <button type="button" id="scanner-mode-exit-btn" class="py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${!isEntry ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>🔴</span>
              <span>Campus Exit</span>
            </button>
          </div>
        </div>

        <!-- Always-On Camera Card -->
        <div class="cr-card p-4 sm:p-5 space-y-3.5 text-center">
          <div class="flex items-center justify-between text-xs px-1 gap-2 flex-wrap">
            <span id="scanner-current-badge" class="font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${isEntry ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}">
              <span>${isPlate ? '🪪 Plate' : '📷 QR'} • ${isEntry ? '📥 Entry' : '📤 Exit'}</span>
            </span>
            <div class="flex items-center gap-2">
              <span id="plate-ocr-status" class="${isPlate ? '' : 'hidden '}text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                Initializing AI...
              </span>
              <span id="camera-status-indicator" class="text-slate-500 font-semibold flex items-center gap-1">
                <span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
                <span>${isPlate ? 'ANPR Plate Track' : 'Fast HD QR Scan'}</span>
              </span>
            </div>
          </div>

          <!-- Video Viewport with Real-Time Motion Spotlight & Selective Background Blur -->
          <div class="scanner-viewport relative w-full rounded-2xl overflow-hidden bg-black aspect-square max-h-[380px] mx-auto shadow-inner flex items-center justify-center">
            <video id="gate-scanner-video" class="w-full h-full object-cover" autoplay playsinline muted></video>
            
            <!-- 4-Panel Selective Background Blur Curtains (leave detected Plate/QR crystal clear inside) -->
            <div id="gate-scanner-blur-top" class="cr-scan-blur-curtain"></div>
            <div id="gate-scanner-blur-bottom" class="cr-scan-blur-curtain"></div>
            <div id="gate-scanner-blur-left" class="cr-scan-blur-curtain"></div>
            <div id="gate-scanner-blur-right" class="cr-scan-blur-curtain"></div>

            <!-- Dynamic Motion-Tracking Target Frame -->
            <div id="gate-scanner-focus-box" class="cr-scan-focus-box ${isPlate ? 'mode-plate' : 'mode-qr'}">
              <span class="cr-corner cr-corner-tl"></span>
              <span class="cr-corner cr-corner-tr"></span>
              <span class="cr-corner cr-corner-bl"></span>
              <span class="cr-corner cr-corner-br"></span>
              <div class="cr-scan-focus-laser"></div>
              <div id="gate-scanner-focus-tag" class="cr-scan-focus-tag">${isPlate ? '🪪 Point Camera at Number Plate' : '📷 Point Camera at Gate QR Pass'}</div>
            </div>

            <!-- Paused Screen Overlay (Hidden by default) -->
            <div id="scanner-paused-overlay" class="hidden absolute inset-0 z-20 bg-slate-900/90 backdrop-blur-sm flex flex-col items-center justify-center text-white space-y-3 p-4">
              <span class="text-4xl">⏸️</span>
              <div class="font-bold text-sm">Camera Stream Paused</div>
              <button type="button" id="resume-camera-overlay-btn" class="cr-btn cr-btn-primary text-xs py-2 px-4 rounded-xl font-bold">
                ▶️ Resume Camera
              </button>
            </div>
          </div>

          <!-- Controls: Auto-Zoom, Auto-Flashlight, Snap Plate, Upload Photo, Pause -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex items-center gap-1.5">
              <button type="button" id="gate-scanner-zoom-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer select-none" title="Tap to toggle zoom (1.0x / 1.8x / 2.4x)">
                🔍 1.0x
              </button>
              <button type="button" id="gate-scanner-torch-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer select-none" title="Auto turns on in dark, tap to override">
                🔦 Auto
              </button>
            </div>
            <div class="flex items-center gap-1.5">
              <button type="button" id="gate-snap-plate-btn" class="${isPlate ? '' : 'hidden '}cr-btn cr-btn-primary text-xs py-1.5 px-3 rounded-xl font-bold cursor-pointer select-none" title="Capture and read number plate immediately">
                ⚡ Read Plate
              </button>
              <label class="cr-btn cr-btn-secondary text-xs py-1.5 px-2.5 rounded-xl font-semibold cursor-pointer select-none" title="Upload plate or QR image">
                🖼️ Photo
                <input type="file" id="gate-scan-photo-input" accept="image/*" class="hidden" />
              </label>
              <button type="button" id="toggle-camera-pause-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer select-none">
                ⏹️ Pause
              </button>
            </div>
          </div>

          <!-- Plate Verification / Match Card (for probable or unregistered reads) -->
          <div id="gate-plate-verify-box" class="hidden p-3.5 rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/90 dark:bg-amber-950/40 text-left text-xs space-y-2.5 transition"></div>

          <!-- Scanned Feedback Banner -->
          <div id="gate-scan-feedback" class="hidden p-4 rounded-2xl border text-left text-xs space-y-1 transition duration-200"></div>

        </div>

        <!-- Manual Entry / Exit Fallback Option -->
        <div class="cr-card p-4 space-y-2.5 text-left">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-bold text-slate-700 dark:text-slate-300">⌨️ Manual Entry / Exit (No Camera Needed)</div>
            <span class="text-[10px] font-semibold text-slate-400">Plate, Van 1, Staff 2, Name</span>
          </div>
          <form id="scanner-manual-form" class="flex flex-col sm:flex-row gap-2" autocomplete="off">
            <input type="text" id="scanner-manual-input" required class="cr-input flex-1 text-xs" placeholder="Enter plate (MH 31 FL 5149), Van 1, Staff 2, or name..." />
            <button type="submit" id="scanner-manual-submit-btn" class="cr-btn text-xs px-4 py-2 font-black text-white cursor-pointer shrink-0 ${isEntry ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'}">
              ${isEntry ? '🟢 Mark Entry' : '🔴 Mark Exit'}
            </button>
          </form>
          <div id="scanner-manual-suggestions" class="hidden max-h-48 overflow-y-auto space-y-1.5 pt-1"></div>
        </div>

      </div>
    `;
  }

  static async attachEvents() {
    const plateTypeBtn = document.getElementById('scanner-type-plate-btn');
    const qrTypeBtn = document.getElementById('scanner-type-qr-btn');
    const entryBtn = document.getElementById('scanner-mode-entry-btn');
    const exitBtn = document.getElementById('scanner-mode-exit-btn');
    const pauseBtn = document.getElementById('toggle-camera-pause-btn');
    const resumeOverlayBtn = document.getElementById('resume-camera-overlay-btn');
    const snapPlateBtn = document.getElementById('gate-snap-plate-btn');
    const photoInput = document.getElementById('gate-scan-photo-input');

    // Scanner Type Switching (Number Plate <-> QR Pass without restarting camera)
    if (plateTypeBtn && qrTypeBtn) {
      plateTypeBtn.onclick = () => EntryExitScannerPage.switchScanMethod('plate');
      qrTypeBtn.onclick = () => EntryExitScannerPage.switchScanMethod('qr');
    }

    // Smooth Entry <-> Exit switching (Never closes or restarts camera stream)
    if (entryBtn && exitBtn) {
      entryBtn.onclick = () => EntryExitScannerPage.switchMode('entry');
      exitBtn.onclick = () => EntryExitScannerPage.switchMode('exit');
    }

    // Camera toolbar controls
    if (pauseBtn) {
      pauseBtn.onclick = () => EntryExitScannerPage.toggleCameraPause();
    }
    if (resumeOverlayBtn) {
      resumeOverlayBtn.onclick = () => EntryExitScannerPage.toggleCameraPause();
    }
    const zoomBtn = document.getElementById('gate-scanner-zoom-btn');
    if (zoomBtn) {
      zoomBtn.onclick = () => { if (EntryExitScannerPage.engine) EntryExitScannerPage.engine.cycleZoom(); };
    }
    const torchBtn = document.getElementById('gate-scanner-torch-btn');
    if (torchBtn) {
      torchBtn.onclick = () => { if (EntryExitScannerPage.engine) EntryExitScannerPage.engine.toggleTorch(); };
    }
    if (snapPlateBtn) {
      snapPlateBtn.onclick = () => {
        if (EntryExitScannerPage.engine) {
          EntryExitScannerPage.lastVerifyPlate = '';
          EntryExitScannerPage.engine.triggerImmediatePlateScan();
          window.showToast('🔎 Scanning vehicle number plate...', 'info');
        }
      };
    }
    if (photoInput) {
      photoInput.onchange = (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) EntryExitScannerPage.handleUploadedPhoto(file);
        photoInput.value = '';
      };
    }

    // Bind Manual Entry/Exit Form & Live Suggestions (also preloads allPasses)
    EntryExitScannerPage.bindManualControls();

    // Warm up Plate OCR worker immediately when Number Plate mode is active
    if (EntryExitScannerPage.scanMethod === 'plate') {
      EntryExitScannerPage.warmupPlateOcr();
    }

    // Auto-start high-speed HD camera engine immediately
    await EntryExitScannerPage.startContinuousCamera();

    // Clean up camera on route change
    const handleHashChange = () => {
      EntryExitScannerPage.cleanup();
      window.removeEventListener('hashchange', handleHashChange);
    };
    window.addEventListener('hashchange', handleHashChange);
  }

  static warmupPlateOcr() {
    const ocr = EntryExitScannerPage.getOcrEngine();
    const statusEl = document.getElementById('plate-ocr-status');
    if (!ocr) return;
    ocr.ensureWorker((msg) => {
      if (statusEl) statusEl.textContent = msg;
    }).then((w) => {
      if (statusEl) {
        statusEl.textContent = w ? 'AI OCR Ready' : 'OCR Unavailable';
      }
    });
  }

  static switchScanMethod(method) {
    if (method !== 'plate' && method !== 'qr') return;
    if (EntryExitScannerPage.scanMethod === method) return;
    EntryExitScannerPage.scanMethod = method;
    EntryExitScannerPage.recentPlateVotes = [];
    EntryExitScannerPage.lastVerifyPlate = '';

    const isPlate = method === 'plate';
    const isEntry = EntryExitScannerPage.currentMode === 'entry';

    const plateBtn = document.getElementById('scanner-type-plate-btn');
    const qrBtn = document.getElementById('scanner-type-qr-btn');
    const ocrStatus = document.getElementById('plate-ocr-status');
    const snapBtn = document.getElementById('gate-snap-plate-btn');
    const verifyBox = document.getElementById('gate-plate-verify-box');
    const currentBadge = document.getElementById('scanner-current-badge');

    if (plateBtn) {
      plateBtn.className = `py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${isPlate ? 'cr-scan-method-active-plate' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`;
      const pill = plateBtn.querySelector('span:last-child');
      if (pill) {
        pill.className = `text-[9px] px-1.5 py-0.5 rounded-full font-black uppercase ${isPlate ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300'}`;
      }
    }
    if (qrBtn) {
      qrBtn.className = `py-2.5 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${!isPlate ? 'cr-scan-method-active-qr' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`;
      const pill = qrBtn.querySelector('span:last-child');
      if (pill) {
        pill.className = `text-[9px] px-1.5 py-0.5 rounded-full font-black uppercase ${!isPlate ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300'}`;
      }
    }

    if (ocrStatus) ocrStatus.classList.toggle('hidden', !isPlate);
    if (snapBtn) snapBtn.classList.toggle('hidden', !isPlate);
    if (verifyBox && !isPlate) {
      verifyBox.classList.add('hidden');
      verifyBox.innerHTML = '';
    }
    if (currentBadge) {
      currentBadge.innerHTML = `<span>${isPlate ? '🪪 Plate' : '📷 QR'} • ${isEntry ? '📥 Entry' : '📤 Exit'}</span>`;
    }

    if (isPlate) {
      EntryExitScannerPage.warmupPlateOcr();
    }

    if (EntryExitScannerPage.engine) {
      EntryExitScannerPage.engine.setScanKind(method);
    }

    window.showToast(isPlate ? '🪪 Switched to Number Plate Scanner' : '📷 Switched to QR Pass Scanner', 'info');
  }

  static switchMode(mode) {
    if (EntryExitScannerPage.currentMode === mode) return;
    EntryExitScannerPage.currentMode = mode;
    const isEntry = mode === 'entry';
    const isPlate = EntryExitScannerPage.scanMethod === 'plate';

    const entryBtn = document.getElementById('scanner-mode-entry-btn');
    const exitBtn = document.getElementById('scanner-mode-exit-btn');
    const currentBadge = document.getElementById('scanner-current-badge');

    if (entryBtn && exitBtn) {
      entryBtn.className = `py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${isEntry ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
      exitBtn.className = `py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${!isEntry ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
    }

    if (currentBadge) {
      currentBadge.className = `font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${isEntry ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}`;
      currentBadge.innerHTML = `<span>${isPlate ? '🪪 Plate' : '📷 QR'} • ${isEntry ? '📥 Entry' : '📤 Exit'}</span>`;
    }

    const manualBtn = document.getElementById('scanner-manual-submit-btn');
    if (manualBtn) {
      manualBtn.className = `cr-btn text-xs px-4 py-2 font-black text-white cursor-pointer shrink-0 ${isEntry ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'}`;
      manualBtn.textContent = isEntry ? '🟢 Mark Entry' : '🔴 Mark Exit';
    }
    const mInput = document.getElementById('scanner-manual-input');
    const mSug = document.getElementById('scanner-manual-suggestions');
    if (mSug && !mSug.classList.contains('hidden') && mInput && mInput.value.trim() && typeof mInput.oninput === 'function') {
      mInput.oninput();
    }

    window.showToast(`Switched to ${isEntry ? 'Campus Entry' : 'Campus Exit'} mode. Camera active.`, 'info');
  }

  static async bindManualControls() {
    const form = document.getElementById('scanner-manual-form');
    const input = document.getElementById('scanner-manual-input');
    const sugBox = document.getElementById('scanner-manual-suggestions');

    EntryExitScannerPage.passesReadyPromise = (async () => {
      try {
        const res = await window.api.request('/api/drivers');
        EntryExitScannerPage.allPasses = res.drivers || [];
      } catch {}
      return EntryExitScannerPage.allPasses;
    })();
    await EntryExitScannerPage.passesReadyPromise;

    const findMatches = (rawQuery) => {
      const q = (rawQuery || '').trim().toLowerCase();
      if (!q) return [];
      const qCompact = q.replace(/\s+/g, '');
      const list = EntryExitScannerPage.allPasses || [];

      const exact = list.filter(d => {
        const lbl = (d.label || '').toLowerCase();
        const plate = (d.van_no || '').toLowerCase();
        return lbl === q || lbl.replace(/\s+/g, '') === qCompact || (plate && (plate === q || plate.replace(/\s+/g, '') === qCompact));
      });
      if (exact.length === 1) return exact;

      return list.filter(d =>
        (d.label || '').toLowerCase().includes(q) ||
        (d.label || '').toLowerCase().replace(/\s+/g, '').includes(qCompact) ||
        (d.driver_name || '').toLowerCase().includes(q) ||
        (d.van_no || '').toLowerCase().includes(q) ||
        (d.van_no || '').toLowerCase().replace(/\s+/g, '').includes(qCompact)
      );
    };

    const renderSuggestions = (matches) => {
      if (!sugBox) return;
      if (!matches || matches.length === 0) {
        sugBox.classList.add('hidden');
        sugBox.innerHTML = '';
        return;
      }
      sugBox.classList.remove('hidden');
      sugBox.innerHTML = matches.slice(0, 12).map(d => {
        const isStaff = d.type === 'staff';
        return `
          <button type="button" class="scanner-manual-pick-btn w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:border-blue-500 text-left flex items-center justify-between gap-2 transition cursor-pointer" data-id="${d.id}" data-label="${d.label}">
            <div class="min-w-0">
              <div class="text-xs font-bold text-slate-900 dark:text-white truncate">${d.label} — ${d.driver_name || ''}</div>
              <div class="text-[10px] font-mono text-slate-500 truncate">${isStaff ? 'Staff Pass' : 'Van'}${d.van_no && d.van_no !== 'STAFF PASS' && d.van_no !== 'Staff Pass' ? ` • ${d.van_no}` : ''}</div>
            </div>
            <span class="px-2 py-1 rounded-lg text-[10px] font-black shrink-0 ${EntryExitScannerPage.currentMode === 'entry' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'}">
              ${EntryExitScannerPage.currentMode === 'entry' ? 'Mark Entry' : 'Mark Exit'}
            </span>
          </button>
        `;
      }).join('');

      sugBox.querySelectorAll('.scanner-manual-pick-btn').forEach(btn => {
        btn.onclick = async () => {
          const id = btn.getAttribute('data-id');
          if (!id) return;
          sugBox.classList.add('hidden');
          if (input) input.value = btn.getAttribute('data-label') || '';
          await EntryExitScannerPage.processScan({ qrPayload: `CAMPUSRIDE:DRIVER:${id}` });
        };
      });
    };

    if (input) {
      input.oninput = () => {
        const q = input.value.trim();
        if (!q) {
          if (sugBox) { sugBox.classList.add('hidden'); sugBox.innerHTML = ''; }
          return;
        }
        renderSuggestions(findMatches(q));
      };
    }

    if (form) {
      form.onsubmit = async (e) => {
        e.preventDefault();
        const q = (input?.value || '').trim();
        if (!q) return;

        if (!EntryExitScannerPage.allPasses || EntryExitScannerPage.allPasses.length === 0) {
          try {
            const res = await window.api.request('/api/drivers');
            EntryExitScannerPage.allPasses = res.drivers || [];
          } catch {}
        }

        const matches = findMatches(q);
        if (matches.length === 1) {
          if (sugBox) sugBox.classList.add('hidden');
          await EntryExitScannerPage.processScan({ qrPayload: `CAMPUSRIDE:DRIVER:${matches[0].id}` });
          return;
        }
        if (matches.length > 1) {
          renderSuggestions(matches);
          window.showToast('Multiple matches found — tap the exact Van or Staff below.', 'info');
          return;
        }

        // Direct fallback to backend lookup (supports plate or label/id)
        await EntryExitScannerPage.processScan({ plateNumber: q });
      };
    }
  }

  static async startContinuousCamera() {
    EntryExitScannerPage.cleanup();
    EntryExitScannerPage.engine = new window.CampusRideScannerEngine({
      videoId: 'gate-scanner-video',
      pausedOverlayId: 'scanner-paused-overlay',
      pauseBtnId: 'toggle-camera-pause-btn',
      torchBtnId: 'gate-scanner-torch-btn',
      zoomBtnId: 'gate-scanner-zoom-btn',
      statusBadgeId: 'camera-status-indicator',
      focusBoxId: 'gate-scanner-focus-box',
      focusTagId: 'gate-scanner-focus-tag',
      blurTopId: 'gate-scanner-blur-top',
      blurBottomId: 'gate-scanner-blur-bottom',
      blurLeftId: 'gate-scanner-blur-left',
      blurRightId: 'gate-scanner-blur-right',
      scanKind: EntryExitScannerPage.scanMethod,
      onDecode: (payload) => EntryExitScannerPage.handleScannedCode(payload),
      onPlateFrame: (video, normBox, meta) => EntryExitScannerPage.handlePlateFrame(video, normBox, meta)
    });
    await EntryExitScannerPage.engine.start();
  }

  static async handlePlateFrame(source, normBox, meta = {}) {
    if (EntryExitScannerPage.scanMethod !== 'plate' && !meta.forceMethod) return;
    const ocr = EntryExitScannerPage.getOcrEngine();
    if (!ocr) return;

    if (EntryExitScannerPage.passesReadyPromise) {
      await EntryExitScannerPage.passesReadyPromise;
    }

    const statusEl = document.getElementById('plate-ocr-status');
    const res = await ocr.recognizePlateFromSource(
      source,
      normBox,
      EntryExitScannerPage.allPasses || [],
      {
        onStatus: (s) => {
          if (statusEl) statusEl.textContent = s;
        }
      }
    );

    if (statusEl && res.status !== 'unavailable') {
      statusEl.textContent = res.formattedPlate ? `Read: ${res.formattedPlate}` : 'AI OCR Ready';
    }

    if (!res || res.status === 'none' || res.status === 'unavailable') {
      if (meta.forced && res?.status === 'none') {
        window.showToast('No clear plate digits/letters detected yet — hold steady & closer.', 'info');
      } else if (res?.status === 'unavailable') {
        if (statusEl) statusEl.textContent = 'AI Needs Internet';
        if (meta.forced) window.showToast('Plate AI OCR needs internet on first load, or use QR Pass.', 'error');
      }
      return;
    }

    const now = Date.now();
    // Prune votes older than 2.8 seconds
    EntryExitScannerPage.recentPlateVotes = EntryExitScannerPage.recentPlateVotes.filter(v => (now - v.at) < 2800);

    let confirmedDriver = res.status === 'exact' ? res.matchedDriver : null;
    if (!confirmedDriver && res.status === 'probable' && res.matchedDriver) {
      EntryExitScannerPage.recentPlateVotes.push({ id: res.matchedDriver.id, at: now });
      const sameVotes = EntryExitScannerPage.recentPlateVotes.filter(v => v.id === res.matchedDriver.id).length;
      if (sameVotes >= 2) {
        confirmedDriver = res.matchedDriver;
      }
    }

    // Auto-record exact or 2-frame-confirmed registered vehicle plates
    if (confirmedDriver) {
      const debounceKey = `PLATE:${confirmedDriver.id}`;
      if (debounceKey === EntryExitScannerPage.lastScannedPayload && (now - EntryExitScannerPage.lastScanTimestamp) < 3500) {
        return;
      }
      EntryExitScannerPage.lastScannedPayload = debounceKey;
      EntryExitScannerPage.lastScanTimestamp = now;
      EntryExitScannerPage.recentPlateVotes = [];

      const verifyBox = document.getElementById('gate-plate-verify-box');
      if (verifyBox) {
        verifyBox.classList.add('hidden');
        verifyBox.innerHTML = '';
      }

      if (EntryExitScannerPage.engine) {
        EntryExitScannerPage.engine.flashSpotlight(`✓ ${res.formattedPlate}`, 'is-locked', 2000, normBox);
      }

      await EntryExitScannerPage.processScan({
        plateNumber: res.plateText || confirmedDriver.van_no,
        scanMethod: 'plate'
      });
      return;
    }

    // Otherwise display sleek 1-tap verification card for probable / unregistered plate reads
    const cleanKey = res.plateText || res.formattedPlate;
    if (!meta.forced && cleanKey === EntryExitScannerPage.lastVerifyPlate && (now - EntryExitScannerPage.lastVerifyAt) < 4000) {
      return;
    }
    EntryExitScannerPage.lastVerifyPlate = cleanKey;
    EntryExitScannerPage.lastVerifyAt = now;

    if (EntryExitScannerPage.engine) {
      EntryExitScannerPage.engine.flashSpotlight(`🪪 ${res.formattedPlate}`, 'is-tracking', 1400, normBox);
    }
    EntryExitScannerPage.renderPlateVerifyCard(res);
  }

  static renderPlateVerifyCard(res) {
    const box = document.getElementById('gate-plate-verify-box');
    if (!box) return;
    const isEntry = EntryExitScannerPage.currentMode === 'entry';
    const actionLabel = isEntry ? '🟢 Mark Entry' : '🔴 Mark Exit';
    const actionBtnCls = isEntry ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500';
    const alts = res.alternatives || [];

    box.className = 'p-3.5 rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50/90 dark:bg-amber-950/40 text-left text-xs space-y-2.5 block shadow-sm';
    box.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          ${res.previewDataUrl ? `<img src="${res.previewDataUrl}" alt="Plate crop" class="w-24 h-10 object-cover rounded-lg border border-amber-400/60 bg-black shrink-0" />` : ''}
          <div class="min-w-0">
            <div class="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              ${res.status === 'probable' ? 'Confirm Detected Number Plate' : 'Plate Read — Verify & Mark'}
            </div>
            <div class="pt-0.5">
              <span class="cr-plate-tag-pill text-xs">${res.formattedPlate || res.plateText}</span>
            </div>
          </div>
        </div>
        <button type="button" id="plate-verify-dismiss-btn" class="text-slate-400 hover:text-slate-700 dark:hover:text-white font-bold px-1.5 py-0.5 cursor-pointer">✕</button>
      </div>

      ${alts.length > 0 ? `
        <div class="space-y-1.5">
          ${alts.map(m => `
            <button type="button" class="plate-alt-confirm-btn w-full p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-emerald-500 flex items-center justify-between gap-2 text-left cursor-pointer transition" data-plate="${m.driver.van_no}">
              <div class="min-w-0">
                <div class="font-bold text-slate-900 dark:text-white truncate">${m.driver.label} — ${m.driver.driver_name || ''}</div>
                <div class="text-[10px] font-mono text-slate-500">${m.driver.van_no} • ${m.similarity}% match</div>
              </div>
              <span class="px-2.5 py-1 rounded-lg text-[10px] font-black text-white shrink-0 ${actionBtnCls}">${actionLabel}</span>
            </button>
          `).join('')}
        </div>
      ` : ''}

      <form id="plate-verify-manual-form" class="flex gap-2 items-center" autocomplete="off">
        <input type="text" id="plate-verify-edit-input" class="cr-input flex-1 text-xs font-mono font-bold uppercase tracking-wider" value="${res.formattedPlate || res.plateText || ''}" />
        <button type="submit" class="cr-btn text-xs px-3.5 py-2 font-black text-white shrink-0 cursor-pointer ${actionBtnCls}">
          ${actionLabel}
        </button>
      </form>
    `;

    const dismissBtn = document.getElementById('plate-verify-dismiss-btn');
    if (dismissBtn) {
      dismissBtn.onclick = () => {
        box.classList.add('hidden');
        box.innerHTML = '';
      };
    }

    const editInput = document.getElementById('plate-verify-edit-input');
    if (editInput && typeof window.attachPlateFormatter === 'function') {
      window.attachPlateFormatter(editInput);
    }

    box.querySelectorAll('.plate-alt-confirm-btn').forEach(btn => {
      btn.onclick = async () => {
        const plate = btn.getAttribute('data-plate');
        if (!plate) return;
        box.classList.add('hidden');
        box.innerHTML = '';
        await EntryExitScannerPage.processScan({ plateNumber: plate, scanMethod: 'plate' });
      };
    });

    const vForm = document.getElementById('plate-verify-manual-form');
    if (vForm) {
      vForm.onsubmit = async (e) => {
        e.preventDefault();
        const val = (editInput?.value || '').trim();
        if (!val) return;
        box.classList.add('hidden');
        box.innerHTML = '';
        await EntryExitScannerPage.processScan({ plateNumber: val, scanMethod: 'plate' });
      };
    }
  }

  static handleUploadedPhoto(file) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = async () => {
        if (EntryExitScannerPage.scanMethod === 'plate') {
          window.showToast('🔎 Reading number plate from photo...', 'info');
          const ocr = EntryExitScannerPage.getOcrEngine();
          let box = { x: 0.05, y: 0.15, w: 0.90, h: 0.70 };
          if (ocr) {
            // Draw into workCanvas via temporary canvas with natural dimensions for candidate localization
            const tmp = document.createElement('canvas');
            tmp.width = img.width;
            tmp.height = img.height;
            tmp.getContext('2d').drawImage(img, 0, 0);
            tmp.videoWidth = img.width;
            tmp.videoHeight = img.height;
            const det = ocr.detectCandidateBox(tmp, 'plate');
            if (det && det.found && det.normBox) box = det.normBox;
          }
          await EntryExitScannerPage.handlePlateFrame(img, box, { forced: true, forceMethod: true });
          return;
        }

        // QR fallback on uploaded image
        if ('BarcodeDetector' in window) {
          try {
            const det = new window.BarcodeDetector({ formats: ['qr_code'] });
            const barcodes = await det.detect(img);
            if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
              EntryExitScannerPage.handleScannedCode(barcodes[0].rawValue);
              return;
            }
          } catch {}
        }
        if (window.jsQR) {
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          const idata = ctx.getImageData(0, 0, c.width, c.height);
          const qr = window.jsQR(idata.data, c.width, c.height);
          if (qr && qr.data) {
            EntryExitScannerPage.handleScannedCode(qr.data);
            return;
          }
        }
        window.showToast('Could not detect a QR code in the uploaded photo.', 'error');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  static handleScannedCode(payload) {
    const now = Date.now();
    // 2.5 second debounce to prevent rapid duplicate scanning of the same physical QR pass
    if (payload === EntryExitScannerPage.lastScannedPayload && (now - EntryExitScannerPage.lastScanTimestamp) < 2500) {
      return;
    }

    EntryExitScannerPage.lastScannedPayload = payload;
    EntryExitScannerPage.lastScanTimestamp = now;

    // Process scan asynchronously; CAMERA CONTINUES RUNNING!
    EntryExitScannerPage.processScan({ qrPayload: payload, scanMethod: 'qr' });
  }

  static async processScan(payloadOrOpts) {
    const mode = EntryExitScannerPage.currentMode;
    const feedbackBox = document.getElementById('gate-scan-feedback');
    const bodyPayload = typeof payloadOrOpts === 'string'
      ? { qrPayload: payloadOrOpts, scanType: mode }
      : { ...payloadOrOpts, scanType: mode };

    try {
      const res = await window.api.request('/api/scanner/scan', {
        method: 'POST',
        body: JSON.stringify(bodyPayload)
      });

      const timeStr = new Date(res.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      // Play audio feedback chime
      if (window.sounds) {
        if (mode === 'entry') window.sounds.playEntry();
        else window.sounds.playExit();
      }

      const methodTag = bodyPayload.scanMethod === 'plate' ? '🪪 Number Plate' : '📷 QR Pass';
      const autoDropNote = res.autoDroppedCount > 0 ? ` • 🏫 ${res.autoDroppedCount} student(s) auto-dropped at School` : '';
      window.showToast(`✅ ${mode.toUpperCase()} (${methodTag}): ${res.driver.label} (${res.driver.name})${autoDropNote}`, 'success');

      if (feedbackBox) {
        const isStaff = res.driver?.type === 'staff' || String(res.driver?.label || '').toLowerCase().startsWith('staff');
        const bottomMsg = isStaff
          ? (mode === 'entry'
              ? 'Staff marked inside campus. Gate entry logged.'
              : 'Staff marked outside campus. Alternation rule enforced.')
          : (mode === 'entry'
              ? `Van marked inside campus. Parents notified.${res.autoDroppedCount > 0 ? ` (${res.autoDroppedCount} student(s) automatically marked Dropped at School)` : ''}`
              : 'Van marked outside campus. Alternation rule enforced.');
        feedbackBox.className = `p-4 rounded-2xl border text-left text-xs space-y-1 block ${mode === 'entry' ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100 shadow-md shadow-emerald-500/10' : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-100 shadow-md shadow-rose-500/10'}`;
        feedbackBox.innerHTML = `
          <div class="font-bold text-sm flex items-center justify-between gap-2">
            <span class="flex items-center gap-1.5">
              <span>${mode === 'entry' ? '🟢' : '🔴'}</span>
              <span>${mode === 'entry' ? 'Campus Entry Verified' : 'Campus Exit Verified'}</span>
            </span>
            <span class="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-white/60 dark:bg-slate-900/50">${methodTag} • ${timeStr}</span>
          </div>
          <div class="font-bold text-base text-slate-900 dark:text-white pt-1 flex flex-wrap items-center gap-2">
            <span>${res.driver.label}</span>
            ${res.driver.van_no ? `<span class="cr-plate-tag-pill text-xs">${res.driver.van_no}</span>` : ''}
          </div>
          <div class="text-xs">Operator: <b>${res.driver.name}</b></div>
          <div class="text-[11px] opacity-80 pt-0.5">
            ${bottomMsg}
          </div>
        `;
        try { feedbackBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
    } catch (err) {
      window.showToast(err.message, 'error');
      if (EntryExitScannerPage.engine) {
        EntryExitScannerPage.engine.flashSpotlight(`✕ ${err.message.slice(0, 32)}`, 'is-error', 1500);
      }
      if (feedbackBox) {
        feedbackBox.className = 'p-4 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 text-left text-xs space-y-1 block shadow-sm';
        feedbackBox.innerHTML = `
          <div class="font-bold text-sm text-rose-600 flex items-center gap-1">
            <span>✕</span> <span>Scan Rejected</span>
          </div>
          <div>${err.message}</div>
        `;
        try { feedbackBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
    }
  }

  static toggleCameraPause() {
    if (EntryExitScannerPage.engine) {
      EntryExitScannerPage.engine.togglePause();
    }
  }

  static cleanup() {
    if (EntryExitScannerPage.engine) {
      EntryExitScannerPage.engine.cleanup();
      EntryExitScannerPage.engine = null;
    }
  }
}

window.EntryExitScannerPage = EntryExitScannerPage;
