const articlesContainer = document.getElementById('articlesContainer');
const consentsContainer = document.getElementById('consentsContainer');
const agreementTitle = document.getElementById('agreementTitle');
const agreementSubtitle = document.getElementById('agreementSubtitle');
const docVersionMeta = document.getElementById('docVersionMeta');
const sellerMeta = document.getElementById('sellerMeta');
const articleCount = document.getElementById('articleCount');
const consentProgress = document.getElementById('consentProgress');

const form = document.getElementById('agreementForm');
const submitBtn = document.getElementById('submitBtn');
const formError = document.getElementById('formError');

const receiptCard = document.getElementById('receiptCard');
const receiptDocIdBadge = document.getElementById('receiptDocIdBadge');
const receiptName = document.getElementById('receiptName');
const receiptDocId = document.getElementById('receiptDocId');
const receiptTime = document.getElementById('receiptTime');
const receiptIp = document.getElementById('receiptIp');
const receiptHash = document.getElementById('receiptHash');
const receiptPdfHash = document.getElementById('receiptPdfHash');
const receiptArchive = document.getElementById('receiptArchive');
const downloadPdfBtn = document.getElementById('downloadPdfBtn');
const printPdfBtn = document.getElementById('printPdfBtn');
const newAgreementBtn = document.getElementById('newAgreementBtn');

const canvas = document.getElementById('signatureCanvas');
const sigPadWrap = document.getElementById('sigPadWrap');
const sigPlaceholder = document.getElementById('sigPlaceholder');
const clearSigBtn = document.getElementById('clearSigBtn');

const verifyModal = document.getElementById('verifyModal');
const openVerifyBtn = document.getElementById('openVerifyBtn');
const closeVerifyBtn = document.getElementById('closeVerifyBtn');
const verifyForm = document.getElementById('verifyForm');
const verifyDocInput = document.getElementById('verifyDocInput');
const verifyPdfDrop = document.getElementById('verifyPdfDrop');
const verifyPdfInput = document.getElementById('verifyPdfInput');
const verifyPdfFileName = document.getElementById('verifyPdfFileName');
const clearVerifyPdfBtn = document.getElementById('clearVerifyPdfBtn');
const verifySubmitBtn = document.getElementById('verifySubmitBtn');
const verifyResult = document.getElementById('verifyResult');

let agreementConfig = null;
let latestPdfBlobUrl = null;
let latestPdfFileName = 'Persetujuan-MAP-Solver.pdf';
let selectedVerifyPdfFile = null;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showFormError(msg) {
  if (!msg) {
    formError.classList.remove('visible');
    formError.textContent = '';
    return;
  }
  formError.textContent = msg;
  formError.classList.add('visible');
}

// High-DPI Signature Pad (touch + mouse)
const sigState = {
  ctx: canvas.getContext('2d'),
  isDrawing: false,
  strokePoints: 0,
  lastX: 0,
  lastY: 0
};

function setupSignatureCanvas(preserveImage = false) {
  const rect = sigPadWrap.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  let snapshot = null;
  if (preserveImage && sigState.strokePoints > 0) {
    snapshot = canvas.toDataURL('image/png');
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);

  const ctx = sigState.ctx;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#171717';
  ctx.lineWidth = 2.2;

  if (snapshot) {
    const img = new Image();
    img.onload = () => ctx.drawImage(img, 0, 0, rect.width, rect.height);
    img.src = snapshot;
  }
}

function clearSignature() {
  const rect = sigPadWrap.getBoundingClientRect();
  sigState.ctx.clearRect(0, 0, rect.width || canvas.width, rect.height || canvas.height);
  sigState.strokePoints = 0;
  sigState.isDrawing = false;
  sigPadWrap.classList.remove('drawing');
  sigPlaceholder.classList.remove('hidden');
}

function getPointerPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: evt.clientX - rect.left,
    y: evt.clientY - rect.top
  };
}

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);
  const pos = getPointerPos(e);
  sigState.isDrawing = true;
  sigState.lastX = pos.x;
  sigState.lastY = pos.y;
  sigState.strokePoints += 1;
  sigPadWrap.classList.add('drawing');
  sigPlaceholder.classList.add('hidden');
  sigState.ctx.beginPath();
  sigState.ctx.moveTo(pos.x, pos.y);
  sigState.ctx.lineTo(pos.x + 0.1, pos.y + 0.1);
  sigState.ctx.stroke();
});

