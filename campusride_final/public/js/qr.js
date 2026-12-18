// CampusRide — QR Pass Generator, Decoder & Camera Scanner Utility
// Implements QR pass format: CAMPUSRIDE:DRIVER:<id>
// Includes Native BarcodeDetector + jsQR fallback + Canvas QR Generator + Instant Simulator

// Zero-Dependency Offline ISO-18004 QR Code Encoder (Versions 1..12, Alphanumeric + UTF-8 Byte, EC L/M/Q/H)
// Eliminates external qrserver.com rate-limits & missing images when printing 100+ passes at once
class CRQrEncoder {
  static ALPHANUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  // Alignment pattern center coordinates (versions 2..12)
  static ALIGN_COORDS = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58]
  ];
  // Total data codewords & RS blocks [ver] -> { L:[totalDataCw, ecPerBlk, g1Blks, g1Data, g2Blks, g2Data], M:..., Q:..., H:... }
  static RS_SPEC = {
    1:  { L:[19,7,1,19,0,0],   M:[16,10,1,16,0,0],  Q:[13,13,1,13,0,0],  H:[9,17,1,9,0,0] },
    2:  { L:[34,10,1,34,0,0],  M:[28,16,1,28,0,0],  Q:[22,22,1,22,0,0],  H:[16,28,1,16,0,0] },
    3:  { L:[55,15,1,55,0,0],  M:[44,26,1,44,0,0],  Q:[34,18,2,17,0,0],  H:[26,22,2,13,0,0] },
    4:  { L:[80,20,1,80,0,0],  M:[64,18,2,32,0,0],  Q:[48,26,2,24,0,0],  H:[36,16,4,9,0,0] },
    5:  { L:[108,26,1,108,0,0],M:[86,24,2,43,0,0],  Q:[62,18,2,15,2,16], H:[46,22,2,11,2,12] },
    6:  { L:[136,18,2,68,0,0], M:[108,16,4,27,0,0], Q:[76,24,4,19,0,0],  H:[60,28,4,15,0,0] },
    7:  { L:[156,20,2,78,0,0], M:[124,18,4,31,0,0], Q:[88,18,2,14,4,15], H:[66,26,4,13,1,14] },
    8:  { L:[194,24,2,97,0,0], M:[154,22,2,38,2,39],Q:[110,22,4,18,2,19],H:[86,26,4,14,2,15] },
    9:  { L:[232,30,2,116,0,0],M:[182,22,3,36,2,37],Q:[132,20,4,16,4,17],H:[100,24,4,12,4,13] },
    10: { L:[274,18,2,68,2,69],M:[216,26,4,43,1,44],Q:[154,24,6,19,2,20],H:[122,28,6,15,2,16] },
    11: { L:[324,20,4,81,0,0], M:[254,30,1,50,4,51],Q:[180,28,4,22,4,23],H:[140,24,3,12,8,13] },
    12: { L:[370,24,2,92,2,93],M:[290,22,6,36,2,37],Q:[206,26,4,20,6,21],H:[158,28,7,14,4,15] }
  };

  static initGfTables() {
    if (CRQrEncoder._gfExp) return;
    const exp = new Uint8Array(512);
    const log = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) {
      exp[i] = x;
      log[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) exp[i] = exp[i - 255];
    CRQrEncoder._gfExp = exp;
    CRQrEncoder._gfLog = log;
  }

  static gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return CRQrEncoder._gfExp[CRQrEncoder._gfLog[a] + CRQrEncoder._gfLog[b]];
  }

  static rsGeneratorPoly(degree) {
    CRQrEncoder.initGfTables();
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = CRQrEncoder._gfExp[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= CRQrEncoder.gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  static rsComputeEc(dataBytes, ecLen) {
    const gen = CRQrEncoder.rsGeneratorPoly(ecLen);
    const res = new Uint8Array(ecLen);
    for (let i = 0; i < dataBytes.length; i++) {
      const factor = dataBytes[i] ^ res[0];
      res.copyWithin(0, 1);
      res[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) {
          res[j] ^= CRQrEncoder.gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  static encodeUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(str));
    const utf8 = unescape(encodeURIComponent(str));
    const arr = new Array(utf8.length);
    for (let i = 0; i < utf8.length; i++) arr[i] = utf8.charCodeAt(i);
    return arr;
  }

  static pushBits(bits, val, count) {
    for (let i = count - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  }

  static isAlphanumeric(str) {
    for (let i = 0; i < str.length; i++) {
      if (CRQrEncoder.ALPHANUM.indexOf(str[i]) === -1) return false;
    }
    return true;
  }

  static buildDataBits(text, version, isAlpha, bytes) {
    const bits = [];
    if (isAlpha) {
      CRQrEncoder.pushBits(bits, 2, 4); // Alphanumeric mode
      CRQrEncoder.pushBits(bits, text.length, version <= 9 ? 9 : 11);
      for (let i = 0; i < text.length; i += 2) {
        if (i + 1 < text.length) {
          const v = CRQrEncoder.ALPHANUM.indexOf(text[i]) * 45 + CRQrEncoder.ALPHANUM.indexOf(text[i + 1]);
          CRQrEncoder.pushBits(bits, v, 11);
        } else {
          CRQrEncoder.pushBits(bits, CRQrEncoder.ALPHANUM.indexOf(text[i]), 6);
        }
      }
    } else {
      CRQrEncoder.pushBits(bits, 4, 4); // Byte mode
      CRQrEncoder.pushBits(bits, bytes.length, version <= 9 ? 8 : 16);
      for (let i = 0; i < bytes.length; i++) CRQrEncoder.pushBits(bits, bytes[i], 8);
    }
    return bits;
  }

  static chooseVersion(text, ecc = 'L') {
    const ecKey = ['L', 'M', 'Q', 'H'].includes(ecc) ? ecc : 'L';
    const isAlpha = CRQrEncoder.isAlphanumeric(text);
    const bytes = isAlpha ? null : CRQrEncoder.encodeUtf8Bytes(text);
    for (let ver = 1; ver <= 12; ver++) {
      const capBits = CRQrEncoder.RS_SPEC[ver][ecKey][0] * 8;
      const headerBits = 4 + (isAlpha ? (ver <= 9 ? 9 : 11) : (ver <= 9 ? 8 : 16));
      const payloadBits = isAlpha
        ? Math.floor(text.length / 2) * 11 + (text.length % 2) * 6
        : bytes.length * 8;
      if (headerBits + payloadBits <= capBits) {
        return { version: ver, ecKey, isAlpha, bytes };
      }
    }
    return null;
  }

  static makeCodewords(text, ecc = 'L') {
    const plan = CRQrEncoder.chooseVersion(text, ecc);
    if (!plan) return null;
    const { version, ecKey, isAlpha, bytes } = plan;
    const [totalDataCw, ecPerBlk, g1Blks, g1Data, g2Blks, g2Data] = CRQrEncoder.RS_SPEC[version][ecKey];

    const bits = CRQrEncoder.buildDataBits(text, version, isAlpha, bytes);
    const maxBits = totalDataCw * 8;
    CRQrEncoder.pushBits(bits, 0, Math.min(4, maxBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    const pads = [0xec, 0x11];
    let pIdx = 0;
    while (bits.length < maxBits) {
      CRQrEncoder.pushBits(bits, pads[pIdx % 2], 8);
      pIdx++;
    }

    const dataBytes = new Uint8Array(totalDataCw);
    for (let i = 0; i < totalDataCw; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
      dataBytes[i] = b;
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let g = 0; g < g1Blks; g++) {
      const blk = dataBytes.subarray(offset, offset + g1Data);
      offset += g1Data;
      dataBlocks.push(blk);
      ecBlocks.push(CRQrEncoder.rsComputeEc(blk, ecPerBlk));
    }
    for (let g = 0; g < g2Blks; g++) {
      const blk = dataBytes.subarray(offset, offset + g2Data);
      offset += g2Data;
      dataBlocks.push(blk);
      ecBlocks.push(CRQrEncoder.rsComputeEc(blk, ecPerBlk));
    }

    const interleaved = [];
    const maxDataLen = Math.max(g1Data, g2Data);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < dataBlocks.length; b++) {
        if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlk; i++) {
      for (let b = 0; b < ecBlocks.length; b++) interleaved.push(ecBlocks[b][i]);
    }
    return { version, ecKey, codewords: interleaved };
  }

  static formatBits(ecKey, maskIdx) {
    const ecVal = { M: 0, L: 1, H: 2, Q: 3 }[ecKey];
    const data = (ecVal << 3) | maskIdx;
    let rem = data << 10;
    for (let i = 4; i >= 0; i--) {
      if ((rem >>> (i + 10)) & 1) rem ^= (0x537 << i);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  static versionBits(version) {
    let rem = version << 12;
    for (let i = 5; i >= 0; i--) {
      if ((rem >>> (i + 12)) & 1) rem ^= (0x1f25 << i);
    }
    return (version << 12) | rem;
  }

  static placeFunctionPatterns(version) {
    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const on = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          grid[r][c] = on ? 1 : 0;
          isFunc[r][c] = 1;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns
    const coords = CRQrEncoder.ALIGN_COORDS[version] || [];
    for (const r0 of coords) {
      for (const c0 of coords) {
        if (isFunc[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            grid[r0 + dr][c0 + dc] = on ? 1 : 0;
            isFunc[r0 + dr][c0 + dc] = 1;
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const bit = i % 2 === 0 ? 1 : 0;
      if (!isFunc[6][i]) { grid[6][i] = bit; isFunc[6][i] = 1; }
      if (!isFunc[i][6]) { grid[i][6] = bit; isFunc[i][6] = 1; }
    }

    // Dark module + reserve format info cells
    grid[size - 8][8] = 1;
    isFunc[size - 8][8] = 1;
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        isFunc[8][i] = 1;
        isFunc[i][8] = 1;
      }
      if (i < 8) {
        isFunc[8][size - 1 - i] = 1;
        if (i < 7) isFunc[size - 1 - i][8] = 1;
      }
    }
    if (version >= 7) {
      const vb = CRQrEncoder.versionBits(version);
      for (let i = 0; i < 18; i++) {
        const bit = (vb >>> i) & 1;
        const a = Math.floor(i / 3), b = size - 11 + (i % 3);
        grid[a][b] = bit; isFunc[a][b] = 1;
        grid[b][a] = bit; isFunc[b][a] = 1;
      }
    }
    return { size, grid, isFunc };
  }

  static drawFormatBits(grid, size, ecKey, maskIdx) {
    const bits = CRQrEncoder.formatBits(ecKey, maskIdx);
    for (let i = 0; i < 6; i++) grid[8][i] = (bits >>> i) & 1;
    grid[8][7] = (bits >>> 6) & 1;
    grid[8][8] = (bits >>> 7) & 1;
    grid[7][8] = (bits >>> 8) & 1;
    for (let i = 9; i < 15; i++) grid[14 - i][8] = (bits >>> i) & 1;

    for (let i = 0; i < 8; i++) grid[8][size - 1 - i] = (bits >>> i) & 1;
    for (let i = 8; i < 15; i++) grid[size - 15 + i][8] = (bits >>> i) & 1;
  }

  static penaltyScore(grid, size) {
    let score = 0;
    for (let r = 0; r < size; r++) {
      let runC = 1, runR = 1;
      for (let c = 1; c < size; c++) {
        runR = (grid[r][c] === grid[r][c - 1]) ? runR + 1 : 1;
        if (runR === 5) score += 3; else if (runR > 5) score += 1;
        runC = (grid[c][r] === grid[c - 1][r]) ? runC + 1 : 1;
        if (runC === 5) score += 3; else if (runC > 5) score += 1;
      }
    }
    for (let r = 0; r < size - 1; r++) {
      for (let c = 0; c < size - 1; c++) {
        const v = grid[r][c];
        if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
      }
    }
    return score;
  }

  static encodeMatrix(text, ecc = 'L') {
    const cwRes = CRQrEncoder.makeCodewords(String(text || ''), ecc);
    if (!cwRes) return null;
    const { version, ecKey, codewords } = cwRes;
    const { size, grid: baseGrid, isFunc } = CRQrEncoder.placeFunctionPatterns(version);

    // Place data bits in zig-zag order
    const allBits = [];
    for (const byte of codewords) CRQrEncoder.pushBits(allBits, byte, 8);
    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const r = upward ? (size - 1 - step) : step;
        for (let dx = 0; dx < 2; dx++) {
          const c = col - dx;
          if (!isFunc[r][c]) {
            baseGrid[r][c] = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          }
        }
      }
      upward = !upward;
    }

    const maskFns = [
      (r, c) => (r + c) % 2 === 0,
      (r) => r % 2 === 0,
      (_, c) => c % 3 === 0,
      (r, c) => (r + c) % 3 === 0,
      (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
      (r, c) => ((r * c) % 2 + (r * c) % 3) === 0,
      (r, c) => (((r * c) % 2 + (r * c) % 3) % 2) === 0,
      (r, c) => (((r + c) % 2 + (r * c) % 3) % 2) === 0
    ];

    let bestGrid = null;
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      const cand = baseGrid.map(row => Int8Array.from(row));
      const fn = maskFns[m];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!isFunc[r][c] && fn(r, c)) cand[r][c] ^= 1;
        }
      }
      CRQrEncoder.drawFormatBits(cand, size, ecKey, m);
      const sc = CRQrEncoder.penaltyScore(cand, size);
      if (sc < bestScore) {
        bestScore = sc;
        bestGrid = cand;
      }
    }
    return { size, version, grid: bestGrid };
  }

  static toSvgMarkup(text, { ecc = 'L', margin = 4, className = '', attrSize = 0 } = {}) {
    const mat = CRQrEncoder.encodeMatrix(text, ecc);
    if (!mat) return null;
    const { size, grid } = mat;
    const total = size + margin * 2;
    let paths = '';
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c]) paths += `M${c + margin},${r + margin}h1v1h-1z`;
      }
    }
    const clsAttr = className ? ` class="${className}"` : '';
    const dimAttr = attrSize > 0 ? ` width="${attrSize}" height="${attrSize}"` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg"${dimAttr} viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"${clsAttr}><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths}" fill="#000000"/></svg>`;
  }

  static toSvgDataUrl(text, opts = {}) {
    const svg = CRQrEncoder.toSvgMarkup(text, opts);
    return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
  }

  static drawToCanvas(canvas, text, { size = 200, ecc = 'L', margin = 4 } = {}) {
    const mat = CRQrEncoder.encodeMatrix(text, ecc);
    if (!mat || !canvas) return false;
    const { size: dim, grid } = mat;
    const total = dim + margin * 2;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#000000';
    const cell = size / total;
    for (let r = 0; r < dim; r++) {
      for (let c = 0; c < dim; c++) {
        if (grid[r][c]) {
          ctx.fillRect(Math.floor((c + margin) * cell), Math.floor((r + margin) * cell), Math.ceil(cell), Math.ceil(cell));
        }
      }
    }
    return true;
  }
}

