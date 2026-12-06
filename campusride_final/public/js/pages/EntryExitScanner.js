// CampusRide — Gate Entry/Exit Pass Scanner (§7.4, §8.4)
// Always-on embedded camera with continuous scanning and zero-glitch mode toggling
class EntryExitScannerPage {
  static currentMode = 'entry'; // 'entry' | 'exit'
  static allPasses = [];
  static mediaStream = null;
  static isLoopRunning = false;
  static isCameraPaused = false;
  static lastScannedPayload = null;
  static lastScanTimestamp = 0;
  static animFrameId = null;
  static canvasElement = null;
  static canvasCtx = null;
  static barcodeDetector = null;

  static render() {
    const isEntry = EntryExitScannerPage.currentMode === 'entry';

    return `
      <div class="max-w-xl mx-auto px-4 py-5 space-y-4">
        
        <!-- Header & Back Navigation -->
        <div class="flex items-center justify-between">
          <button type="button" onclick="EntryExitScannerPage.cleanup(); window.goBack();" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
            <span class="text-base font-black">←</span> <span>Back</span>
          </button>
          <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">Gate Pass Station</span>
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
          <div class="flex items-center justify-between text-xs px-1">
            <span id="scanner-current-badge" class="font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${isEntry ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}">
              <span>${isEntry ? '📥 Mode: Campus Entry' : '📤 Mode: Campus Exit'}</span>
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
            <div class="scanner-crosshair"></div>
            <div class="scanner-laser"></div>

            <!-- Paused Screen Overlay (Hidden by default) -->
            <div id="scanner-paused-overlay" class="hidden absolute inset-0 bg-slate-900/90 backdrop-blur-sm flex flex-col items-center justify-center text-white space-y-3 p-4">
              <span class="text-4xl">⏸️</span>
              <div class="font-bold text-sm">Camera Stream Paused</div>
              <button type="button" id="resume-camera-overlay-btn" class="cr-btn cr-btn-primary text-xs py-2 px-4 rounded-xl font-bold">
                ▶️ Resume Camera
              </button>
            </div>
          </div>

          <!-- Controls: Manual Pause / Stop Camera -->
          <div class="flex items-center justify-between pt-1">
            <p class="text-[11px] text-slate-500 dark:text-slate-400 text-left">
              Camera stays active continuously across multiple passes.
            </p>
            <button type="button" id="toggle-camera-pause-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer select-none">
              ⏹️ Pause Camera
            </button>
          </div>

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
    const entryBtn = document.getElementById('scanner-mode-entry-btn');
    const exitBtn = document.getElementById('scanner-mode-exit-btn');
    const pauseBtn = document.getElementById('toggle-camera-pause-btn');
    const resumeOverlayBtn = document.getElementById('resume-camera-overlay-btn');

    // Smooth mode switching (Never closes or restarts the camera stream)
    if (entryBtn && exitBtn) {
      entryBtn.onclick = () => EntryExitScannerPage.switchMode('entry');
      exitBtn.onclick = () => EntryExitScannerPage.switchMode('exit');
    }

    // Manual pause/resume controls
    if (pauseBtn) {
      pauseBtn.onclick = () => EntryExitScannerPage.toggleCameraPause();
    }
    if (resumeOverlayBtn) {
      resumeOverlayBtn.onclick = () => EntryExitScannerPage.toggleCameraPause();
    }

    // Bind Manual Entry/Exit Form & Live Suggestions
    EntryExitScannerPage.bindManualControls();

    // Auto-start camera immediately when page opens
    await EntryExitScannerPage.startContinuousCamera();

    // Listen to hash change to clean up camera on navigate
    const handleHashChange = () => {
      EntryExitScannerPage.cleanup();
      window.removeEventListener('hashchange', handleHashChange);
    };
    window.addEventListener('hashchange', handleHashChange);
  }

  static switchMode(mode) {
    if (EntryExitScannerPage.currentMode === mode) return;
    EntryExitScannerPage.currentMode = mode;
    const isEntry = mode === 'entry';

    const entryBtn = document.getElementById('scanner-mode-entry-btn');
    const exitBtn = document.getElementById('scanner-mode-exit-btn');
    const currentBadge = document.getElementById('scanner-current-badge');

    if (entryBtn && exitBtn) {
      entryBtn.className = `py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${isEntry ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
      exitBtn.className = `py-3 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer select-none ${!isEntry ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
    }

    if (currentBadge) {
      currentBadge.className = `font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${isEntry ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}`;
      currentBadge.innerHTML = `<span>${isEntry ? '📥 Mode: Campus Entry' : '📤 Mode: Campus Exit'}</span>`;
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
          await EntryExitScannerPage.processScan(`CAMPUSRIDE:DRIVER:${id}`);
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
          await EntryExitScannerPage.processScan(`CAMPUSRIDE:DRIVER:${matches[0].id}`);
          return;
        }
        if (matches.length > 1) {
          renderSuggestions(matches);
          window.showToast('Multiple matches found — tap the exact Van or Staff below.', 'info');
          return;
        }

        // Direct fallback to backend lookup (e.g., if list wasn't loaded)
        await EntryExitScannerPage.processScan(`CAMPUSRIDE:DRIVER:${q}`);
      };
    }
  }

  static async startContinuousCamera() {
    const video = document.getElementById('gate-scanner-video');
    if (!video) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      window.showToast('Camera not supported by this browser.', 'error');
      return;
    }

    try {
      if (!EntryExitScannerPage.mediaStream) {
        EntryExitScannerPage.mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 640 } }
        });
      }
      video.srcObject = EntryExitScannerPage.mediaStream;
      await video.play();

      // Initialize detection loop
      EntryExitScannerPage.isLoopRunning = true;
      EntryExitScannerPage.isCameraPaused = false;

      // Off-screen canvas for frame capture
      if (!EntryExitScannerPage.canvasElement) {
        EntryExitScannerPage.canvasElement = document.createElement('canvas');
        EntryExitScannerPage.canvasCtx = EntryExitScannerPage.canvasElement.getContext('2d', { willReadFrequently: true });
      }

      if ('BarcodeDetector' in window) {
        try {
          EntryExitScannerPage.barcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch {}
      }

      EntryExitScannerPage.runScanLoop();
    } catch (err) {
      console.warn('Camera start error:', err.message);
      window.showToast('Camera access denied or unavailable: ' + err.message, 'error');
    }
  }

  static runScanLoop() {
    if (!EntryExitScannerPage.isLoopRunning) return;

    const nowMs = Date.now();
    if (EntryExitScannerPage._lastDecodeAt && (nowMs - EntryExitScannerPage._lastDecodeAt) < 160) {
      EntryExitScannerPage.animFrameId = requestAnimationFrame(() => EntryExitScannerPage.runScanLoop());
      return;
    }

    const video = document.getElementById('gate-scanner-video');
    if (!video || video.readyState < 2 || EntryExitScannerPage.isCameraPaused) {
      EntryExitScannerPage.animFrameId = requestAnimationFrame(() => EntryExitScannerPage.runScanLoop());
      return;
    }

    EntryExitScannerPage._lastDecodeAt = nowMs;
    const canvas = EntryExitScannerPage.canvasElement;
    const ctx = EntryExitScannerPage.canvasCtx;

    if (canvas && ctx && video.videoWidth > 0 && video.videoHeight > 0) {
      if (EntryExitScannerPage.barcodeDetector) {
        EntryExitScannerPage.barcodeDetector.detect(video).then(barcodes => {
          if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
            EntryExitScannerPage.handleScannedCode(barcodes[0].rawValue);
          }
        }).catch(() => {});
      } else if (window.jsQR) {
        const targetW = Math.min(480, video.videoWidth);
        const scale = targetW / video.videoWidth;
        canvas.width = targetW;
        canvas.height = Math.round(video.videoHeight * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        try {
          const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
          if (code && code.data) {
            EntryExitScannerPage.handleScannedCode(code.data);
          }
        } catch {}
      }
    }

    EntryExitScannerPage.animFrameId = requestAnimationFrame(() => EntryExitScannerPage.runScanLoop());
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
    EntryExitScannerPage.processScan(payload);
  }

  static async processScan(qrPayload) {
    const mode = EntryExitScannerPage.currentMode;
    const feedbackBox = document.getElementById('gate-scan-feedback');

    try {
      const res = await window.api.request('/api/scanner/scan', {
        method: 'POST',
        body: JSON.stringify({ qrPayload, scanType: mode })
      });

      const timeStr = new Date(res.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      // Play audio feedback chime
      if (window.sounds) {
        if (mode === 'entry') window.sounds.playEntry();
        else window.sounds.playExit();
      }

      window.showToast(`✅ ${mode.toUpperCase()} recorded: ${res.driver.label} (${res.driver.name})`, 'success');

      if (feedbackBox) {
        feedbackBox.className = `p-4 rounded-2xl border text-left text-xs space-y-1 block ${mode === 'entry' ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100 shadow-md shadow-emerald-500/10' : 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-700 text-rose-900 dark:text-rose-100 shadow-md shadow-rose-500/10'}`;
        feedbackBox.innerHTML = `
          <div class="font-bold text-sm flex items-center justify-between">
            <span class="flex items-center gap-1.5">
              <span>${mode === 'entry' ? '🟢' : '🔴'}</span>
              <span>${mode === 'entry' ? 'Campus Entry Verified' : 'Campus Exit Verified'}</span>
            </span>
            <span class="text-xs font-mono font-bold">${timeStr}</span>
          </div>
          <div class="font-bold text-base text-slate-900 dark:text-white pt-1">${res.driver.label} — ${res.driver.van_no}</div>
          <div class="text-xs">Operator: <b>${res.driver.name}</b></div>
          <div class="text-[11px] opacity-80 pt-0.5">
            ${mode === 'entry' ? 'Van marked inside campus. Parents notified.' : 'Van marked outside campus. Alternation rule enforced.'}
          </div>
        `;
        try { feedbackBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch {}
      }
    } catch (err) {
      window.showToast(err.message, 'error');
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
    EntryExitScannerPage.isCameraPaused = !EntryExitScannerPage.isCameraPaused;
    const overlay = document.getElementById('scanner-paused-overlay');
    const pauseBtn = document.getElementById('toggle-camera-pause-btn');

    if (EntryExitScannerPage.isCameraPaused) {
      if (overlay) overlay.classList.remove('hidden');
      if (pauseBtn) {
        pauseBtn.textContent = '▶️ Turn On Camera';
        pauseBtn.className = 'cr-btn cr-btn-primary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer';
      }
    } else {
      if (overlay) overlay.classList.add('hidden');
      if (pauseBtn) {
        pauseBtn.textContent = '⏹️ Pause Camera';
        pauseBtn.className = 'cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer';
      }
    }
  }

  static cleanup() {
    EntryExitScannerPage.isLoopRunning = false;
    if (EntryExitScannerPage.animFrameId) {
      cancelAnimationFrame(EntryExitScannerPage.animFrameId);
      EntryExitScannerPage.animFrameId = null;
    }
    if (EntryExitScannerPage.mediaStream) {
      EntryExitScannerPage.mediaStream.getTracks().forEach(t => t.stop());
      EntryExitScannerPage.mediaStream = null;
    }
  }
}

window.EntryExitScannerPage = EntryExitScannerPage;
