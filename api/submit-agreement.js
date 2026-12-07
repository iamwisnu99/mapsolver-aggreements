import crypto from 'node:crypto';
import {
  buildAgreementDocument,
  formatWibDateTime,
  getWibDateStamp,
  resolveAgreementVersion,
  resolveSellerEntity
} from '../lib/agreement-content.js';
import { generateAgreementPdf } from '../lib/pdf-generator.js';
import { createSupabaseClient } from '../lib/supabase.js';
import { sendAgreementToTelegram } from '../lib/telegram.js';

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_SIGNATURE_BYTES = 350 * 1024;
const MIN_SIGNATURE_BYTES = 180;

function generateDocumentId(dateObj) {
  const stamp = getWibDateStamp(dateObj);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `AGR-${stamp}-${suffix}`;
}

function extractClientIp(req) {
  const xff = req.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  const realIp = req.headers?.['x-real-ip'] || req.headers?.['cf-connecting-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function normalizeWhatsapp(raw) {
  const digits = String(raw || '').replace(/[^\d+]/g, '').trim();
  return digits;
}

function parseSignatureDataUrl(dataUrl) {
  const raw = String(dataUrl || '').trim();
  const prefix = 'data:image/png;base64,';
  if (!raw.startsWith(prefix)) {
    return { ok: false, error: 'Format tanda tangan harus berupa gambar PNG.' };
  }
  const b64 = raw.slice(prefix.length);
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < MIN_SIGNATURE_BYTES || buf.length > MAX_SIGNATURE_BYTES) {
    return { ok: false, error: 'Tanda tangan tidak valid atau ukuran file tidak sesuai.' };
  }
  if (!buf.subarray(0, 8).equals(PNG_MAGIC)) {
    return { ok: false, error: 'Data gambar tanda tangan rusak atau bukan PNG valid.' };
  }
  return { ok: true, bytes: buf };
}

export async function processAgreementSubmission(body, meta, deps = {}) {
  const env = deps.env || process.env;
  const sellerEntityName = resolveSellerEntity(env);
  const agreementVersion = resolveAgreementVersion(env);
  const agreement = buildAgreementDocument(sellerEntityName, agreementVersion);

  const fullName = String(body?.fullName || '').trim().slice(0, 180);
  const whatsapp = normalizeWhatsapp(body?.whatsapp);
  const email = String(body?.email || '').trim().toLowerCase().slice(0, 180);
  const agencyName = String(body?.agencyName || '').trim().slice(0, 180);
  const city = String(body?.city || '').trim().slice(0, 120);
  const consentsInput = body?.consents && typeof body.consents === 'object' ? body.consents : {};

  if (fullName.length < 3) {
    return { status: 400, payload: { ok: false, error: 'Nama lengkap minimal 3 karakter.' } };
  }
  if (whatsapp.replace(/\D/g, '').length < 9 || whatsapp.replace(/\D/g, '').length > 16) {
    return { status: 400, payload: { ok: false, error: 'Nomor WhatsApp aktif tidak valid (9-16 digit).' } };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { status: 400, payload: { ok: false, error: 'Format alamat email tidak valid.' } };
  }

  const requiredConsentIds = agreement.consents.map(c => c.id);
  const missingConsents = requiredConsentIds.filter(id => consentsInput[id] !== true);
  if (missingConsents.length > 0) {
    return {
      status: 400,
      payload: { ok: false, error: 'Seluruh 4 pernyataan persetujuan wajib dicentang terlebih dahulu.' }
    };
  }

  const sigCheck = parseSignatureDataUrl(body?.signatureDataUrl);
  if (!sigCheck.ok) {
    return { status: 400, payload: { ok: false, error: sigCheck.error } };
  }

  const now = new Date();
  const signedAtIso = now.toISOString();
  const signedAtWib = formatWibDateTime(now);
  const documentId = generateDocumentId(now);
  const ipAddress = meta?.ipAddress || 'unknown';
  const userAgent = String(meta?.userAgent || '').slice(0, 350);

  const signatureSha256 = crypto.createHash('sha256').update(sigCheck.bytes).digest('hex');

  const canonicalDigestSource = JSON.stringify({
    documentId,
    agreementVersion: agreement.version,
    sellerEntityName: agreement.sellerEntityName,
    fullName,
    whatsapp,
    email,
    agencyName,
    city,
    consents: requiredConsentIds,
    signatureSha256,
    ipAddress,
    signedAtIso
  });
  const documentSha256 = crypto.createHash('sha256').update(canonicalDigestSource).digest('hex');

  const buyer = { fullName, whatsapp, email, agencyName, city };

  const pdfBytes = await generateAgreementPdf({
    agreement,
    documentId,
    signedAtWib,
    buyer,
    signaturePngBytes: sigCheck.bytes,
    signatureSha256,
    documentSha256,
    ipAddress,
    userAgent
  });

  const safeFileSlug = fullName
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'Pengguna';
  const fileName = `Persetujuan-MAP-Solver-${documentId}-${safeFileSlug}.pdf`;

  // 1. Persist audit record to Supabase Commercial
  const db = deps.supabase !== undefined ? deps.supabase : createSupabaseClient(env);
  let dbSaved = false;
  if (db) {
    await db.insertAgreement({
      document_id: documentId,
      agreement_version: agreement.version,
      seller_entity_name: agreement.sellerEntityName,
      full_name: fullName,
      whatsapp,
      email,
      agency_name: agencyName || null,
      city: city || null,
      consents: requiredConsentIds,
      signature_sha256: signatureSha256,
      document_sha256: documentSha256,
      ip_address: ipAddress,
      user_agent: userAgent,
      signed_at: signedAtIso
    });
    dbSaved = true;
  }

  // 2. Send PDF + notification to Admin Telegram Bot
  const sendTg = deps.sendTelegram || sendAgreementToTelegram;
  let telegramSent = false;
  let telegramWarning = null;
  try {
    const tgRes = await sendTg(env, {
      documentId,
      signedAtWib,
      buyer,
      ipAddress,
      documentSha256,
      fileName,
      pdfBytes
    });
    telegramSent = !!tgRes?.sent;
  } catch (tgErr) {
    telegramWarning = tgErr.message;
  }

  return {
    status: 200,
    payload: {
      ok: true,
      documentId,
      agreementVersion: agreement.version,
      sellerEntityName: agreement.sellerEntityName,
      signedAtIso,
      signedAtWib,
      ipAddress,
      documentSha256,
      signatureSha256,
      fileName,
      pdfBase64: Buffer.from(pdfBytes).toString('base64'),
      dbSaved,
      telegramSent,
      telegramWarning
    }
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method tidak diizinkan.' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const meta = {
      ipAddress: extractClientIp(req),
      userAgent: req.headers?.['user-agent'] || ''
    };
    const result = await processAgreementSubmission(body, meta);
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.payload);
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err?.message || 'Terjadi kesalahan saat memproses dokumen persetujuan.'
    });
  }
}