canvas.addEventListener('pointermove', (e) => {
  if (!sigState.isDrawing) return;
  e.preventDefault();
  const pos = getPointerPos(e);
  sigState.ctx.beginPath();
  sigState.ctx.moveTo(sigState.lastX, sigState.lastY);
  sigState.ctx.lineTo(pos.x, pos.y);
  sigState.ctx.stroke();
  sigState.lastX = pos.x;
  sigState.lastY = pos.y;
  sigState.strokePoints += 1;
});

function stopDrawing() {
  if (!sigState.isDrawing) return;
  sigState.isDrawing = false;
  sigPadWrap.classList.remove('drawing');
}

canvas.addEventListener('pointerup', stopDrawing);
canvas.addEventListener('pointercancel', stopDrawing);
clearSigBtn.addEventListener('click', clearSignature);

let resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => setupSignatureCanvas(true), 120);
});

function updateConsentCounter() {
  const boxes = Array.from(consentsContainer.querySelectorAll('input[type="checkbox"]'));
  const checked = boxes.filter(b => b.checked).length;
  consentProgress.textContent = `${checked}/${boxes.length} disetujui`;
  consentProgress.classList.toggle('complete', boxes.length > 0 && checked === boxes.length);
  boxes.forEach(b => {
    const row = b.closest('.consent-row');
    if (row) row.classList.toggle('checked', b.checked);
  });
}

function renderAgreement(agreement) {
  agreementConfig = agreement;
  agreementTitle.textContent = agreement.title;
  agreementSubtitle.textContent = agreement.subtitle;
  docVersionMeta.textContent = `Dokumen versi ${agreement.version}`;
  sellerMeta.textContent = agreement.sellerEntityName;
  articleCount.textContent = `${agreement.articles.length} pasal`;

  articlesContainer.innerHTML = agreement.articles.map(art => `
    <div class="article-item">
      <div class="article-head">
        <span class="article-num">${escapeHtml(art.number)}</span>
        <h3 class="article-title">${escapeHtml(art.heading)}</h3>
      </div>
      <p class="article-body">${escapeHtml(art.body)}</p>
    </div>
  `).join('');

  consentsContainer.innerHTML = agreement.consents.map(c => `
    <label class="consent-row" for="${escapeHtml(c.id)}">
      <input type="checkbox" id="${escapeHtml(c.id)}" name="${escapeHtml(c.id)}">
      <span>${escapeHtml(c.label)}</span>
    </label>
  `).join('');

  consentsContainer.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', updateConsentCounter);
  });
  updateConsentCounter();
}

async function loadAgreementConfig() {
  try {
    const res = await fetch('/api/agreement-config', { cache: 'no-store' });
    const data = await res.json();
    if (!res.ok || !data.ok || !data.agreement) {
      throw new Error(data.error || 'Gagal memuat naskah persetujuan.');
    }
    renderAgreement(data.agreement);
  } catch (err) {
    articlesContainer.innerHTML = `<div class="loading-hint">${escapeHtml(err.message)}</div>`;
  }
}

function base64ToPdfBlob(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: 'application/pdf' });
}

