// CampusRide — High-Resolution Number Plate Scanner (ANPR)
// Supports Registered Vans/Staff (matched by plate) AND Unregistered/Visitor vehicles (autos, parent cars, guests)
class PlateScannerPage {
  static currentMode = 'entry'; // Default to Entry mode ('entry' | 'exit' | 'auto')
  static alarmEnabled = true;
  static preferredCameraId = null;
  static stream = null;
  static autoScanEnabled = true;
  static autoTimer = null;
  static isPaused = false;
  static isScanning = false;
  static cloudEnabled = false;
  static geminiEnabled = false;
  static cloudProvider = 'local';
  static scannerEngine = 'gemini'; // Gemini Vision (fastest cloud plate reader)
  static cvBlurrySince = 0;
  static zoomLevel = 1.0;
  static torchOn = false;
  static ocrWorker = null;
  static ocrLoadingPromise = null;
  static ocrReady = false;
  static candidateVotes = {}; // { plate: { count, firstAt } }
  static lastLoggedPlate = null;
  static lastLoggedAt = 0;
  static lastLoggedMode = null;
  static lastDupErrAt = 0;
  static lastCloudSample = null;
  static lastCloudCallAt = 0;
  static motionPendingAt = 0;

  // Official Indian RTO State / UT codes (prevents random background text from ever matching)
  static VALID_IN_STATES = new Set([
    'AP','AR','AS','BR','CG','CH','DD','DL','DN','GA','GJ','HP','HR','JH','JK',
    'KA','KL','LA','LD','MH','ML','MN','MP','MZ','NL','OD','OR','PB','PY','RJ',
    'SK','TN','TR','TS','UK','UP','WB','AN'
  ]);

