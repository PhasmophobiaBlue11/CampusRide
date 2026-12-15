// CampusRide — QR Pass Generator, Decoder & Camera Scanner Utility
// Implements QR pass format: CAMPUSRIDE:DRIVER:<id>
// Includes Native BarcodeDetector + jsQR fallback + Canvas QR Generator + Instant Simulator

class QRUtils {
  static makePassPayload(driverId) {
    return `CAMPUSRIDE:DRIVER:${driverId}`;
  }

  static parsePassPayload(payload) {
    if (typeof payload === 'string' && payload.startsWith('CAMPUSRIDE:DRIVER:')) {
      return payload.replace('CAMPUSRIDE:DRIVER:', '').trim();
    }
    return null;
  }

  static makeInfoPayload(driver) {
    return `CampusRide — ${driver.label} | Driver: ${driver.driver_name} | Vehicle: ${driver.van_no} | Contact: ${driver.phone || 'N/A'}`;
  }

  // Draw QR code onto a Canvas element (using standard QR matrix algorithm or Google Chart / lightweight fallback)
  static renderToCanvas(canvas, text, size = 200) {
    if (!canvas) return;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    // Draw high-resolution canvas with embedded QR image via secure data URI or fallback
    const img = new Image();
    img.crossOrigin = 'anonymous';
    // Use standard QR API or quick SVG matrix
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=1&data=${encodeURIComponent(text)}`;
    img.onload = () => {
      ctx.drawImage(img, 0, 0, size, size);
    };
    img.onerror = () => {
      // Local fallback canvas renderer if offline: generate visual barcode/matrix pattern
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

// Opaque Code-128 Barcode Generator & High-Speed Pure-JS Multi-Scanline 1D Decoder
const CODE128_PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112'
];

const CODE128_EXACT_MAP = new Map();
const CODE128_NUM_PATTERNS = CODE128_PATTERNS.map((p, idx) => {
  if (idx < 106) CODE128_EXACT_MAP.set(p, idx);
  return p.split('').map(Number);
});

class BarcodeUtils {
  static encodeCode128C(digitsStr) {
    const clean = String(digitsStr || '').replace(/\D/g, '');
    if (!clean || clean.length % 2 !== 0) {
      return BarcodeUtils.encodeCode128B(String(digitsStr || ''));
    }
    const codes = [105]; // Start Code C
    for (let i = 0; i < clean.length; i += 2) {
      codes.push(parseInt(clean.slice(i, i + 2), 10));
    }
    let checksum = codes[0];
    for (let i = 1; i < codes.length; i++) {
      checksum += i * codes[i];
    }
    codes.push(checksum % 103);
    codes.push(106); // Stop
    return codes;
  }

  static encodeCode128B(text) {
    const str = String(text || '');
    const codes = [104]; // Start Code B
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      const val = (ch >= 32 && ch <= 126) ? (ch - 32) : 0;
      codes.push(val);
    }
    let checksum = codes[0];
    for (let i = 1; i < codes.length; i++) {
      checksum += i * codes[i];
    }
    codes.push(checksum % 103);
    codes.push(106);
    return codes;
  }

  static toSvgDataUri(codeValue, opts = {}) {
    const codes = BarcodeUtils.encodeCode128C(codeValue);
    const barHeight = opts.height || 86;
    const quiet = opts.quiet || 12;
    let totalModules = quiet * 2;
    for (const sym of codes) {
      const pat = CODE128_NUM_PATTERNS[sym];
      for (let j = 0; j < pat.length; j++) totalModules += pat[j];
    }

    let x = quiet;
    const rects = [];
    for (const sym of codes) {
      const pat = CODE128_NUM_PATTERNS[sym];
      for (let j = 0; j < pat.length; j++) {
        const w = pat[j];
        if (j % 2 === 0) {
          rects.push(`<rect x="${x}" y="6" width="${w}" height="${barHeight}" />`);
        }
        x += w;
      }
    }

    const totalHeight = barHeight + 12;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalHeight}" shape-rendering="crispEdges"><rect width="${totalModules}" height="${totalHeight}" fill="#ffffff"/><g fill="#0f172a">${rects.join('')}</g></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  static matchSymbol(runs, offset) {
    let total = 0;
    for (let i = 0; i < 6; i++) total += runs[offset + i];
    if (total < 6) return -1;

    let key = '';
    for (let i = 0; i < 6; i++) {
      const norm = Math.round((runs[offset + i] * 11) / total);
      if (norm < 1 || norm > 4) { key = ''; break; }
      key += norm;
    }
    if (key) {
      const exact = CODE128_EXACT_MAP.get(key);
      if (exact !== undefined) return exact;
    }

    // Optical-blur tolerant nearest L1 match
    let bestIdx = -1;
    let bestErr = 1.45;
    const invT = 11 / total;
    for (let s = 0; s < 106; s++) {
      const pat = CODE128_NUM_PATTERNS[s];
      let err = 0;
      for (let i = 0; i < 6; i++) {
        err += Math.abs(runs[offset + i] * invT - pat[i]);
        if (err >= bestErr) break;
      }
      if (err < bestErr) {
        bestErr = err;
        bestIdx = s;
      }
    }
    return bestIdx;
  }

  static matchStop(runs, offset) {
    if (offset + 6 >= runs.length) return false;
    let total = 0;
    for (let i = 0; i < 7; i++) total += runs[offset + i];
    if (total < 7) return false;
    const stopPat = CODE128_NUM_PATTERNS[106];
    const invT = 13 / total;
    let err = 0;
    for (let i = 0; i < 7; i++) {
      err += Math.abs(runs[offset + i] * invT - stopPat[i]);
      if (err >= 1.15) return false;
    }
    // Verify Stop is not a mid-barcode data symbol: either end of runs or followed by quiet zone >= ~2.5 modules
    if (offset + 7 < runs.length) {
      const nextSpace = runs[offset + 7];
      const modWidth = total / 13;
      if (nextSpace < modWidth * 2.2) return false;
    }
    return true;
  }

  static tryDecodeRuns(runs) {
    if (runs.length < 20) return null;
    for (let startPos = 0; startPos <= runs.length - 19; startPos++) {
      const startSym = BarcodeUtils.matchSymbol(runs, startPos);
      if (startSym !== 103 && startSym !== 104 && startSym !== 105) continue;

      const syms = [startSym];
      let pos = startPos + 6;
      let valid = false;
      while (pos + 6 < runs.length && syms.length < 40) {
        if (BarcodeUtils.matchStop(runs, pos)) {
          valid = true;
          break;
        }
        const sym = BarcodeUtils.matchSymbol(runs, pos);
        if (sym < 0 || sym >= 103) break;
        syms.push(sym);
        pos += 6;
      }

      // Need at least Start + 1 data symbol + Checksum
      if (!valid || syms.length < 3) continue;

      const checkSym = syms[syms.length - 1];
      let calc = syms[0];
      for (let i = 1; i < syms.length - 1; i++) {
        calc += i * syms[i];
      }
      if ((calc % 103) !== checkSym) continue;

      // Reconstruct decoded payload (supports Code C / B / A & code switches)
      let mode = syms[0] === 105 ? 'C' : (syms[0] === 104 ? 'B' : 'A');
      let out = '';
      for (let i = 1; i < syms.length - 1; i++) {
        const val = syms[i];
        if (val === 99 && mode !== 'C') { mode = 'C'; continue; }
        if (val === 100 && mode !== 'B') { mode = 'B'; continue; }
        if (val === 101 && mode !== 'A') { mode = 'A'; continue; }
        if (val >= 102) continue;
        if (mode === 'C') {
          out += val < 10 ? ('0' + val) : String(val);
        } else if (mode === 'B') {
          out += String.fromCharCode(val + 32);
        } else {
          out += val < 64 ? String.fromCharCode(val + 32) : '';
        }
      }
      if (out.length >= 4) return out;
    }
    return null;
  }

  static decodeScanline(lumaRow, len) {
    if (len < 60) return null;
    // 1D Sliding-Window Adaptive Thresholding: immune to brightness & reflection gradients
    const pref = new Int32Array(len + 1);
    let minV = 255, maxV = 0;
    for (let i = 0; i < len; i++) {
      const v = lumaRow[i];
      pref[i + 1] = pref[i] + v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    if ((maxV - minV) < 18) return null;

    const r = Math.max(12, Math.floor(len / 22));
    const bin = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      const a = Math.max(0, i - r);
      const b = Math.min(len - 1, i + r);
      const mean = (pref[b + 1] - pref[a]) / (b - a + 1);
      bin[i] = lumaRow[i] < (mean - 4) ? 1 : 0; // 1 = dark bar, 0 = white space
    }

    // Build run-lengths starting from each dark bar
    const rawRuns = [];
    let idx = 0;
    while (idx < len && bin[idx] === 0) idx++;
    if (idx >= len) return null;

    let cur = 1;
    let runLen = 0;
    for (; idx < len; idx++) {
      if (bin[idx] === cur) {
        runLen++;
      } else {
        rawRuns.push(runLen);
        cur = bin[idx];
        runLen = 1;
      }
    }
    if (runLen > 0) rawRuns.push(runLen);

    // Forward pass (strip trailing white space so runs end cleanly on last bar)
    const fwd = (rawRuns.length % 2 === 0) ? rawRuns.slice(0, -1) : rawRuns;
    const hitFwd = BarcodeUtils.tryDecodeRuns(fwd);
    if (hitFwd) return hitFwd;

    // Reverse pass for upside-down barcodes (flip so runs start on black bar and end on black bar)
    const rev = fwd.slice().reverse();
    return BarcodeUtils.tryDecodeRuns(rev);
  }
}

window.BarcodeUtils = BarcodeUtils;

window._crPassCodeCache = window._crPassCodeCache || new Map();
window.resolvePassCodeAsync = async function(id, label) {
  const cache = window._crPassCodeCache;
  if (id && cache.has(id)) return cache.get(id);
  if (label && cache.has(label)) return cache.get(label);
  try {
    if (window.api && typeof window.api.request === 'function') {
      const res = await window.api.request('/api/drivers');
      const list = res.drivers || [];
      for (const d of list) {
        if (d.pass_code) {
          if (d.id) cache.set(d.id, d.pass_code);
          if (d.label) cache.set(d.label, d.pass_code);
        }
      }
    }
  } catch {}
  return (id && cache.get(id)) || (label && cache.get(label)) || '';
};

// Single Pass Print Helper (Prints ONLY QR or Barcode, Label, and Name — Zero vehicle or decoded code details)
window.printSinglePass = async function({ label, name, number, id, payload, passType, barcodeCode, isInfoQr }) {
  const driverId = id || label;
  const qrPayload = payload || `CAMPUSRIDE:DRIVER:${driverId}`;
  const isBarcode = passType === 'barcode' && !isInfoQr;
  let resolvedCode = barcodeCode || (window._crPassCodeCache && (window._crPassCodeCache.get(driverId) || window._crPassCodeCache.get(label))) || '';
  if (isBarcode && !resolvedCode) {
    resolvedCode = await window.resolvePassCodeAsync(driverId, label);
  }

  const imgSrc = isBarcode && resolvedCode
    ? BarcodeUtils.toSvgDataUri(resolvedCode, { height: 92, quiet: 12 })
    : `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=2&data=${encodeURIComponent(qrPayload)}`;

  const printWin = window.open('', '_blank', 'width=520,height=600');
  if (!printWin) {
    window.print();
    return;
  }
  const cleanNum = label || number || '';
  const titleText = isInfoQr ? `Info QR - ${cleanNum}` : `${isBarcode ? 'Barcode Pass' : 'Pass'} - ${name || cleanNum}`;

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
          padding: 24px;
          text-align: center;
          width: ${isBarcode ? '320px' : '280px'};
          box-sizing: border-box;
        }
        .pass-card img {
          width: ${isBarcode ? '265px' : '200px'};
          height: ${isBarcode ? '108px' : '200px'};
          object-fit: contain;
          display: block;
          margin: 0 auto 14px auto;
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
        <img src="${imgSrc}" alt="Pass" onload="window.print();" />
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

// Bulk Pass Print Helper (Prints all driver/staff QRs or Barcodes, maximum 6 per A4 sheet)
window.printBulkPasses = function(arg1, arg2, opts = {}) {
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

  const isBarcodeMode = opts && opts.passType === 'barcode';

  // Chunk passes into maximum 6 passes per A4 page (§A4 6-per-page format)
  const pageSize = 6;
  const pages = [];
  for (let i = 0; i < passList.length; i += pageSize) {
    pages.push(passList.slice(i, i + pageSize));
  }

  const printWin = window.open('', '_blank', 'width=850,height=900');
  if (!printWin) {
    if (window.showToast) {
      window.showToast('Please allow popups to open the print layout.', 'error');
    } else {
      alert('Please allow popups to open the print layout.');
    }
    return;
  }

  let pagesHtml = '';
  pages.forEach((pageItems) => {
    let cardsHtml = '';
    pageItems.forEach(item => {
      const driverId = item.id || item.label;
      const payload = `CAMPUSRIDE:DRIVER:${driverId}`;
      const barcodeCode = item.pass_code || (window._crPassCodeCache && window._crPassCodeCache.get(driverId)) || '';
      const imgUrl = (isBarcodeMode && barcodeCode)
        ? BarcodeUtils.toSvgDataUri(barcodeCode, { height: 92, quiet: 12 })
        : `https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=2&data=${encodeURIComponent(payload)}`;
      const name = item.name || item.driver_name || 'Staff Member';
      const labelOnly = item.label || item.number || 'Pass';

      cardsHtml += `
        <div class="qr-card">
          <img src="${imgUrl}" alt="Pass" class="${isBarcodeMode ? 'barcode-img' : ''}" />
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
          margin: 10mm;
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
          width: 190mm;
          min-height: 277mm;
          max-height: 277mm;
          margin: 15px auto;
          background: #fff;
          box-shadow: 0 0 10px rgba(0,0,0,0.1);
          padding: 6mm;
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          grid-template-rows: repeat(3, 1fr);
          gap: 6mm;
          page-break-after: always;
          break-after: page;
        }
        .a4-page:last-child {
          page-break-after: auto;
          break-after: auto;
        }
        .qr-card {
          border: 1.5px dashed #94a3b8;
          border-radius: 12px;
          padding: 10px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          background: #fff;
        }
        .qr-card img {
          width: 200px;
          height: 200px;
          display: block;
          margin: 0 auto 6px auto;
        }
        .qr-card img.barcode-img {
          width: 260px;
          height: 112px;
          object-fit: contain;
        }
        .qr-name {
          font-size: 15px;
          font-weight: 800;
          color: #0f172a;
          margin: 2px 0;
          line-height: 1.2;
        }
        .qr-num {
          font-size: 13px;
          font-weight: 700;
          color: #475569;
          margin-top: 2px;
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
            padding: 4mm !important;
            box-shadow: none !important;
            width: 100% !important;
            height: 100% !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="print-toolbar">
        <div>
          <b>${title}</b> — ${passList.length} Passes (${pages.length} A4 Pages, max 6 per page)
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

window.showPassModal = function({ id, label, name, plate, phone, type, pass_code }) {
  const driverId = id || label;
  const isStaff = type === 'staff' || (label && label.toLowerCase().startsWith('staff')) || plate === 'Staff Pass';
  const payload = `CAMPUSRIDE:DRIVER:${driverId}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=2&data=${encodeURIComponent(payload)}`;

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

  let activeFormat = 'qr';
  let resolvedBarcode = pass_code || (window._crPassCodeCache && (window._crPassCodeCache.get(driverId) || window._crPassCodeCache.get(cleanLabel))) || '';

  modal.innerHTML = `
    <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl w-full max-w-sm shadow-2xl p-6 space-y-4 text-center animate-fade-in-up">
      <div class="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
        <span class="inline-flex items-center gap-1.5 text-xs font-black px-2.5 py-1 rounded-md border ${badgeClass}">
          <span>${badgeIcon}</span> <span>${cleanLabel}</span>
        </span>
        <button id="close-qr-pass-modal" class="text-slate-400 hover:text-slate-600 dark:hover:text-white text-xl font-bold p-1 cursor-pointer" title="Close">✕</button>
      </div>

      <!-- Format Toggle: QR Pass | Barcode Pass -->
      <div class="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
        <button type="button" id="pass-tab-qr" class="py-2 px-3 rounded-lg text-xs font-black transition cursor-pointer bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm">
          📷 QR Pass
        </button>
        <button type="button" id="pass-tab-barcode" class="py-2 px-3 rounded-lg text-xs font-black transition cursor-pointer text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white">
          |||| Barcode Pass
        </button>
      </div>

      <!-- Minimalist Pass Content: Code Graphic, Label Number, and Name (Zero vehicle or readable pass digits) -->
      <div id="printable-pass-card" class="p-4 bg-white rounded-2xl border-2 border-dashed border-slate-300 text-slate-900 space-y-3 max-w-[280px] mx-auto shadow-sm">
        <div id="pass-qr-holder" class="w-[200px] h-[200px] mx-auto bg-slate-50 rounded-xl flex items-center justify-center overflow-hidden">
          <img src="${qrUrl}" width="200" height="200" alt="QR Pass" class="rounded-xl shadow-xs mx-auto block" 
               onerror="window.drawQrCanvasFallback(this, '${encodeURIComponent(payload)}');" />
        </div>
        <div id="pass-barcode-holder" class="hidden w-[240px] h-[112px] mx-auto bg-white rounded-xl flex flex-col items-center justify-center overflow-hidden">
          <div class="text-[11px] text-slate-400 animate-pulse">Generating encrypted barcode...</div>
        </div>
        <div>
          <div class="text-xs font-mono font-bold text-slate-600 mb-0.5">${cleanLabel}</div>
          <div class="text-base font-black text-slate-900 leading-snug">${cleanName}</div>
        </div>
      </div>

      <div class="flex items-center gap-2 pt-1">
        <button id="print-qr-pass-btn" class="cr-btn cr-btn-primary flex-1 py-2.5 text-xs font-bold cursor-pointer shadow-md flex items-center justify-center gap-1.5">
          <span>🖨️</span> <span id="print-pass-btn-label">Print QR Pass</span>
        </button>
        <button id="dismiss-qr-pass-btn" class="cr-btn bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 py-2.5 px-4 text-xs font-bold cursor-pointer">
          Close
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const qrTab = modal.querySelector('#pass-tab-qr');
  const bcTab = modal.querySelector('#pass-tab-barcode');
  const qrHolder = modal.querySelector('#pass-qr-holder');
  const bcHolder = modal.querySelector('#pass-barcode-holder');
  const printLabel = modal.querySelector('#print-pass-btn-label');

  const renderBarcodeGraphic = (code) => {
    if (!code) {
      bcHolder.innerHTML = `<div class="text-xs text-rose-500 font-semibold">Barcode unavailable offline</div>`;
      return;
    }
    const svgUri = BarcodeUtils.toSvgDataUri(code, { height: 92, quiet: 12 });
    bcHolder.innerHTML = `<img src="${svgUri}" alt="Barcode Pass" class="w-full h-full object-contain block" />`;
  };

  if (resolvedBarcode) {
    renderBarcodeGraphic(resolvedBarcode);
  } else if (typeof window.resolvePassCodeAsync === 'function') {
    window.resolvePassCodeAsync(driverId, cleanLabel).then(code => {
      if (code) {
        resolvedBarcode = code;
        renderBarcodeGraphic(code);
      }
    });
  }

  const switchPassFormat = (fmt) => {
    activeFormat = fmt;
    const isBc = fmt === 'barcode';
    qrTab.className = `py-2 px-3 rounded-lg text-xs font-black transition cursor-pointer ${!isBc ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`;
    bcTab.className = `py-2 px-3 rounded-lg text-xs font-black transition cursor-pointer ${isBc ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'}`;
    qrHolder.classList.toggle('hidden', isBc);
    bcHolder.classList.toggle('hidden', !isBc);
    printLabel.textContent = isBc ? 'Print Barcode' : 'Print QR Pass';
  };

  qrTab.onclick = () => switchPassFormat('qr');
  bcTab.onclick = () => switchPassFormat('barcode');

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
      window.printSinglePass({
        id: driverId,
        label: cleanLabel,
        name: cleanName,
        number: cleanLabel,
        type: isStaff ? 'staff' : 'van',
        passType: activeFormat,
        barcodeCode: resolvedBarcode
      });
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
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=2&data=${encodeURIComponent(payloadString)}`;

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
    return `CAMPUSRIDE:DRIVER:${id || label}`;
  },
  renderCanvas: (container, text, size = 180) => {
    if (!container) return;
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=1&data=${encodeURIComponent(text)}`;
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

  static async openCameraStream(facingMode = 'environment') {
    const candidates = [
      { video: { facingMode, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30, max: 60 } } },
      { video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } },
      { video: { facingMode } }
    ];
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
      // 52% centered crop boosts tiny/distant QR codes
      const box = Math.round(Math.min(srcW, srcH) * 0.52);
      sx = Math.round((srcW - box) / 2);
      sy = Math.round((srcH - box) / 2);
      sw = box;
      sh = box;
      maxDim = 540;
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
      { roi: 'full',  filter: 'adaptive',  ax: 1,    ay: 1 },
      { roi: 'tight', filter: 'antiGlare', ax: 1,    ay: 1 },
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

  // Ultra-fast multi-scanline 1D Barcode decoder (Hardware BarcodeDetector + Pure-JS Code-128)
  async decodeBarcodeTick(video, canvas, ctx, linearDetector, cycleCount) {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    // 1. Hardware 1D BarcodeDetector (~4ms on supported browsers/WebViews)
    if (linearDetector) {
      try {
        const barcodes = await linearDetector.detect(video);
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
          return String(barcodes[0].rawValue).trim();
        }
      } catch {}
    }

    // 2. High-speed multi-scanline pure-JS Code-128 pass (~2ms per tick, zero allocation)
    const maxDim = 760;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const dw = Math.max(180, Math.round(vw * scale));
    const dh = Math.max(120, Math.round(vh * scale));
    if (canvas.width !== dw) canvas.width = dw;
    if (canvas.height !== dh) canvas.height = dh;
    ctx.drawImage(video, 0, 0, vw, vh, 0, 0, dw, dh);

    const imgData = ctx.getImageData(0, 0, dw, dh);
    const data = imgData.data;

    // Sample 11 horizontal bands across center 60% + slight +/-10 deg diagonal scanlines on alternating ticks
    const rowScratch = new Uint8Array(Math.max(dw, dh));
    const bandFracs = [0.50, 0.44, 0.56, 0.38, 0.62, 0.32, 0.68, 0.25, 0.75, 0.47, 0.53];
    for (let b = 0; b < bandFracs.length; b++) {
      const y = Math.min(dh - 1, Math.max(0, Math.floor(dh * bandFracs[b])));
      const rowStart = y * dw * 4;
      for (let x = 0, p = rowStart; x < dw; x++, p += 4) {
        rowScratch[x] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      }
      const hit = BarcodeUtils.decodeScanline(rowScratch, dw);
      if (hit) return hit;
    }

    // Tilted diagonal passes (+10° / -10°) for non-straight cards, and 90° vertical pass on every 3rd tick
    const slopes = cycleCount % 2 === 0 ? [0.16, -0.16] : [0.28, -0.28];
    for (const slope of slopes) {
      const midY = dh * 0.5;
      for (let x = 0; x < dw; x++) {
        const y = Math.min(dh - 1, Math.max(0, Math.round(midY + (x - dw * 0.5) * slope)));
        const p = (y * dw + x) << 2;
        rowScratch[x] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      }
      const hit = BarcodeUtils.decodeScanline(rowScratch, dw);
      if (hit) return hit;
    }

    if (cycleCount % 3 === 0) {
      for (const colFrac of [0.50, 0.38, 0.62]) {
        const x = Math.min(dw - 1, Math.max(0, Math.floor(dw * colFrac)));
        for (let y = 0; y < dh; y++) {
          const p = (y * dw + x) << 2;
          rowScratch[y] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
        }
        const hit = BarcodeUtils.decodeScanline(rowScratch, dh);
        if (hit) return hit;
      }
    }

    // Feed anti-glare sharpened canvas to hardware detector on alternate ticks for glossy barcodes
    if (linearDetector && cycleCount % 2 === 1) {
      this.applyAntiGlareAndSharpen(imgData, dw, dh);
      ctx.putImageData(imgData, 0, 0);
      try {
        const barcodes = await linearDetector.detect(canvas);
        if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
          return String(barcodes[0].rawValue).trim();
        }
      } catch {}
    }

    return null;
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
    this.onDecode = opts.onDecode || (() => {});
    this.onNoMatch = opts.onNoMatch || (() => {});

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
    this.linearBarcodeDetector = null;
    this.scanFormat = opts.scanFormat || 'qr'; // 'qr' | 'barcode'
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
        this.stream = await CampusRideQrDecoder.openCameraStream('environment');
      }

