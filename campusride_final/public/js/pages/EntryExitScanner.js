// CampusRide — Gate Entry/Exit Pass Scanner (§7.4, §8.4)
// Always-on embedded camera with continuous QR scanning and zero-glitch mode toggling
class EntryExitScannerPage {
  static scanFormat = 'qr'; // 'qr' | 'barcode' — always defaults to 'qr' on open
  static currentMode = 'entry'; // 'auto' | 'entry' | 'exit'
  static allPasses = [];
  static engine = null;
  static lastScannedPayload = null;
  static lastScanTimestamp = 0;
  static lastVisibleQr = null;
  static lastVisibleAt = 0;
  static lockedKey = null;
  static lockedAt = 0;
  static qrSawMissingSince = 0;
  static scanInFlight = false;
  static activeScanKey = null;
  static queuedScan = null;

  static render() {
    // Always default to QR Scanner whenever Pass Scanner is opened
    EntryExitScannerPage.scanFormat = 'qr';
    const isBarcode = false;
    const m = EntryExitScannerPage.currentMode;
    const isAuto = m === 'auto';
    const isEntry = m === 'entry';

    return `
      <div class="max-w-xl mx-auto px-4 py-5 space-y-4">
        
        <!-- Header & Back Navigation -->
        <div class="flex items-center justify-between">
          <button type="button" onclick="EntryExitScannerPage.cleanup(); window.goBack();" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
            <span class="text-base font-black">←</span> <span>Back</span>
          </button>
          <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">Gate Pass Station</span>
        </div>

        <!-- Scanner Type Switcher (Default: QR Scanner | Switch to Barcode anytime) -->
        <div class="cr-card p-1.5 bg-slate-900 text-white border border-slate-800">
          <div class="grid grid-cols-2 gap-1.5">
            <button type="button" id="scanner-format-qr-btn" class="py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${!isBarcode ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 ring-1 ring-indigo-400/50' : 'text-slate-400 hover:text-white'}">
              <span>📷</span>
              <span>QR Scanner</span>
            </button>
            <button type="button" id="scanner-format-barcode-btn" class="py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${isBarcode ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 ring-1 ring-indigo-400/50' : 'text-slate-400 hover:text-white'}">
              <span class="font-mono tracking-tighter">||||</span>
              <span>Barcode Scanner</span>
            </button>
          </div>
        </div>

        <!-- Mode Switcher: Auto (Entry <-> Exit) | Entry | Exit -->
        <div class="cr-card p-2 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" id="scanner-mode-auto-btn" class="py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${isAuto ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 ring-2 ring-blue-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>⚡</span>
              <span>Auto (In/Out)</span>
            </button>
            <button type="button" id="scanner-mode-entry-btn" class="py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${isEntry ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>🟢</span>
              <span>Entry</span>
            </button>
            <button type="button" id="scanner-mode-exit-btn" class="py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${(!isAuto && !isEntry) ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>🔴</span>
              <span>Exit</span>
            </button>
          </div>
        </div>

        <!-- Always-On Camera Card -->
        <div class="cr-card p-4 sm:p-5 space-y-3.5 text-center">
          <div class="flex items-center justify-between text-xs px-1">
            <span id="scanner-current-badge" class="font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${isAuto ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300' : isEntry ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}">
              <span>${isAuto ? '⚡ Mode: Auto Entry ↔ Exit' : isEntry ? '📥 Mode: Campus Entry' : '📤 Mode: Campus Exit'}</span>
            </span>
            <span id="camera-status-indicator" class="text-slate-500 font-semibold flex items-center gap-1">
              <span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span>
              <span>Camera Always On</span>
            </span>
          </div>

          <!-- Video Viewport -->
          <div class="scanner-viewport relative w-full rounded-2xl overflow-hidden bg-black aspect-square max-h-[380px] mx-auto shadow-inner flex items-center justify-center">
            <video id="gate-scanner-video" class="w-full h-full object-cover" autoplay playsinline muted></video>
            
            <!-- Aiming Target Crosshair & Scanning Laser -->
            <div id="gate-scanner-crosshair" class="scanner-crosshair"></div>
            <div id="gate-scanner-laser" class="scanner-laser"></div>

            <!-- Paused Screen Overlay (Hidden by default) -->
            <div id="scanner-paused-overlay" class="hidden absolute inset-0 bg-slate-900/90 backdrop-blur-sm flex flex-col items-center justify-center text-white space-y-3 p-4">
              <span class="text-4xl">⏸️</span>
              <div class="font-bold text-sm">Camera Stream Paused</div>
              <button type="button" id="resume-camera-overlay-btn" class="cr-btn cr-btn-primary text-xs py-2 px-4 rounded-xl font-bold">
                ▶️ Resume Camera
              </button>
            </div>
          </div>

          <!-- Controls: Auto-Zoom, Auto-Flashlight, Pause Camera -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex items-center gap-1.5">
              <button type="button" id="gate-scanner-zoom-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer select-none" title="Tap to toggle manual zoom (1.0x / 1.8x / 2.4x)">
                🔍 1.0x
              </button>
              <button type="button" id="gate-scanner-torch-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer select-none" title="Auto turns on in dark, tap to override">
                🔦 Auto
              </button>
            </div>
            <button type="button" id="toggle-camera-pause-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer select-none">
              ⏹️ Pause
            </button>
          </div>
          <div id="gate-scanner-tip" class="text-[11px] text-slate-400">Works at any tilt angle &amp; glossy/reflective cards • Use <b>⚡ Auto</b> for non-stop Entry &amp; Exit</div>

          <!-- Scanned Feedback Banner -->
          <div id="gate-scan-feedback" class="hidden p-4 rounded-2xl border text-left text-xs space-y-1 transition duration-200"></div>

        </div>

        <!-- Manual Entry / Exit Fallback Option -->
        <div class="cr-card p-4 space-y-2.5 text-left">
          <div class="flex items-center justify-between gap-2">
            <div class="text-xs font-bold text-slate-700 dark:text-slate-300">⌨️ Manual Entry / Exit (No Camera Needed)</div>
            <span class="text-[10px] font-semibold text-slate-400">Van 1, Staff 2, Name, Plate</span>
          </div>
          <form id="scanner-manual-form" class="flex flex-col sm:flex-row gap-2" autocomplete="off">
            <input type="text" id="scanner-manual-input" required class="cr-input flex-1 text-xs" placeholder="Enter Van 1, Staff 2, vehicle plate, or name..." />
            <button type="submit" id="scanner-manual-submit-btn" class="cr-btn text-xs px-4 py-2 font-black text-white cursor-pointer shrink-0 ${isAuto ? 'bg-blue-600 hover:bg-blue-500' : isEntry ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'}">
              ${isAuto ? '⚡ Auto In/Out' : isEntry ? '🟢 Mark Entry' : '🔴 Mark Exit'}
            </button>
          </form>
          <div id="scanner-manual-suggestions" class="hidden max-h-48 overflow-y-auto space-y-1.5 pt-1"></div>
        </div>

      </div>
    `;
  }