  static render() {
    const m = PlateScannerPage.currentMode;
    const isAuto = m === 'auto';
    const isEntry = m === 'entry';
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const defaultDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const defaultTime = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

    return `
      <div class="max-w-xl mx-auto px-4 py-5 space-y-4">
        <!-- Header & Back -->
        <div class="flex items-center justify-between">
          <button type="button" onclick="PlateScannerPage.cleanup(); window.goBack();" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold transition shadow-sm border border-slate-200 dark:border-slate-700 cursor-pointer select-none">
            <span class="text-base font-black">←</span> <span>Back</span>
          </button>
          <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">ANPR Plate Station</span>
        </div>

        <!-- Mode Switcher: Auto (In/Out) | Entry | Exit -->
        <div class="cr-card p-2 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700">
          <div class="grid grid-cols-3 gap-1.5">
            <button type="button" id="plate-mode-auto-btn" class="py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${isAuto ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 ring-2 ring-blue-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>⚡</span><span>Auto (In/Out)</span>
            </button>
            <button type="button" id="plate-mode-entry-btn" class="py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${isEntry ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>🟢</span><span>Entry</span>
            </button>
            <button type="button" id="plate-mode-exit-btn" class="py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${(!isAuto && !isEntry) ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}">
              <span>🔴</span><span>Exit</span>
            </button>
          </div>
        </div>

        <!-- Scanner Engine Switcher: Gemini Vision vs Python Scanner (Works on PC + Mobile) -->
        <div class="cr-card p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
          <div class="grid grid-cols-2 gap-1.5">
            <button type="button" id="plate-engine-gemini-btn" class="py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${PlateScannerPage.scannerEngine === 'gemini' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}">
              <span>⚡</span><span>Gemini Vision</span>
            </button>
            <button type="button" id="plate-engine-python-btn" class="py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${PlateScannerPage.scannerEngine === 'python' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}">
              <span>🐍</span><span>Python Scanner</span>
            </button>
          </div>
        </div>

        <!-- High-Res Camera Card -->
        <div class="cr-card p-4 sm:p-5 space-y-3.5 text-center">
          <div class="flex items-center justify-between text-xs px-1 gap-2">
            <span id="plate-current-badge" class="font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${isAuto ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300' : isEntry ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}">
              <span>${isAuto ? '⚡ Auto Entry ↔ Exit' : isEntry ? '📥 Mode: Campus Entry' : '📤 Mode: Campus Exit'}</span>
            </span>
            <span id="plate-engine-status" class="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <span class="w-2 h-2 rounded-full bg-amber-400 animate-ping"></span>
              <span>Starting Camera & OCR...</span>
            </span>
          </div>

          <!-- Balanced Square Video Viewport (good distance & vertical framing, compact enough for mobile) -->
          <div class="relative rounded-2xl overflow-hidden bg-black mx-auto shadow-inner flex items-center justify-center" style="width:${window.CAMPUSRIDE_MOBILE_MODE ? '260px' : '300px'};height:${window.CAMPUSRIDE_MOBILE_MODE ? '260px' : '300px'};max-width:100%;">
            <video id="plate-scanner-video" class="w-full h-full object-cover transition-transform duration-200" autoplay playsinline muted></video>

            <!-- Full-Box Active Scan Border (plate can be anywhere inside the box) -->
            <div class="pointer-events-none absolute inset-2 border-2 border-amber-400/75 rounded-xl"></div>

            <!-- Paused Overlay -->
            <div id="plate-paused-overlay" class="hidden absolute inset-0 bg-slate-900/90 backdrop-blur-sm flex flex-col items-center justify-center text-white space-y-2 p-3">
              <span class="text-2xl">⏸️</span>
              <div class="font-bold text-xs">Camera Stream Paused</div>
              <button type="button" id="plate-resume-btn" class="cr-btn cr-btn-primary text-xs py-1.5 px-4 rounded-xl font-bold cursor-pointer">
                ▶️ Resume Camera
              </button>
            </div>
          </div>

          <!-- Camera Controls + Alarm On/Off Toggle -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex items-center gap-1.5 flex-wrap">
              <button type="button" id="plate-switch-cam-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-2.5 rounded-xl font-semibold cursor-pointer">
                🔄 Switch Cam
              </button>
              <button type="button" id="plate-zoom-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-2.5 rounded-xl font-semibold cursor-pointer">
                🔍 1.0x
              </button>
              <button type="button" id="plate-torch-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-2.5 rounded-xl font-semibold cursor-pointer">
                🔦 Auto
              </button>
              <button type="button" id="plate-alarm-toggle-btn" class="cr-btn ${PlateScannerPage.alarmEnabled ? 'bg-rose-600 text-white font-bold shadow-sm' : 'cr-btn-secondary font-semibold'} text-xs py-1.5 px-2.5 rounded-xl cursor-pointer" title="Toggle blurry-plate alarm sound">
                ${PlateScannerPage.alarmEnabled ? '🚨 Alarm: ON' : '🔕 Alarm: OFF'}
              </button>
            </div>
            <button type="button" id="plate-pause-btn" class="cr-btn cr-btn-secondary text-xs py-1.5 px-2.5 rounded-xl font-semibold cursor-pointer">
              ⏹️ Pause
            </button>
          </div>

          <!-- Connected USB / Phone Camera Selector -->
          <div id="plate-camera-selector-row" class="hidden flex items-center gap-2 text-left bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2">
            <span class="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">📹 Camera:</span>
            <select id="plate-camera-select" class="flex-1 bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 outline-none cursor-pointer truncate"></select>
          </div>

          <div class="text-[11px] text-slate-400">
            Reads both <b>Registered Vans/Staff</b> (with name) and <b>Unregistered Autos / Parent Cars</b> (as Visitor).
          </div>

          <!-- Live OCR / Feedback Banner -->
          <div id="plate-scan-feedback" class="hidden p-4 rounded-2xl border text-left text-xs space-y-1 transition duration-200"></div>
        </div>

        <!-- Manual Number Plate Entry (with editable Date & Time) -->
        <div class="cr-card p-4 space-y-3 text-left">
          <div class="flex items-center justify-between">
            <div class="font-black text-xs text-slate-800 dark:text-white flex items-center gap-1.5">
              <span>⌨️</span><span>Manual Plate Entry (Fallback for Blurry Plates)</span>
            </div>
            <button type="button" id="plate-ring-alarm-btn" class="px-2.5 py-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer">
              🚨 Ring Alarm
            </button>
          </div>

          <form id="plate-manual-form" class="space-y-2.5">
            <div class="flex gap-2">
              <input type="text" id="plate-manual-input" required maxlength="14" autocomplete="off"
                class="cr-input flex-1 font-mono font-black uppercase tracking-wider text-sm"
                placeholder="e.g. MH12AB1234" />
              <button type="submit" id="plate-manual-submit-btn" class="cr-btn cr-btn-primary px-4 text-xs font-black shrink-0 cursor-pointer">
                Log Plate
              </button>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Date</label>
                <input type="date" id="plate-manual-date" value="${defaultDate}" class="cr-input text-xs py-1.5 w-full" />
              </div>
              <div>
                <label class="block text-[10px] font-bold text-slate-500 mb-0.5">Time</label>
                <input type="time" id="plate-manual-time" value="${defaultTime}" class="cr-input text-xs py-1.5 w-full" />
              </div>
            </div>
          </form>
        </div>
      </div>
    `;
  }

  static setLiveReadout() {
    // Removed overlay text inside camera box per user preference
  }

