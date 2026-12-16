// CampusRide — QR Pass Generator, Decoder & Camera Scanner Utility
// Implements QR pass format: CAMPUSRIDE:DRIVER:<id>
// Includes Native BarcodeDetector + jsQR fallback + Canvas QR Generator + Instant Simulator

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
    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&ecc=${ecc}&margin=${margin}&data=${encodeURIComponent(data)}`;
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
    img.src = QRUtils.buildQrImageUrl(text, { size: Math.max(260, size), ecc: 'L', margin: 4 });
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

// Single Pass Print Helper (Prints ONLY QR, Name, and Number — No vehicle details)
window.printSinglePass = function({ label, name, number, id, payload, isInfoQr }) {
  const driverId = id || label;
  const qrPayload = payload || QRUtils.makePassPayload(driverId);
  const qrUrl = QRUtils.buildQrImageUrl(qrPayload, { size: 320, ecc: isInfoQr ? 'M' : 'L', margin: isInfoQr ? 2 : 4 });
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
          padding: 24px;
          text-align: center;
          width: 280px;
          box-sizing: border-box;
        }
        .pass-card img {
          width: 200px;
          height: 200px;
          display: block;
          margin: 0 auto 14px auto;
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

  let pagesHtml = '';
  pages.forEach((pageItems) => {
    let cardsHtml = '';
    pageItems.forEach(item => {
      const driverId = item.id || item.label;
      const payload = QRUtils.makePassPayload(driverId);
      const qrUrl = QRUtils.buildQrImageUrl(payload, { size: 320, ecc: 'L', margin: 4 });
      const name = item.name || item.driver_name || 'Staff Member';
      const labelOnly = item.label || item.number || 'Pass';

      cardsHtml += `
        <div class="qr-card">
          <img src="${qrUrl}" alt="QR" />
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