  static async attachEvents() {
    const qrFmtBtn = document.getElementById('scanner-format-qr-btn');
    const bcFmtBtn = document.getElementById('scanner-format-barcode-btn');
    const autoBtn = document.getElementById('scanner-mode-auto-btn');
    const entryBtn = document.getElementById('scanner-mode-entry-btn');
    const exitBtn = document.getElementById('scanner-mode-exit-btn');
    const pauseBtn = document.getElementById('toggle-camera-pause-btn');
    const resumeOverlayBtn = document.getElementById('resume-camera-overlay-btn');

    if (qrFmtBtn) qrFmtBtn.onclick = () => EntryExitScannerPage.switchFormat('qr');
    if (bcFmtBtn) bcFmtBtn.onclick = () => EntryExitScannerPage.switchFormat('barcode');

    // Smooth mode switching (Never closes or restarts the camera stream)
    if (autoBtn) autoBtn.onclick = () => EntryExitScannerPage.switchMode('auto');
    if (entryBtn) entryBtn.onclick = () => EntryExitScannerPage.switchMode('entry');
    if (exitBtn) exitBtn.onclick = () => EntryExitScannerPage.switchMode('exit');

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

    // Bind Manual Entry/Exit Form & Live Suggestions
    EntryExitScannerPage.bindManualControls();

    // Auto-start high-speed HD camera engine immediately
    await EntryExitScannerPage.startContinuousCamera();

    // Listen to hash change to clean up camera on navigate
    const handleHashChange = () => {
      EntryExitScannerPage.cleanup();
      window.removeEventListener('hashchange', handleHashChange);
    };
    window.addEventListener('hashchange', handleHashChange);
  }

