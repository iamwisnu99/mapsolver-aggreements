import { formatWibDateTime } from '../lib/agreement-content.js';
import { createSupabaseClient } from '../lib/supabase.js';
import { checkMemoryRateLimit, extractClientIp } from '../lib/security.js';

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

function formatPublicDocument(record) {
  return {
    documentId: record.document_id,
    agreementVersion: record.agreement_version,
    sellerEntityName: record.seller_entity_name,
    maskedName: maskName(record.full_name),
    maskedWhatsapp: maskWhatsapp(record.whatsapp),
    agencyName: record.agency_name || null,
    city: record.city || null,
    signedAtWib: formatWibDateTime(record.signed_at),
    documentSha256Prefix: String(record.document_sha256 || '').slice(0, 24),
    pdfSha256Prefix: record.pdf_sha256 ? String(record.pdf_sha256).slice(0, 24) : null
  };
}

/**
 * Supports:
 * 1) Binary PDF verification via pdfHash (64-char SHA-256 hex) — detects 1-byte tampering!
 * 2) Combined id + pdfHash verification — explicitly flags TAMPERED_PDF if ID exists but binary differs.
 * 3) Document ID lookup (AGR-YYYYMMDD-XXXXXX).
 */
export async function verifyAgreementLookup(params, deps = {}) {
  const input = typeof params === 'string' ? { id: params } : (params || {});
  const docId = String(input.id || '').trim().toUpperCase();
  const pdfHash = String(input.pdfHash || '').trim().toLowerCase();

  if (!docId && !pdfHash) {
    return {
      status: 400,
      payload: { ok: false, error: 'Masukkan Nomor Dokumen atau unggah file PDF untuk diperiksa.' }
    };
  }

  if (docId && !/^AGR-\d{8}-[A-Z0-9]{4,8}$/.test(docId)) {
    return {
      status: 400,
      payload: { ok: false, error: 'Format Nomor Dokumen tidak valid (contoh: AGR-20261207-XXXXXX).' }
    };
  }

  if (pdfHash && !/^[a-f0-9]{64}$/.test(pdfHash)) {
    return {
      status: 400,
      payload: { ok: false, error: 'Format hash SHA-256 file PDF tidak valid.' }
    };
  }

  const db = deps.supabase !== undefined ? deps.supabase : createSupabaseClient(deps.env || process.env);
  if (!db) {
    return { status: 503, payload: { ok: false, error: 'Layanan verifikasi database belum dikonfigurasi.' } };
  }

  // Case A: Both Document ID & PDF binary hash provided -> pinpoint exact tampering
  if (docId && pdfHash) {
    const record = await db.getAgreementById(docId);
    if (!record) {
      return {
        status: 404,
        payload: {
          ok: false,
          found: false,
          tampered: true,
          integrityStatus: 'UNKNOWN_OR_TAMPERED',
          error: 'Nomor dokumen tidak ditemukan di arsip server.'
        }
      };
    }

    if (!record.pdf_sha256) {
      return {
        status: 200,
        payload: {
          ok: true,
          found: true,
          tampered: false,
          integrityStatus: 'LEGACY_NO_PDF_HASH',
          message: 'Nomor dokumen tercatat sah (versi arsip lama tanpa hash binary PDF). Bandingkan langsung dengan file PDF di Telegram admin.',
          document: formatPublicDocument(record)
        }
      };
    }

    if (record.pdf_sha256.toLowerCase() !== pdfHash) {
      return {
        status: 200,
        payload: {
          ok: true,
          found: true,
          tampered: true,
          integrityStatus: 'TAMPERED_PDF',
          error: 'PERINGATAN: Nomor dokumen terdaftar, tetapi isi file PDF ini TIDAK COCOK (telah dimodifikasi) dibandingkan arsip asli server.',
          document: formatPublicDocument(record)
        }
      };
    }

    return {
      status: 200,
      payload: {
        ok: true,
        found: true,
        tampered: false,
        integrityStatus: 'AUTHENTIC_PDF',
        message: 'File PDF 100% asli dan identik dengan arsip resmi server (tidak pernah dimodifikasi).',
        document: formatPublicDocument(record)
      }
    };
  }

  // Case B: Uploaded PDF file hash only
  if (pdfHash) {
    const record = typeof db.getAgreementByPdfHash === 'function'
      ? await db.getAgreementByPdfHash(pdfHash)
      : null;

    if (!record) {
      return {
        status: 404,
        payload: {
          ok: false,
          found: false,
          tampered: true,
          integrityStatus: 'UNKNOWN_OR_TAMPERED',
          error: 'File PDF tidak cocok dengan arsip resmi mana pun di server (kemungkinan palsu atau telah diedit).'
        }
      };
    }

    return {
      status: 200,
      payload: {
        ok: true,
        found: true,
        tampered: false,
        integrityStatus: 'AUTHENTIC_PDF',
        message: 'File PDF 100% asli dan identik dengan arsip resmi server (tidak pernah dimodifikasi).',
        document: formatPublicDocument(record)
      }
    };
  }

  // Case C: Document ID only
  const record = await db.getAgreementById(docId);
  if (!record) {
    return {
      status: 404,
      payload: { ok: false, found: false, integrityStatus: 'NOT_FOUND', error: 'Nomor dokumen tidak ditemukan dalam arsip server.' }
    };
  }

  return {
    status: 200,
    payload: {
      ok: true,
      found: true,
      tampered: false,
      integrityStatus: 'RECORD_FOUND',
      message: 'Nomor dokumen tercatat sah di server. Unggah file PDF untuk verifikasi anti-edit tingkat byte.',
      document: formatPublicDocument(record)
    }
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method tidak diizinkan.' });
    return;
  }

  const ipAddress = extractClientIp(req);
  const limit = checkMemoryRateLimit(`verify:${ipAddress}`, {
    maxRequests: 25,
    windowMs: 5 * 60 * 1000
  });
  if (!limit.allowed) {
    res.setHeader('Retry-After', String(limit.retryAfterSec));
    res.status(429).json({
      ok: false,
      error: `Terlalu banyak permintaan verifikasi. Coba kembali dalam ${limit.retryAfterSec} detik.`
    });
    return;
  }

  try {
    const result = await verifyAgreementLookup({
      id: req.query?.id || '',
      pdfHash: req.query?.pdfHash || ''
    });
    res.status(result.status).json(result.payload);
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Gagal memverifikasi dokumen.' });
  }
}