  static normalizePlate(str) {
    return String(str || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  static extractIndianPlateCandidate(rawText) {
    const cleaned = String(rawText || '')
      .toUpperCase()
      .replace(/\bIND\b/g, ' ')
      .replace(/[^A-Z0-9\s]/g, ' ');
    const compact = cleaned.replace(/\s+/g, '');
    if (!compact || compact.length < 7) return { plate: null, valid: false, raw: compact };

    // Strict Indian HSRP / 2-line / BH series patterns with REAL Indian State Code check
    const matches = compact.match(/[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}/g) || [];
    for (const m of matches) {
      if (PlateScannerPage.VALID_IN_STATES.has(m.slice(0, 2))) {
        return { plate: m, valid: true, raw: compact };
      }
    }

    const bhMatches = compact.match(/[0-9]{2}BH[0-9]{4}[A-Z]{1,2}/g) || [];
    if (bhMatches.length > 0) {
      return { plate: bhMatches[0], valid: true, raw: compact };
    }

    return { plate: null, valid: false, raw: compact };
  }

  static async ensureOcrWorker() {
    if (PlateScannerPage.ocrWorker) return PlateScannerPage.ocrWorker;
    if (PlateScannerPage.ocrLoadingPromise) return PlateScannerPage.ocrLoadingPromise;

    PlateScannerPage.ocrLoadingPromise = (async () => {
      PlateScannerPage.setLiveReadout('⏳ Loading Plate OCR...');
      if (!window.Tesseract) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          s.onload = resolve;
          s.onerror = () => reject(new Error('Could not load Tesseract OCR script.'));
          document.head.appendChild(s);
        });
      }
      const worker = await window.Tesseract.createWorker('eng', 1, {
        logger: () => {}
      });
      await worker.setParameters({
        tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 \n',
        tessedit_pageseg_mode: '6'
      });
      PlateScannerPage.ocrWorker = worker;
      PlateScannerPage.ocrReady = true;
      PlateScannerPage.setLiveReadout('👁️ Hold plate steady inside box...');
      const statusEl = document.getElementById('plate-engine-status');
      if (statusEl) {
        const modeText = (PlateScannerPage.scannerEngine === 'cloud' && PlateScannerPage.cloudEnabled)
          ? 'HD Cam + Cloud AI Ready'
          : 'HD Cam + Custom CV Ready';
        statusEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span><span>${modeText}</span>`;
      }
      return worker;
    })().catch((err) => {
      PlateScannerPage.ocrLoadingPromise = null;
      PlateScannerPage.setLiveReadout('⚠️ OCR offline — use Scan Now / Manual');
      throw err;
    });
    return PlateScannerPage.ocrLoadingPromise;
  }

  static capturePlateRoi(videoEl) {
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return null;
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;

    // Capture the ENTIRE visible square camera box (so a plate anywhere inside the box is scanned!)
    const z = Math.max(1, Math.min(8, Number(PlateScannerPage.zoomLevel) || 1));
    const visibleSide = Math.min(vw, vh);
    const cloudW = Math.max(160, Math.round(visibleSide / z));
    const cloudH = Math.max(160, Math.round(visibleSide / z));
    const cloudX = Math.round((vw - cloudW) / 2);
    const cloudY = Math.round((vh - cloudH) / 2);
    const targetSize = 384;
    const cloudCanvas = document.createElement('canvas');
    cloudCanvas.width = targetSize;
    cloudCanvas.height = targetSize;
    cloudCanvas.getContext('2d').drawImage(videoEl, cloudX, cloudY, cloudW, cloudH, 0, 0, targetSize, targetSize);
    const snapshotJpeg = cloudCanvas.toDataURL('image/jpeg', 0.56);

    // Crop to horizontal plate guide box (78% width x 38% height) for local OCR
    const cropW = Math.round(vw * 0.78);
    const cropH = Math.round(vh * 0.38);
    const cropX = Math.round((vw - cropW) / 2);
    const cropY = Math.round((vh - cropH) / 2);

    const outW = 640;
    const outH = Math.round((outW / cropW) * cropH);

    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = outW;
    rawCanvas.height = outH;
    const rawCtx = rawCanvas.getContext('2d');
    rawCtx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

    // Otsu adaptive binarization + white border padding for much cleaner local Tesseract OCR
    const pad = 20;
    const ocrCanvas = document.createElement('canvas');
    ocrCanvas.width = outW + pad * 2;
    ocrCanvas.height = outH + pad * 2;
    const ctx = ocrCanvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
    ctx.drawImage(rawCanvas, pad, pad);

    try {
      const imgData = ctx.getImageData(pad, pad, outW, outH);
      const d = imgData.data;
      const hist = new Array(256).fill(0);
      const grays = new Uint8Array(outW * outH);
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        grays[p] = g;
        hist[g]++;
      }
      // Compute Otsu threshold
      const total = outW * outH;
      let sum = 0;
      for (let t = 0; t < 256; t++) sum += t * hist[t];
      let sumB = 0, wB = 0, maxVar = 0, threshold = 128;
      for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = total - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const v = wB * wF * (mB - mF) * (mB - mF);
        if (v > maxVar) {
          maxVar = v;
          threshold = t;
        }
      }
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        const val = grays[p] > threshold ? 255 : 0;
        d[i] = d[i + 1] = d[i + 2] = val;
      }
      ctx.putImageData(imgData, pad, pad);
    } catch {}

    return { ocrCanvas, fullCanvas: cloudCanvas, snapshotJpeg };
  }

  static triggerBlurryAlarm(reasonMsg, forceRing = false) {
    if (PlateScannerPage.alarmEnabled || forceRing) {
      try {
        if (window.sounds) {
          if (typeof window.sounds.init === 'function') window.sounds.init();
          if (typeof window.sounds.playSkipAlarm === 'function') {
            window.sounds.playSkipAlarm(4500);
          } else if (typeof window.sounds.playError === 'function') {
            window.sounds.playError();
          }
        }
      } catch {}
    }
    PlateScannerPage.showFeedback('blurry', {
      title: 'Blurry / Unreadable Plate — Use Manual Entry',
      detail: reasonMsg || 'Number plate was detected but could not be read clearly. Please type it below.'
    });
    const manualInput = document.getElementById('plate-manual-input');
    if (manualInput) manualInput.focus();
  }

  static showFeedback(kind, data) {
    const el = document.getElementById('plate-scan-feedback');
    if (!el) return;
    el.classList.remove('hidden');
    if (kind === 'success') {
      const isEntry = data.event_type === 'entry';
      const isVisitor = data.registered === false;
      el.className = `p-4 rounded-2xl border text-left text-xs space-y-1 ${isEntry ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200' : 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'}`;
      el.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <span class="font-black text-sm">${isEntry ? '🟢 ENTRY LOGGED' : '🔴 EXIT LOGGED'} — ${data.plate}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-black ${isVisitor ? 'bg-amber-200 text-amber-900' : 'bg-emerald-200 text-emerald-900'}">
            ${isVisitor ? '🚗 VISITOR' : `✅ ${data.driver.label}`}
          </span>
        </div>
        <div class="font-semibold">${isVisitor ? 'Unregistered / Visitor Vehicle logged normally.' : `${data.driver.name || data.driver.label} — Parents notified.`}</div>
        <div class="text-[11px] opacity-75">${new Date(data.timestamp).toLocaleTimeString()} • Source: ${data.source || 'Camera'}</div>
      `;
    } else if (kind === 'blurry') {
      el.className = 'p-4 rounded-2xl border text-left text-xs space-y-1 bg-rose-50 dark:bg-rose-950/50 border-rose-400 dark:border-rose-800 text-rose-900 dark:text-rose-200';
      el.innerHTML = `
        <div class="font-black text-sm">🚨 ${data.title}</div>
        <div>${data.detail}</div>
      `;
    } else {
      el.className = 'p-4 rounded-2xl border text-left text-xs space-y-1 bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200';
      el.innerHTML = `<div class="font-bold">${data.title || 'Notice'}</div><div>${data.detail || ''}</div>`;
    }
  }

  static async submitPlate(plateText, { isManual = false, manualTimestamp = null, imageBase64 = null, snapshot = null, engine = null } = {}) {
    try {
      const res = await window.api.request('/api/scanner/plate-scan', {
        method: 'POST',
        body: JSON.stringify({
          detectedPlate: plateText,
          imageBase64,
          snapshot,
          scanType: PlateScannerPage.currentMode,
          engine: engine || PlateScannerPage.scannerEngine || 'cloud',
          isManual,
          manualTimestamp
        })
      });
      // Empty frame / no plate in camera view (or gentle Gemini RPM backoff): stay silent!
      if (res && res.rateLimited) {
        PlateScannerPage.lastCloudCallAt = Date.now() + 1800;
        return null;
      }
      if (res && res.noPlate) {
        return null;
      }
      // Reset motion baseline on successful Auto (In/Out) log so sudden Exit triggers in 0.2s
      if (PlateScannerPage.currentMode === 'auto') {
        PlateScannerPage.lastCloudSample = null;
      }
      const nowMs = Date.now();
      const samePlateRecent = PlateScannerPage.lastLoggedPlate === res.plate &&
        PlateScannerPage.lastLoggedMode === PlateScannerPage.currentMode;

      if (window.sounds) {
        if (typeof window.sounds.init === 'function') window.sounds.init();
        if (res.event_type === 'entry') window.sounds.playEntry();
        else window.sounds.playExit();
      }
      PlateScannerPage.lastLoggedPlate = res.plate;
      PlateScannerPage.lastLoggedAt = nowMs;
      PlateScannerPage.lastLoggedMode = PlateScannerPage.currentMode;
      PlateScannerPage.candidateVotes = {};
      PlateScannerPage.showFeedback('success', res);
      window.showToast(`${res.plate} — ${res.event_type.toUpperCase()} (${res.registered ? res.driver.label : 'Visitor'})`, 'success');
      return res;
    } catch (err) {
      if (window.CampusRideOffline && window.CampusRideOffline.isNetworkError(err)) {
        if (isManual && plateText) {
          const mode = PlateScannerPage.currentMode === 'exit' ? 'exit' : 'entry';
          const offlineIso = manualTimestamp || new Date().toISOString();
          window.CampusRideOffline.enqueueScan('/api/scanner/plate-scan', {
            detectedPlate: plateText,
            scanType: mode,
            isManual: true,
            manualTimestamp: offlineIso
          }, { plate: plateText });
          if (window.sounds) {
            if (typeof window.sounds.init === 'function') window.sounds.init();
            if (mode === 'entry') window.sounds.playEntry();
            else window.sounds.playExit();
          }
          PlateScannerPage.showFeedback('success', {
            event_type: mode,
            registered: false,
            plate: plateText,
            driver: { label: plateText, name: 'Saved Offline (Will Auto-Sync)' },
            timestamp: offlineIso,
            source: 'Offline Queue'
          });
          window.showToast(`📴 ${plateText} saved offline — will sync when online`, 'success');
        }
        return null;
      }
      if (err.quotaExceeded || err.status === 429) {
        PlateScannerPage.scannerEngine = 'cv';
        const cloudBtn = document.getElementById('plate-engine-cloud-btn');
        const cvBtn = document.getElementById('plate-engine-cv-btn');
        if (cloudBtn) cloudBtn.className = 'py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer select-none text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800';
        if (cvBtn) cvBtn.className = 'py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer select-none bg-emerald-600 text-white shadow-md';
        PlateScannerPage.ensureOcrWorker().catch(() => {});
        window.showToast('Cloud AI limit reached — switched to Custom CV (Unlimited)!', 'info');
        return null;
      }
      if (err.blurry || err.plateDetected) {
        PlateScannerPage.triggerBlurryAlarm(err.message);
      } else {
        const nowErr = Date.now();
        const isAlreadyErr = /already inside|no active entry/i.test(String(err.message || ''));
        // Grace period: wait 2.5s after logging before showing "already entered/exited", and don't spam faster than every 2.5s
        if (isAlreadyErr && PlateScannerPage.lastLoggedPlate && PlateScannerPage.lastLoggedMode === PlateScannerPage.currentMode) {
          if ((nowErr - PlateScannerPage.lastLoggedAt) < 2500) {
            return null;
          }
          if ((nowErr - PlateScannerPage.lastDupErrAt) < 2500) {
            return null;
          }
          PlateScannerPage.lastDupErrAt = nowErr;
        }
        if (window.sounds) {
          if (typeof window.sounds.init === 'function') window.sounds.init();
          window.sounds.playError();
        }
        PlateScannerPage.showFeedback('error', { title: 'Scan Notice', detail: err.message });
        window.showToast(err.message, 'error');
      }
      return null;
    }
  }

  static getMotionSample(videoEl) {
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return null;
    const w = 64, h = 36;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(videoEl, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
      gray[p] = (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10;
    }
    return gray;
  }

  static computeFrameDiff(a, b) {
    if (!a || !b || a.length !== b.length) return 999;
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      sum += Math.abs(a[i] - b[i]);
    }
    return sum / a.length;
  }

  static async scanFrame(isManualTrigger = false) {
    if (PlateScannerPage.isPaused) return;
    if (!isManualTrigger && PlateScannerPage.isScanning) return;
    const video = document.getElementById('plate-scanner-video');
    if (!video || !video.videoWidth) {
      if (isManualTrigger) window.showToast('Camera is still starting — wait 1 second and tap again.', 'info');
      return;
    }

    PlateScannerPage.isScanning = true;
    try {
      const roi = PlateScannerPage.capturePlateRoi(video);
      if (!roi) return;

      if (PlateScannerPage.scannerEngine === 'python') {
        const nowPy = Date.now();
        const postLogWaitPy = PlateScannerPage.currentMode === 'auto' ? 180 : 250;
        if (!isManualTrigger && PlateScannerPage.lastLoggedPlate && PlateScannerPage.lastLoggedMode === PlateScannerPage.currentMode && (nowPy - PlateScannerPage.lastLoggedAt) < postLogWaitPy) {
          return;
        }
        // Try local PC port 5055 first; if not on PC (e.g. mobile phone), seamlessly relay through Render Python Bridge!
        let handledLocal = false;
        const isLocalPc = !Boolean(window.CAMPUSRIDE_MOBILE_MODE || window.CampusRideAndroid || /android|iphone|ipad/i.test(navigator.userAgent || ''));
        if (isLocalPc) {
          try {
            const pyRes = await fetch('http://127.0.0.1:5055/scan', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ imageBase64: roi.snapshotJpeg }),
              signal: AbortSignal.timeout(1500)
            });
            const pyData = await pyRes.json().catch(() => ({}));
            handledLocal = true;
            if (pyData && pyData.ok && pyData.plate) {
              PlateScannerPage.cvBlurrySince = 0;
              const conf = Number(pyData.confidence || 0);
              if (isManualTrigger || conf >= 0.92) {
                PlateScannerPage.candidateVotes = {};
                await PlateScannerPage.submitPlate(pyData.plate, { snapshot: roi.snapshotJpeg });
              } else {
                const prev = PlateScannerPage.candidateVotes[pyData.plate];
                if (!prev || (nowPy - prev.firstAt) > 1500) {
                  PlateScannerPage.candidateVotes[pyData.plate] = { count: 1, firstAt: nowPy };
                } else {
                  prev.count += 1;
                  if (prev.count >= 2) {
                    PlateScannerPage.candidateVotes = {};
                    await PlateScannerPage.submitPlate(pyData.plate, { snapshot: roi.snapshotJpeg });
                  }
                }
              }
            } else if (pyData && pyData.blurry) {
              if (!PlateScannerPage.cvBlurrySince) PlateScannerPage.cvBlurrySince = nowPy;
              else if ((nowPy - PlateScannerPage.cvBlurrySince) > 1500) {
                PlateScannerPage.cvBlurrySince = nowPy;
                PlateScannerPage.triggerBlurryAlarm('Plate detected but blurry — use Manual Entry.');
              }
            } else {
              PlateScannerPage.cvBlurrySince = 0;
            }
          } catch {}
        }
        if (handledLocal) return;
        // Mobile / Remote fallback -> Render server forwards to PC's Python Scanner tunnel (384x384 matches YOLO native size)
        const sample = PlateScannerPage.getMotionSample(video);
        if (!sample) return;
        const elapsed = nowPy - PlateScannerPage.lastCloudCallAt;
        if (elapsed < 80) return;
        if (PlateScannerPage.lastCloudSample) {
          const diff = PlateScannerPage.computeFrameDiff(PlateScannerPage.lastCloudSample, sample);
          if (diff < 2.2 && elapsed < 450) return;
        }
        PlateScannerPage.lastCloudSample = sample;
        PlateScannerPage.lastCloudCallAt = nowPy;
        await PlateScannerPage.submitPlate('', {
          isManual: false,
          imageBase64: roi.snapshotJpeg,
          snapshot: roi.snapshotJpeg,
          silentOnBlurry: !isManualTrigger,
          engine: 'python'
        });
        return;
      }