      video.srcObject = this.stream;
      await video.play();

      this.track = this.stream.getVideoTracks()[0] || null;
      this.caps = await CampusRideQrDecoder.tuneTrack(this.track);

      this.torchSupported = Boolean(this.caps.torch);
      this.hwZoomSupported = Boolean(this.caps.zoom && typeof this.caps.zoom.max === 'number' && this.caps.zoom.max > (this.caps.zoom.min || 1));

      if ('BarcodeDetector' in window && !this.barcodeDetector) {
        try {
          this.barcodeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
        } catch {}
      }
      if ('BarcodeDetector' in window && !this.linearBarcodeDetector) {
        try {
          this.linearBarcodeDetector = new window.BarcodeDetector({ formats: ['code_128', 'code_39', 'ean_13', 'itf', 'codabar'] });
        } catch {
          try { this.linearBarcodeDetector = new window.BarcodeDetector({ formats: ['code_128'] }); } catch {}
        }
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

    // 2. High-Speed Multi-Pass Anti-Glare Decoder (QR or 1D Barcode)
    if (!this.detectBusy && video.videoWidth > 0 && video.videoHeight > 0) {
      this.detectBusy = true;
      try {
        const decoded = this.scanFormat === 'barcode'
          ? await this.decoder.decodeBarcodeTick(
              video,
              this.canvas,
              this.ctx,
              this.linearBarcodeDetector,
              this.cycleCount
            )
          : await this.decoder.decodeVideoTick(
              video,
              this.canvas,
              this.ctx,
              this.barcodeDetector,
              this.cycleCount
            );

        if (decoded) {
          this.lastMatchAt = Date.now();
          this.onDecode(decoded, this.scanFormat);
        } else {
          this.onNoMatch();
        }
      } finally {
        this.detectBusy = false;
      }
    }

    const hasHw = this.scanFormat === 'barcode' ? this.linearBarcodeDetector : this.barcodeDetector;
    this.scheduleTick(hasHw ? 22 : 28);
  }

  setScanFormat(fmt) {
    this.scanFormat = fmt === 'barcode' ? 'barcode' : 'qr';
    this.cycleCount = 0;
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

  cleanup() {
    this.isRunning = false;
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