function triggerPdfDownload() {
  if (!latestPdfBlobUrl) return;
  const a = document.createElement('a');
  a.href = latestPdfBlobUrl;
  a.download = latestPdfFileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function triggerPdfPrint() {
  if (!latestPdfBlobUrl) return;
  const win = window.open(latestPdfBlobUrl, '_blank');
  if (win) {
    win.addEventListener('load', () => {
      try { win.print(); } catch (_) {}
    });
  } else {
    triggerPdfDownload();
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  showFormError('');

  const fullName = document.getElementById('fullName').value.trim();
  const whatsapp = document.getElementById('whatsapp').value.trim();
  const email = document.getElementById('email').value.trim();
  const agencyName = document.getElementById('agencyName').value.trim();
  const city = document.getElementById('city').value.trim();

  if (fullName.length < 3) {
    showFormError('Masukkan nama lengkap minimal 3 karakter.');
    return;
  }
  if (whatsapp.replace(/\D/g, '').length < 9) {
    showFormError('Masukkan nomor WhatsApp aktif yang valid.');
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showFormError('Masukkan alamat email yang valid.');
    return;
  }

  const consents = {};
  let allChecked = true;
  (agreementConfig?.consents || []).forEach(c => {
    const el = document.getElementById(c.id);
    const val = !!(el && el.checked);
    consents[c.id] = val;
    if (!val) allChecked = false;
  });

  if (!allChecked) {
    showFormError('Centang seluruh 4 pernyataan persetujuan sebelum melanjutkan.');
    return;
  }

  if (sigState.strokePoints < 8) {
    showFormError('Bubuhkan tanda tangan digital Anda terlebih dahulu pada kotak yang tersedia.');
    return;
  }

  const signatureDataUrl = canvas.toDataURL('image/png');

  submitBtn.disabled = true;
  submitBtn.textContent = 'Menerbitkan dokumen PDF...';

  try {
    const res = await fetch('/api/submit-agreement', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName,
        whatsapp,
        email,
        agencyName,
        city,
        consents,
        signatureDataUrl,
        website: document.getElementById('website')?.value || ''
      })
    });

    const data = await res.json().catch(() => ({ ok: false, error: 'Respon server tidak valid.' }));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Gagal menerbitkan dokumen persetujuan.');
    }

    if (latestPdfBlobUrl) URL.revokeObjectURL(latestPdfBlobUrl);
    const pdfBlob = base64ToPdfBlob(data.pdfBase64);
    latestPdfBlobUrl = URL.createObjectURL(pdfBlob);
    latestPdfFileName = data.fileName || `Persetujuan-MAP-Solver-${data.documentId}.pdf`;

    receiptDocIdBadge.textContent = data.documentId;
    receiptName.textContent = fullName;
    receiptDocId.textContent = data.documentId;
    receiptTime.textContent = data.signedAtWib;
    receiptIp.textContent = data.ipAddress || '-';
    receiptHash.textContent = data.documentSha256;
    if (receiptPdfHash) receiptPdfHash.textContent = data.pdfSha256 || '-';

    const archiveParts = [];
    if (data.dbSaved) archiveParts.push('Database');
    if (data.telegramSent) archiveParts.push('Telegram admin');
    receiptArchive.textContent = archiveParts.length > 0 ? archiveParts.join(' dan ') : 'Salinan lokal siap diunduh';

    form.hidden = true;
    receiptCard.hidden = false;
    receiptCard.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // Auto-download PDF so buyer immediately has the file on HP/PC
    triggerPdfDownload();
  } catch (err) {
    showFormError(err.message);
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Setujui dan terbitkan PDF';
  }
});

downloadPdfBtn.addEventListener('click', triggerPdfDownload);
printPdfBtn.addEventListener('click', triggerPdfPrint);

newAgreementBtn.addEventListener('click', () => {
  form.reset();
  clearSignature();
  updateConsentCounter();
  showFormError('');
  receiptCard.hidden = true;
  form.hidden = false;
  setupSignatureCanvas(false);
});

// Verification Modal (Binary PDF SHA-256 + Document ID)
async function computeFileSha256Hex(file) {
  const buf = await file.arrayBuffer();
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function setVerifyPdfFile(file) {
  if (!file) {
    selectedVerifyPdfFile = null;
    verifyPdfInput.value = '';
    verifyPdfDrop.classList.remove('has-file');
    verifyPdfFileName.textContent = 'Pilih atau tarik file PDF ke sini';
    clearVerifyPdfBtn.hidden = true;
    return;
  }
  selectedVerifyPdfFile = file;
  verifyPdfDrop.classList.add('has-file');
  verifyPdfFileName.textContent = file.name;
  clearVerifyPdfBtn.hidden = false;

  // Auto-fill Document ID if filename contains AGR-YYYYMMDD-XXXXXX
  const match = file.name.match(/AGR-\d{8}-[A-Z0-9]{4,8}/i);
  if (match && !verifyDocInput.value.trim()) {
    verifyDocInput.value = match[0].toUpperCase();
  }
}

verifyPdfDrop.addEventListener('click', (e) => {
  if (e.target === clearVerifyPdfBtn) return;
  verifyPdfInput.click();
});
verifyPdfDrop.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    verifyPdfInput.click();
  }
});
verifyPdfInput.addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) setVerifyPdfFile(f);
});
verifyPdfDrop.addEventListener('dragover', (e) => {
  e.preventDefault();
  verifyPdfDrop.classList.add('dragover');
});
verifyPdfDrop.addEventListener('dragleave', () => verifyPdfDrop.classList.remove('dragover'));
verifyPdfDrop.addEventListener('drop', (e) => {
  e.preventDefault();
  verifyPdfDrop.classList.remove('dragover');
  const f = e.dataTransfer?.files?.[0];
  if (f) setVerifyPdfFile(f);
});
clearVerifyPdfBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setVerifyPdfFile(null);
});