      const useCloudApi = (PlateScannerPage.scannerEngine === 'gemini') || (PlateScannerPage.scannerEngine === 'cloud' && PlateScannerPage.cloudEnabled);
      if (useCloudApi) {
        if (!isManualTrigger) {
          const nowMs = Date.now();
          // Ultra-fast 0.2s-0.25s turnaround for immediate Entry -> Exit
          const postLogWaitMs = PlateScannerPage.currentMode === 'auto' ? 180 : 250;
          if (PlateScannerPage.lastLoggedPlate && PlateScannerPage.lastLoggedMode === PlateScannerPage.currentMode && (nowMs - PlateScannerPage.lastLoggedAt) < postLogWaitMs) {
            return;
          }
          const sample = PlateScannerPage.getMotionSample(video);
          if (!sample) return;
          const isGemini = PlateScannerPage.scannerEngine === 'gemini';
          const elapsed = nowMs - PlateScannerPage.lastCloudCallAt;
          if (elapsed < 100) return;

          if (PlateScannerPage.lastCloudSample) {
            const diff = PlateScannerPage.computeFrameDiff(PlateScannerPage.lastCloudSample, sample);
            // Skip only when camera is completely static (< 3.2 diff) to avoid empty-gate 429s
            if (diff < 3.2 && elapsed < 1200) {
              return;
            }
          }
          PlateScannerPage.lastCloudSample = sample;
          PlateScannerPage.lastCloudCallAt = nowMs;
        }

        const capBtn = document.getElementById('plate-capture-now-btn');
        if (isManualTrigger && capBtn) { capBtn.disabled = true; capBtn.innerHTML = '<span>⏳</span><span>Reading Plate...</span>'; }
        PlateScannerPage.setLiveReadout('☁️ Auto-reading plate...');
        await PlateScannerPage.submitPlate('', {
          isManual: false,
          imageBase64: roi.snapshotJpeg,
          snapshot: roi.snapshotJpeg,
          silentOnBlurry: !isManualTrigger,
          engine: PlateScannerPage.scannerEngine
        });
        if (isManualTrigger && capBtn) { capBtn.disabled = false; capBtn.innerHTML = '<span>📸</span><span>Scan Plate Now</span>'; }
        return;
      }