class QRUtils {
  static makePassPayload(driverId) {
    const raw = String(driverId || '').trim();
    if (!raw) return 'CAMPUSRIDE:DRIVER:';
    if (/^CAMPUSRIDE:DRIVER:/i.test(raw) || /^CR:/i.test(raw)) return raw;
    // Compact Version-1 Alphanumeric payload (21x21 modules) for fast, far-distance reading
    const drvMatch = raw.match(/^drv_([a-f0-9]{12,24})$/i);
    if (drvMatch) {
      return `CR:${drvMatch[1].toUpperCase()}`;
    }
    const compact = raw.replace(/\s+/g, '').toUpperCase();
    if (/^[A-Z0-9$%*+\-./:]{1,22}$/.test(compact)) {
      return `CR:${compact}`;
    }
    return `CAMPUSRIDE:DRIVER:${raw}`;
  }

  static parsePassPayload(payload) {
    if (typeof payload !== 'string') return null;
    const raw = payload.trim();
    if (/^CAMPUSRIDE:DRIVER:/i.test(raw)) {
      return raw.slice('CAMPUSRIDE:DRIVER:'.length).trim();
    }
    if (/^CR:/i.test(raw)) {
      const tok = raw.slice(3).trim();
      return /^[0-9a-f]{12,24}$/i.test(tok) ? `drv_${tok.toLowerCase()}` : tok;
    }
    return null;
  }