function openVerifyModal() {
  verifyModal.hidden = false;
  verifyResult.hidden = true;
  verifyDocInput.focus();
}

function closeVerifyModal() {
  verifyModal.hidden = true;
}

openVerifyBtn.addEventListener('click', openVerifyModal);
closeVerifyBtn.addEventListener('click', closeVerifyModal);
verifyModal.addEventListener('click', (e) => {
  if (e.target === verifyModal) closeVerifyModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !verifyModal.hidden) closeVerifyModal();
});

verifyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = verifyDocInput.value.trim().toUpperCase();
  if (!id && !selectedVerifyPdfFile) {
    verifyResult.hidden = false;
    verifyResult.className = 'verify-result invalid';
    verifyResult.textContent = 'Unggah file PDF atau masukkan Nomor Dokumen terlebih dahulu.';
    return;
  }

  verifySubmitBtn.disabled = true;
  verifySubmitBtn.textContent = 'Memeriksa...';
  verifyResult.hidden = true;

  try {
    const params = new URLSearchParams();
    if (id) params.set('id', id);
    if (selectedVerifyPdfFile) {
      const pdfHash = await computeFileSha256Hex(selectedVerifyPdfFile);
      params.set('pdfHash', pdfHash);
    }

    const res = await fetch(`/api/verify-agreement?${params.toString()}`, { cache: 'no-store' });
    const data = await res.json().catch(() => ({ ok: false, error: 'Gagal membaca respon server.' }));

    verifyResult.hidden = false;
    const isTampered = !!data.tampered || data.integrityStatus === 'TAMPERED_PDF';

    if (res.ok && data.ok && data.found && data.document && !isTampered) {
      const d = data.document;
      const badgeTitle = data.integrityStatus === 'AUTHENTIC_PDF'
        ? 'File PDF 100% asli dan belum pernah dimodifikasi'
        : 'Dokumen tercatat sah di server';
      verifyResult.className = 'verify-result valid';
      verifyResult.innerHTML = `
        <div class="receipt-status">
          <span class="status-dot active"></span>
          <span>${escapeHtml(badgeTitle)}</span>
        </div>
        ${data.message ? `<div class="verify-msg">${escapeHtml(data.message)}</div>` : ''}
        <div class="verify-grid">
          <div class="receipt-row"><span class="r-label">Nomor dokumen</span><span class="r-val mono">${escapeHtml(d.documentId)}</span></div>
          <div class="receipt-row"><span class="r-label">Penandatangan</span><span class="r-val">${escapeHtml(d.maskedName)}</span></div>
          <div class="receipt-row"><span class="r-label">WhatsApp</span><span class="r-val mono">${escapeHtml(d.maskedWhatsapp)}</span></div>
          <div class="receipt-row"><span class="r-label">Waktu tanda tangan</span><span class="r-val mono">${escapeHtml(d.signedAtWib)}</span></div>
          <div class="receipt-row"><span class="r-label">Hash file PDF</span><span class="r-val mono">${escapeHtml(d.pdfSha256Prefix ? `${d.pdfSha256Prefix}...` : '-')}</span></div>
        </div>
      `;
    } else if (isTampered && data.document) {
      const d = data.document;
      verifyResult.className = 'verify-result invalid';
      verifyResult.innerHTML = `
        <div><strong>PERINGATAN: File PDF telah dimodifikasi</strong></div>
        <div class="verify-msg">${escapeHtml(data.error || 'Isi file PDF tidak cocok dengan arsip asli server.')}</div>
        <div class="verify-grid">
          <div class="receipt-row"><span class="r-label">Nomor dokumen</span><span class="r-val mono">${escapeHtml(d.documentId)}</span></div>
          <div class="receipt-row"><span class="r-label">Penandatangan asli</span><span class="r-val">${escapeHtml(d.maskedName)}</span></div>
          <div class="receipt-row"><span class="r-label">Waktu asli</span><span class="r-val mono">${escapeHtml(d.signedAtWib)}</span></div>
        </div>
      `;
    } else {
      verifyResult.className = 'verify-result invalid';
      verifyResult.textContent = data.error || 'Dokumen tidak ditemukan atau tidak cocok dengan arsip server.';
    }
  } catch (err) {
    verifyResult.hidden = false;
    verifyResult.className = 'verify-result invalid';
    verifyResult.textContent = err.message;
  } finally {
    verifySubmitBtn.disabled = false;
    verifySubmitBtn.textContent = 'Periksa';
  }
});

// Init
setupSignatureCanvas(false);
loadAgreementConfig();