      // Custom Computer Vision ANPR Engine (CampusRideCV — unlimited, zero external API)
      const nowCv = Date.now();
      const postLogWaitCv = PlateScannerPage.currentMode === 'auto' ? 250 : 350;
      if (!isManualTrigger && PlateScannerPage.lastLoggedPlate && PlateScannerPage.lastLoggedMode === PlateScannerPage.currentMode && (nowCv - PlateScannerPage.lastLoggedAt) < postLogWaitCv) {
        return;
      }

      const worker = await PlateScannerPage.ensureOcrWorker();
      let plate = null;
      let conf = 0;
      let strongPlateVisible = false;

      if (window.CampusRideCV && typeof window.CampusRideCV.detectAndRecognize === 'function') {
        const cvRes = await window.CampusRideCV.detectAndRecognize(roi.fullCanvas, worker);
        plate = cvRes.plate;
        conf = cvRes.confidence || 0;
        strongPlateVisible = Boolean(cvRes.strongPlateVisible);
      } else {
        const result = await worker.recognize(roi.ocrCanvas);
        const rawText = result && result.data ? result.data.text : '';
        conf = result && result.data ? (Number(result.data.confidence) || 0) : 0;
        const parsed = PlateScannerPage.extractIndianPlateCandidate(rawText);
        plate = parsed.valid ? parsed.plate : null;
      }

