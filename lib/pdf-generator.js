import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { sanitizePdfText } from './agreement-content.js';

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MARGIN_X = 48;
const MARGIN_TOP = 48;
const MARGIN_BOTTOM = 52;
const CONTENT_WIDTH = A4_WIDTH - MARGIN_X * 2;

const COLOR_TEXT = rgb(0.09, 0.09, 0.09);        // #171717
const COLOR_SECONDARY = rgb(0.32, 0.32, 0.32);   // #525252
const COLOR_MUTED = rgb(0.45, 0.45, 0.45);       // #737373
const COLOR_ACCENT = rgb(0.082, 0.502, 0.239);   // #15803d
const COLOR_BORDER = rgb(0.86, 0.86, 0.86);
const COLOR_SURFACE = rgb(0.97, 0.97, 0.97);
const COLOR_ACCENT_BG = rgb(0.941, 0.992, 0.957);

function wrapText(text, font, fontSize, maxWidth) {
  const clean = sanitizePdfText(text);
  const paragraphs = clean.split('\n');
  const lines = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

/**
 * Generates an official A4 tamper-evident PDF containing legal terms, buyer data,
 * embedded PNG signature, and UU ITE electronic audit trail.
 */
export async function generateAgreementPdf({
  agreement,
  documentId,
  signedAtWib,
  buyer,
  signaturePngBytes,
  signatureSha256,
  documentSha256,
  ipAddress,
  userAgent
}) {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Persetujuan Penggunaan MAP Solver - ${documentId}`);
  pdfDoc.setAuthor(sanitizePdfText(agreement.sellerEntityName));
  pdfDoc.setSubject('Surat Persetujuan Penggunaan dan Pernyataan Tanggung Jawab Elektronik');
  pdfDoc.setKeywords(['MAP Solver', 'Persetujuan Elektronik', documentId, documentSha256]);
  pdfDoc.setCreator('MAP Solver Agreement Portal');

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  let page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  let y = A4_HEIGHT - MARGIN_TOP;

  function ensureSpace(requiredHeight) {
    if (y - requiredHeight < MARGIN_BOTTOM) {
      page = pdfDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      y = A4_HEIGHT - MARGIN_TOP;
    }
  }

  // Top accent bar on first page
  page.drawRectangle({
    x: 0,
    y: A4_HEIGHT - 6,
    width: A4_WIDTH,
    height: 6,
    color: COLOR_ACCENT
  });

  // Document Header
  page.drawText('MAP SOLVER', {
    x: MARGIN_X,
    y: y - 10,
    size: 10,
    font: fontBold,
    color: COLOR_ACCENT
  });

  const docMetaRight = `No. Dokumen: ${documentId}  |  Versi ${agreement.version}`;
  const metaW = fontMono.widthOfTextAtSize(docMetaRight, 8.5);
  page.drawText(docMetaRight, {
    x: A4_WIDTH - MARGIN_X - metaW,
    y: y - 10,
    size: 8.5,
    font: fontMono,
    color: COLOR_MUTED
  });
  y -= 28;

  const titleLines = wrapText(agreement.title.toUpperCase(), fontBold, 13.5, CONTENT_WIDTH);
  for (const line of titleLines) {
    page.drawText(line, { x: MARGIN_X, y, size: 13.5, font: fontBold, color: COLOR_TEXT });
    y -= 18;
  }

  page.drawText(sanitizePdfText(agreement.subtitle), {
    x: MARGIN_X,
    y,
    size: 9.5,
    font: fontRegular,
    color: COLOR_SECONDARY
  });
  y -= 14;

  // Hairline divider
  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: A4_WIDTH - MARGIN_X, y },
    thickness: 0.75,
    color: COLOR_BORDER
  });
  y -= 18;

  // Section 1: Buyer & Seller Identity Box
  const identityRows = [
    ['Pihak Pertama (Pengembang)', agreement.sellerEntityName],
    ['Pihak Kedua (Pengguna)', buyer.fullName],
    ['Nomor WhatsApp', buyer.whatsapp],
    ['Alamat Email', buyer.email],
    ['Nama Agen / Pangkalan', buyer.agencyName || '-'],
    ['Kota / Kabupaten', buyer.city || '-'],
    ['Waktu Persetujuan (Server)', signedAtWib]
  ];

  const rowHeight = 18;
  const boxHeight = identityRows.length * rowHeight + 16;
  ensureSpace(boxHeight + 16);

  page.drawRectangle({
    x: MARGIN_X,
    y: y - boxHeight,
    width: CONTENT_WIDTH,
    height: boxHeight,
    color: COLOR_SURFACE,
    borderColor: COLOR_BORDER,
    borderWidth: 0.75
  });

  let rowY = y - 16;
  for (const [label, val] of identityRows) {
    page.drawText(sanitizePdfText(label), {
      x: MARGIN_X + 12,
      y: rowY,
      size: 8.5,
      font: fontBold,
      color: COLOR_SECONDARY
    });
    const valStr = sanitizePdfText(val);
    const truncatedVal = valStr.length > 64 ? `${valStr.slice(0, 61)}...` : valStr;
    page.drawText(truncatedVal, {
      x: MARGIN_X + 175,
      y: rowY,
      size: 9,
      font: label.includes('Waktu') || label.includes('WhatsApp') ? fontMono : fontRegular,
      color: COLOR_TEXT
    });
    rowY -= rowHeight;
  }

  y -= boxHeight + 20;

  // Section 2: Legal Articles (Pasal 1 - 6)
  page.drawText('KETENTUAN DAN SYARAT PENGGUNAAN', {
    x: MARGIN_X,
    y,
    size: 10,
    font: fontBold,
    color: COLOR_TEXT
  });
  y -= 16;

  for (const art of agreement.articles) {
    const heading = `${art.number} - ${art.heading}`;
    const bodyLines = wrapText(art.body, fontRegular, 9, CONTENT_WIDTH);
    const blockHeight = 14 + bodyLines.length * 13 + 10;
    ensureSpace(blockHeight);

    page.drawText(sanitizePdfText(heading), {
      x: MARGIN_X,
      y,
      size: 9.5,
      font: fontBold,
      color: COLOR_TEXT
    });
    y -= 14;

    for (const line of bodyLines) {
      page.drawText(line, {
        x: MARGIN_X,
        y,
        size: 9,
        font: fontRegular,
        color: COLOR_SECONDARY
      });
      y -= 13;
    }
    y -= 8;
  }

  // Section 3: Explicit Consent Checklist
  ensureSpace(48);
  y -= 4;
  page.drawText('PERNYATAAN PERSETUJUAN EKSPLISIT PENGGUNA', {
    x: MARGIN_X,
    y,
    size: 10,
    font: fontBold,
    color: COLOR_TEXT
  });
  y -= 16;

  for (let idx = 0; idx < agreement.consents.length; idx++) {
    const item = agreement.consents[idx];
    const textLines = wrapText(item.label, fontRegular, 8.8, CONTENT_WIDTH - 76);
    const itemHeight = Math.max(16, textLines.length * 12.5) + 8;
    ensureSpace(itemHeight);

    page.drawRectangle({
      x: MARGIN_X,
      y: y - 10,
      width: 62,
      height: 14,
      color: COLOR_ACCENT_BG,
      borderColor: COLOR_ACCENT,
      borderWidth: 0.5
    });
    page.drawText('DISETUJUI', {
      x: MARGIN_X + 7,
      y: y - 6.5,
      size: 7.5,
      font: fontBold,
      color: COLOR_ACCENT
    });

    let lineY = y - 6;
    for (const line of textLines) {
      page.drawText(line, {
        x: MARGIN_X + 72,
        y: lineY,
        size: 8.8,
        font: fontRegular,
        color: COLOR_TEXT
      });
      lineY -= 12.5;
    }
    y -= itemHeight;
  }

  // Section 4: Digital Signature & UU ITE Electronic Audit Box
  const sigBlockHeight = 205;
  ensureSpace(sigBlockHeight + 12);
  y -= 10;

  page.drawLine({
    start: { x: MARGIN_X, y },
    end: { x: A4_WIDTH - MARGIN_X, y },
    thickness: 0.75,
    color: COLOR_BORDER
  });
  y -= 18;

  // Left side: Signature box
  const sigColWidth = 235;
  page.drawText('TANDA TANGAN ELEKTRONIK PENGGUNA', {
    x: MARGIN_X,
    y,
    size: 8.5,
    font: fontBold,
    color: COLOR_SECONDARY
  });

  // Right side: Audit Trail box
  const auditColX = MARGIN_X + sigColWidth + 18;
  const auditColWidth = CONTENT_WIDTH - sigColWidth - 18;
  page.drawText('JEJAK AUDIT ELEKTRONIK (UU ITE)', {
    x: auditColX,
    y,
    size: 8.5,
    font: fontBold,
    color: COLOR_SECONDARY
  });

  y -= 10;
  const cardTopY = y;
  const cardHeight = 148;

  // Signature card frame
  page.drawRectangle({
    x: MARGIN_X,
    y: cardTopY - cardHeight,
    width: sigColWidth,
    height: cardHeight,
    color: rgb(1, 1, 1),
    borderColor: COLOR_BORDER,
    borderWidth: 0.75
  });

  // Embed buyer PNG signature
  if (signaturePngBytes && signaturePngBytes.length > 0) {
    const pngImg = await pdfDoc.embedPng(signaturePngBytes);
    const maxW = sigColWidth - 28;
    const maxH = 82;
    const scale = Math.min(maxW / pngImg.width, maxH / pngImg.height, 1);
    const drawW = pngImg.width * scale;
    const drawH = pngImg.height * scale;
    const imgX = MARGIN_X + (sigColWidth - drawW) / 2;
    const imgY = cardTopY - 12 - maxH + (maxH - drawH) / 2;

    page.drawImage(pngImg, {
      x: imgX,
      y: imgY,
      width: drawW,
      height: drawH
    });
  }

  // Signature baseline + printed name
  const baselineY = cardTopY - 102;
  page.drawLine({
    start: { x: MARGIN_X + 16, y: baselineY },
    end: { x: MARGIN_X + sigColWidth - 16, y: baselineY },
    thickness: 0.6,
    color: COLOR_BORDER
  });

  const cleanSigner = sanitizePdfText(buyer.fullName);
  page.drawText(cleanSigner.length > 34 ? `${cleanSigner.slice(0, 31)}...` : cleanSigner, {
    x: MARGIN_X + 16,
    y: baselineY - 15,
    size: 9.5,
    font: fontBold,
    color: COLOR_TEXT
  });
  page.drawText(sanitizePdfText(signedAtWib), {
    x: MARGIN_X + 16,
    y: baselineY - 29,
    size: 7.8,
    font: fontMono,
    color: COLOR_MUTED
  });

  // Audit card frame
  page.drawRectangle({
    x: auditColX,
    y: cardTopY - cardHeight,
    width: auditColWidth,
    height: cardHeight,
    color: COLOR_SURFACE,
    borderColor: COLOR_BORDER,
    borderWidth: 0.75
  });

  const shortUa = sanitizePdfText(userAgent || '-').slice(0, 48);
  const auditLines = [
    ['Nomor Dokumen', documentId],
    ['Status', 'SAH & TERVERIFIKASI SERVER'],
    ['Alamat IP', ipAddress || '-'],
    ['Perangkat', shortUa || '-'],
    ['Hash Tanda Tangan', `${(signatureSha256 || '').slice(0, 24)}...`],
    ['Hash Dokumen (SHA-256)', `${(documentSha256 || '').slice(0, 32)}`],
    ['Lanjutan Hash', `${(documentSha256 || '').slice(32, 64)}`]
  ];

  let ay = cardTopY - 16;
  for (const [aLabel, aVal] of auditLines) {
    page.drawText(aLabel, {
      x: auditColX + 10,
      y: ay,
      size: 7.2,
      font: fontBold,
      color: COLOR_MUTED
    });
    page.drawText(sanitizePdfText(aVal), {
      x: auditColX + 10,
      y: ay - 9.5,
      size: 7.6,
      font: fontMono,
      color: aLabel === 'Status' ? COLOR_ACCENT : COLOR_TEXT
    });
    ay -= 20;
  }

  // Page numbers & verification footer across every page
  const pages = pdfDoc.getPages();
  const totalPages = pages.length;
  for (let i = 0; i < totalPages; i++) {
    const p = pages[i];
    p.drawLine({
      start: { x: MARGIN_X, y: 34 },
      end: { x: A4_WIDTH - MARGIN_X, y: 34 },
      thickness: 0.5,
      color: COLOR_BORDER
    });
    p.drawText(`Dokumen Elektronik Sah · ${documentId} · SHA-256: ${(documentSha256 || '').slice(0, 16)}`, {
      x: MARGIN_X,
      y: 22,
      size: 7.5,
      font: fontMono,
      color: COLOR_MUTED
    });
    const pgLabel = `Halaman ${i + 1} dari ${totalPages}`;
    const pgW = fontMono.widthOfTextAtSize(pgLabel, 7.5);
    p.drawText(pgLabel, {
      x: A4_WIDTH - MARGIN_X - pgW,
      y: 22,
      size: 7.5,
      font: fontMono,
      color: COLOR_MUTED
    });
  }

  return await pdfDoc.save();
}
