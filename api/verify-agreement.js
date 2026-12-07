import { formatWibDateTime } from '../lib/agreement-content.js';
import { createSupabaseClient } from '../lib/supabase.js';

function maskName(name) {
  return String(name || '')
    .trim()
    .split(/\s+/)
    .map(word => {
      if (word.length <= 2) return `${word[0] || ''}*`;
      return `${word[0]}${'*'.repeat(Math.min(word.length - 1, 6))}`;
    })
    .join(' ');
}

function maskWhatsapp(wa) {
  const digits = String(wa || '').replace(/\D/g, '');
  if (digits.length < 7) return '***';
  return `${digits.slice(0, 4)}****${digits.slice(-3)}`;
}

export async function verifyAgreementLookup(rawDocId, deps = {}) {
  const docId = String(rawDocId || '').trim().toUpperCase();
  if (!/^AGR-\d{8}-[A-Z0-9]{4,8}$/.test(docId)) {
    return { status: 400, payload: { ok: false, error: 'Format Nomor Dokumen tidak valid (contoh: AGR-20261207-XXXXXX).' } };
  }

  const db = deps.supabase !== undefined ? deps.supabase : createSupabaseClient(deps.env || process.env);
  if (!db) {
    return { status: 503, payload: { ok: false, error: 'Layanan verifikasi database belum dikonfigurasi.' } };
  }

  const record = await db.getAgreementById(docId);
  if (!record) {
    return { status: 404, payload: { ok: false, found: false, error: 'Nomor dokumen tidak ditemukan dalam arsip server.' } };
  }

  return {
    status: 200,
    payload: {
      ok: true,
      found: true,
      document: {
        documentId: record.document_id,
        agreementVersion: record.agreement_version,
        sellerEntityName: record.seller_entity_name,
        maskedName: maskName(record.full_name),
        maskedWhatsapp: maskWhatsapp(record.whatsapp),
        agencyName: record.agency_name || null,
        city: record.city || null,
        signedAtWib: formatWibDateTime(record.signed_at),
        documentSha256Prefix: String(record.document_sha256 || '').slice(0, 24)
      }
    }
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method tidak diizinkan.' });
    return;
  }

  try {
    const id = req.query?.id || '';
    const result = await verifyAgreementLookup(id);
    res.setHeader('Cache-Control', 'no-store');
    res.status(result.status).json(result.payload);
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Gagal memverifikasi dokumen.' });
  }
}