  static switchFormat(fmt) {
    const nextFmt = fmt === 'barcode' ? 'barcode' : 'qr';
    if (EntryExitScannerPage.scanFormat === nextFmt) return;
    EntryExitScannerPage.scanFormat = nextFmt;
    EntryExitScannerPage.lastScannedPayload = null;
    EntryExitScannerPage.lastScanTimestamp = 0;
    EntryExitScannerPage.lastVisibleQr = null;
    EntryExitScannerPage.lastVisibleAt = 0;
    EntryExitScannerPage.lockedKey = null;
    EntryExitScannerPage.lockedAt = 0;
    EntryExitScannerPage.qrSawMissingSince = 0;
    EntryExitScannerPage.queuedScan = null;

    if (EntryExitScannerPage.engine) {
      EntryExitScannerPage.engine.setScanFormat(nextFmt);
    }

    const isBc = nextFmt === 'barcode';
    const qrBtn = document.getElementById('scanner-format-qr-btn');
    const bcBtn = document.getElementById('scanner-format-barcode-btn');
    if (qrBtn) {
      qrBtn.className = `py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${!isBc ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 ring-1 ring-indigo-400/50' : 'text-slate-400 hover:text-white'}`;
    }
    if (bcBtn) {
      bcBtn.className = `py-2.5 px-3 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${isBc ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 ring-1 ring-indigo-400/50' : 'text-slate-400 hover:text-white'}`;
    }

    const crosshair = document.getElementById('gate-scanner-crosshair');
    const laser = document.getElementById('gate-scanner-laser');
    const tip = document.getElementById('gate-scanner-tip');
    if (crosshair) crosshair.classList.toggle('barcode-mode', isBc);
    if (laser) laser.classList.toggle('barcode-mode', isBc);
    if (tip) {
      tip.innerHTML = isBc
        ? 'High-speed Barcode mode active (encrypted bars) • Works upside-down &amp; under glare'
        : 'Works at any tilt angle &amp; glossy/reflective cards • Use <b>⚡ Auto</b> for non-stop Entry &amp; Exit';
    }

    window.showToast(`Switched to ${isBc ? 'Barcode Scanner' : 'QR Scanner'}`, 'info');
  }