window.showPassModal = function({ id, label, name, plate, phone, type }) {
  const driverId = id || label;
  const isStaff = type === 'staff' || (label && label.toLowerCase().startsWith('staff')) || plate === 'Staff Pass';
  const payload = QRUtils.makePassPayload(driverId);
  const qrUrl = QRUtils.buildQrImageUrl(payload, { size: 320, ecc: 'L', margin: 4 });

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
      <div id="printable-pass-card" class="p-4 bg-white rounded-2xl border-2 border-dashed border-slate-300 text-slate-900 space-y-3 max-w-[260px] mx-auto shadow-sm">
        <div class="w-[200px] h-[200px] mx-auto bg-slate-50 rounded-xl flex items-center justify-center overflow-hidden">
          <img src="${qrUrl}" width="200" height="200" alt="QR Pass" class="rounded-xl shadow-xs mx-auto block" 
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
    this.onSkipCapture = opts.onSkipCapture || (() => {});
    this.getSkipBannerLabel = opts.getSkipBannerLabel || (() => 'PASS SKIPPED');
    this._deviceChangeHandler = null;

    this.motionCanvas = document.createElement('canvas');
    this.motionCanvas.width = 64;
    this.motionCanvas.height = 48;
    this.motionCtx = this.motionCanvas.getContext('2d', { willReadFrequently: true });
    this.snapCanvas = document.createElement('canvas');
    this.snapCtx = this.snapCanvas.getContext('2d');
    this.bgLuma = new Float32Array(64 * 48);
    this.curLuma = new Uint8Array(64 * 48);
    this.bgReady = false;
    this.motionArmedAt = 0;
    this.lastMotionAt = 0;
    this.qrClearedUntil = 0;
    this.lastSkipCaptureAt = 0;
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
    this.motionArmedAt = Date.now() + delayMs;
    try { this.onSkipMotionState('idle'); } catch {}
  }

  captureStampedSnapshot(video) {
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      if (!vw || !vh) return null;
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      const dw = Math.max(320, Math.round(vw * scale));
      const dh = Math.max(240, Math.round(vh * scale));
      if (this.snapCanvas.width !== dw) this.snapCanvas.width = dw;
      if (this.snapCanvas.height !== dh) this.snapCanvas.height = dh;

      const sctx = this.snapCtx;
      sctx.drawImage(video, 0, 0, dw, dh);

      // Stamp sleek forensic evidence bar at bottom-left
      const activeCam = (this.availableCameras || []).find(c => c.deviceId === this.selectedDeviceId);
      const camName = activeCam ? activeCam.label : 'Gate Camera';
      const stampText = `${this.getSkipBannerLabel()} • ${camName} • ${new Date().toLocaleString()}`;
      const barH = 30;
      sctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      sctx.fillRect(0, dh - barH, dw, barH);
      sctx.fillStyle = '#f87171';
      sctx.beginPath();
      sctx.arc(16, dh - barH / 2, 5, 0, Math.PI * 2);
      sctx.fill();
      sctx.fillStyle = '#f8fafc';
      sctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
      sctx.textBaseline = 'middle';
      sctx.fillText(stampText.slice(0, 90), 28, dh - barH / 2);

      return this.snapCanvas.toDataURL('image/jpeg', 0.85);
    } catch {
      return null;
    }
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
        if (this.motionEpisode) {
          this.motionEpisode = null;
          this.onSkipMotionState('verified');
        }
        return;
      }

      // Calm frame — gently adapt background to ignore lighting drift
      if (changedRatio < 0.08 && !this.motionEpisode) {
        for (let i = 0; i < n; i++) bg[i] = bg[i] * 0.90 + cur[i] * 0.10;
        return;
      }

      // Start movement episode when a vehicle/person enters view (cooldown 4.2s after previous snap)
      if (!this.motionEpisode) {
        if (changedRatio >= 0.14 && (now - this.lastSkipCaptureAt) >= 4200) {
          const initialSnap = this.captureStampedSnapshot(video);
          this.motionEpisode = {
            startedAt: now,
            peakRatio: changedRatio,
            snapshotUrl: initialSnap
          };
          this.onSkipMotionState('watching', { changedRatio });
        }
        return;
      }

      // Track peak visibility while van passes through center so plate photo is crisp
      const elapsed = now - this.motionEpisode.startedAt;
      if (changedRatio > this.motionEpisode.peakRatio + 0.03 && elapsed <= 1300) {
        this.motionEpisode.peakRatio = changedRatio;
        const sharper = this.captureStampedSnapshot(video);
        if (sharper) this.motionEpisode.snapshotUrl = sharper;
      }

      // If grace period (1.75s) ends without QR scan -> capture violation photo!
      if (elapsed >= 1750) {
        const finalSnap = this.motionEpisode.snapshotUrl || this.captureStampedSnapshot(video);
        const activeCam = (this.availableCameras || []).find(c => c.deviceId === this.selectedDeviceId);
        this.motionEpisode = null;
        this.lastSkipCaptureAt = now;
        for (let i = 0; i < n; i++) bg[i] = bg[i] * 0.45 + cur[i] * 0.55;
        this.onSkipMotionState('captured');
        if (finalSnap) {
          this.onSkipCapture(finalSnap, {
            cameraLabel: activeCam ? activeCam.label : 'Gate Camera',
            timestamp: new Date().toISOString()
          });
        }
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

// Shared Skip-Scan Evidence Gallery & Zoom Viewer (used in Pass Scanner, Staff Dashboard, Audit Logs & Admin)
class SkipGuardModal {
  static async open() {
    const prev = document.getElementById('cr-skip-guard-modal');
    if (prev) prev.remove();

    const modal = document.createElement('div');
    modal.id = 'cr-skip-guard-modal';
    modal.className = 'cr-dialog-backdrop';
    modal.innerHTML = `
      <div class="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl w-full max-w-3xl flex flex-col shadow-2xl overflow-hidden animate-fade-in-up" style="max-height:88vh;">
        <div class="h-1.5 w-full bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 shrink-0"></div>
        <div class="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div class="flex items-center gap-2.5">
            <div class="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center text-xl">🚨</div>
            <div>
              <h3 class="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <span>Skip-Scan Vehicle Captures</span>
                <span id="skip-modal-count-badge" class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300">...</span>
              </h3>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">Auto-captured photos when movement passed gate without scanning QR</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="skip-clear-all-btn" class="hidden px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 text-xs font-bold cursor-pointer transition">
              🗑️ Clear All
            </button>
            <button type="button" id="skip-modal-close-btn" class="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white font-bold cursor-pointer">
              ✕
            </button>
          </div>
        </div>
        <div id="skip-modal-body" class="p-4 sm:p-5 overflow-y-auto flex-1 space-y-3">
          <div class="py-12 text-center text-xs text-slate-400">Loading captured photos...</div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const closeModal = () => {
      modal.remove();
      document.removeEventListener('keydown', onEsc);
    };
    const onEsc = (e) => { if (e.key === 'Escape') closeModal(); };
    document.addEventListener('keydown', onEsc);
    modal.querySelector('#skip-modal-close-btn').onclick = closeModal;
    modal.onclick = (e) => { if (e.target === modal) closeModal(); };

    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const loadCaptures = async () => {
      const body = modal.querySelector('#skip-modal-body');
      const countBadge = modal.querySelector('#skip-modal-count-badge');
      const clearAllBtn = modal.querySelector('#skip-clear-all-btn');
      try {
        const res = await window.api.request('/api/scanner/skip-captures?limit=60');
        const list = res.captures || [];
        if (countBadge) countBadge.textContent = `${list.length}`;
        if (clearAllBtn) clearAllBtn.classList.toggle('hidden', list.length === 0);

        if (list.length === 0) {
          body.innerHTML = `
            <div class="py-14 text-center space-y-2">
              <div class="text-4xl">✅</div>
              <div class="font-bold text-sm text-slate-700 dark:text-slate-200">No Skip-Scan Violations Recorded</div>
              <p class="text-xs text-slate-400 max-w-xs mx-auto">When a vehicle or staff passes the camera without scanning a QR code, its photo will appear here automatically.</p>
            </div>
          `;
          return;
        }

        body.innerHTML = `
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            ${list.map(c => {
              const dt = c.timestamp ? new Date(c.timestamp).toLocaleString() : '';
              const m = String(c.scan_mode || 'entry').toLowerCase();
              const modeBadge = m === 'exit'
                ? '<span class="px-2 py-0.5 rounded-md bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-black">🔴 EXIT GATE</span>'
                : m === 'auto'
                  ? '<span class="px-2 py-0.5 rounded-md bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[10px] font-black">⚡ AUTO GATE</span>'
                  : '<span class="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">🟢 ENTRY GATE</span>';
              return `
                <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden flex flex-col">
                  <div class="relative bg-black overflow-hidden cursor-pointer skip-zoom-trigger" style="aspect-ratio:16/9;" data-img="${esc(c.image_data)}" data-cap="${esc(dt)}">
                    <img src="${esc(c.image_data)}" alt="Skipped QR capture" class="w-full h-full object-cover transition duration-200" />
                    <span class="absolute top-2 right-2 px-2 py-0.5 rounded-lg text-white text-[10px] font-bold" style="background:rgba(0,0,0,0.7);">🔍 Zoom</span>
                  </div>
                  <div class="p-3 space-y-2 text-xs">
                    <div class="flex items-center justify-between gap-2">
                      ${modeBadge}
                      <span class="text-[11px] font-mono text-slate-500 dark:text-slate-400">${esc(dt)}</span>
                    </div>
                    <div class="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                      📹 <b>${esc(c.camera_label || 'Gate Camera')}</b> • By ${esc(c.captured_by || 'Staff')}
                    </div>
                    <div class="flex items-center gap-2 pt-1">
                      <a href="${esc(c.image_data)}" download="campusride-skip-${esc(c.id)}.jpg" class="flex-1 py-1.5 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-center font-bold text-[11px] text-slate-700 dark:text-slate-200 no-underline">
                        ⬇️ Save Photo
                      </a>
                      <button type="button" class="skip-del-one-btn py-1.5 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 font-bold text-[11px] cursor-pointer" data-id="${esc(c.id)}">
                        🗑️ Delete
                      </button>
                    </div>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        `;

        body.querySelectorAll('.skip-zoom-trigger').forEach(el => {
          el.onclick = () => {
            const zoomOverlay = document.createElement('div');
            zoomOverlay.className = 'cr-dialog-backdrop';
            zoomOverlay.innerHTML = `
              <div class="max-w-4xl w-full bg-slate-950 rounded-2xl border border-slate-700 overflow-hidden shadow-2xl">
                <div class="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 text-white text-xs font-bold">
                  <span>🔍 Vehicle &amp; Plate Inspection — ${esc(el.getAttribute('data-cap') || '')}</span>
                  <button type="button" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 cursor-pointer">Close ✕</button>
                </div>
                <img src="${esc(el.getAttribute('data-img') || '')}" class="w-full bg-black" style="max-height:80vh;object-fit:contain;" />
              </div>
            `;
            document.body.appendChild(zoomOverlay);
            zoomOverlay.onclick = () => zoomOverlay.remove();
          };
        });

        body.querySelectorAll('.skip-del-one-btn').forEach(btn => {
          btn.onclick = async () => {
            const id = btn.getAttribute('data-id');
            if (!id) return;
            const ok = window.crConfirm ? await window.crConfirm({
              title: 'Delete Captured Photo?',
              message: 'Remove this skip-scan evidence photo permanently?',
              confirmText: 'Delete Photo',
              tone: 'danger',
              icon: '🗑️',
              badge: 'Skip-Scan Guard'
            }) : true;
            if (!ok) return;
            try {
              await window.api.request(`/api/scanner/skip-captures/${encodeURIComponent(id)}`, { method: 'DELETE' });
              window.showToast('Capture deleted', 'info');
              loadCaptures();
            } catch (err) {
              window.showToast(err.message || 'Delete failed', 'error');
            }
          };
        });
      } catch (err) {
        body.innerHTML = `<div class="py-10 text-center text-xs text-rose-500 font-semibold">${esc(err.message || 'Unable to load captures')}</div>`;
      }
    };

    const clearBtn = modal.querySelector('#skip-clear-all-btn');
    if (clearBtn) {
      clearBtn.onclick = async () => {
        const ok = window.crConfirm ? await window.crConfirm({
          title: 'Clear All Skip-Scan Photos?',
          message: 'All saved skip-scan evidence photos will be deleted permanently.',
          confirmText: 'Clear All Photos',
          tone: 'danger',
          icon: '🧹',
          badge: 'Skip-Scan Guard'
        }) : true;
        if (!ok) return;
        try {
          await window.api.request('/api/scanner/skip-captures', { method: 'DELETE' });
          window.showToast('All skip-scan photos cleared', 'info');
          loadCaptures();
        } catch (err) {
          window.showToast(err.message || 'Clear failed', 'error');
        }
      };
    }

    await loadCaptures();
  }
}

window.SkipGuardModal = SkipGuardModal;
