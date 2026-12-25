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
  static zoomLevel = 1.0;
  static torchOn = false;
  static ocrWorker = null;
  static ocrLoadingPromise = null;
  static ocrReady = false;
  static candidateVotes = {}; // { plate: { count, firstAt } }
  static lastLoggedPlate = null;
  static lastLoggedAt = 0;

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

          <!-- Wide Video Viewport with Horizontal Plate Target Box -->
          <div class="relative w-full rounded-2xl overflow-hidden bg-black aspect-video mx-auto shadow-inner flex items-center justify-center">
            <video id="plate-scanner-video" class="w-full h-full object-cover transition-transform duration-200" autoplay playsinline muted></video>

            <!-- Horizontal License Plate Guide Box -->
            <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div class="w-[82%] h-[42%] border-2 border-amber-400/90 rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.35)] flex items-end justify-center pb-1.5">
                <span class="px-2 py-0.5 rounded bg-black/75 text-amber-300 text-[10px] font-black tracking-wider uppercase">
                  Place Number Plate Inside Box
                </span>
              </div>
            </div>

            <!-- Live OCR Readout Overlay Pill -->
            <div id="plate-live-readout" class="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex justify-center">
              <span class="px-3 py-1 rounded-full bg-slate-950/80 text-white text-[11px] font-mono font-bold border border-white/15 shadow">
                ⏳ Loading Plate Reader...
              </span>
            </div>

            <!-- Paused Overlay -->
            <div id="plate-paused-overlay" class="hidden absolute inset-0 bg-slate-900/90 backdrop-blur-sm flex flex-col items-center justify-center text-white space-y-3 p-4">
              <span class="text-4xl">⏸️</span>
              <div class="font-bold text-sm">Camera Stream Paused</div>
              <button type="button" id="plate-resume-btn" class="cr-btn cr-btn-primary text-xs py-2 px-4 rounded-xl font-bold cursor-pointer">
                ▶️ Resume Camera
              </button>
            </div>
          </div>

          <!-- Primary Capture & Auto-Scan Controls -->
          <div class="grid grid-cols-2 gap-2">
            <button type="button" id="plate-capture-now-btn" class="cr-btn cr-btn-primary py-2.5 px-3 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer">
              <span>📸</span><span>Scan Plate Now</span>
            </button>
            <button type="button" id="plate-toggle-auto-btn" class="cr-btn ${PlateScannerPage.autoScanEnabled ? 'bg-blue-600 text-white' : 'cr-btn-secondary'} py-2.5 px-3 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer">
              <span>⚡</span><span>${PlateScannerPage.autoScanEnabled ? 'Auto-Scan: ON' : 'Auto-Scan: OFF'}</span>
            </button>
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

  static setLiveReadout(text) {
    const el = document.getElementById('plate-live-readout');
    if (el) {
      el.innerHTML = `<span class="px-3 py-1 rounded-full bg-slate-950/80 text-white text-[11px] font-mono font-bold border border-white/15 shadow">${text}</span>`;
    }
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
    if (!compact || compact.length < 5) return { plate: null, strict: false, raw: compact };

    // 1. Strict Indian HSRP / 2-line / BH series patterns
    const strictPatterns = [
      /[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{3,4}/g,
      /[0-9]{2}BH[0-9]{4}[A-Z]{1,2}/g
    ];
    for (const rx of strictPatterns) {
      const m = compact.match(rx);
      if (m && m[0]) return { plate: m[0], strict: true, raw: compact };
    }

    // 2. Positional OCR character repair (e.g. MH12A81234 -> MH12AB1234, MHI2AB1234 -> MH12AB1234)
    const toLetter = (c) => ({ '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' }[c] || c);
    const toDigit = (c) => ({ O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8' }[c] || c);
    if (compact.length >= 8 && compact.length <= 13) {
      // Slide a 9-10 char window in case stray border chars exist
      for (let start = 0; start <= Math.max(0, compact.length - 8); start++) {
        for (const len of [10, 9, 8]) {
          if (start + len > compact.length) continue;
          const sub = compact.slice(start, start + len).split('');
          sub[0] = toLetter(sub[0]);
          sub[1] = toLetter(sub[1]);
          sub[2] = toDigit(sub[2]);
          sub[3] = toDigit(sub[3]);
          for (let i = sub.length - 4; i < sub.length; i++) sub[i] = toDigit(sub[i]);
          for (let i = 4; i < sub.length - 4; i++) sub[i] = toLetter(sub[i]);
          const repaired = sub.join('');
          if (/^[A-Z]{2}[0-9]{2}[A-Z]{1,2}[0-9]{4}$/.test(repaired)) {
            return { plate: repaired, strict: true, raw: compact };
          }
        }
      }
    }

    // 3. Fallback: any 6-11 char alphanumeric token containing both letters and digits
    const tokens = cleaned.split(/\s+/).filter(t => t.length >= 4);
    const joined2 = tokens.join('');
    if (/^[A-Z0-9]{6,11}$/.test(joined2) && /[A-Z]/.test(joined2) && /[0-9]{3,}/.test(joined2)) {
      return { plate: joined2, strict: false, raw: compact };
    }

    return { plate: null, strict: false, raw: compact };
  }

  static async ensureOcrWorker() {
    if (PlateScannerPage.ocrWorker) return PlateScannerPage.ocrWorker;
    if (PlateScannerPage.ocrLoadingPromise) return PlateScannerPage.ocrLoadingPromise;

    PlateScannerPage.ocrLoadingPromise = (async () => {
      PlateScannerPage.setLiveReadout('⏳ Downloading OCR engine...');
      if (!window.Tesseract) {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
          s.onload = resolve;
          s.onerror = () => reject(new Error('Could not load Tesseract OCR script (check internet).'));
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
      PlateScannerPage.setLiveReadout('👁️ Scanning for Number Plate...');
      const statusEl = document.getElementById('plate-engine-status');
      if (statusEl) {
        statusEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span><span>${PlateScannerPage.cloudEnabled ? 'HD Cam + Cloud ANPR Ready' : 'HD Cam + Fast OCR Ready'}</span>`;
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

    // Crop to horizontal plate guide box (82% width x 42% height)
    const cropW = Math.round(vw * 0.82);
    const cropH = Math.round(vh * 0.42);
    const cropX = Math.round((vw - cropW) / 2);
    const cropY = Math.round((vh - cropH) / 2);

    // Fast 640px wide canvas for snappy OCR (<400ms)
    const outW = 640;
    const outH = Math.round((outW / cropW) * cropH);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

    const snapshotJpeg = canvas.toDataURL('image/jpeg', 0.75);

    // Mild grayscale + contrast stretch for crisp plate characters
    try {
      const imgData = ctx.getImageData(0, 0, outW, outH);
      const d = imgData.data;
      const contrast = 1.35;
      const factor = (259 * (contrast * 100 + 255)) / (255 * (259 - contrast * 100));
      for (let i = 0; i < d.length; i += 4) {
        const gray = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const c = Math.max(0, Math.min(255, factor * (gray - 128) + 128));
        d[i] = d[i + 1] = d[i + 2] = c;
      }
      ctx.putImageData(imgData, 0, 0);
    } catch {}

    return { ocrCanvas: canvas, snapshotJpeg };
  }

  static triggerBlurryAlarm(reasonMsg, forceRing = false) {
    if (PlateScannerPage.alarmEnabled || forceRing) {
      try {
        if (window.sounds) {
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
      detail: reasonMsg || 'Camera could not read the plate clearly. Please type the number plate below.'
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

  static async submitPlate(plateText, { isManual = false, manualTimestamp = null, imageBase64 = null, snapshot = null } = {}) {
    try {
      const res = await window.api.request('/api/scanner/plate-scan', {
        method: 'POST',
        body: JSON.stringify({
          detectedPlate: plateText,
          imageBase64,
          snapshot,
          scanType: PlateScannerPage.currentMode,
          isManual,
          manualTimestamp
        })
      });
      if (window.sounds) {
        if (res.event_type === 'entry') window.sounds.playEntry();
        else window.sounds.playExit();
      }
      PlateScannerPage.lastLoggedPlate = res.plate;
      PlateScannerPage.lastLoggedAt = Date.now();
      PlateScannerPage.candidateVotes = {};
      PlateScannerPage.setLiveReadout(`✅ Logged: ${res.plate} (${res.event_type.toUpperCase()})`);
      PlateScannerPage.showFeedback('success', res);
      window.showToast(`${res.plate} — ${res.event_type.toUpperCase()} (${res.registered ? res.driver.label : 'Visitor'})`, 'success');
      return res;
    } catch (err) {
      if (err.blurry) {
        PlateScannerPage.triggerBlurryAlarm(err.message);
      } else {
        if (window.sounds) window.sounds.playError();
        PlateScannerPage.showFeedback('error', { title: 'Scan Notice', detail: err.message });
        window.showToast(err.message, 'error');
      }
      return null;
    }
  }

  static async scanFrame(isManualTrigger = false) {
    if (PlateScannerPage.isPaused || PlateScannerPage.isScanning) return;
    const video = document.getElementById('plate-scanner-video');
    if (!video || !video.videoWidth) return;

    PlateScannerPage.isScanning = true;
    try {
      const roi = PlateScannerPage.capturePlateRoi(video);
      if (!roi) return;

      if (PlateScannerPage.cloudEnabled && isManualTrigger) {
        PlateScannerPage.setLiveReadout('☁️ Reading plate with Cloud ANPR...');
        await PlateScannerPage.submitPlate('', {
          isManual: false,
          imageBase64: roi.snapshotJpeg,
          snapshot: roi.snapshotJpeg
        });
        return;
      }

      const worker = await PlateScannerPage.ensureOcrWorker();
      const result = await worker.recognize(roi.ocrCanvas);
      const rawText = result && result.data ? result.data.text : '';
      const conf = result && result.data ? (Number(result.data.confidence) || 0) : 0;
      const parsed = PlateScannerPage.extractIndianPlateCandidate(rawText);

      if (!parsed.plate || conf < 18) {
        PlateScannerPage.setLiveReadout(parsed.raw ? `👁️ Reading: ${parsed.raw.slice(0, 12)}...` : '👁️ Align plate inside yellow box...');
        if (isManualTrigger) {
          if (PlateScannerPage.cloudEnabled) {
            await PlateScannerPage.submitPlate('', { imageBase64: roi.snapshotJpeg, snapshot: roi.snapshotJpeg });
          } else {
            PlateScannerPage.triggerBlurryAlarm('Could not read a clear plate from this frame. Use Manual Entry below.');
          }
        }
        return;
      }

      const plate = parsed.plate;
      PlateScannerPage.setLiveReadout(`🔍 Detected: ${plate}`);

      // Prevent duplicate immediate firing for the same plate within 6s
      if (PlateScannerPage.lastLoggedPlate === plate && (Date.now() - PlateScannerPage.lastLoggedAt) < 6000) {
        return;
      }

      // Instant log if manual tap OR strict Indian plate match!
      if (isManualTrigger || parsed.strict) {
        await PlateScannerPage.submitPlate(plate, { snapshot: roi.snapshotJpeg });
        return;
      }

      // Non-strict alphanumeric token: require 2 matching reads within 3s
      const nowMs = Date.now();
      const prev = PlateScannerPage.candidateVotes[plate];
      if (!prev || (nowMs - prev.firstAt) > 3000) {
        PlateScannerPage.candidateVotes[plate] = { count: 1, firstAt: nowMs };
      } else {
        prev.count += 1;
        if (prev.count >= 2) {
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
    }, 350);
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
        statusEl.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-ping"></span><span>${PlateScannerPage.ocrReady ? 'HD Cam + OCR Ready' : 'HD Cam On — Loading OCR...'}</span>`;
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
  }

  static async attachEvents() {
    PlateScannerPage.cleanup();
    try {
      const st = await window.api.request('/api/scanner/anpr-status').catch(() => ({ cloudEnabled: false }));
      PlateScannerPage.cloudEnabled = Boolean(st && st.cloudEnabled);
    } catch {}

    PlateScannerPage.ensureOcrWorker().catch(() => {});
    await PlateScannerPage.startCamera(PlateScannerPage.preferredCameraId);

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

    document.getElementById('plate-capture-now-btn').onclick = () => PlateScannerPage.scanFrame(true);
    document.getElementById('plate-toggle-auto-btn').onclick = () => {
      PlateScannerPage.autoScanEnabled = !PlateScannerPage.autoScanEnabled;
      const btn = document.getElementById('plate-toggle-auto-btn');
      btn.className = `cr-btn ${PlateScannerPage.autoScanEnabled ? 'bg-blue-600 text-white' : 'cr-btn-secondary'} py-2.5 px-3 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer`;
      btn.innerHTML = `<span>⚡</span><span>${PlateScannerPage.autoScanEnabled ? 'Auto-Scan: ON' : 'Auto-Scan: OFF'}</span>`;
      PlateScannerPage.scheduleAutoLoop();
    };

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
      const levels = [1.0, 1.8, 2.4];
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