  static buildQrImageUrl(data, { size = 320, ecc = 'L', margin = 4 } = {}) {
    const localUrl = CRQrEncoder.toSvgDataUrl(data, { ecc, margin });
    if (localUrl) return localUrl;
    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&ecc=${ecc}&margin=${margin}&data=${encodeURIComponent(data)}`;
  }

  static buildQrSvgMarkup(data, { ecc = 'L', margin = 4, className = '', attrSize = 0 } = {}) {
    return CRQrEncoder.toSvgMarkup(data, { ecc, margin, className, attrSize });
  }

  static makeInfoPayload(driver) {
    return `CampusRide — ${driver.label} | Driver: ${driver.driver_name} | Vehicle: ${driver.van_no} | Contact: ${driver.phone || 'N/A'}`;
  }

  // Draw QR code onto a Canvas element locally in memory (instant, offline, zero rate-limit failures)
  static renderToCanvas(canvas, text, size = 200) {
    if (!canvas) return;
    if (CRQrEncoder.drawToCanvas(canvas, text, { size, ecc: 'L', margin: 4 })) {
      return;
    }
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = QRUtils.buildQrImageUrl(text, { size: Math.max(260, size), ecc: 'L', margin: 4 });
    img.onload = () => {
      ctx.drawImage(img, 0, 0, size, size);
    };
    img.onerror = () => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#0f172a';
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, size - 20, size - 20);
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CampusRide Pass', size / 2, size / 2 - 10);
      ctx.font = '10px monospace';
      ctx.fillText(text.slice(0, 22), size / 2, size / 2 + 15);
    };
  }
}

// License Plate Auto-Spacing & Formatter Utility
// Format: __ __ __ ____ (e.g. MH 12 AB 1234)
window.formatLicensePlate = function(val) {
  if (!val) return '';
  const raw = String(val).replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
  const parts = [];
  if (raw.length > 0) parts.push(raw.slice(0, 2));
  if (raw.length > 2) parts.push(raw.slice(2, 4));
  if (raw.length > 4) parts.push(raw.slice(4, 6));
  if (raw.length > 6) parts.push(raw.slice(6, 10));
  return parts.join(' ');
};

window.attachPlateFormatter = function(inputEl) {
  if (!inputEl) return;
  inputEl.placeholder = '__ __ __ ____';
  inputEl.setAttribute('autocomplete', 'off');
  inputEl.setAttribute('autocapitalize', 'characters');
  inputEl.setAttribute('spellcheck', 'false');
  inputEl.setAttribute('maxlength', '13'); // 2 + 1 + 2 + 1 + 2 + 1 + 4 = 13 chars

  const update = () => {
    const oldVal = inputEl.value;
    const formatted = window.formatLicensePlate(oldVal);
    if (oldVal !== formatted) {
      inputEl.value = formatted;
    }
  };

  inputEl.addEventListener('input', update);
  inputEl.addEventListener('paste', () => setTimeout(update, 0));
  if (inputEl.value) update();
};

window.QRUtils = QRUtils;

// Single Pass Print Helper (Prints ONLY QR, Name, and Number — No vehicle details)
window.printSinglePass = function({ label, name, number, id, payload, isInfoQr }) {
  const driverId = id || label;
  const qrPayload = payload || QRUtils.makePassPayload(driverId);
  const qrUrl = QRUtils.buildQrImageUrl(qrPayload, { size: 420, ecc: isInfoQr ? 'M' : 'L', margin: 1 });
  const printWin = window.open('', '_blank', 'width=500,height=600');
  if (!printWin) {
    if (typeof window.crAlert === 'function') {
      window.crAlert({
        title: 'Popups Blocked',
        message: 'Please allow popups in your browser to open the printable pass layout.',
        tone: 'warning',
        icon: '🖨️',
        badge: 'Print Layout'
      });
    } else if (window.showToast) {
      window.showToast('Please allow popups to open the print layout.', 'error');
    }
    return;
  }
  const cleanNum = label || number || '';
  const titleText = isInfoQr ? `Info QR - ${cleanNum}` : `Pass - ${name || cleanNum}`;

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>${titleText}</title>
      <style>
        @page { size: auto; margin: 15mm; }
        body {
          margin: 0;
          padding: 20px;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #fff;
          color: #0f172a;
        }
        .pass-card {
          border: 2px dashed #64748b;
          border-radius: 16px;
          padding: 16px;
          text-align: center;
          width: 380px;
          box-sizing: border-box;
        }
        .pass-card img {
          width: 330px;
          height: 330px;
          display: block;
          margin: 0 auto 10px auto;
          image-rendering: pixelated;
          image-rendering: crisp-edges;
        }
        .pass-num {
          font-size: ${isInfoQr ? '22px' : '15px'};
          font-weight: 800;
          color: #334155;
          margin: 0 0 ${isInfoQr ? '0' : '4px'} 0;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        }
        .pass-name {
          font-size: 20px;
          font-weight: 800;
          margin: 0;
          color: #0f172a;
        }
      </style>
    </head>
    <body>
      <div class="pass-card">
        <img src="${qrUrl}" alt="QR" onload="window.print();" />
        ${isInfoQr ? `
          <div class="pass-num">${cleanNum}</div>
        ` : `
          <div class="pass-num">${cleanNum}</div>
          <div class="pass-name">${name}</div>
        `}
      </div>
    </body>
    </html>
  `);
  printWin.document.close();
};