  static switchMode(mode) {
    if (EntryExitScannerPage.currentMode === mode) return;
    EntryExitScannerPage.currentMode = mode;
    // Reset same-QR lock immediately so switching modes scans the current QR in <50ms
    EntryExitScannerPage.lastScannedPayload = null;
    EntryExitScannerPage.lastScanTimestamp = 0;
    EntryExitScannerPage.lockedKey = null;
    EntryExitScannerPage.lockedAt = 0;
    EntryExitScannerPage.qrSawMissingSince = 0;
    EntryExitScannerPage.queuedScan = null;

    const isAuto = mode === 'auto';
    const isEntry = mode === 'entry';

    const autoBtn = document.getElementById('scanner-mode-auto-btn');
    const entryBtn = document.getElementById('scanner-mode-entry-btn');
    const exitBtn = document.getElementById('scanner-mode-exit-btn');
    const currentBadge = document.getElementById('scanner-current-badge');

    if (autoBtn) {
      autoBtn.className = `py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${isAuto ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 ring-2 ring-blue-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
    }
    if (entryBtn && exitBtn) {
      entryBtn.className = `py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${isEntry ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
      exitBtn.className = `py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${(!isAuto && !isEntry) ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
    }

    if (currentBadge) {
      currentBadge.className = `font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${isAuto ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300' : isEntry ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}`;
      currentBadge.innerHTML = `<span>${isAuto ? '⚡ Mode: Auto Entry ↔ Exit' : isEntry ? '📥 Mode: Campus Entry' : '📤 Mode: Campus Exit'}</span>`;
    }

    const manualBtn = document.getElementById('scanner-manual-submit-btn');
    if (manualBtn) {
      manualBtn.className = `cr-btn text-xs px-4 py-2 font-black text-white cursor-pointer shrink-0 ${isAuto ? 'bg-blue-600 hover:bg-blue-500' : isEntry ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'}`;
      manualBtn.textContent = isAuto ? '⚡ Auto In/Out' : isEntry ? '🟢 Mark Entry' : '🔴 Mark Exit';
    }
    const mInput = document.getElementById('scanner-manual-input');
    const mSug = document.getElementById('scanner-manual-suggestions');
    if (mSug && !mSug.classList.contains('hidden') && mInput && mInput.value.trim() && typeof mInput.oninput === 'function') {
      mInput.oninput();
    }

    window.showToast(`Switched to ${isAuto ? 'Auto (Entry ↔ Exit)' : isEntry ? 'Campus Entry' : 'Campus Exit'} mode.`, 'info');

    // If a QR/Barcode was just in frame (<450ms), immediately scan it in the newly selected mode with 0ms camera wait!
    if (EntryExitScannerPage.lastVisibleQr && (Date.now() - EntryExitScannerPage.lastVisibleAt) < 450) {
      const heldQr = EntryExitScannerPage.lastVisibleQr;
      const fmt = EntryExitScannerPage.scanFormat || 'qr';
      if (EntryExitScannerPage.scanInFlight) {
        EntryExitScannerPage.queuedScan = { qrPayload: heldQr, scanType: mode, scanFormat: fmt };
      } else {
        EntryExitScannerPage.lastScannedPayload = `${fmt}:${mode}:${heldQr}`;
        EntryExitScannerPage.lastScanTimestamp = Date.now();
        EntryExitScannerPage.processScan(heldQr, mode, fmt);
      }
    }
  }

  static async bindManualControls() {
    const form = document.getElementById('scanner-manual-form');
    const input = document.getElementById('scanner-manual-input');
    const sugBox = document.getElementById('scanner-manual-suggestions');

    try {
      const res = await window.api.request('/api/drivers');
      EntryExitScannerPage.allPasses = res.drivers || [];
    } catch {}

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
            <span class="px-2 py-1 rounded-lg text-[10px] font-black shrink-0 ${EntryExitScannerPage.currentMode === 'auto' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300' : EntryExitScannerPage.currentMode === 'entry' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'}">
              ${EntryExitScannerPage.currentMode === 'auto' ? 'Auto In/Out' : EntryExitScannerPage.currentMode === 'entry' ? 'Mark Entry' : 'Mark Exit'}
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
          await EntryExitScannerPage.processScan(`CAMPUSRIDE:DRIVER:${id}`, null, 'qr');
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
          await EntryExitScannerPage.processScan(`CAMPUSRIDE:DRIVER:${matches[0].id}`, null, 'qr');
          return;
        }
        if (matches.length > 1) {
          renderSuggestions(matches);
          window.showToast('Multiple matches found — tap the exact Van or Staff below.', 'info');
          return;
        }

        // Direct fallback to backend lookup (e.g., if list wasn't loaded)
        await EntryExitScannerPage.processScan(`CAMPUSRIDE:DRIVER:${q}`, null, 'qr');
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
      scanFormat: EntryExitScannerPage.scanFormat,
      onDecode: (payload, fmt) => EntryExitScannerPage.handleScannedCode(payload, fmt),
      onNoMatch: () => EntryExitScannerPage.handleNoQrInFrame()
    });
    await EntryExitScannerPage.engine.start();
  }

  static handleNoQrInFrame() {
    if (!EntryExitScannerPage.lockedKey) return;
    if (!EntryExitScannerPage.qrSawMissingSince) {
      EntryExitScannerPage.qrSawMissingSince = Date.now();
      return;
    }
    const missingFor = Date.now() - EntryExitScannerPage.qrSawMissingSince;
    // In Auto mode: brief 80ms frame break unlocks next toggle immediately.
    // In Entry/Exit mode: requires QR to leave view >= 850ms AND >= 2.2s since last result so held passes never spam errors!
    const needAbsentMs = EntryExitScannerPage.currentMode === 'auto' ? 80 : 850;
    const needTotalMs = EntryExitScannerPage.currentMode === 'auto' ? 80 : 2200;
    if (missingFor >= needAbsentMs && (Date.now() - EntryExitScannerPage.lockedAt) >= needTotalMs) {
      EntryExitScannerPage.lockedKey = null;
      EntryExitScannerPage.qrSawMissingSince = 0;
    }
  }

  static handleScannedCode(payload, decodedFmt = null) {
    const now = Date.now();
    const mode = EntryExitScannerPage.currentMode;
    const fmt = decodedFmt || EntryExitScannerPage.scanFormat || 'qr';
    const scanKey = `${fmt}:${mode}:${payload}`;

    // Track latest visible pass in frame for 0ms instant Entry <-> Exit switch
    EntryExitScannerPage.lastVisibleQr = payload;
    EntryExitScannerPage.lastVisibleAt = now;
    EntryExitScannerPage.qrSawMissingSince = 0;

    // Smart continuous-scan protection:
    // - Different pass or switched mode: 0ms delay!
    // - Auto mode holding same pass still: alternates smoothly every 260ms (~0.2-0.5s total with network)!
    // - Entry/Exit mode: suppresses same-pass repeat & same-mode state-error spam until pass leaves frame or mode switches.
    if (scanKey === EntryExitScannerPage.lockedKey) {
      if (mode === 'auto' && (now - EntryExitScannerPage.lockedAt) >= 260) {
        EntryExitScannerPage.lockedKey = null;
      } else {
        return;
      }
    }

    if (scanKey === EntryExitScannerPage.lastScannedPayload && (now - EntryExitScannerPage.lastScanTimestamp) < 50) {
      return;
    }

    if (EntryExitScannerPage.scanInFlight) {
      // Queue if a DIFFERENT pass or switched mode appeared while current scan is finishing
      if (scanKey !== EntryExitScannerPage.activeScanKey) {
        EntryExitScannerPage.queuedScan = { qrPayload: payload, scanType: mode, scanFormat: fmt };
      }
      return;
    }

    EntryExitScannerPage.lastScannedPayload = scanKey;
    EntryExitScannerPage.lastScanTimestamp = now;

    return EntryExitScannerPage.processScan(payload, mode, fmt);
  }

  static async processScan(qrPayload, explicitMode = null, explicitFormat = null) {
    const mode = explicitMode || EntryExitScannerPage.currentMode;
    const fmt = explicitFormat || EntryExitScannerPage.scanFormat || 'qr';
    const scanKey = `${fmt}:${mode}:${qrPayload}`;
    const feedbackBox = document.getElementById('gate-scan-feedback');
    EntryExitScannerPage.scanInFlight = true;
    EntryExitScannerPage.activeScanKey = scanKey;

    try {
      const res = await window.api.request('/api/scanner/scan', {
        method: 'POST',
        body: JSON.stringify({ qrPayload, scanType: mode, scanFormat: fmt })
      });
      const recordedType = res.event_type || (mode === 'exit' ? 'exit' : 'entry');
      EntryExitScannerPage.lockedKey = scanKey;
      EntryExitScannerPage.lockedAt = Date.now();

      const timeStr = new Date(res.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      // Play audio feedback chime
      if (window.sounds) {
        if (recordedType === 'entry') window.sounds.playEntry();
        else window.sounds.playExit();
      }

      const autoDropNote = res.autoDroppedCount > 0 ? ` • 🏫 ${res.autoDroppedCount} student(s) auto-dropped at School` : '';
      window.showToast(`✅ ${recordedType.toUpperCase()} recorded: ${res.driver.label} (${res.driver.name})${autoDropNote}`, 'success');

      if (feedbackBox) {
        const isEntryRecorded = recordedType === 'entry';
        const isStaff = res.driver?.type === 'staff' || String(res.driver?.label || '').toLowerCase().startsWith('staff');
        const bottomMsg = isStaff
          ? (isEntryRecorded
              ? 'Staff marked inside campus. Gate entry logged.'
              : 'Staff marked outside campus. Alternation rule enforced.')
          : (isEntryRecorded
              ? `Van marked inside campus. Parents notified.${res.autoDroppedCount > 0 ? ` (${res.autoDroppedCount} student(s) automatically marked Dropped at School)` : ''}`
              : 'Van marked outside campus. Alternation rule enforced.');
        feedbackBox.className = `p-4 rounded-2xl border text-left text-xs space-y-1 block ${isEntryRecorded ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100 shadow-md shadow-emerald-500/10' : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-100 shadow-md shadow-rose-500/10'}`;
        feedbackBox.innerHTML = `
          <div class="font-bold text-sm flex items-center justify-between">
            <span class="flex items-center gap-1.5">
              <span>${isEntryRecorded ? '🟢' : '🔴'}</span>
              <span>${isEntryRecorded ? 'Campus Entry Verified' : 'Campus Exit Verified'}</span>
            </span>
            <span class="text-xs font-mono font-bold">${timeStr}</span>
          </div>
          <div class="font-bold text-base text-slate-900 dark:text-white pt-1">${res.driver.label} — ${res.driver.van_no}</div>
          <div class="text-xs">Operator: <b>${res.driver.name}</b></div>
          <div class="text-[11px] opacity-80 pt-0.5">
            ${bottomMsg}
          </div>
        `;
        try { feedbackBox.scrollIntoView({ behavior: 'auto', block: 'nearest' }); } catch {}
      }
    } catch (err) {
      // Suppress repeat error-spam while same QR stays held in the same mode!
      EntryExitScannerPage.lockedKey = scanKey;
      EntryExitScannerPage.lockedAt = Date.now();
      if (window.sounds) window.sounds.playError();
      window.showToast(err.message, 'error');
      if (feedbackBox) {
        const msgLower = String(err.message || '').toLowerCase();
        const suggestExit = msgLower.includes('already inside') || msgLower.includes('scan exit');
        const suggestEntry = msgLower.includes('no active entry') || msgLower.includes('scan entry');
        feedbackBox.className = 'p-4 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 text-left text-xs space-y-2 block shadow-sm';
        feedbackBox.innerHTML = `
          <div class="font-bold text-sm text-rose-600 flex items-center gap-1">
            <span>✕</span> <span>Scan Rejected</span>
          </div>
          <div>${err.message}</div>
          ${(suggestExit || suggestEntry) ? `
            <div class="flex flex-wrap gap-2 pt-1">
              <button type="button" id="quick-switch-opp-btn" class="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-bold text-[11px] cursor-pointer">
                ${suggestExit ? '🔴 Switch to Exit & Scan' : '🟢 Switch to Entry & Scan'}
              </button>
              <button type="button" id="quick-switch-auto-btn" class="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold text-[11px] cursor-pointer">
                ⚡ Use Auto (Entry ↔ Exit)
              </button>
            </div>
          ` : ''}
        `;
        const oppBtn = document.getElementById('quick-switch-opp-btn');
        if (oppBtn) {
          oppBtn.onclick = () => EntryExitScannerPage.switchMode(suggestExit ? 'exit' : 'entry');
        }
        const autoQuickBtn = document.getElementById('quick-switch-auto-btn');
        if (autoQuickBtn) {
          autoQuickBtn.onclick = () => EntryExitScannerPage.switchMode('auto');
        }
        try { feedbackBox.scrollIntoView({ behavior: 'auto', block: 'nearest' }); } catch {}
      }
    } finally {
      EntryExitScannerPage.scanInFlight = false;
      EntryExitScannerPage.activeScanKey = null;
      const nextQueued = EntryExitScannerPage.queuedScan;
      if (nextQueued) {
        EntryExitScannerPage.queuedScan = null;
        EntryExitScannerPage.lastScannedPayload = `${nextQueued.scanFormat || EntryExitScannerPage.scanFormat}:${nextQueued.scanType}:${nextQueued.qrPayload}`;
        EntryExitScannerPage.lastScanTimestamp = Date.now();
        await EntryExitScannerPage.processScan(nextQueued.qrPayload, nextQueued.scanType, nextQueued.scanFormat);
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