      if (!plate || conf < 18) {
        if (strongPlateVisible) {
          if (!PlateScannerPage.cvBlurrySince) PlateScannerPage.cvBlurrySince = nowCv;
          else if ((nowCv - PlateScannerPage.cvBlurrySince) > 2200) {
            PlateScannerPage.cvBlurrySince = nowCv;
            PlateScannerPage.triggerBlurryAlarm('Plate detected in box but too blurry to read. Please use Manual Entry.');
          }
        } else {
          PlateScannerPage.cvBlurrySince = 0;
        }
        if (isManualTrigger) {
          PlateScannerPage.triggerBlurryAlarm('Could not confirm plate clearly. Please verify or enter manually below.');
        }
        return;
      }

      PlateScannerPage.cvBlurrySince = 0;

      if (isManualTrigger || conf >= 58) {
        await PlateScannerPage.submitPlate(plate, { snapshot: roi.snapshotJpeg });
        return;
      }

      // Fast 2-frame consensus within 2.5s for medium-confidence CV reads
      const prev = PlateScannerPage.candidateVotes[plate];
      if (!prev || (nowCv - prev.firstAt) > 2500) {
        PlateScannerPage.candidateVotes[plate] = { count: 1, firstAt: nowCv };
      } else {
        prev.count += 1;
        if (prev.count >= 2) {
          PlateScannerPage.candidateVotes = {};
          await PlateScannerPage.submitPlate(plate, { snapshot: roi.snapshotJpeg });
        }
      }
    } catch (e) {
      if (isManualTrigger) PlateScannerPage.triggerBlurryAlarm(e.message);
    } finally {
      PlateScannerPage.isScanning = false;
    }
  }

  static scheduleAutoLoop() {
    if (PlateScannerPage.autoTimer) {
      clearTimeout(PlateScannerPage.autoTimer);
      PlateScannerPage.autoTimer = null;
    }
    if (!PlateScannerPage.autoScanEnabled || !PlateScannerPage.stream) return;
    PlateScannerPage.autoTimer = setTimeout(async () => {
      await PlateScannerPage.scanFrame(false);
      PlateScannerPage.scheduleAutoLoop();
    }, (PlateScannerPage.scannerEngine === 'cloud' && PlateScannerPage.cloudEnabled) ? 100 : 180);
  }

  static async startCamera(deviceId = null) {
    PlateScannerPage.stopCamera();
    const video = document.getElementById('plate-scanner-video');
    const statusEl = document.getElementById('plate-engine-status');
    if (!video) return;

    try {
      const constraints = {
        audio: false,
        video: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
          width: { ideal: 1920 },
          height: { ideal: 1080 }
        }
      };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      PlateScannerPage.stream = stream;
      video.srcObject = stream;
      await video.play().catch(() => {});

      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const cams = devices.filter(d => d.kind === 'videoinput');
      const selRow = document.getElementById('plate-camera-selector-row');
      const sel = document.getElementById('plate-camera-select');
      if (selRow && sel && cams.length > 0) {
        selRow.classList.remove('hidden');
        const activeId = stream.getVideoTracks()[0]?.getSettings()?.deviceId || '';
        sel.innerHTML = cams.map((c, i) => `<option value="${c.deviceId}" ${c.deviceId === activeId ? 'selected' : ''}>${c.label || `Camera ${i + 1}`}</option>`).join('');
      }

      if (statusEl) {
        statusEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span><span>HD Cam + Gemini Vision Ready</span>`;
      }
      PlateScannerPage.scheduleAutoLoop();
    } catch (err) {
      if (statusEl) {
        statusEl.innerHTML = `<span class="text-rose-500">Camera unavailable — use Manual Entry</span>`;
      }
      PlateScannerPage.setLiveReadout('⚠️ Camera unavailable — use Manual Entry below');
    }
  }

  static stopCamera() {
    if (PlateScannerPage.autoTimer) {
      clearTimeout(PlateScannerPage.autoTimer);
      PlateScannerPage.autoTimer = null;
    }
    if (PlateScannerPage.stream) {
      PlateScannerPage.stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
      PlateScannerPage.stream = null;
    }
  }

  static cleanup() {
    PlateScannerPage.stopCamera();
    PlateScannerPage.isPaused = false;
    PlateScannerPage.isScanning = false;
    PlateScannerPage.candidateVotes = {};
    PlateScannerPage.lastCloudSample = null;
    PlateScannerPage.motionPendingAt = 0;
  }

  static async attachEvents() {
    PlateScannerPage.cleanup();
    try {
      const st = await window.api.request('/api/scanner/anpr-status').catch(() => ({ cloudEnabled: false, geminiEnabled: false, provider: 'local' }));
      PlateScannerPage.cloudEnabled = Boolean(st && st.cloudEnabled);
      PlateScannerPage.geminiEnabled = Boolean(st && st.geminiEnabled);
      PlateScannerPage.cloudProvider = (st && st.provider) || 'local';
      const cvBtn = document.getElementById('plate-engine-cv-btn');
      if (cvBtn) {
        cvBtn.innerHTML = '<span>⚡</span><span>Gemini Vision</span>';
      }
    } catch {}

    // Unlock WebAudio on any tap/click so alarm sound always rings reliably on mobile & PC
    const unlockAudio = () => {
      try { if (window.sounds && typeof window.sounds.init === 'function') window.sounds.init(); } catch {}
    };
    document.addEventListener('pointerdown', unlockAudio, { once: true });

    PlateScannerPage.scannerEngine = 'gemini';
    PlateScannerPage.autoScanEnabled = true;
    PlateScannerPage.setLiveReadout('⚡ Gemini Vision Active — show vehicle plate');
    await PlateScannerPage.startCamera(PlateScannerPage.preferredCameraId);

    const setEngine = async (eng) => {
      PlateScannerPage.scannerEngine = eng;
      PlateScannerPage.cvBlurrySince = 0;
      const gBtn = document.getElementById('plate-engine-gemini-btn');
      const pBtn = document.getElementById('plate-engine-python-btn');
      if (gBtn) gBtn.className = `py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${eng === 'gemini' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
      if (pBtn) pBtn.className = `py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${eng === 'python' ? 'bg-indigo-600 text-white shadow-md' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
      const statusEl = document.getElementById('plate-engine-status');
      if (eng === 'python') {
        if (statusEl) statusEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span><span>HD Cam + Python Scanner Ready</span>`;
      } else {
        if (statusEl) statusEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span><span>HD Cam + Gemini Vision Ready</span>`;
      }
    };
    const gEngBtn = document.getElementById('plate-engine-gemini-btn');
    const pEngBtn = document.getElementById('plate-engine-python-btn');
    if (gEngBtn) gEngBtn.onclick = () => setEngine('gemini');
    if (pEngBtn) pEngBtn.onclick = () => setEngine('python');

    // Mode buttons
    const setMode = (mode) => {
      PlateScannerPage.currentMode = mode;
      const badge = document.getElementById('plate-current-badge');
      const autoBtn = document.getElementById('plate-mode-auto-btn');
      const entryBtn = document.getElementById('plate-mode-entry-btn');
      const exitBtn = document.getElementById('plate-mode-exit-btn');
      if (autoBtn) autoBtn.className = `py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${mode === 'auto' ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30 ring-2 ring-blue-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
      if (entryBtn) entryBtn.className = `py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${mode === 'entry' ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 ring-2 ring-emerald-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
      if (exitBtn) exitBtn.className = `py-3 px-2 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition cursor-pointer select-none ${mode === 'exit' ? 'bg-rose-600 text-white shadow-lg shadow-rose-600/30 ring-2 ring-rose-400/50' : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'}`;
      if (badge) {
        badge.className = `font-bold inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${mode === 'auto' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300' : mode === 'entry' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-950/80 dark:text-rose-300'}`;
        badge.innerHTML = `<span>${mode === 'auto' ? '⚡ Auto Entry ↔ Exit' : mode === 'entry' ? '📥 Mode: Campus Entry' : '📤 Mode: Campus Exit'}</span>`;
      }
    };
    document.getElementById('plate-mode-auto-btn').onclick = () => setMode('auto');
    document.getElementById('plate-mode-entry-btn').onclick = () => setMode('entry');
    document.getElementById('plate-mode-exit-btn').onclick = () => setMode('exit');

    const alarmBtn = document.getElementById('plate-alarm-toggle-btn');
    if (alarmBtn) {
      alarmBtn.onclick = () => {
        PlateScannerPage.alarmEnabled = !PlateScannerPage.alarmEnabled;
        alarmBtn.className = `cr-btn ${PlateScannerPage.alarmEnabled ? 'bg-rose-600 text-white font-bold shadow-sm' : 'cr-btn-secondary font-semibold'} text-xs py-1.5 px-2.5 rounded-xl cursor-pointer`;
        alarmBtn.textContent = PlateScannerPage.alarmEnabled ? '🚨 Alarm: ON' : '🔕 Alarm: OFF';
        if (!PlateScannerPage.alarmEnabled && window.sounds && typeof window.sounds.stopSkipAlarm === 'function') {
          window.sounds.stopSkipAlarm();
        }
      };
    }

    const camSelect = document.getElementById('plate-camera-select');
    if (camSelect) {
      camSelect.onchange = () => {
        PlateScannerPage.preferredCameraId = camSelect.value;
        PlateScannerPage.startCamera(camSelect.value);
      };
    }
    document.getElementById('plate-switch-cam-btn').onclick = () => {
      if (!camSelect || camSelect.options.length < 2) return;
      const nextIdx = (camSelect.selectedIndex + 1) % camSelect.options.length;
      camSelect.selectedIndex = nextIdx;
      PlateScannerPage.preferredCameraId = camSelect.value;
      PlateScannerPage.startCamera(camSelect.value);
    };

    document.getElementById('plate-zoom-btn').onclick = () => {
      const levels = [1.0, 2.0, 4.0, 6.0, 8.0];
      const idx = (levels.indexOf(PlateScannerPage.zoomLevel) + 1) % levels.length;
      PlateScannerPage.zoomLevel = levels[idx];
      const v = document.getElementById('plate-scanner-video');
      if (v) v.style.transform = `scale(${PlateScannerPage.zoomLevel})`;
      document.getElementById('plate-zoom-btn').textContent = `🔍 ${PlateScannerPage.zoomLevel.toFixed(1)}x`;
    };

    document.getElementById('plate-torch-btn').onclick = async () => {
      const track = PlateScannerPage.stream && PlateScannerPage.stream.getVideoTracks()[0];
      if (!track || !track.getCapabilities) return;
      const caps = track.getCapabilities();
      if (!caps.torch) return window.showToast('Flashlight not supported on this camera', 'info');
      PlateScannerPage.torchOn = !PlateScannerPage.torchOn;
      await track.applyConstraints({ advanced: [{ torch: PlateScannerPage.torchOn }] }).catch(() => {});
      document.getElementById('plate-torch-btn').textContent = PlateScannerPage.torchOn ? '🔦 ON' : '🔦 Auto';
    };

    const togglePause = (paused) => {
      PlateScannerPage.isPaused = paused;
      const ov = document.getElementById('plate-paused-overlay');
      if (ov) ov.classList.toggle('hidden', !paused);
      document.getElementById('plate-pause-btn').textContent = paused ? '▶️ Resume' : '⏹️ Pause';
    };
    document.getElementById('plate-pause-btn').onclick = () => togglePause(!PlateScannerPage.isPaused);
    document.getElementById('plate-resume-btn').onclick = () => togglePause(false);

    document.getElementById('plate-ring-alarm-btn').onclick = () => PlateScannerPage.triggerBlurryAlarm('Guard triggered manual blurry-plate alarm.', true);

    document.getElementById('plate-manual-form').onsubmit = async (e) => {
      e.preventDefault();
      const plate = PlateScannerPage.normalizePlate(document.getElementById('plate-manual-input').value);
      if (plate.length < 4) return window.showToast('Enter a valid vehicle number plate (e.g. MH12AB1234).', 'error');
      const d = document.getElementById('plate-manual-date').value;
      const t = document.getElementById('plate-manual-time').value;
      const manualTs = (d && t) ? new Date(`${d}T${t}:00`).toISOString() : null;
      const btn = document.getElementById('plate-manual-submit-btn');
      btn.disabled = true;
      btn.textContent = 'Logging...';
      await PlateScannerPage.submitPlate(plate, { isManual: true, manualTimestamp: manualTs });
      btn.disabled = false;
      btn.textContent = 'Log Plate';
      document.getElementById('plate-manual-input').value = '';
    };
  }
}

window.PlateScannerPage = PlateScannerPage;