// Bulk Pass Print Helper (Prints all driver/staff QRs, maximum 6 QRs per A4 sheet)
window.printBulkPasses = function(arg1, arg2) {
  let title = 'Campus Passes';
  let passList = [];
  if (Array.isArray(arg1)) {
    passList = arg1;
    title = typeof arg2 === 'string' ? arg2 : 'Campus Passes';
  } else if (Array.isArray(arg2)) {
    title = typeof arg1 === 'string' ? arg1 : 'Campus Passes';
    passList = arg2;
  }

  if (!Array.isArray(passList) || passList.length === 0) {
    if (window.showToast) window.showToast('No passes to print.', 'error');
    return;
  }

  // Chunk passes into maximum 6 passes per A4 page (§A4 6-per-page format)
  const pageSize = 6;
  const pages = [];
  for (let i = 0; i < passList.length; i += pageSize) {
    pages.push(passList.slice(i, i + pageSize));
  }

  const printWin = window.open('', '_blank', 'width=850,height=900');
  if (!printWin) {
    if (typeof window.crAlert === 'function') {
      window.crAlert({
        title: 'Popups Blocked',
        message: 'Please allow popups in your browser to open the printable A4 pass layout.',
        tone: 'warning',
        icon: '🖨️',
        badge: 'Print Layout'
      });
    } else if (window.showToast) {
      window.showToast('Please allow popups to open the print layout.', 'error');
    }
    return;
  }

  const escPrint = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let pagesHtml = '';
  pages.forEach((pageItems) => {
    let cardsHtml = '';
    pageItems.forEach(item => {
      const driverId = item.id || item.label;
      const payload = QRUtils.makePassPayload(driverId);
      const svgMarkup = QRUtils.buildQrSvgMarkup(payload, { ecc: 'L', margin: 1, className: 'qr-svg', attrSize: 280 });
      const qrMedia = svgMarkup
        ? svgMarkup
        : `<img src="${QRUtils.buildQrImageUrl(payload, { size: 400, ecc: 'L', margin: 1 })}" alt="QR" />`;
      const name = escPrint(item.name || item.driver_name || 'Staff Member');
      const labelOnly = escPrint(item.label || item.number || 'Pass');

      cardsHtml += `
        <div class="qr-card">
          ${qrMedia}
          <div class="qr-num">${labelOnly}</div>
          <div class="qr-name">${name}</div>
        </div>
      `;
    });

    pagesHtml += `
      <div class="a4-page">
        ${cardsHtml}
      </div>
    `;
  });

  printWin.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>${title} (${passList.length} Total)</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 6mm;
        }
        * {
          box-sizing: border-box;
        }
        body {
          margin: 0;
          padding: 0;
          background: #f8fafc;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          color: #0f172a;
        }
        .print-toolbar {
          position: sticky;
          top: 0;
          background: #1e293b;
          color: #fff;
          padding: 12px 20px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          z-index: 100;
          box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        }
        .print-btn {
          background: #10b981;
          color: #fff;
          border: none;
          padding: 8px 18px;
          border-radius: 8px;
          font-weight: 700;
          font-size: 14px;
          cursor: pointer;
        }
        .print-btn:hover {
          background: #059669;
        }
        .a4-page {
          width: 196mm;
          height: 282mm;
          margin: 15px auto;
          background: #fff;
          box-shadow: 0 0 10px rgba(0,0,0,0.1);
          padding: 2mm;
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          grid-template-rows: repeat(3, 1fr);
          gap: 3mm;
          page-break-after: always;
          break-after: page;
          page-break-inside: avoid;
          break-inside: avoid;
          overflow: hidden;
        }
        .a4-page:last-child {
          page-break-after: auto;
          break-after: auto;
        }
        .qr-card {
          border: 1.5px dashed #94a3b8;
          border-radius: 10px;
          padding: 2px 4px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          background: #fff;
          overflow: hidden;
          page-break-inside: avoid;
          break-inside: avoid;
        }
        .qr-card img,
        .qr-card .qr-svg {
          width: 76mm;
          height: 76mm;
          max-width: 100%;
          flex-shrink: 0;
          display: block;
          margin: 0 auto 2px auto;
        }
        .qr-name {
          font-size: 13px;
          font-weight: 800;
          color: #0f172a;
          margin: 1px 0 0 0;
          line-height: 1.15;
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .qr-num {
          font-size: 11px;
          font-weight: 700;
          color: #475569;
          margin: 0;
          line-height: 1.1;
        }
        @media print {
          body {
            background: #fff;
          }
          .print-toolbar {
            display: none !important;
          }
          .a4-page {
            margin: 0 !important;
            padding: 2mm !important;
            box-shadow: none !important;
            width: 100% !important;
            height: 282mm !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="print-toolbar">
        <div>
          <b>${title}</b> — ${passList.length} Passes (${pages.length} A4 Pages, max 6 per page) • <span style="color:#34d399;">✓ All ${passList.length} QRs Rendered Offline</span>
        </div>
        <button class="print-btn" onclick="window.print()">🖨️ Print All Passes</button>
      </div>
      ${pagesHtml}
    </body>
    </html>
  `);
  printWin.document.close();
};

// Global QR Modal Helper for Driver / Staff Pass
window.drawQrCanvasFallback = function(imgElement, encodedData) {
  try {
    const parent = imgElement.parentElement;
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 220;
    canvas.className = 'rounded-xl mx-auto block shadow-xs';
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 220, 220);
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, 204, 204);
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CampusRide Pass', 110, 80);
    ctx.font = 'bold 11px monospace';
    const text = decodeURIComponent(encodedData || '');
    ctx.fillText(text.slice(0, 22), 110, 115);
    ctx.fillText(text.slice(22, 44), 110, 135);
    ctx.fillStyle = '#10b981';
    ctx.fillText('✓ Gate Pass Active', 110, 165);
    if (parent) parent.replaceChild(canvas, imgElement);
  } catch (e) {}
};

window.showPassModal = function({ id, label, name, plate, phone, type }) {
  const driverId = id || label;
  const isStaff = type === 'staff' || (label && label.toLowerCase().startsWith('staff')) || plate === 'Staff Pass';
  const payload = QRUtils.makePassPayload(driverId);
  const qrUrl = QRUtils.buildQrImageUrl(payload, { size: 360, ecc: 'L', margin: 2 });

  const isRawId = (str) => typeof str === 'string' && (str.startsWith('drv_') || str.startsWith('usr_') || str.startsWith('id_') || str.length > 25);
  const cleanLabel = (label && !isRawId(label)) ? label : (isStaff ? 'Staff Pass' : 'Vehicle Pass');
  const cleanName = (name && !isRawId(name)) ? name : (isStaff ? 'Campus Staff' : 'Transit Driver');

  // Remove any previously open pass modal to prevent duplicates
  const existing = document.getElementById('campusride-pass-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'campusride-pass-modal';
  modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fade-in';

  const badgeClass = isStaff 
    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800' 
    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800';
  const badgeIcon = isStaff ? '👔' : '🚌';

  modal.innerHTML = `
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-sm shadow-2xl p-6 space-y-4 text-center animate-fade-in-up">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
        <span class="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-md border ${badgeClass}">
          <span>${badgeIcon}</span> <span>${cleanLabel}</span>
        </span>
        <button id="close-qr-pass-modal" class="text-slate-400 hover:text-slate-600 dark:hover:text-white text-xl font-bold p-1 cursor-pointer" title="Close">✕</button>
      </div>

      <!-- Minimalist Pass Content: Only QR, Name, and Label Number (No vehicle plate or vehicle type) -->
      <div id="printable-pass-card" class="p-4 bg-white rounded-2xl border-2 border-dashed border-slate-300 text-slate-900 space-y-2.5 mx-auto shadow-sm" style="max-width:300px;">
        <div class="mx-auto bg-white rounded-xl flex items-center justify-center overflow-hidden" style="width:240px;height:240px;">
          <img src="${qrUrl}" width="240" height="240" alt="QR Pass" class="rounded-xl mx-auto block" style="width:240px;height:240px;"
               onerror="window.drawQrCanvasFallback(this, '${encodeURIComponent(payload)}');" />
        </div>
        <div>
          <div class="text-xs font-mono font-bold text-slate-600 mb-0.5">${cleanLabel}</div>
          <div class="text-base font-black text-slate-900 leading-snug">${cleanName}</div>
        </div>
      </div>

      <div class="flex items-center gap-2 pt-1">
        <button id="print-qr-pass-btn" class="cr-btn cr-btn-primary flex-1 py-2.5 text-xs font-bold cursor-pointer shadow-md flex items-center justify-center gap-1.5">
          <span>🖨️</span> <span>Print Pass</span>
        </button>
        <button id="dismiss-qr-pass-btn" class="cr-btn bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 py-2.5 px-4 text-xs font-bold cursor-pointer">
          Close
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const closeModal = () => {
    modal.remove();
    document.removeEventListener('keydown', handleEsc);
  };
  const handleEsc = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', handleEsc);

  modal.querySelector('#close-qr-pass-modal').onclick = closeModal;
  modal.querySelector('#dismiss-qr-pass-btn').onclick = closeModal;
  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };

  modal.querySelector('#print-qr-pass-btn').onclick = () => {
    if (typeof window.printSinglePass === 'function') {
      window.printSinglePass({ id: driverId, label: cleanLabel, name: cleanName, number: cleanLabel, type: isStaff ? 'staff' : 'van' });
    } else {
      window.print();
    }
  };
};

window.showDriverPassQRModal = window.showPassModal;
window.showStaffPassQRModal = window.showPassModal;

window.showDriverInfoQRModal = function({ id, label, name, phone, plate, vehicle_type }) {
  const driverId = id || label;
  const cleanLabel = label || 'Campus Van';
  const cleanName = name || 'Driver';
  const cleanPhone = phone || '';
  const cleanPlate = (plate && plate !== 'Staff Pass' && plate !== 'STAFF PASS') ? plate : '';
  const cleanVehicleType = vehicle_type || '4_wheeler';

  // Construct structured JSON payload for Info QR
  const infoPayloadObj = {
    type: 'CAMPUSRIDE_DRIVER_INFO',
    id: driverId,
    label: cleanLabel,
    name: cleanName,
    phone: cleanPhone,
    van_no: cleanPlate,
    vehicle_type: cleanVehicleType
  };
  const payloadString = JSON.stringify(infoPayloadObj);
  const qrUrl = QRUtils.buildQrImageUrl(payloadString, { size: 280, ecc: 'M', margin: 2 });

  // Remove any previously open modal
  const existing = document.getElementById('campusride-info-qr-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'campusride-info-qr-modal';
  modal.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 animate-fade-in';

  const typeIcon = cleanVehicleType === '2_wheeler' ? '🛵' : '🚗';
  const typeText = cleanVehicleType === '2_wheeler' ? '2 Wheeler' : '4 Wheeler Van';

  modal.innerHTML = `
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-sm shadow-2xl p-6 space-y-4 text-center animate-fade-in-up">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
        <span class="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-md border bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800">
          <span>ℹ️</span> <span>Driver Info QR</span>
        </span>
        <button id="close-info-qr-modal" class="text-slate-400 hover:text-slate-600 dark:hover:text-white text-xl font-bold p-1 cursor-pointer" title="Close">✕</button>
      </div>

      <!-- Info QR Card (Shows ONLY Driver Number below QR) -->
      <div id="printable-info-card" class="p-4 bg-white rounded-2xl border-2 border-dashed border-indigo-300 text-slate-900 space-y-3 max-w-[270px] mx-auto shadow-sm">
        <div class="w-[200px] h-[200px] mx-auto bg-slate-50 rounded-xl flex items-center justify-center overflow-hidden">
          <img src="${qrUrl}" width="200" height="200" alt="Driver Info QR" class="rounded-xl shadow-xs mx-auto block" 
               onerror="window.drawQrCanvasFallback(this, '${encodeURIComponent(payloadString)}');" />
        </div>
        <div class="text-center pt-0.5">
          <div class="text-lg font-black font-mono text-slate-900 tracking-wide">${cleanLabel}</div>
        </div>
      </div>

      <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-tight">
        Teachers & Staff scan this QR with the <b>Info QR Scanner</b> to check whether this driver has arrived on campus, departed, or not yet arrived.
      </p>

      <div class="flex items-center gap-2 pt-1">
        <button id="print-info-qr-btn" class="cr-btn cr-btn-primary flex-1 py-2.5 text-xs font-bold cursor-pointer shadow-md flex items-center justify-center gap-1.5">
          <span>🖨️</span> <span>Print Info QR</span>
        </button>
        <button id="dismiss-info-qr-btn" class="cr-btn bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 py-2.5 px-4 text-xs font-bold cursor-pointer">
          Close
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const closeModal = () => {
    modal.remove();
    document.removeEventListener('keydown', handleEsc);
  };
  const handleEsc = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', handleEsc);

  modal.querySelector('#close-info-qr-modal').onclick = closeModal;
  modal.querySelector('#dismiss-info-qr-btn').onclick = closeModal;
  modal.onclick = (e) => {
    if (e.target === modal) closeModal();
  };

  modal.querySelector('#print-info-qr-btn').onclick = () => {
    if (typeof window.printSinglePass === 'function') {
      window.printSinglePass({
        id: driverId,
        label: cleanLabel,
        name: '',
        number: cleanLabel,
        payload: payloadString,
        isInfoQr: true
      });
    } else {
      window.print();
    }
  };
};

window.qrPayload = {
  buildPassQR: (label, name, plate, phone, id) => {
    return QRUtils.makePassPayload(id || label);
  },
  renderCanvas: (container, text, size = 180) => {
    if (!container) return;
    const qrUrl = QRUtils.buildQrImageUrl(text, { size: Math.max(260, size), ecc: 'L', margin: 4 });
    container.innerHTML = `
      <div class="flex flex-col items-center justify-center p-2 bg-white rounded-xl">
        <img src="${qrUrl}" width="${size}" height="${size}" alt="QR Pass" class="rounded-lg shadow-sm mx-auto" />
        <div class="text-[11px] font-semibold text-emerald-600 mt-2 flex items-center justify-center gap-1">✓ Authorized Gate Pass</div>
      </div>
    `;
  }
};

// Shared Multi-Pass Anti-Glare, Tilt-Tolerant & Adaptive QR Decoder
// Defeats screen/gloss reflections, skewed angles, uneven shadows, and motion blur
class CampusRideQrDecoder {
  constructor() {
    this.luma = new Uint8Array(0);
    this.sharpened = new Uint8Array(0);
    this.integral = new Int32Array(0);
    this.hist = new Int32Array(64);
  }

  ensureBuffers(pixelCount, w, h) {
    if (this.luma.length < pixelCount) {
      this.luma = new Uint8Array(pixelCount);
      this.sharpened = new Uint8Array(pixelCount);
    }
    const integralLen = (w + 1) * (h + 1);
    if (this.integral.length < integralLen) {
      this.integral = new Int32Array(integralLen);
    }
  }

  static async openCameraStream(facingMode = 'environment', deviceId = null) {
    const candidates = [];
    if (deviceId) {
      candidates.push(
        { video: { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 60 } } },
        { video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } },
        { video: { deviceId: { exact: deviceId } } }
      );
    }
    candidates.push(
      { video: { facingMode, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 60 } } },
      { video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } },
      { video: { facingMode } }
    );
    let lastErr = null;
    for (const constraints of candidates) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Camera unavailable');
  }

  static async listVideoCameras() {
    try {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
        return [];
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter(d => d && d.kind === 'videoinput');
      return videoInputs.map((d, idx) => ({
        deviceId: d.deviceId,
        label: (d.label && d.label.trim()) ? d.label.trim() : `Camera ${idx + 1}`
      }));
    } catch {
      return [];
    }
  }

  static async tuneTrack(track) {
    if (!track || typeof track.getCapabilities !== 'function') return {};
    const caps = track.getCapabilities() || {};
    const adv = {};
    if (Array.isArray(caps.focusMode) && caps.focusMode.includes('continuous')) adv.focusMode = 'continuous';
    if (Array.isArray(caps.exposureMode) && caps.exposureMode.includes('continuous')) adv.exposureMode = 'continuous';
    if (Array.isArray(caps.whiteBalanceMode) && caps.whiteBalanceMode.includes('continuous')) adv.whiteBalanceMode = 'continuous';
    if (Object.keys(adv).length > 0) {
      try { await track.applyConstraints({ advanced: [adv] }); } catch {}
    }
    return caps;
  }

  drawRoi(source, srcW, srcH, roiMode, canvas, ctx, aspectX = 1, aspectY = 1) {
    let sx = 0, sy = 0, sw = srcW, sh = srcH;
    let maxDim = 760;

    if (roiMode === 'wide') {
      // 80% centered square keeps corners intact even when QR is tilted or slightly off-center
      const box = Math.round(Math.min(srcW, srcH) * 0.80);
      sx = Math.round((srcW - box) / 2);
      sy = Math.round((srcH - box) / 2);
      sw = box;
      sh = box;
      maxDim = 640;
    } else if (roiMode === 'tight') {
      // 52% centered crop boosts mid-distance QR codes
      const box = Math.round(Math.min(srcW, srcH) * 0.52);
      sx = Math.round((srcW - box) / 2);
      sy = Math.round((srcH - box) / 2);
      sw = box;
      sh = box;
      maxDim = 540;
    } else if (roiMode === 'far') {
      // 36% center telephoto crop locks onto small/distant QR passes on 1080p USB/mobile cameras
      const box = Math.round(Math.min(srcW, srcH) * 0.36);
      sx = Math.round((srcW - box) / 2);
      sy = Math.round((srcH - box) / 2);
      sw = box;
      sh = box;
      maxDim = 520;
    }

    const scale = Math.min(1, maxDim / Math.max(sw * aspectX, sh * aspectY));
    const dw = Math.max(120, Math.round(sw * aspectX * scale));
    const dh = Math.max(120, Math.round(sh * aspectY * scale));

    if (canvas.width !== dw) canvas.width = dw;
    if (canvas.height !== dh) canvas.height = dh;
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);
    return { dw, dh };
  }

  // Compresses bright specular glare/reflections, stretches contrast, and sharpens module edges
  applyAntiGlareAndSharpen(imgData, w, h) {
    const data = imgData.data;
    const n = w * h;
    this.ensureBuffers(n, w, h);
    const luma = this.luma;
    const hist = this.hist;
    hist.fill(0);

    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const y = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      luma[i] = y;
      hist[y >> 2]++;
    }

    // 3rd / 96th percentile limits ignore tiny bright glare spikes while stretching contrast
    const lowCut = Math.floor(n * 0.03);
    const highCut = Math.floor(n * 0.96);
    let acc = 0, lo = 0, hi = 255;
    let foundLo = false;
    for (let b = 0; b < 64; b++) {
      acc += hist[b];
      if (!foundLo && acc >= lowCut) { lo = b << 2; foundLo = true; }
      if (acc >= highCut) { hi = Math.min(255, (b << 2) + 3); break; }
    }
    const span = Math.max(24, hi - lo);
    const invSpan = 255 / span;

    // Stretch + mild highlight compression so glossy glare doesn't wash dark modules gray
    for (let i = 0; i < n; i++) {
      let v = (luma[i] - lo) * invSpan;
      if (v <= 0) v = 0;
      else if (v >= 255) v = 255;
      else {
        const norm = v / 255;
        // Gamma > 1 pulls glare-lifted midtones darker so white streaks separate from black squares
        v = Math.pow(norm, 1.32) * 255;
      }
      luma[i] = v < 0 ? 0 : (v > 255 ? 255 : v | 0);
    }

    // 5-tap edge sharpening restores crisp square boundaries on tilted/slightly blurry QRs
    const sharp = this.sharpened;
    sharp.set(luma.subarray(0, n));
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const c = luma[idx];
        const detail = (4 * c - luma[idx - 1] - luma[idx + 1] - luma[idx - w] - luma[idx + w]) >> 1;
        const val = c + detail;
        sharp[idx] = val < 0 ? 0 : (val > 255 ? 255 : val);
      }
    }

    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const v = sharp[i];
      data[p] = v;
      data[p + 1] = v;
      data[p + 2] = v;
      data[p + 3] = 255;
    }
  }

  // Bradley-Roth integral-image local adaptive threshold: defeats uneven glare & shadows across the QR
  applyAdaptiveThreshold(imgData, w, h) {
    const data = imgData.data;
    const n = w * h;
    this.ensureBuffers(n, w, h);
    const luma = this.luma;
    const integ = this.integral;
    const stride = w + 1;

    for (let i = 0; i < stride; i++) integ[i] = 0;

    for (let y = 0; y < h; y++) {
      let rowSum = 0;
      const inRow = y * w;
      const outRow = (y + 1) * stride;
      const prevRow = y * stride;
      integ[outRow] = 0;
      for (let x = 0; x < w; x++) {
        const idx = inRow + x;
        const p = idx << 2;
        const v = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
        luma[idx] = v;
        rowSum += v;
        integ[outRow + x + 1] = integ[prevRow + x + 1] + rowSum;
      }
    }

    const r = Math.max(8, Math.floor(Math.min(w, h) / 14));
    for (let y = 0; y < h; y++) {
      const y1 = Math.max(0, y - r);
      const y2 = Math.min(h - 1, y + r);
      const topRow = y1 * stride;
      const botRow = (y2 + 1) * stride;
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const x1 = Math.max(0, x - r);
        const x2 = Math.min(w - 1, x + r);
        const count = (x2 - x1 + 1) * (y2 - y1 + 1);
        const sum = integ[botRow + x2 + 1] - integ[topRow + x2 + 1] - integ[botRow + x1] + integ[topRow + x1];
        const idx = row + x;
        const px = luma[idx];
        // Local mean * 0.92 threshold; flat glare noise guard prevents speckles in solid bright highlights
        const isDark = (px * count) < (sum * 0.92) && (sum - px * count) > (count * 5);
        const out = isDark ? 0 : 255;
        const p = idx << 2;
        data[p] = out;
        data[p + 1] = out;
        data[p + 2] = out;
        data[p + 3] = 255;
      }
    }
  }

  async tryCanvasDecode(canvas, imgData, w, h, ctx, detector) {
    if (window.jsQR) {
      try {
        const res = window.jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
        if (res && res.data) return res.data;
      } catch {}
    }
    if (detector) {
      try {
        const barcodes = await detector.detect(canvas);
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
          return barcodes[0].rawValue;
        }
      } catch {}
    }
    return null;
  }

  // Runs a smart rotating pass for real-time video ticks without freezing FPS
  async decodeVideoTick(video, canvas, ctx, detector, cycleCount) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    // 1. Hardware native detector on raw stream first (~5ms)
    if (detector) {
      try {
        const barcodes = await detector.detect(video);
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
          return barcodes[0].rawValue;
        }
      } catch {}
    }

    // 2. Rotating ROI + tilt-aspect + anti-glare + local adaptive threshold passes
    // Covers normal, wide-angled, distant, reflection/glare, and perspective-foreshortened QRs within ~150ms
    const plans = [
      { roi: 'wide',  filter: 'raw',       ax: 1,    ay: 1 },
      { roi: 'wide',  filter: 'antiGlare', ax: 1,    ay: 1 },
      { roi: 'far',   filter: 'raw',       ax: 1,    ay: 1 }, // distant centered QR fast pass
      { roi: 'full',  filter: 'adaptive',  ax: 1,    ay: 1 },
      { roi: 'tight', filter: 'antiGlare', ax: 1,    ay: 1 },
      { roi: 'far',   filter: 'antiGlare', ax: 1,    ay: 1 }, // distant + glare recovery pass
      { roi: 'wide',  filter: 'adaptive',  ax: 1,    ay: 1 },
      { roi: 'full',  filter: 'raw',       ax: 1.32, ay: 1 }, // foreshortened horizontal tilt recovery
      { roi: 'wide',  filter: 'antiGlare', ax: 1,    ay: 1.32 } // foreshortened vertical tilt recovery
    ];
    const plan = plans[cycleCount % plans.length];

    const { dw, dh } = this.drawRoi(video, vw, vh, plan.roi, canvas, ctx, plan.ax, plan.ay);
    const imgData = ctx.getImageData(0, 0, dw, dh);

    // Quick raw jsQR check first on raw frames (and always on cycle 0/2/4)
    if (plan.filter === 'raw') {
      const rawHit = await this.tryCanvasDecode(canvas, imgData, dw, dh, ctx, null);
      if (rawHit) return rawHit;
      return null;
    }

    if (plan.filter === 'antiGlare') {
      this.applyAntiGlareAndSharpen(imgData, dw, dh);
      ctx.putImageData(imgData, 0, 0);
      return await this.tryCanvasDecode(canvas, imgData, dw, dh, ctx, detector);
    }

    // Adaptive local threshold
    this.applyAdaptiveThreshold(imgData, dw, dh);
    ctx.putImageData(imgData, 0, 0);
    return await this.tryCanvasDecode(canvas, imgData, dw, dh, ctx, detector);
  }

  // Full exhaustive multi-pass decoder for uploaded photos (glare, tilt, cropping)
  async decodeStaticImage(img, detector) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const configs = [
      { roi: 'full',  filter: 'raw',       ax: 1, ay: 1 },
      { roi: 'full',  filter: 'antiGlare', ax: 1, ay: 1 },
      { roi: 'full',  filter: 'adaptive',  ax: 1, ay: 1 },
      { roi: 'wide',  filter: 'antiGlare', ax: 1, ay: 1 },
      { roi: 'wide',  filter: 'adaptive',  ax: 1, ay: 1 },
      { roi: 'tight', filter: 'antiGlare', ax: 1, ay: 1 },
      { roi: 'full',  filter: 'antiGlare', ax: 1.32, ay: 1 },
      { roi: 'full',  filter: 'antiGlare', ax: 1, ay: 1.32 }
    ];

    if (detector) {
      try {
        const barcodes = await detector.detect(img);
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) return barcodes[0].rawValue;
      } catch {}
    }

    for (const cfg of configs) {
      const { dw, dh } = this.drawRoi(img, img.width, img.height, cfg.roi, canvas, ctx, cfg.ax, cfg.ay);
      const imgData = ctx.getImageData(0, 0, dw, dh);
      if (cfg.filter === 'antiGlare') {
        this.applyAntiGlareAndSharpen(imgData, dw, dh);
        ctx.putImageData(imgData, 0, 0);
      } else if (cfg.filter === 'adaptive') {
        this.applyAdaptiveThreshold(imgData, dw, dh);
        ctx.putImageData(imgData, 0, 0);
      }
      const hit = await this.tryCanvasDecode(canvas, imgData, dw, dh, ctx, detector);
      if (hit) return hit;
    }
    return null;
  }
}

window.CampusRideQrDecoder = CampusRideQrDecoder;

// Fullscreen Camera Scanner Modal Component
class CameraScannerModal {
  constructor(options = {}) {
    this.title = options.title || 'Scan CampusRide Pass';
    this.subtitle = options.subtitle || 'Point camera at vehicle QR code';
    this.onScan = options.onScan || (() => {});
    this.onClose = options.onClose || (() => {});
    this.stream = null;
    this.animId = null;
    this.active = false;
    this.modalEl = null;
    this.facingMode = 'environment';
    this.decoder = new CampusRideQrDecoder();
    this.cycleCount = 0;
  }

  open() {
    this.active = true;
    this.render();
    this.startCamera();
  }

  close() {
    this.active = false;
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    if (this.animId) {
      clearTimeout(this.animId);
      this.animId = null;
    }
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
    this.onClose();
  }

  render() {
    const el = document.createElement('div');
    el.className = 'fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md';
    el.innerHTML = `
      <div class="relative w-full max-w-md bg-slate-900 text-white rounded-2xl overflow-hidden shadow-2xl border border-slate-800 flex flex-col">
        <!-- Header -->
        <div class="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h3 class="font-bold text-lg text-white">${this.title}</h3>
            <p class="text-xs text-slate-400">${this.subtitle}</p>
          </div>
          <button id="close-scan-btn" class="p-2 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition">
            ✕
          </button>
        </div>

        <!-- Camera Viewport -->
        <div class="relative w-full aspect-square bg-black overflow-hidden flex items-center justify-center">
          <video id="scanner-video" playsinline autoplay muted class="w-full h-full object-cover"></video>
          <canvas id="scanner-canvas" class="hidden"></canvas>

          <!-- Reticle & Laser -->
          <div class="scanner-crosshair"></div>
          <div class="scanner-laser"></div>

          <!-- Camera status hint -->
          <div id="camera-status-hint" class="absolute bottom-4 left-0 right-0 text-center text-xs text-slate-300 bg-black/60 py-1.5 px-3 mx-6 rounded-full backdrop-blur-sm">
            Works at any angle &amp; under glare — point near QR
          </div>
        </div>

        <!-- Camera Controls -->
        <div class="p-4 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2">
          <button id="switch-camera-btn" class="cr-btn cr-btn-secondary text-xs flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700">
            🔄 Flip Camera
          </button>
          <label class="cr-btn cr-btn-secondary text-xs flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700 cursor-pointer text-center">
            📁 Upload Image
            <input type="file" id="upload-qr-file" accept="image/*" class="hidden" />
          </label>
        </div>
      </div>
    `;

    document.body.appendChild(el);
    this.modalEl = el;

    el.querySelector('#close-scan-btn').onclick = () => this.close();
    el.querySelector('#switch-camera-btn').onclick = () => {
      this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
      this.startCamera();
    };

    el.querySelector('#upload-qr-file').onchange = (e) => {
      const file = e.target.files[0];
      if (file) this.handleImageUpload(file);
    };
  }

  async startCamera() {
    const video = this.modalEl.querySelector('#scanner-video');
    if (!video) return;

    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
    }

    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        this.stream = await CampusRideQrDecoder.openCameraStream(this.facingMode);
        video.srcObject = this.stream;
        await video.play();
        const track = this.stream.getVideoTracks()[0];
        await CampusRideQrDecoder.tuneTrack(track);
        this.startScanningLoop();
      } else {
        this.showCameraHint('Camera API not accessible — use Upload Image below');
      }
    } catch (err) {
      console.warn('Camera access denied or unavailable:', err);
      this.showCameraHint('Camera unavailable. You can still upload a QR image below.');
    }
  }

  showCameraHint(msg) {
    const hint = this.modalEl?.querySelector('#camera-status-hint');
    if (hint) hint.textContent = msg;
  }

  startScanningLoop() {
    const video = this.modalEl?.querySelector('#scanner-video');
    const canvas = this.modalEl?.querySelector('#scanner-canvas');
    if (!video || !canvas) return;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let detector = null;

    if ('BarcodeDetector' in window) {
      try {
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }

    const checkFrame = async () => {
      if (!this.active) return;

      if (video.readyState >= 2 && video.videoWidth > 0) {
        this.cycleCount++;
        try {
          const decoded = await this.decoder.decodeVideoTick(video, canvas, ctx, detector, this.cycleCount);
          if (decoded) {
            this.triggerSuccessfulScan(decoded);
            return;
          }
        } catch {}
      }

      if (this.active) {
        this.animId = setTimeout(checkFrame, 42);
      }
    };

    this.animId = setTimeout(checkFrame, 40);
  }

  handleImageUpload(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = async () => {
        let detector = null;
        if ('BarcodeDetector' in window) {
          try {
            detector = new window.BarcodeDetector({ formats: ['qr_code'] });
          } catch {}
        }
        const decoded = await this.decoder.decodeStaticImage(img, detector);
        if (decoded) {
          this.triggerSuccessfulScan(decoded);
          return;
        }
        window.showToast('Could not find a valid QR code in this image', 'error');
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  triggerSuccessfulScan(qrText) {
    if (window.sounds) window.sounds.playScan();
    this.close();
    this.onScan(qrText);
  }
}

window.CameraScannerModal = CameraScannerModal;

// High-Speed Continuous Gate & Info QR Scanner Engine
// Features: 1080p continuous focus/exposure, multi-pass anti-reflection + tilt decoder,
// smart auto-zoom, and ambient-darkness-only auto-flashlight (torch).
class CampusRideScannerEngine {
  constructor(opts = {}) {
    this.videoId = opts.videoId;
    this.pausedOverlayId = opts.pausedOverlayId;
    this.pauseBtnId = opts.pauseBtnId;
    this.torchBtnId = opts.torchBtnId;
    this.zoomBtnId = opts.zoomBtnId;
    this.statusBadgeId = opts.statusBadgeId;
    this.selectedDeviceId = opts.deviceId || null;
    this.availableCameras = [];
    this.onCamerasUpdated = opts.onCamerasUpdated || (() => {});
    this.onDecode = opts.onDecode || (() => {});
    this.onNoMatch = opts.onNoMatch || (() => {});
    this.skipGuardEnabled = Boolean(opts.skipGuardEnabled);
    this.onSkipMotionState = opts.onSkipMotionState || (() => {});
    this.onSkipDetected = opts.onSkipDetected || opts.onSkipCapture || (() => {});
    this._deviceChangeHandler = null;

    this.motionCanvas = document.createElement('canvas');
    this.motionCanvas.width = 64;
    this.motionCanvas.height = 48;
    this.motionCtx = this.motionCanvas.getContext('2d', { willReadFrequently: true });
    this.bgLuma = new Float32Array(64 * 48);
    this.curLuma = new Uint8Array(64 * 48);
    this.bgReady = false;
    this.motionArmedAt = 0;
    this.lastMotionAt = 0;
    this.qrClearedUntil = 0;
    this.alarmCooldownUntil = 0;
    this.awaitCalmReset = false;
    this.calmStreak = 0;
    this.motionStreak = 0;
    this.motionEpisode = null;

    this.stream = null;
    this.track = null;
    this.caps = {};
    this.isRunning = false;
    this.isPaused = false;
    this.timerId = null;
    this.detectBusy = false;

    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.lumaCanvas = document.createElement('canvas');
    this.lumaCanvas.width = 24;
    this.lumaCanvas.height = 24;
    this.lumaCtx = this.lumaCanvas.getContext('2d', { willReadFrequently: true });
    this.barcodeDetector = null;
    this.decoder = new CampusRideQrDecoder();

    this.cycleCount = 0;
    this.lastMatchAt = Date.now();
    this.lastLumaAt = 0;
    this.darkStreak = 0;

    this.torchSupported = false;
    this.torchOn = false;
    this.manualTorchLock = false;

    this.hwZoomSupported = false;
    this.currentZoom = 1;
    this.zoomMode = 'auto'; // 'auto' | 'manual'
    this.lastZoomStepAt = 0;
  }

  async start() {
    const video = document.getElementById(this.videoId);
    if (!video) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      window.showToast('Camera not supported by this browser.', 'error');
      return;
    }

    try {
      if (!this.stream) {
        this.stream = await CampusRideQrDecoder.openCameraStream('environment', this.selectedDeviceId);
      }

      video.srcObject = this.stream;
      await video.play();

      this.track = this.stream.getVideoTracks()[0] || null;
      this.caps = await CampusRideQrDecoder.tuneTrack(this.track);
      const activeSettings = (this.track && typeof this.track.getSettings === 'function') ? (this.track.getSettings() || {}) : {};
      if (activeSettings.deviceId) {
        this.selectedDeviceId = activeSettings.deviceId;
      }

      this.torchSupported = Boolean(this.caps.torch);
      this.hwZoomSupported = Boolean(this.caps.zoom && typeof this.caps.zoom.max === 'number' && this.caps.zoom.max > (this.caps.zoom.min || 1));

      if ('BarcodeDetector' in window && !this.barcodeDetector) {
        try {
          this.barcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch {}
      }

      this.isRunning = true;
      this.isPaused = false;
      this.lastMatchAt = Date.now();
      this.lastZoomStepAt = Date.now();
      this.darkStreak = 0;
      this.manualTorchLock = false;
      this.torchOn = false;
      this.zoomMode = 'manual';
      await this.setZoom(1, false);
      await this.refreshCameras();
      this.resetMotionBaseline();
      if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function' && !this._deviceChangeHandler) {
        this._deviceChangeHandler = () => { this.refreshCameras(); };
        navigator.mediaDevices.addEventListener('devicechange', this._deviceChangeHandler);
      }
      this.updateControlsUi();
      this.scheduleTick(35);
    } catch (err) {
      console.warn('Camera start error:', err.message);
      window.showToast('Camera access denied or unavailable: ' + err.message, 'error');
    }
  }

  scheduleTick(delayMs = 80) {
    if (!this.isRunning) return;
    if (this.timerId) clearTimeout(this.timerId);
    this.timerId = setTimeout(() => this.tick(), delayMs);
  }

  async tick() {
    if (!this.isRunning) return;
    const video = document.getElementById(this.videoId);
    if (!video || video.readyState < 2 || this.isPaused) {
      this.scheduleTick(160);
      return;
    }

    const now = Date.now();
    this.cycleCount++;

    // 1. Dark-Only Auto-Flashlight check (~every 350ms, never turns on in bright light)
    if (this.torchSupported && !this.torchOn && !this.manualTorchLock && (now - this.lastLumaAt) >= 350) {
      this.lastLumaAt = now;
      const avgLuma = this.sampleBrightness(video);
      if (avgLuma !== null && avgLuma < 45) {
        this.darkStreak++;
        if (this.darkStreak >= 3) {
          await this.setTorch(true, false);
          window.showToast('🔦 Dark detected — auto flashlight turned on', 'info');
        }
      } else {
        this.darkStreak = 0;
      }
    }

    // 2. High-Speed Multi-Pass Anti-Glare & Tilt-Tolerant QR Decode
    if (!this.detectBusy && video.videoWidth > 0 && video.videoHeight > 0) {
      this.detectBusy = true;
      try {
        const decoded = await this.decoder.decodeVideoTick(
          video,
          this.canvas,
          this.ctx,
          this.barcodeDetector,
          this.cycleCount
        );

        if (decoded) {
          const hitAt = Date.now();
          this.lastMatchAt = hitAt;
          this.qrClearedUntil = hitAt + 2600;
          if (this.motionEpisode) {
            this.motionEpisode = null;
            try { this.onSkipMotionState('verified'); } catch {}
          }
          this.onDecode(decoded);
        } else {
          this.onNoMatch();
        }
      } finally {
        this.detectBusy = false;
      }
    }

    // 3. Anti-Skip Motion Guard (~every 85ms)
    if (this.skipGuardEnabled && video.videoWidth > 0 && video.videoHeight > 0 && (now - this.lastMotionAt) >= 85) {
      this.lastMotionAt = now;
      this.evaluateSkipGuard(video, now);
    }

    this.scheduleTick(this.barcodeDetector ? 22 : 30);
  }

  setSkipGuardEnabled(enabled) {
    this.skipGuardEnabled = Boolean(enabled);
    this.resetMotionBaseline();
  }

  resetMotionBaseline(delayMs = 1300) {
    this.bgReady = false;
    this.motionEpisode = null;
    this.motionStreak = 0;
    this.awaitCalmReset = false;
    this.calmStreak = 0;
    this.motionArmedAt = Date.now() + delayMs;
    try { this.onSkipMotionState('idle'); } catch {}
  }

  evaluateSkipGuard(video, now) {
    try {
      this.motionCtx.drawImage(video, 0, 0, 64, 48);
      const data = this.motionCtx.getImageData(0, 0, 64, 48).data;
      const n = 64 * 48;
      const cur = this.curLuma;
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        cur[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      }

      const bg = this.bgLuma;
      if (!this.bgReady) {
        for (let i = 0; i < n; i++) bg[i] = cur[i];
        this.bgReady = true;
        return;
      }

      if (now < this.motionArmedAt) {
        for (let i = 0; i < n; i++) bg[i] = bg[i] * 0.65 + cur[i] * 0.35;
        return;
      }

      let changed = 0;
      for (let i = 0; i < n; i++) {
        if (Math.abs(cur[i] - bg[i]) > 26) changed++;
      }
      const changedRatio = changed / n;

      // QR was recently scanned — vehicle passage is authorized; adapt background & cancel alerts
      if (now < this.qrClearedUntil) {
        for (let i = 0; i < n; i++) bg[i] = bg[i] * 0.85 + cur[i] * 0.15;
        this.motionStreak = 0;
        this.awaitCalmReset = false;
        this.calmStreak = 0;
        if (this.motionEpisode) {
          this.motionEpisode = null;
          this.onSkipMotionState('verified');
        }
        return;
      }

      // Single-ring lock: after an alarm triggers, absorb the scene and wait until cooldown passes + camera stabilizes
      if (this.awaitCalmReset || now < this.alarmCooldownUntil) {
        for (let i = 0; i < n; i++) bg[i] = bg[i] * 0.60 + cur[i] * 0.40;
        this.motionStreak = 0;
        if (now >= this.alarmCooldownUntil && changedRatio < 0.08) {
          this.calmStreak++;
          if (this.calmStreak >= 4) {
            this.awaitCalmReset = false;
            this.calmStreak = 0;
          }
        } else {
          this.calmStreak = 0;
        }
        return;
      }

      // Calm frame — gently adapt background to ignore lighting drift
      if (changedRatio < 0.08 && !this.motionEpisode) {
        this.motionStreak = 0;
        for (let i = 0; i < n; i++) bg[i] = bg[i] * 0.90 + cur[i] * 0.10;
        return;
      }

      // Start movement episode only after 2 consecutive motion frames (~170ms) so exposure flicker never false-triggers
      if (!this.motionEpisode) {
        if (changedRatio >= 0.14) {
          this.motionStreak++;
          if (this.motionStreak >= 2) {
            this.motionEpisode = { startedAt: now };
            this.motionStreak = 0;
            this.onSkipMotionState('watching', { changedRatio });
          }
        } else {
          this.motionStreak = 0;
        }
        return;
      }

      // Grace period (1.75s) ended without QR scan -> sound 5s alarm strictly ONCE per passage
      const elapsed = now - this.motionEpisode.startedAt;
      if (elapsed >= 1750) {
        const activeCam = (this.availableCameras || []).find(c => c.deviceId === this.selectedDeviceId);
        this.motionEpisode = null;
        this.motionStreak = 0;
        this.alarmCooldownUntil = now + 7000;
        this.awaitCalmReset = true;
        this.calmStreak = 0;
        for (let i = 0; i < n; i++) bg[i] = cur[i];
        this.onSkipMotionState('triggered');
        this.onSkipDetected({
          cameraLabel: activeCam ? activeCam.label : 'Gate Camera',
          timestamp: new Date().toISOString()
        });
      }
    } catch {}
  }

  sampleBrightness(video) {
    try {
      this.lumaCtx.drawImage(video, 0, 0, 24, 24);
      const data = this.lumaCtx.getImageData(0, 0, 24, 24).data;
      let total = 0;
      const pixels = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        total += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      return total / pixels;
    } catch {
      return null;
    }
  }

  async setZoom(factor, isManual = false) {
    this.currentZoom = factor;
    if (this.track && this.hwZoomSupported) {
      const minZ = this.caps.zoom.min || 1;
      const maxZ = this.caps.zoom.max || 1;
      const target = Math.max(minZ, Math.min(maxZ, factor));
      try {
        await this.track.applyConstraints({ advanced: [{ zoom: target }] });
      } catch {}
    } else {
      // Visual CSS preview zoom fallback synced with center-crop HD decoder
      const video = document.getElementById(this.videoId);
      if (video) {
        video.style.transition = 'transform 0.28s ease-out';
        video.style.transform = factor > 1.05 ? `scale(${Math.min(factor, 2.0)})` : 'scale(1)';
      }
    }
    if (isManual) this.lastZoomStepAt = Date.now();
    this.updateControlsUi();
  }

  async cycleZoom() {
    this.zoomMode = 'manual';
    if (this.currentZoom < 1.3) {
      await this.setZoom(1.8, true);
    } else if (this.currentZoom < 2.2 && (!this.hwZoomSupported || (this.caps.zoom.max || 1) >= 2.2)) {
      await this.setZoom(2.4, true);
    } else {
      await this.setZoom(1.0, true);
    }
  }

  async setTorch(on, fromUser = true) {
    if (fromUser) {
      this.manualTorchLock = !on;
    }
    if (!this.track || !this.torchSupported) {
      if (fromUser) window.showToast('Flashlight control is not supported by this browser/camera.', 'info');
      return;
    }
    try {
      await this.track.applyConstraints({ advanced: [{ torch: Boolean(on) }] });
      this.torchOn = Boolean(on);
    } catch (e) {
      if (fromUser) window.showToast('Could not toggle flashlight on this device.', 'info');
    }
    this.updateControlsUi();
  }

  async toggleTorch() {
    await this.setTorch(!this.torchOn, true);
  }

  togglePause() {
    this.isPaused = !this.isPaused;
    if (this.isPaused && this.torchOn) {
      this.setTorch(false, false);
    }
    this.updateControlsUi();
  }

  updateControlsUi() {
    const overlay = this.pausedOverlayId ? document.getElementById(this.pausedOverlayId) : null;
    const pauseBtn = this.pauseBtnId ? document.getElementById(this.pauseBtnId) : null;
    const torchBtn = this.torchBtnId ? document.getElementById(this.torchBtnId) : null;
    const zoomBtn = this.zoomBtnId ? document.getElementById(this.zoomBtnId) : null;
    const statusBadge = this.statusBadgeId ? document.getElementById(this.statusBadgeId) : null;

    if (overlay) overlay.classList.toggle('hidden', !this.isPaused);
    if (pauseBtn) {
      pauseBtn.textContent = this.isPaused ? '▶️ Resume' : '⏹️ Pause';
      pauseBtn.className = this.isPaused
        ? 'cr-btn cr-btn-primary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer'
        : 'cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer';
    }
    if (torchBtn) {
      if (!this.torchSupported) {
        torchBtn.className = 'cr-btn cr-btn-secondary text-xs py-1.5 px-2.5 rounded-xl font-semibold opacity-50 cursor-not-allowed';
        torchBtn.textContent = '🔦 N/A';
      } else if (this.torchOn) {
        torchBtn.className = 'cr-btn bg-amber-500 text-white text-xs py-1.5 px-3 rounded-xl font-bold shadow-sm cursor-pointer';
        torchBtn.textContent = '🔦 Flash ON';
      } else {
        torchBtn.className = 'cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer';
        torchBtn.textContent = '🔦 Auto';
      }
    }
    if (zoomBtn) {
      zoomBtn.textContent = `🔍 ${this.currentZoom.toFixed(1)}x`;
      zoomBtn.className = this.currentZoom > 1.15
        ? 'cr-btn bg-blue-600 text-white text-xs py-1.5 px-3 rounded-xl font-bold shadow-sm cursor-pointer'
        : 'cr-btn cr-btn-secondary text-xs py-1.5 px-3 rounded-xl font-semibold cursor-pointer';
    }
    if (statusBadge) {
      const label = this.isPaused ? 'Paused' : this.torchOn ? 'Flash ON' : this.currentZoom > 1.15 ? `Zoom ${this.currentZoom.toFixed(1)}x` : 'Fast HD Scan';
      statusBadge.innerHTML = `<span class="w-2 h-2 rounded-full ${this.isPaused ? 'bg-slate-400' : 'bg-emerald-500 animate-ping'}"></span><span>${label}</span>`;
    }
  }

  async refreshCameras() {
    this.availableCameras = await CampusRideQrDecoder.listVideoCameras();
    const activeId = (this.track && typeof this.track.getSettings === 'function')
      ? (this.track.getSettings().deviceId || this.selectedDeviceId)
      : this.selectedDeviceId;
    if (activeId) this.selectedDeviceId = activeId;
    try {
      this.onCamerasUpdated(this.availableCameras, this.selectedDeviceId);
    } catch {}
    return this.availableCameras;
  }

  async switchCamera(targetDeviceId = null) {
    const video = document.getElementById(this.videoId);
    if (!video) return;

    await this.refreshCameras();
    const cams = this.availableCameras || [];
    if (cams.length === 0) {
      window.showToast('No cameras found to switch.', 'info');
      return;
    }

    let nextId = targetDeviceId;
    if (!nextId) {
      if (cams.length < 2) {
        window.showToast('Only 1 camera detected on this device.', 'info');
        return;
      }
      const curIdx = cams.findIndex(c => c.deviceId === this.selectedDeviceId);
      const nextIdx = curIdx >= 0 ? (curIdx + 1) % cams.length : 0;
      nextId = cams[nextIdx].deviceId;
    }

    if (nextId === this.selectedDeviceId && this.stream) return;

    this.detectBusy = true;
    try {
      if (this.track && this.torchOn) {
        try { await this.track.applyConstraints({ advanced: [{ torch: false }] }); } catch {}
      }
      if (this.stream) {
        this.stream.getTracks().forEach(t => t.stop());
        this.stream = null;
      }

      this.stream = await CampusRideQrDecoder.openCameraStream('environment', nextId);
      video.srcObject = this.stream;
      await video.play();

      this.track = this.stream.getVideoTracks()[0] || null;
      this.caps = await CampusRideQrDecoder.tuneTrack(this.track);
      const settings = (this.track && typeof this.track.getSettings === 'function') ? (this.track.getSettings() || {}) : {};
      this.selectedDeviceId = settings.deviceId || nextId;

      this.torchSupported = Boolean(this.caps.torch);
      this.torchOn = false;
      this.manualTorchLock = false;
      this.hwZoomSupported = Boolean(this.caps.zoom && typeof this.caps.zoom.max === 'number' && this.caps.zoom.max > (this.caps.zoom.min || 1));
      await this.setZoom(1, false);
      await this.refreshCameras();
      this.resetMotionBaseline();
      this.updateControlsUi();

      const chosen = this.availableCameras.find(c => c.deviceId === this.selectedDeviceId);
      if (chosen) {
        window.showToast(`📹 Switched to: ${chosen.label}`, 'info');
      }
    } catch (err) {
      window.showToast('Failed to switch camera: ' + err.message, 'error');
    } finally {
      this.detectBusy = false;
    }
  }

  cleanup() {
    this.isRunning = false;
    if (this._deviceChangeHandler && navigator.mediaDevices && typeof navigator.mediaDevices.removeEventListener === 'function') {
      navigator.mediaDevices.removeEventListener('devicechange', this._deviceChangeHandler);
      this._deviceChangeHandler = null;
    }
    if (this.timerId) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.track && this.torchOn) {
      try { this.track.applyConstraints({ advanced: [{ torch: false }] }); } catch {}
    }
    this.torchOn = false;
    const video = document.getElementById(this.videoId);
    if (video) video.style.transform = 'scale(1)';
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    this.track = null;
  }
}

window.CampusRideScannerEngine = CampusRideScannerEngine;
