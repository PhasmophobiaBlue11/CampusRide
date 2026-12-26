// CampusRide — Custom Computer Vision ANPR Engine (Zero-API, Unlimited Scans)
// Pipeline:
//   1. Full-Box Digital-Zoom Frame Capture
//   2. Custom Sobel Vertical-Edge + White/Yellow Plate-Color Integral-Image Localization
//   3. Multi-Scale Candidate Extraction (1-line horizontal & 2-line Indian plates)
//   4. 5%-95% Contrast Stretching + 3x3 Unsharp Mask + Sauvola Local Adaptive Binarization
//   5. Local WASM OCR + Indian RTO Slot-Aware Confusion-Matrix Repair & State Validation

(function (global) {
  const VALID_IN_STATES = new Set([
    'AP','AR','AS','BR','CG','CH','DD','DL','DN','GA','GJ','HP','HR','JH','JK',
    'KA','KL','LA','LD','MH','ML','MN','MP','MZ','NL','OD','OR','PB','PY','RJ',
    'SK','TN','TR','TS','UK','UP','WB','AN'
  ]);

  const TO_LETTER = {
    '0': 'O', '1': 'I', '2': 'Z', '4': 'A', '5': 'S', '6': 'G', '7': 'T', '8': 'B'
  };
  const TO_DIGIT = {
    'O': '0', 'D': '0', 'Q': '0', 'I': '1', 'L': '1', 'Z': '2', 'A': '4',
    'S': '5', 'G': '6', 'T': '7', 'B': '8'
  };

  function mapChar(ch, wantDigit) {
    if (wantDigit) {
      if (ch >= '0' && ch <= '9') return ch;
      return TO_DIGIT[ch] || ch;
    }
    if (ch >= 'A' && ch <= 'Z') return ch;
    return TO_LETTER[ch] || ch;
  }

  function repairIndianPlate(rawCandidate) {
    const s = String(rawCandidate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (s.length < 8 || s.length > 11) return null;

    // 1. Check BH series: DD BH DDDD L(L)
    if (s.length >= 9 && s.length <= 10) {
      const bh = mapChar(s[0], true) + mapChar(s[1], true) + 'BH' +
        mapChar(s[4], true) + mapChar(s[5], true) + mapChar(s[6], true) + mapChar(s[7], true) +
        s.slice(8).split('').map(c => mapChar(c, false)).join('');
      if (/^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/.test(bh) && (s[2] === 'B' || s[2] === '8') && (s[3] === 'H' || s[3] === 'M' || s[3] === 'N')) {
        return bh;
      }
    }

    // 2. Standard Indian Format: SS D(D) L(LL) DDDD
    // Try both 2-digit RTO (most common, e.g. MH31GE0780) and 1-digit RTO (e.g. DL4C1234)
    for (const rtoLen of [2, 1]) {
      const seriesLen = s.length - 2 - rtoLen - 4;
      if (seriesLen < 1 || seriesLen > 3) continue;

      const stRaw = s.slice(0, 2);
      let st = mapChar(stRaw[0], false) + mapChar(stRaw[1], false);
      // Handle 0 -> D vs O ambiguity on state code
      if (!VALID_IN_STATES.has(st)) {
        const alt0 = stRaw[0] === '0' ? 'D' : st[0];
        const alt1 = stRaw[1] === '0' ? 'D' : st[1];
        if (VALID_IN_STATES.has(alt0 + st[1])) st = alt0 + st[1];
        else if (VALID_IN_STATES.has(st[0] + alt1)) st = st[0] + alt1;
      }
      if (!VALID_IN_STATES.has(st)) continue;

      const rto = s.slice(2, 2 + rtoLen).split('').map(c => mapChar(c, true)).join('');
      const series = s.slice(2 + rtoLen, 2 + rtoLen + seriesLen).split('').map(c => mapChar(c, false)).join('');
      const num = s.slice(2 + rtoLen + seriesLen).split('').map(c => mapChar(c, true)).join('');

      const candidate = st + rto + series + num;
      if (/^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/.test(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  function extractIndianPlateFromOcr(rawText) {
    const cleaned = String(rawText || '')
      .toUpperCase()
      .replace(/\b(IND|1ND|IHD|IN0)\b/g, ' ')
      .replace(/[^A-Z0-9\s]/g, ' ');
    const compact = cleaned.replace(/\s+/g, '');
    if (!compact || compact.length < 7) return null;

    // Direct strict regex first
    const direct = compact.match(/[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}/g) || [];
    for (const m of direct) {
      if (VALID_IN_STATES.has(m.slice(0, 2))) return m;
    }

    // Sliding window with slot-aware confusion repair (handles 0/O, 1/I, 5/S, 8/B, etc.)
    for (let len = 10; len >= 8; len--) {
      for (let i = 0; i <= compact.length - len; i++) {
        const repaired = repairIndianPlate(compact.slice(i, i + len));
        if (repaired) return repaired;
      }
    }
    return null;
  }

  // Build 2D integral image (Float64Array of size (w+1)*(h+1))
  function buildIntegral(arr, w, h) {
    const stride = w + 1;
    const sat = new Float64Array(stride * (h + 1));
    for (let y = 1; y <= h; y++) {
      let rowSum = 0;
      const srcOff = (y - 1) * w;
      const dstOff = y * stride;
      const prevOff = (y - 1) * stride;
      for (let x = 1; x <= w; x++) {
        rowSum += arr[srcOff + (x - 1)];
        sat[dstOff + x] = sat[prevOff + x] + rowSum;
      }
    }
    return sat;
  }

  function boxSum(sat, stride, x1, y1, x2, y2) {
    return sat[y2 * stride + x2] - sat[y1 * stride + x2] - sat[y2 * stride + x1] + sat[y1 * stride + x1];
  }

  // Stage 1 & 2: Custom Computer Vision Plate Region Detector
  function detectCandidateBoxes(srcCanvas) {
    const W = 320, H = 320;
    const work = document.createElement('canvas');
    work.width = W;
    work.height = H;
    const wctx = work.getContext('2d', { willReadFrequently: true });
    wctx.drawImage(srcCanvas, 0, 0, W, H);
    const rgba = wctx.getImageData(0, 0, W, H).data;

    const gray = new Uint8Array(W * H);
    const plateColor = new Uint8Array(W * H);
    for (let i = 0, p = 0; i < rgba.length; i += 4, p++) {
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const l = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      gray[p] = l;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      // White plate (bright & low saturation, relaxed for outdoor shade) OR Yellow commercial/school van plate
      const isWhitePlate = l > 95 && (maxC - minC) < 65;
      const isYellowPlate = r > 105 && g > 88 && b < 115 && (r - b) > 38;
      plateColor[p] = (isWhitePlate || isYellowPlate) ? 1 : 0;
    }

    // Sobel vertical edge map (Gx) — captures vertical strokes of plate characters
    const edge = new Float32Array(W * H);
    for (let y = 1; y < H - 1; y++) {
      const row = y * W;
      for (let x = 1; x < W - 1; x++) {
        const gx =
          -gray[row - W + x - 1] + gray[row - W + x + 1]
          - 2 * gray[row + x - 1] + 2 * gray[row + x + 1]
          - gray[row + W + x - 1] + gray[row + W + x + 1];
        const mag = Math.abs(gx);
        edge[row + x] = mag > 45 ? Math.min(255, mag) : 0;
      }
    }

    const edgeSat = buildIntegral(edge, W, H);
    const colorSat = buildIntegral(plateColor, W, H);
    const stride = W + 1;

    // Multi-scale sliding windows covering 1-line (wide) & 2-line (compact) Indian plates, including distant vehicles
    const templates = [
      // 1-line plates (aspect ~3.6 - 4.5)
      { bw: 76, bh: 22 },
      { bw: 110, bh: 28 },
      { bw: 150, bh: 36 },
      { bw: 200, bh: 48 },
      { bw: 250, bh: 58 },
      // 2-line plates (aspect ~1.7 - 2.2)
      { bw: 68, bh: 36 },
      { bw: 90, bh: 46 },
      { bw: 130, bh: 64 },
      { bw: 175, bh: 86 }
    ];

    const candidates = [];
    const step = 10;
    for (const tpl of templates) {
      const area = tpl.bw * tpl.bh;
      for (let y = 8; y <= H - tpl.bh - 8; y += step) {
        for (let x = 8; x <= W - tpl.bw - 8; x += step) {
          const eSum = boxSum(edgeSat, stride, x, y, x + tpl.bw, y + tpl.bh);
          const eMean = eSum / area;
          if (eMean < 10) continue; // Not enough character strokes

          const cSum = boxSum(colorSat, stride, x, y, x + tpl.bw, y + tpl.bh);
          const cRatio = cSum / area;
          if (cRatio < 0.16) continue; // Not bright/yellow enough for a plate

          // Slight center-bias so centered plates win ties
          const cx = x + tpl.bw / 2;
          const cy = y + tpl.bh / 2;
          const distCenter = Math.hypot(cx - W / 2, cy - H / 2) / (W * 0.71);
          const score = eMean * (0.45 + cRatio) * (1.12 - 0.22 * distCenter);

          candidates.push({
            x: x / W,
            y: y / H,
            w: tpl.bw / W,
            h: tpl.bh / H,
            score,
            eMean,
            cRatio
          });
        }
      }
    }

    candidates.sort((a, b) => b.score - a.score);

    // Non-maximum suppression: pick top 2 non-overlapping boxes
    const picked = [];
    for (const c of candidates) {
      const overlaps = picked.some(p => {
        const ix = Math.max(0, Math.min(p.x + p.w, c.x + c.w) - Math.max(p.x, c.x));
        const iy = Math.max(0, Math.min(p.y + p.h, c.y + c.h) - Math.max(p.y, c.y));
        const inter = ix * iy;
        const union = p.w * p.h + c.w * c.h - inter;
        return union > 0 && (inter / union) > 0.35;
      });
      if (!overlaps) {
        picked.push(c);
        if (picked.length >= 2) break;
      }
    }

    const strongPlateVisible = picked.length > 0 && picked[0].score >= 22;
    return { picked, strongPlateVisible };
  }

  // Stage 3: Contrast Stretch + Unsharp Mask + returns BOTH Sharpened Grayscale AND Sauvola Binarized crops
  function preprocessPlateCrop(srcCanvas, normBox) {
    const sw = srcCanvas.width;
    const sh = srcCanvas.height;
    const padX = normBox.w * 0.10;
    const padY = normBox.h * 0.14;
    const sx = Math.max(0, Math.floor((normBox.x - padX) * sw));
    const sy = Math.max(0, Math.floor((normBox.y - padY) * sh));
    const ex = Math.min(sw, Math.ceil((normBox.x + normBox.w + padX) * sw));
    const ey = Math.min(sh, Math.ceil((normBox.y + normBox.h + padY) * sh));
    const cw = Math.max(40, ex - sx);
    const ch = Math.max(20, ey - sy);

    const outW = 520;
    const outH = Math.max(64, Math.round((outW / cw) * ch));
    const work = document.createElement('canvas');
    work.width = outW;
    work.height = outH;
    const ctx = work.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, outW, outH);

    const img = ctx.getImageData(0, 0, outW, outH);
    const d = img.data;
    const n = outW * outH;
    const gray = new Float32Array(n);
    const hist = new Uint32Array(256);

    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      gray[p] = g;
      hist[g]++;
    }

    // 5% - 95% contrast stretch
    let cum = 0, p5 = 0, p95 = 255;
    for (let v = 0; v < 256; v++) {
      cum += hist[v];
      if (cum <= n * 0.05) p5 = v;
      if (cum <= n * 0.95) p95 = v;
    }
    const span = Math.max(20, p95 - p5);
    const stretched = new Float32Array(n);
    for (let p = 0; p < n; p++) {
      stretched[p] = Math.max(0, Math.min(255, ((gray[p] - p5) * 255) / span));
    }

    // 3x3 Unsharp mask (sharpen edges)
    const sharp = new Float32Array(n);
    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const idx = y * outW + x;
        if (x === 0 || y === 0 || x === outW - 1 || y === outH - 1) {
          sharp[idx] = stretched[idx];
          continue;
        }
        const blur = (
          stretched[idx - outW - 1] + stretched[idx - outW] + stretched[idx - outW + 1] +
          stretched[idx - 1] + stretched[idx] + stretched[idx + 1] +
          stretched[idx + outW - 1] + stretched[idx + outW] + stretched[idx + outW + 1]
        ) / 9;
        sharp[idx] = Math.max(0, Math.min(255, stretched[idx] + 0.85 * (stretched[idx] - blur)));
      }
    }

    // Build sharpened grayscale canvas (great for reflective/shaded real plates)
    const border = 24;
    const grayCanvas = document.createElement('canvas');
    grayCanvas.width = outW + border * 2;
    grayCanvas.height = outH + border * 2;
    const gImg = ctx.createImageData(outW, outH);
    for (let p = 0; p < n; p++) {
      const v = Math.round(sharp[p]);
      const di = p * 4;
      gImg.data[di] = gImg.data[di + 1] = gImg.data[di + 2] = v;
      gImg.data[di + 3] = 255;
    }
    ctx.putImageData(gImg, 0, 0);
    const gctx = grayCanvas.getContext('2d');
    gctx.fillStyle = '#ffffff';
    gctx.fillRect(0, 0, grayCanvas.width, grayCanvas.height);
    gctx.drawImage(work, border, border);

    // Sauvola local adaptive thresholding via 2D integral image (window radius 10 => 21x21)
    const sq = new Float32Array(n);
    for (let p = 0; p < n; p++) sq[p] = sharp[p] * sharp[p];
    const sumSat = buildIntegral(sharp, outW, outH);
    const sqSat = buildIntegral(sq, outW, outH);
    const stride = outW + 1;
    const R = 10;
    const k = 0.22;

    for (let y = 0; y < outH; y++) {
      const y1 = Math.max(0, y - R);
      const y2 = Math.min(outH, y + R + 1);
      for (let x = 0; x < outW; x++) {
        const x1 = Math.max(0, x - R);
        const x2 = Math.min(outW, x + R + 1);
        const cnt = (x2 - x1) * (y2 - y1);
        const s1 = boxSum(sumSat, stride, x1, y1, x2, y2);
        const s2 = boxSum(sqSat, stride, x1, y1, x2, y2);
        const mean = s1 / cnt;
        const variance = Math.max(0, s2 / cnt - mean * mean);
        const std = Math.sqrt(variance);
        const thresh = mean * (1 + k * (std / 128 - 1));
        const idx = y * outW + x;
        const bin = sharp[idx] > thresh ? 255 : 0;
        const di = idx * 4;
        d[di] = d[di + 1] = d[di + 2] = bin;
        d[di + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Add 24px white quiet zone around binarized plate
    const binCanvas = document.createElement('canvas');
    binCanvas.width = outW + border * 2;
    binCanvas.height = outH + border * 2;
    const octx = binCanvas.getContext('2d');
    octx.fillStyle = '#ffffff';
    octx.fillRect(0, 0, binCanvas.width, binCanvas.height);
    octx.drawImage(work, border, border);
    return { binCanvas, grayCanvas };
  }

  async function detectAndRecognize(srcCanvas, worker) {
    const { picked, strongPlateVisible } = detectCandidateBoxes(srcCanvas);
    const boxes = [...picked];
    if (boxes.length === 0) {
      boxes.push({ x: 0.12, y: 0.30, w: 0.76, h: 0.40, score: 0 });
    }

    let bestPlate = null;
    let bestConf = 0;

    for (let bi = 0; bi < boxes.length; bi++) {
      const { binCanvas, grayCanvas } = preprocessPlateCrop(srcCanvas, boxes[bi]);

      // Pass 1: Sauvola Binarized
      const res1 = await worker.recognize(binCanvas);
      const p1 = extractIndianPlateFromOcr(res1?.data?.text || '');
      const c1 = Number(res1?.data?.confidence) || 0;
      if (p1 && c1 >= bestConf) {
        bestPlate = p1;
        bestConf = c1;
      }
      if (bestPlate && bestConf >= 66) break;

      // Pass 2 (for top candidate): Contrast-Stretched Sharpened Grayscale (handles outdoor glare/shade)
      if (bi === 0 && (!bestPlate || bestConf < 60)) {
        const res2 = await worker.recognize(grayCanvas);
        const p2 = extractIndianPlateFromOcr(res2?.data?.text || '');
        const c2 = Number(res2?.data?.confidence) || 0;
        if (p2 && c2 >= bestConf) {
          bestPlate = p2;
          bestConf = c2;
        }
        if (bestPlate && bestConf >= 66) break;
      }
    }

    return {
      plate: bestPlate,
      confidence: bestConf,
      strongPlateVisible
    };
  }

  global.CampusRideCV = {
    detectAndRecognize,
    extractIndianPlateFromOcr,
    repairIndianPlate
  };
})(window);
