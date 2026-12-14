// CampusRide — Number Plate Localization, Crisp Preprocessing & ANPR Matcher
// Eliminates low-confidence background hallucinations, preserves native plate resolution,
// validates real Indian RTO state codes, supports multi-plate entries, and handles OCR confusions accurately.
(function () {
  const WORK_WIDTH = 240;

  const VALID_INDIAN_STATES = new Set([
    'AN', 'AP', 'AR', 'AS', 'BH', 'BR', 'CG', 'CH', 'DD', 'DL', 'DN',
    'GA', 'GJ', 'HP', 'HR', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD', 'MH',
    'ML', 'MN', 'MP', 'MZ', 'NL', 'OD', 'OR', 'PB', 'PY', 'RJ', 'SK',
    'TN', 'TR', 'TS', 'UK', 'UA', 'UP', 'WB'
  ]);

  const TO_LETTER = {
    '0': 'O', '1': 'I', '2': 'Z', '3': 'B', '4': 'A',
    '5': 'S', '6': 'G', '7': 'T', '8': 'B', '9': 'G'
  };

  const TO_DIGIT = {
    'O': '0', 'Q': '0', 'D': '0', 'U': '0',
    'I': '1', 'L': '1', 'T': '1', 'J': '1',
    'Z': '2',
    'E': '3', 'B': '8',
    'A': '4', 'H': '4',
    'S': '5',
    'G': '6', 'C': '6',
    'Y': '7', 'V': '7',
    'P': '9', 'R': '8'
  };

  const CONFUSION_GROUPS = [
    '0ODQU',
    '1ILTJ',
    '2Z',
    '3E',
    '4AH',
    '5S',
    '6GC',
    '7TVY',
    '8B',
    '9PR',
    'MNH',
    'WV',
    'KX'
  ];

  function areCharsConfusable(a, b) {
    if (a === b) return true;
    for (let i = 0; i < CONFUSION_GROUPS.length; i++) {
      const g = CONFUSION_GROUPS[i];
      if (g.includes(a) && g.includes(b)) return true;
    }
    return false;
  }

  function cleanAlnum(str) {
    return String(str || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  }

  function splitDriverPlates(vanNo) {
    if (!vanNo) return [];
    return String(vanNo)
      .split(/[,;/|\n]+/)
      .map(s => cleanAlnum(s))
      .filter(p => p && p !== 'STAFFPASS' && p.length >= 6);
  }

  function formatPlateDisplay(str) {
    const raw = cleanAlnum(str);
    if (!raw) return '';
    const bh = raw.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
    if (bh) return `${bh[1]} ${bh[2]} ${bh[3]} ${bh[4]}`;
    const std = raw.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
    if (std) {
      return [std[1], std[2], std[3], std[4]].filter(Boolean).join(' ');
    }
    if (typeof window.formatLicensePlate === 'function') {
      return window.formatLicensePlate(raw);
    }
    return raw;
  }

  function mapCharToLetter(ch) {
    return /[A-Z]/.test(ch) ? ch : (TO_LETTER[ch] || ch);
  }

  function mapCharToDigit(ch) {
    return /[0-9]/.test(ch) ? ch : (TO_DIGIT[ch] || ch);
  }

  function hasValidIndianPrefix(alnum) {
    if (!alnum || alnum.length < 7) return false;
    if (/^\d{2}BH\d{4}[A-Z]{1,2}$/.test(alnum)) return true;
    const state = alnum.slice(0, 2);
    return VALID_INDIAN_STATES.has(state);
  }

  function correctIndianPlate(rawAlnum) {
    let s = cleanAlnum(rawAlnum);
    if (!s) return '';

    if (s.startsWith('IND') && s.length >= 10 && /^[A-Z0-9]{2}[0-9OIQDLZSGB]{1,2}/.test(s.slice(3))) {
      s = s.slice(3);
    }

    if (/^\d{2}[B8][H4]/.test(s) && s.length >= 9 && s.length <= 10) {
      const yr = mapCharToDigit(s[0]) + mapCharToDigit(s[1]);
      const serLen = s.length - 8;
      const num = s.slice(4, 8).split('').map(mapCharToDigit).join('');
      const tail = s.slice(8, 8 + serLen).split('').map(mapCharToLetter).join('');
      return `${yr}BH${num}${tail}`;
    }

    if (s.length < 7 || s.length > 11) return s;

    const tailLen = 4;
    const headState = mapCharToLetter(s[0]) + mapCharToLetter(s[1]);
    const rtoLen = (s.length <= 8 && /[A-Z]/.test(s[3]) && !TO_DIGIT[s[3]]) ? 1 : 2;
    const rtoPart = s.slice(2, 2 + rtoLen).split('').map(mapCharToDigit).join('');
    const seriesEnd = Math.max(2 + rtoLen, s.length - tailLen);
    const seriesPart = s.slice(2 + rtoLen, seriesEnd).split('').map(mapCharToLetter).join('');
    const numPart = s.slice(seriesEnd).split('').map(mapCharToDigit).join('');
    return headState + rtoPart + seriesPart + numPart;
  }

  function scoreIndianPlateFormat(alnum, confidence = 100) {
    if (!alnum) return 0;
    const isBH = /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(alnum);
    const isStdFull = /^[A-Z]{2}\d{2}[A-Z]{1,2}\d{4}$/.test(alnum);
    const isStd3 = /^[A-Z]{2}\d{2}[A-Z]{3}\d{4}$/.test(alnum);
    const isStd1Rto = /^[A-Z]{2}\d{1}[A-Z]{1,2}\d{4}$/.test(alnum);
    const isVintage = /^[A-Z]{2}\d{1,2}\d{4}$/.test(alnum);

    if (!isBH && !isStdFull && !isStd3 && !isStd1Rto && !isVintage) return 0;
    if (!hasValidIndianPrefix(alnum)) return 0;
    if (confidence < 40) return 0;

    if (isStdFull || isBH) return 1.0;
    if (isStd3 || isStd1Rto) return 0.94;
    return 0.84;
  }

  function extractPlateCandidates(rawText, confidence = 75) {
    const txt = String(rawText || '').toUpperCase();
    if (!txt.trim()) return [];

    const cleanedText = txt.replace(/\bIND\b/g, ' ');
    const lines = cleanedText.split(/[\r\n]+/).map(l => cleanAlnum(l)).filter(Boolean);

    const pool = new Set();
    const joinedAll = cleanAlnum(cleanedText);
    if (joinedAll) pool.add(joinedAll);

    for (let i = 0; i < lines.length; i++) {
      pool.add(lines[i]);
      if (i + 1 < lines.length) pool.add(lines[i] + lines[i + 1]);
      if (i + 2 < lines.length) pool.add(lines[i] + lines[i + 1] + lines[i + 2]);
    }

    const candidates = new Map();
    const pushCandidate = (str, isRawChunk) => {
      if (!str || str.length < 7 || str.length > 11) return;
      // Exact raw string gets priority over character-corrected variants
      const rawFmt = scoreIndianPlateFormat(str, confidence);
      const digitCount = (str.match(/\d/g) || []).length;
      const letterCount = (str.match(/[A-Z]/g) || []).length;

      if (digitCount >= 3 && letterCount >= 2) {
        const rawScore = rawFmt > 0 ? (rawFmt + (isRawChunk ? 0.12 : 0.04)) : (confidence >= 45 ? 0.45 : 0.2);
        const prev = candidates.get(str) || 0;
        if (rawScore > prev) candidates.set(str, rawScore);
      }

      // Apply conservative Indian-plate correction ONLY when confidence is reasonable (>= 35)
      if (confidence >= 35) {
        const corrected = correctIndianPlate(str);
        if (corrected && corrected !== str) {
          const cFmt = scoreIndianPlateFormat(corrected, confidence);
          if (cFmt > 0) {
            const cScore = cFmt + (isRawChunk ? 0.06 : 0.0);
            const prev = candidates.get(corrected) || 0;
            if (cScore > prev) candidates.set(corrected, cScore);
          }
        }
      }
    };

    for (const chunk of pool) {
      if (chunk.length >= 7 && chunk.length <= 11) {
        pushCandidate(chunk, true);
      }
      if (chunk.length > 10) {
        for (let len = 8; len <= 10; len++) {
          for (let i = 0; i <= chunk.length - len; i++) {
            pushCandidate(chunk.slice(i, i + len), false);
          }
        }
      }
    }

    return [...candidates.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([plate, score]) => ({ plate, score, isFormatted: score >= 0.8 }));
  }

  function ocrEditDistance(a, b) {
    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Float32Array(n + 1));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;

    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const ca = a[i - 1];
        const cb = b[j - 1];
        const subCost = ca === cb ? 0 : (areCharsConfusable(ca, cb) ? 0.25 : 1.0);
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + subCost
        );
      }
    }
    return dp[m][n];
  }

  function matchPlateToPass(candidates, passes, ocrConfidence = 75) {
    const driverTargets = [];
    for (const d of (passes || [])) {
      const plates = splitDriverPlates(d.van_no);
      for (const target of plates) {
        driverTargets.push({ driver: d, target });
      }
    }

    if (!candidates || candidates.length === 0) {
      return { status: 'none', matchedDriver: null, plateText: '', formattedPlate: '', score: 0, alternatives: [] };
    }

    const rankedMatches = [];
    for (const cand of candidates.slice(0, 12)) {
      for (const item of driverTargets) {
        const { driver, target } = item;
        if (cand.plate === target) {
          rankedMatches.push({ driver, target, candidate: cand.plate, similarity: 100, dist: 0 });
          continue;
        }

        const dist = ocrEditDistance(cand.plate, target);
        const maxLen = Math.max(cand.plate.length, target.length);
        let similarity = Math.max(0, Math.round((1 - dist / maxLen) * 100));

        // Strong Indian plate signature match: same state (2) + same last 4 digits -> unique boost
        const sameState = cand.plate.slice(0, 2) === target.slice(0, 2);
        const sameLast4 = cand.plate.slice(-4) === target.slice(-4);
        const sameRto = cand.plate.slice(2, 4) === target.slice(2, 4);
        if (sameState && sameLast4 && sameRto) {
          similarity = Math.max(similarity, 91);
        } else if (sameState && sameLast4) {
          similarity = Math.min(96, similarity + 5);
        }

        if (similarity >= 76) {
          rankedMatches.push({ driver, target, candidate: cand.plate, similarity, dist });
        }
      }
    }

    const byDriver = new Map();
    for (const m of rankedMatches) {
      const prev = byDriver.get(m.driver.id);
      if (!prev || m.similarity > prev.similarity) {
        byDriver.set(m.driver.id, m);
      }
    }
    const deduped = [...byDriver.values()].sort((a, b) => b.similarity - a.similarity);
    const bestMatch = deduped[0] || null;

    if (bestMatch) {
      const margin = deduped.length > 1 ? bestMatch.similarity - deduped[1].similarity : 100;
      const formatted = formatPlateDisplay(bestMatch.target);

      // Auto-mark immediately when exact, confusion-identical, or clearly unique >= 88% match!
      if (bestMatch.similarity === 100 || (bestMatch.similarity >= 88 && margin >= 6)) {
        return {
          status: 'exact',
          matchedDriver: bestMatch.driver,
          plateText: bestMatch.target,
          formattedPlate: formatted,
          score: bestMatch.similarity,
          confidence: ocrConfidence,
          alternatives: deduped.slice(0, 3)
        };
      }
      if (bestMatch.similarity >= 78 && ocrConfidence >= 40) {
        return {
          status: 'probable',
          matchedDriver: bestMatch.driver,
          plateText: bestMatch.target,
          formattedPlate: formatted,
          rawCandidate: bestMatch.candidate,
          score: bestMatch.similarity,
          confidence: ocrConfidence,
          alternatives: deduped.slice(0, 3)
        };
      }
    }

    // Reject unregistered noise unless BOTH valid Indian plate format + real state prefix + strong OCR confidence!
    const validFormatted = candidates.find(c => c.isFormatted && hasValidIndianPrefix(c.plate));
    if (validFormatted && ocrConfidence >= 56) {
      return {
        status: 'unregistered',
        matchedDriver: null,
        plateText: validFormatted.plate,
        formattedPlate: formatPlateDisplay(validFormatted.plate),
        score: Math.round(validFormatted.score * 100),
        confidence: ocrConfidence,
        alternatives: deduped.slice(0, 3)
      };
    }

    return { status: 'none', matchedDriver: null, plateText: '', formattedPlate: '', score: 0, confidence: ocrConfidence, alternatives: [] };
  }

  class PlateLocatorAndOcr {
    constructor() {
      this.workCanvas = document.createElement('canvas');
      this.workCtx = this.workCanvas.getContext('2d', { willReadFrequently: true });
      this.cropCanvas = document.createElement('canvas');
      this.cropCtx = this.cropCanvas.getContext('2d', { willReadFrequently: true });
      this.altCanvas = document.createElement('canvas');
      this.altCtx = this.altCanvas.getContext('2d', { willReadFrequently: true });

      this.worker = null;
      this.workerPromise = null;
      this.workerFailed = false;
      this.textDetector = null;
      if ('TextDetector' in window) {
        try {
          this.textDetector = new window.TextDetector();
        } catch {}
      }
    }

    // Locate candidate plate inside an optional clip box (defaults to centered aiming area)
    detectCandidateBox(source, mode = 'plate', clipNormBox = null) {
      const vw = source && (source.videoWidth || source.naturalWidth || source.width);
      const vh = source && (source.videoHeight || source.naturalHeight || source.height);
      if (!vw || !vh) return null;

      const clip = clipNormBox || { x: 0.05, y: 0.05, w: 0.90, h: 0.90 };
      const sx = Math.max(0, Math.round(clip.x * vw));
      const sy = Math.max(0, Math.round(clip.y * vh));
      const sw = Math.max(60, Math.min(vw - sx, Math.round(clip.w * vw)));
      const sh = Math.max(40, Math.min(vh - sy, Math.round(clip.h * vh)));

      const w = WORK_WIDTH;
      const h = Math.max(84, Math.round((sh / sw) * w));
      this.workCanvas.width = w;
      this.workCanvas.height = h;
      this.workCtx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);

      let img;
      try {
        img = this.workCtx.getImageData(0, 0, w, h).data;
      } catch {
        return null;
      }

      const len = w * h;
      const luma = new Uint8Array(len);
      const plateBg = new Uint8Array(len);

      for (let i = 0, p = 0; i < len; i++, p += 4) {
        const r = img[p];
        const g = img[p + 1];
        const b = img[p + 2];
        luma[i] = (r * 77 + g * 150 + b * 29) >> 8;
        const isWhite = r > 120 && g > 120 && b > 115 && Math.max(r, g, b) - Math.min(r, g, b) < 46;
        const isYellow = r > 130 && g > 105 && b < 115 && (r - b) > 32 && (g - b) > 22;
        plateBg[i] = (isWhite || isYellow) ? 1 : 0;
      }

      const stride = w + 1;
      const satEdge = new Int32Array((w + 1) * (h + 1));
      const satBg = new Int32Array((w + 1) * (h + 1));

      for (let y = 1; y < h - 1; y++) {
        let rowEdge = 0;
        let rowBg = 0;
        const rowOff = y * w;
        const satRow = (y + 1) * stride;
        const satPrev = y * stride;

        for (let x = 1; x < w - 1; x++) {
          const idx = rowOff + x;
          const gx = Math.abs(luma[idx + 1] - luma[idx - 1]);
          const gy = Math.abs(luma[idx + w] - luma[idx - w]);

          const hit = (mode === 'qr')
            ? ((gx > 22 && gy > 18) || (gx + gy > 52) ? 1 : 0)
            : (gx > 22 && gx >= gy * 0.68 ? 1 : 0);

          rowEdge += hit;
          rowBg += plateBg[idx];
          satEdge[satRow + x + 1] = satEdge[satPrev + x + 1] + rowEdge;
          satBg[satRow + x + 1] = satBg[satPrev + x + 1] + rowBg;
        }
      }

      const boxSum = (sat, x0, y0, x1, y1) => {
        const cx0 = Math.max(0, Math.min(w, x0));
        const cy0 = Math.max(0, Math.min(h, y0));
        const cx1 = Math.max(cx0, Math.min(w, x1));
        const cy1 = Math.max(cy0, Math.min(h, y1));
        return sat[cy1 * stride + cx1] - sat[cy0 * stride + cx1] - sat[cy1 * stride + cx0] + sat[cy0 * stride + cx0];
      };

      let best = null;
      const shapes = mode === 'qr'
        ? [{ bw: 44, bh: 44 }, { bw: 66, bh: 66 }, { bw: 92, bh: 92 }]
        : [
            { bw: 96, bh: 26 },
            { bw: 132, bh: 34 },
            { bw: 170, bh: 44 },
            { bw: 100, bh: 50 },
            { bw: 136, bh: 66 }
          ];

      const step = 6;
      for (const shBox of shapes) {
        const { bw, bh } = shBox;
        if (bw >= w - 8 || bh >= h - 8) continue;
        const area = bw * bh;

        for (let y = 4; y <= h - bh - 4; y += step) {
          for (let x = 4; x <= w - bw - 4; x += step) {
            const innerEdges = boxSum(satEdge, x, y, x + bw, y + bh);
            const density = innerEdges / area;
            if (density < 0.11 || density > 0.62) continue;

            const pad = Math.max(4, Math.round(bh * 0.25));
            const outerEdges = boxSum(satEdge, x - pad, y - pad, x + bw + pad, y + bh + pad);
            const outerArea = (bw + pad * 2) * (bh + pad * 2) - area;
            const ringDensity = outerArea > 0 ? (outerEdges - innerEdges) / outerArea : density;
            const contrastGain = density - ringDensity * 0.6;
            if (contrastGain < 0.04) continue;

            const bgRatio = boxSum(satBg, x, y, x + bw, y + bh) / area;
            const cx = (x + bw * 0.5) / w - 0.5;
            const cy = (y + bh * 0.5) / h - 0.5;
            const centerBias = 1 - 0.2 * Math.hypot(cx, cy);
            const score = contrastGain * (0.45 + 0.75 * Math.min(1, bgRatio * 1.5)) * centerBias;

            if (!best || score > best.score) {
              best = { x, y, bw, bh, score };
            }
          }
        }
      }

      if (!best || best.score < 0.055) return null;

      const padX = best.bw * 0.08;
      const padY = best.bh * 0.14;
      const nxLocal = Math.max(0, (best.x - padX) / w);
      const nyLocal = Math.max(0, (best.y - padY) / h);
      const nwLocal = Math.min(1 - nxLocal, (best.bw + padX * 2) / w);
      const nhLocal = Math.min(1 - nyLocal, (best.bh + padY * 2) / h);

      return {
        found: true,
        confidence: Math.min(1, best.score * 4),
        normBox: {
          x: clip.x + nxLocal * clip.w,
          y: clip.y + nyLocal * clip.h,
          w: nwLocal * clip.w,
          h: nhLocal * clip.h
        }
      };
    }

    // High-resolution crop with white quiet-zone border & clean natural contrast (no destructive downscaling)
    preparePlateCanvases(source, normBox) {
      const sw = source.videoWidth || source.naturalWidth || source.width;
      const sh = source.videoHeight || source.naturalHeight || source.height;
      if (!sw || !sh) return null;

      const box = normBox || { x: 0.12, y: 0.30, w: 0.76, h: 0.40 };
      const sx = Math.max(0, Math.round(box.x * sw));
      const sy = Math.max(0, Math.round(box.y * sh));
      const cropW = Math.max(80, Math.min(sw - sx, Math.round(box.w * sw)));
      const cropH = Math.max(36, Math.min(sh - sy, Math.round(box.h * sh)));

      // Preserve up to 900px width (only upscale small crops up to 640px so text stays crisp)
      let innerW = cropW;
      if (cropW < 480) innerW = Math.min(680, Math.round(cropW * 2));
      else if (cropW > 920) innerW = 920;
      const innerH = Math.max(96, Math.round(cropH * (innerW / cropW)));

      const margin = 18;
      const outW = innerW + margin * 2;
      const outH = innerH + margin * 2;

      this.cropCanvas.width = outW;
      this.cropCanvas.height = outH;
      this.cropCtx.fillStyle = '#ffffff';
      this.cropCtx.fillRect(0, 0, outW, outH);
      this.cropCtx.imageSmoothingEnabled = true;
      this.cropCtx.imageSmoothingQuality = 'high';
      this.cropCtx.drawImage(source, sx, sy, cropW, cropH, margin, margin, innerW, innerH);

      let previewDataUrl = '';
      try { previewDataUrl = this.cropCanvas.toDataURL('image/jpeg', 0.88); } catch {}

      const frame = this.cropCtx.getImageData(0, 0, outW, outH);
      const px = frame.data;
      const total = outW * outH;
      const gray = new Uint8Array(total);
      const hist = new Int32Array(256);

      // Compute luminance & histogram ONLY over inner plate pixels (ignore white margin)
      let sumInner = 0;
      let countInner = 0;
      for (let y = 0; y < outH; y++) {
        for (let x = 0; x < outW; x++) {
          const i = y * outW + x;
          const p = i * 4;
          const g = (px[p] * 77 + px[p + 1] * 150 + px[p + 2] * 29) >> 8;
          gray[i] = g;
          if (x >= margin && x < outW - margin && y >= margin && y < outH - margin) {
            hist[g]++;
            sumInner += g;
            countInner++;
          }
        }
      }

      let pLow = 0, pHigh = 255, acc = 0;
      const loTarget = countInner * 0.03;
      const hiTarget = countInner * 0.97;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc <= loTarget) pLow = v;
        if (acc <= hiTarget) pHigh = v;
      }
      const range = Math.max(28, pHigh - pLow);
      const meanInner = sumInner / Math.max(1, countInner);
      const invert = meanInner < 76; // Light letters on dark EV plates

      const stretched = new Uint8Array(total);
      const outData = frame.data;
      for (let y = 0; y < outH; y++) {
        for (let x = 0; x < outW; x++) {
          const i = y * outW + x;
          const p = i * 4;
          if (x < margin || x >= outW - margin || y < margin || y >= outH - margin) {
            stretched[i] = 255;
            outData[p] = 255; outData[p + 1] = 255; outData[p + 2] = 255; outData[p + 3] = 255;
          } else {
            let val = Math.round(((gray[i] - pLow) * 255) / range);
            if (val < 0) val = 0;
            else if (val > 255) val = 255;
            if (invert) val = 255 - val;
            stretched[i] = val;
            outData[p] = val; outData[p + 1] = val; outData[p + 2] = val; outData[p + 3] = 255;
          }
        }
      }
      this.cropCtx.putImageData(frame, 0, 0);

      // Build Pass 2 clean adaptive binary canvas
      this.altCanvas.width = outW;
      this.altCanvas.height = outH;
      const sat = new Int32Array((outW + 1) * (outH + 1));
      const stride = outW + 1;
      for (let y = 0; y < outH; y++) {
        let rowSum = 0;
        const satRow = (y + 1) * stride;
        const satPrev = y * stride;
        const off = y * outW;
        for (let x = 0; x < outW; x++) {
          rowSum += stretched[off + x];
          sat[satRow + x + 1] = sat[satPrev + x + 1] + rowSum;
        }
      }

      const altImg = this.altCtx.createImageData(outW, outH);
      const altData = altImg.data;
      const r = Math.max(8, Math.round(innerH * 0.12));
      for (let y = 0; y < outH; y++) {
        const y0 = Math.max(0, y - r);
        const y1 = Math.min(outH, y + r + 1);
        for (let x = 0; x < outW; x++) {
          const idx = y * outW + x;
          const p = idx * 4;
          if (x < margin || x >= outW - margin || y < margin || y >= outH - margin) {
            altData[p] = 255; altData[p + 1] = 255; altData[p + 2] = 255; altData[p + 3] = 255;
            continue;
          }
          const x0 = Math.max(0, x - r);
          const x1 = Math.min(outW, x + r + 1);
          const area = (x1 - x0) * (y1 - y0);
          const localMean = (sat[y1 * stride + x1] - sat[y0 * stride + x1] - sat[y1 * stride + x0] + sat[y0 * stride + x0]) / area;
          const bw = stretched[idx] < localMean - 12 ? 0 : 255;
          altData[p] = bw; altData[p + 1] = bw; altData[p + 2] = bw; altData[p + 3] = 255;
        }
      }
      this.altCtx.putImageData(altImg, 0, 0);

      return {
        enhancedCanvas: this.cropCanvas,
        binaryCanvas: this.altCanvas,
        aspect: cropW / Math.max(1, cropH),
        previewDataUrl
      };
    }

    async ensureWorker(onStatus) {
      if (this.worker) return this.worker;
      if (this.workerFailed) return null;
      if (!window.Tesseract || typeof window.Tesseract.createWorker !== 'function') {
        return null;
      }
      if (!this.workerPromise) {
        this.workerPromise = (async () => {
          try {
            if (onStatus) onStatus('Loading Plate AI...');
            const w = await window.Tesseract.createWorker('eng', 1, {
              logger: (m) => {
                if (m && m.status === 'loading tesseract core' && onStatus) onStatus('Starting Plate AI...');
                else if (m && m.status === 'loading language traineddata' && onStatus) onStatus('Downloading OCR Model...');
              }
            });
            await w.setParameters({
              tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -',
              tessedit_pageseg_mode: '6'
            });
            this.worker = w;
            if (onStatus) onStatus('AI OCR Ready');
            return w;
          } catch (err) {
            console.warn('[PlateOCR] Worker init failed:', err);
            this.workerFailed = true;
            return null;
          }
        })();
      }
      return await this.workerPromise;
    }

    async recognizePlateFromSource(source, guideNormBox, passes, opts = {}) {
      // Check tight sub-region inside the user's yellow aiming guide first if helpful
      const tighter = this.detectCandidateBox(source, 'plate', guideNormBox);
      const targetBox = (tighter && tighter.found && tighter.confidence >= 0.35)
        ? tighter.normBox
        : guideNormBox;

      const prepared = this.preparePlateCanvases(source, targetBox);
      if (!prepared) return { status: 'none', rawTexts: [], bestConfidence: 0 };

      let bestConfidence = 0;
      const rawTexts = [];
      let allCandidates = [];

      // Native browser TextDetector when supported (high accuracy)
      if (this.textDetector) {
        try {
          const blocks = await this.textDetector.detect(prepared.enhancedCanvas);
          if (blocks && blocks.length > 0) {
            const txt = blocks.map(b => b.rawValue).join('\n');
            if (txt.trim()) {
              rawTexts.push(txt);
              bestConfidence = Math.max(bestConfidence, 78);
            }
          }
        } catch {}
      }

      const worker = await this.ensureWorker(opts.onStatus);
      if (worker) {
        try {
          const primaryPsm = prepared.aspect >= 2.15 ? '7' : '6';
          await worker.setParameters({ tessedit_pageseg_mode: primaryPsm });
          const res1 = await worker.recognize(prepared.enhancedCanvas);
          const conf1 = Number(res1?.data?.confidence || 0);
          if (res1?.data?.text && res1.data.text.trim()) {
            rawTexts.push(res1.data.text);
            bestConfidence = Math.max(bestConfidence, conf1);
          }

          allCandidates = extractPlateCandidates(rawTexts.join('\n'), bestConfidence);
          const quickMatch = matchPlateToPass(allCandidates, passes, bestConfidence);
          if (quickMatch.status === 'exact') {
            return { ...quickMatch, rawTexts, previewDataUrl: prepared.previewDataUrl };
          }

          // Pass 2: adaptive binary canvas & alternate segmentation mode
          const altPsm = primaryPsm === '7' ? '6' : '7';
          await worker.setParameters({ tessedit_pageseg_mode: altPsm });
          const res2 = await worker.recognize(prepared.binaryCanvas);
          const conf2 = Number(res2?.data?.confidence || 0);
          if (res2?.data?.text && res2.data.text.trim()) {
            rawTexts.push(res2.data.text);
            bestConfidence = Math.max(bestConfidence, conf2);
          }

          // Pass 3: If sub-crop failed to find an exact registered match and was tighter than guide box, retry full guide box once
          if (targetBox !== guideNormBox) {
            const fullPrep = this.preparePlateCanvases(source, guideNormBox);
            if (fullPrep) {
              await worker.setParameters({ tessedit_pageseg_mode: '6' });
              const res3 = await worker.recognize(fullPrep.enhancedCanvas);
              const conf3 = Number(res3?.data?.confidence || 0);
              if (res3?.data?.text && res3.data.text.trim()) {
                rawTexts.push(res3.data.text);
                bestConfidence = Math.max(bestConfidence, conf3);
              }
            }
          }
        } catch (err) {
          console.warn('[PlateOCR] Recognize error:', err);
        }
      } else if (!this.textDetector) {
        return { status: 'unavailable', rawTexts: [], previewDataUrl: prepared.previewDataUrl };
      }

      allCandidates = extractPlateCandidates(rawTexts.join('\n'), bestConfidence);
      const finalMatch = matchPlateToPass(allCandidates, passes, bestConfidence);
      return {
        ...finalMatch,
        rawTexts,
        previewDataUrl: prepared.previewDataUrl
      };
    }

    async terminate() {
      if (this.worker) {
        try { await this.worker.terminate(); } catch {}
        this.worker = null;
        this.workerPromise = null;
      }
    }
  }

  window.CampusRidePlateCV = {
    PlateLocatorAndOcr,
    cleanAlnum,
    splitDriverPlates,
    formatPlateDisplay,
    correctIndianPlate,
    extractPlateCandidates,
    matchPlateToPass
  };
})();
