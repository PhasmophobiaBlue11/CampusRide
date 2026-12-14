// CampusRide — Number Plate Localization, Tracking, Preprocessing & ANPR Matcher
// Provides fast integral-image plate/QR region detection + tuned Tesseract.js LSTM OCR + Indian plate DB matching.
(function () {
  const WORK_WIDTH = 256;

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

  function formatPlateDisplay(str) {
    const raw = cleanAlnum(str);
    if (!raw) return '';
    // BH series: 22BH1234AA -> 22 BH 1234 AA
    const bh = raw.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
    if (bh) return `${bh[1]} ${bh[2]} ${bh[3]} ${bh[4]}`;
    // Standard Indian plate: SS DD L[LL] DDDD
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

  // Position-aware correction for Indian registration plates (e.g. MH 31 FL 5149, MH 12 A 1234, 22 BH 1234 AB)
  function correctIndianPlate(rawAlnum) {
    let s = cleanAlnum(rawAlnum);
    if (!s) return '';

    // Strip leading "IND" hologram text if followed by state code + digits (e.g., INDMH31FL5149 -> MH31FL5149)
    if (s.startsWith('IND') && s.length >= 10 && /^[A-Z0-9]{2}[0-9OIQDLZSGB]{1,2}/.test(s.slice(3))) {
      s = s.slice(3);
    }

    // BH series check
    if (/^\d{2}[B8][H4]/.test(s) && s.length >= 9 && s.length <= 10) {
      const yr = mapCharToDigit(s[0]) + mapCharToDigit(s[1]);
      const serLen = s.length - 8;
      const num = s.slice(4, 8).split('').map(mapCharToDigit).join('');
      const tail = s.slice(8, 8 + serLen).split('').map(mapCharToLetter).join('');
      return `${yr}BH${num}${tail}`;
    }

    if (s.length < 7 || s.length > 11) return s;

    // Last 4 characters are registration digits; first 2 are state letters; pos 2..3 are RTO digits
    const tailLen = 4;
    const headState = mapCharToLetter(s[0]) + mapCharToLetter(s[1]);
    // Decide 1-digit or 2-digit RTO code: mostly 2 digits in modern plates (pos 2..3), 1 digit only if length 7-8 and pos3 looks clearly letter-like
    const rtoLen = (s.length <= 8 && /[A-Z]/.test(s[3]) && !TO_DIGIT[s[3]]) ? 1 : 2;
    const rtoPart = s.slice(2, 2 + rtoLen).split('').map(mapCharToDigit).join('');
    const seriesEnd = Math.max(2 + rtoLen, s.length - tailLen);
    const seriesPart = s.slice(2 + rtoLen, seriesEnd).split('').map(mapCharToLetter).join('');
    const numPart = s.slice(seriesEnd).split('').map(mapCharToDigit).join('');
    return headState + rtoPart + seriesPart + numPart;
  }

  function scoreIndianPlateFormat(alnum) {
    if (!alnum) return 0;
    if (/^[A-Z]{2}\d{2}[A-Z]{1,2}\d{4}$/.test(alnum)) return 1.0;
    if (/^[A-Z]{2}\d{2}[A-Z]{3}\d{4}$/.test(alnum)) return 0.96;
    if (/^\d{2}BH\d{4}[A-Z]{1,2}$/.test(alnum)) return 0.96;
    if (/^[A-Z]{2}\d{1,2}\d{4}$/.test(alnum)) return 0.88;
    if (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{3,4}$/.test(alnum)) return 0.78;
    return 0;
  }

  function extractPlateCandidates(rawText) {
    const txt = String(rawText || '').toUpperCase();
    if (!txt.trim()) return [];

    // Strip standalone "IND" word tokens common on HSRP plates
    const cleanedText = txt.replace(/\bIND\b/g, ' ');
    const lines = cleanedText.split(/[\r\n]+/).map(l => cleanAlnum(l)).filter(Boolean);

    const pool = new Set();
    const joinedAll = cleanAlnum(cleanedText);
    if (joinedAll) pool.add(joinedAll);

    // Individual lines and adjacent line pairs (handles 2-line Indian plates: line 1 = MH31, line 2 = FL5149)
    for (let i = 0; i < lines.length; i++) {
      pool.add(lines[i]);
      if (i + 1 < lines.length) {
        pool.add(lines[i] + lines[i + 1]);
      }
      if (i + 2 < lines.length) {
        pool.add(lines[i] + lines[i + 1] + lines[i + 2]);
      }
    }

    // Slide windows of 7..11 chars over longer merged strings
    const candidates = new Map();
    const pushCandidate = (str, bonus = 0) => {
      if (!str || str.length < 7 || str.length > 11) return;
      const corrected = correctIndianPlate(str);
      for (const variant of [str, corrected]) {
        const fmtScore = scoreIndianPlateFormat(variant);
        const digitCount = (variant.match(/\d/g) || []).length;
        const letterCount = (variant.match(/[A-Z]/g) || []).length;
        if (digitCount < 3 || letterCount < 2) continue;
        const score = fmtScore + bonus + (variant === corrected ? 0.04 : 0);
        const prev = candidates.get(variant) || 0;
        if (score > prev) candidates.set(variant, score);
      }
    };

    for (const chunk of pool) {
      if (chunk.length >= 7 && chunk.length <= 11) {
        pushCandidate(chunk, 0.08);
      }
      if (chunk.length > 10) {
        for (let len = 8; len <= 10; len++) {
          for (let i = 0; i <= chunk.length - len; i++) {
            pushCandidate(chunk.slice(i, i + len), 0);
          }
        }
      }
    }

    return [...candidates.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([plate, score]) => ({ plate, score }));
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

  function matchPlateToPass(candidates, passes) {
    const validPasses = (passes || []).filter(d => {
      const v = cleanAlnum(d.van_no);
      return v && v !== 'STAFFPASS' && v.length >= 6;
    });

    if (!candidates || candidates.length === 0) {
      return { status: 'none', matchedDriver: null, plateText: '', formattedPlate: '', score: 0, alternatives: [] };
    }

    let bestMatch = null;
    const rankedMatches = [];

    for (const cand of candidates.slice(0, 10)) {
      for (const driver of validPasses) {
        const target = cleanAlnum(driver.van_no);
        if (!target) continue;

        if (cand.plate === target) {
          rankedMatches.push({ driver, target, candidate: cand.plate, similarity: 100, dist: 0 });
          continue;
        }

        const dist = ocrEditDistance(cand.plate, target);
        const maxLen = Math.max(cand.plate.length, target.length);
        const similarity = Math.max(0, Math.round((1 - dist / maxLen) * 100));

        // Tail-4 boost when state + 4 digits match
        const sameLast4 = cand.plate.slice(-4) === target.slice(-4);
        const effectiveSim = sameLast4 && cand.plate.slice(0, 2) === target.slice(0, 2)
          ? Math.min(99, similarity + 4)
          : similarity;

        if (effectiveSim >= 72) {
          rankedMatches.push({ driver, target, candidate: cand.plate, similarity: effectiveSim, dist });
        }
      }
    }

    // Deduplicate by driver id keeping best score
    const byDriver = new Map();
    for (const m of rankedMatches) {
      const prev = byDriver.get(m.driver.id);
      if (!prev || m.similarity > prev.similarity) {
        byDriver.set(m.driver.id, m);
      }
    }
    const deduped = [...byDriver.values()].sort((a, b) => b.similarity - a.similarity);
    bestMatch = deduped[0] || null;

    const topPlate = bestMatch ? bestMatch.target : candidates[0].plate;
    const formattedPlate = formatPlateDisplay(topPlate);

    if (bestMatch) {
      const margin = deduped.length > 1 ? bestMatch.similarity - deduped[1].similarity : 100;
      // High-confidence lock: exact match, OR pure visual-confusion match (dist <= 0.75) with clear margin
      if (bestMatch.similarity === 100 || (bestMatch.dist <= 0.75 && bestMatch.similarity >= 92 && margin >= 5)) {
        return {
          status: 'exact',
          matchedDriver: bestMatch.driver,
          plateText: bestMatch.target,
          formattedPlate: formatPlateDisplay(bestMatch.target),
          score: bestMatch.similarity,
          alternatives: deduped.slice(0, 3)
        };
      }
      if (bestMatch.similarity >= 78) {
        return {
          status: 'probable',
          matchedDriver: bestMatch.driver,
          plateText: bestMatch.target,
          formattedPlate: formatPlateDisplay(bestMatch.target),
          rawCandidate: bestMatch.candidate,
          score: bestMatch.similarity,
          alternatives: deduped.slice(0, 3)
        };
      }
    }

    // Check if the top candidate looks like a valid plate even though unregistered
    const bestRaw = candidates[0];
    if (bestRaw && bestRaw.score >= 0.82) {
      return {
        status: 'unregistered',
        matchedDriver: null,
        plateText: bestRaw.plate,
        formattedPlate: formatPlateDisplay(bestRaw.plate),
        score: Math.round(bestRaw.score * 100),
        alternatives: deduped.slice(0, 3)
      };
    }

    return { status: 'none', matchedDriver: null, plateText: '', formattedPlate: '', score: 0, alternatives: [] };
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

    // Integral-image target localization: finds rectangular number plates OR square QR patterns in ~2ms
    detectCandidateBox(video, mode = 'plate') {
      const vw = video && video.videoWidth;
      const vh = video && video.videoHeight;
      if (!vw || !vh) return null;

      const w = WORK_WIDTH;
      const h = Math.max(120, Math.round((vh / vw) * w));
      this.workCanvas.width = w;
      this.workCanvas.height = h;
      this.workCtx.drawImage(video, 0, 0, w, h);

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
        // White/silver plate OR commercial yellow plate background
        const isWhite = r > 125 && g > 125 && b > 120 && Math.max(r, g, b) - Math.min(r, g, b) < 42;
        const isYellow = r > 130 && g > 105 && b < 110 && (r - b) > 35 && (g - b) > 25;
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

          let hit = 0;
          if (mode === 'qr') {
            // 2D corner / checkerboard density characteristic of QR codes
            if ((gx > 22 && gy > 18) || (gx + gy > 52)) hit = 1;
          } else {
            // Plate characters produce crisp horizontal contrast transitions (vertical strokes)
            if (gx > 23 && gx >= gy * 0.7) hit = 1;
          }

          rowEdge += hit;
          rowBg += plateBg[idx];
          satEdge[satRow + x + 1] = satPrev + x + 1 < satEdge.length ? satEdge[satPrev + x + 1] + rowEdge : rowEdge;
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
        ? [
            { bw: 44, bh: 44 },
            { bw: 66, bh: 66 },
            { bw: 92, bh: 92 },
            { bw: 118, bh: 118 }
          ]
        : [
            { bw: 92, bh: 26 },
            { bw: 124, bh: 34 },
            { bw: 158, bh: 42 },
            { bw: 92, bh: 46 },
            { bw: 124, bh: 62 }
          ];

      const step = 6;
      for (const sh of shapes) {
        const { bw, bh } = sh;
        if (bw >= w - 12 || bh >= h - 12) continue;
        const area = bw * bh;

        for (let y = 6; y <= h - bh - 6; y += step) {
          for (let x = 6; x <= w - bw - 6; x += step) {
            const innerEdges = boxSum(satEdge, x, y, x + bw, y + bh);
            const density = innerEdges / area;

            if (mode === 'qr') {
              if (density < 0.14 || density > 0.68) continue;
            } else {
              if (density < 0.11 || density > 0.52) continue;
            }

            // Quiet-zone / border contrast: real plates & QRs stand out against surrounding surface
            const pad = Math.max(4, Math.round(bh * 0.28));
            const outerEdges = boxSum(satEdge, x - pad, y - pad, x + bw + pad, y + bh + pad);
            const outerArea = (bw + pad * 2) * (bh + pad * 2) - area;
            const ringDensity = outerArea > 0 ? (outerEdges - innerEdges) / outerArea : density;

            const contrastGain = density - ringDensity * 0.65;
            if (contrastGain < (mode === 'qr' ? 0.055 : 0.04)) continue;

            const bgRatio = boxSum(satBg, x, y, x + bw, y + bh) / area;
            const cx = (x + bw * 0.5) / w - 0.5;
            const cy = (y + bh * 0.5) / h - 0.5;
            const centerBias = 1 - 0.25 * Math.hypot(cx, cy);

            const score = mode === 'qr'
              ? contrastGain * (0.6 + 0.4 * Math.min(1, bgRatio * 1.4)) * centerBias
              : contrastGain * (0.45 + 0.75 * Math.min(1, bgRatio * 1.6)) * centerBias;

            if (!best || score > best.score) {
              best = { x, y, bw, bh, score };
            }
          }
        }
      }

      if (!best || best.score < (mode === 'qr' ? 0.065 : 0.05)) {
        return null;
      }

      // Add slight breathing padding around box so characters/finder patterns aren't clipped
      const padX = mode === 'qr' ? best.bw * 0.08 : best.bw * 0.08;
      const padY = mode === 'qr' ? best.bh * 0.08 : best.bh * 0.14;
      const nx = Math.max(0.02, (best.x - padX) / w);
      const ny = Math.max(0.02, (best.y - padY) / h);
      const nx2 = Math.min(0.98, (best.x + best.bw + padX) / w);
      const ny2 = Math.min(0.98, (best.y + best.bh + padY) / h);

      return {
        found: true,
        confidence: Math.min(1, best.score * 4),
        normBox: { x: nx, y: ny, w: nx2 - nx, h: ny2 - ny }
      };
    }

    // Crops full-HD region and generates: (1) contrast-stretched sharpened grayscale + (2) adaptive binarized canvas
    preparePlateCanvases(source, normBox) {
      const sw = source.videoWidth || source.naturalWidth || source.width;
      const sh = source.videoHeight || source.naturalHeight || source.height;
      if (!sw || !sh) return null;

      const box = normBox || { x: 0.14, y: 0.28, w: 0.72, h: 0.42 };
      const sx = Math.max(0, Math.round(box.x * sw));
      const sy = Math.max(0, Math.round(box.y * sh));
      const cropW = Math.max(80, Math.min(sw - sx, Math.round(box.w * sw)));
      const cropH = Math.max(36, Math.min(sh - sy, Math.round(box.h * sh)));

      // Upscale plate crop cleanly for Tesseract optimal character height (32-64px caps)
      const targetW = Math.max(360, Math.min(540, Math.round(cropW * (cropW < 260 ? 2 : 1.25))));
      const targetH = Math.max(110, Math.round(cropH * (targetW / cropW)));

      this.cropCanvas.width = targetW;
      this.cropCanvas.height = targetH;
      this.cropCtx.imageSmoothingEnabled = true;
      this.cropCtx.imageSmoothingQuality = 'high';
      this.cropCtx.drawImage(source, sx, sy, cropW, cropH, 0, 0, targetW, targetH);

      let previewDataUrl = '';
      try { previewDataUrl = this.cropCanvas.toDataURL('image/jpeg', 0.85); } catch {}

      const frame = this.cropCtx.getImageData(0, 0, targetW, targetH);
      const px = frame.data;
      const total = targetW * targetH;
      const gray = new Uint8Array(total);
      const hist = new Int32Array(256);

      let sum = 0;
      for (let i = 0, p = 0; i < total; i++, p += 4) {
        const g = (px[p] * 77 + px[p + 1] * 150 + px[p + 2] * 29) >> 8;
        gray[i] = g;
        hist[g]++;
        sum += g;
      }

      // Percentile contrast stretch (2%..98%)
      let pLow = 0, pHigh = 255, acc = 0;
      const loTarget = total * 0.02;
      const hiTarget = total * 0.98;
      for (let v = 0; v < 256; v++) {
        acc += hist[v];
        if (acc <= loTarget) pLow = v;
        if (acc <= hiTarget) pHigh = v;
      }
      const range = Math.max(24, pHigh - pLow);

      // Invert automatically if plate is light-text on dark-background (e.g. EV black plate)
      const meanLuma = sum / total;
      const invert = meanLuma < 88;

      const stretched = new Uint8Array(total);
      for (let i = 0; i < total; i++) {
        let val = Math.round(((gray[i] - pLow) * 255) / range);
        if (val < 0) val = 0;
        else if (val > 255) val = 255;
        if (invert) val = 255 - val;
        stretched[i] = val;
      }

      // Apply 3x3 gentle sharpen into Pass 1 canvas (cropCanvas)
      const outData = frame.data;
      for (let y = 1; y < targetH - 1; y++) {
        for (let x = 1; x < targetW - 1; x++) {
          const i = y * targetW + x;
          const sharp = Math.max(0, Math.min(255,
            Math.round(stretched[i] * 1.55 - 0.1375 * (
              stretched[i - 1] + stretched[i + 1] + stretched[i - targetW] + stretched[i + targetW]
            ))
          ));
          const p = i * 4;
          outData[p] = sharp;
          outData[p + 1] = sharp;
          outData[p + 2] = sharp;
          outData[p + 3] = 255;
        }
      }
      this.cropCtx.putImageData(frame, 0, 0);

      // Build Pass 2 adaptive local threshold canvas (handles shadows & yellow backgrounds)
      this.altCanvas.width = targetW;
      this.altCanvas.height = targetH;
      const sat = new Int32Array((targetW + 1) * (targetH + 1));
      const stride = targetW + 1;
      for (let y = 0; y < targetH; y++) {
        let rowSum = 0;
        const satRow = (y + 1) * stride;
        const satPrev = y * stride;
        const off = y * targetW;
        for (let x = 0; x < targetW; x++) {
          rowSum += stretched[off + x];
          sat[satRow + x + 1] = sat[satPrev + x + 1] + rowSum;
        }
      }

      const altImg = this.altCtx.createImageData(targetW, targetH);
      const altData = altImg.data;
      const r = Math.max(7, Math.round(targetH * 0.11));
      for (let y = 0; y < targetH; y++) {
        const y0 = Math.max(0, y - r);
        const y1 = Math.min(targetH, y + r + 1);
        for (let x = 0; x < targetW; x++) {
          const x0 = Math.max(0, x - r);
          const x1 = Math.min(targetW, x + r + 1);
          const area = (x1 - x0) * (y1 - y0);
          const localMean = (sat[y1 * stride + x1] - sat[y0 * stride + x1] - sat[y1 * stride + x0] + sat[y0 * stride + x0]) / area;
          const idx = y * targetW + x;
          const bw = stretched[idx] < localMean - 11 ? 0 : 255;
          const p = idx * 4;
          altData[p] = bw;
          altData[p + 1] = bw;
          altData[p + 2] = bw;
          altData[p + 3] = 255;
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
              tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789',
              tessedit_pageseg_mode: '6',
              preserve_interword_spaces: '0'
            });
            this.worker = w;
            if (onStatus) onStatus('Plate AI Ready');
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

    async recognizePlateFromSource(source, normBox, passes, opts = {}) {
      const prepared = this.preparePlateCanvases(source, normBox);
      if (!prepared) return { status: 'none', rawTexts: [] };

      const rawTexts = [];
      let allCandidates = [];

      // Fast browser-native TextDetector pass when supported
      if (this.textDetector) {
        try {
          const blocks = await this.textDetector.detect(prepared.enhancedCanvas);
          if (blocks && blocks.length > 0) {
            const txt = blocks.map(b => b.rawValue).join('\n');
            if (txt.trim()) rawTexts.push(txt);
          }
        } catch {}
      }

      const worker = await this.ensureWorker(opts.onStatus);
      if (worker) {
        try {
          // Single-line wide plates read cleanest with PSM 7; 2-line plates read cleanest with PSM 6
          const primaryPsm = prepared.aspect >= 2.25 ? '7' : '6';
          await worker.setParameters({ tessedit_pageseg_mode: primaryPsm });
          const res1 = await worker.recognize(prepared.enhancedCanvas);
          if (res1 && res1.data && res1.data.text) {
            rawTexts.push(res1.data.text);
          }

          allCandidates = extractPlateCandidates(rawTexts.join('\n'));
          const quickMatch = matchPlateToPass(allCandidates, passes);
          if (quickMatch.status === 'exact') {
            return { ...quickMatch, rawTexts, previewDataUrl: prepared.previewDataUrl };
          }

          // Second pass using adaptive threshold canvas & alternate PSM when shadows/glare hurt Pass 1
          const altPsm = primaryPsm === '7' ? '6' : '7';
          await worker.setParameters({ tessedit_pageseg_mode: altPsm });
          const res2 = await worker.recognize(prepared.binaryCanvas);
          if (res2 && res2.data && res2.data.text) {
            rawTexts.push(res2.data.text);
          }
        } catch (err) {
          console.warn('[PlateOCR] Recognize error:', err);
        }
      } else if (!this.textDetector) {
        return { status: 'unavailable', rawTexts: [], previewDataUrl: prepared.previewDataUrl };
      }

      allCandidates = extractPlateCandidates(rawTexts.join('\n'));
      const finalMatch = matchPlateToPass(allCandidates, passes);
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
    formatPlateDisplay,
    correctIndianPlate,
    extractPlateCandidates,
    matchPlateToPass
  };
})();
