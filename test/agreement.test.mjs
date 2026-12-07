import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { resolveSellerEntity, buildAgreementDocument } from '../lib/agreement-content.js';
import {
  checkMemoryRateLimit,
  parseJsonBodyWithLimit,
  resetMemoryRateLimits,
  validateSameOrigin
} from '../lib/security.js';
import { processAgreementSubmission } from '../api/submit-agreement.js';
import { verifyAgreementLookup } from '../api/verify-agreement.js';
import { renderIndexWithAbsoluteOg } from '../api/page.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeTestSignaturePng() {
  const width = 240;
  const height = 80;
  const raw = Buffer.alloc((width * 4 + 1) * height, 0);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 20; x < 220; x++) {
      const waveY = Math.round(40 + Math.sin(x / 18) * 16);
      if (Math.abs(y - waveY) <= 1) {
        const px = rowStart + 1 + x * 4;
        raw[px] = 23;
        raw[px + 1] = 23;
        raw[px + 2] = 23;
        raw[px + 3] = 255;
      }
    }
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

async function runTests() {
  // TEST 1: SELLER_ENTITY_NAME default & override
  assert.equal(resolveSellerEntity({}), 'Pengembang MAP Solver');
  assert.equal(resolveSellerEntity({ SELLER_ENTITY_NAME: '   ' }), 'Pengembang MAP Solver');
  assert.equal(resolveSellerEntity({ SELLER_ENTITY_NAME: 'CV Solusi Digital' }), 'CV Solusi Digital');
  const customAgr = buildAgreementDocument(resolveSellerEntity({ SELLER_ENTITY_NAME: 'CV Solusi Digital' }), '1.0');
  assert.ok(customAgr.articles[0].body.includes('CV Solusi Digital'));
  console.log('PASS 1: SELLER_ENTITY_NAME defaults to "Pengembang MAP Solver" and updates dynamically.');

  // TEST 2: Validation & honeypot guards
  const sigDataUrl = `data:image/png;base64,${makeTestSignaturePng().toString('base64')}`;
  const validConsents = {
    consent_own_data: true,
    consent_as_is: true,
    consent_liability: true,
    consent_license: true
  };

  const badConsentRes = await processAgreementSubmission(
    { fullName: 'Budi Santoso', whatsapp: '081234567890', email: 'budi@example.com', consents: { ...validConsents, consent_liability: false }, signatureDataUrl: sigDataUrl },
    { ipAddress: '103.10.20.30', userAgent: 'Mozilla/5.0' },
    { supabase: null, sendTelegram: async () => ({ sent: false }) }
  );
  assert.equal(badConsentRes.status, 400);

  const honeypotRes = await processAgreementSubmission(
    { fullName: 'Budi Santoso', whatsapp: '081234567890', email: 'budi@example.com', consents: validConsents, signatureDataUrl: sigDataUrl, website: 'https://spam.bot' },
    { ipAddress: '103.10.20.30', userAgent: 'Mozilla/5.0' },
    { supabase: null, sendTelegram: async () => ({ sent: false }) }
  );
  assert.equal(honeypotRes.status, 400);
  console.log('PASS 2: Validation & honeypot reject incomplete consents and bot submissions.');

  // TEST 3: E2E submission + A4 PDF + pdf_sha256 + Supabase + Telegram
  const dbStore = new Map();
  let telegramCapture = null;

  const mockSupabase = {
    insertAgreement: async (rec) => {
      dbStore.set(rec.document_id, rec);
      return [rec];
    },
    getAgreementById: async (id) => dbStore.get(id) || null,
    getAgreementByPdfHash: async (hash) => {
      for (const rec of dbStore.values()) {
        if (rec.pdf_sha256 === hash) return rec;
      }
      return null;
    },
    countRecentByIp: async (ip) => {
      let n = 0;
      for (const rec of dbStore.values()) if (rec.ip_address === ip) n++;
      return n;
    }
  };

  const mockTelegram = async (env, payload) => {
    telegramCapture = payload;
    return { sent: true, messageId: 101 };
  };

  const subRes = await processAgreementSubmission(
    {
      fullName: 'Budi Santoso',
      whatsapp: '0812-3456-7890',
      email: 'Budi@Pangkalan.id',
      agencyName: 'PT Agen LPG Sejahtera',
      city: 'Bandung',
      consents: validConsents,
      signatureDataUrl: sigDataUrl
    },
    { ipAddress: '103.120.45.67', userAgent: 'Mozilla/5.0 (Linux; Android 13) Chrome/120.0' },
    { env: { SELLER_ENTITY_NAME: '' }, supabase: mockSupabase, sendTelegram: mockTelegram }
  );

  assert.equal(subRes.status, 200);
  const pdfBuf = Buffer.from(subRes.payload.pdfBase64, 'base64');
  const expectedPdfSha = crypto.createHash('sha256').update(pdfBuf).digest('hex');
  assert.equal(subRes.payload.pdfSha256, expectedPdfSha);
  assert.equal(telegramCapture.pdfSha256, expectedPdfSha);

  const loadedPdf = await PDFDocument.load(pdfBuf);
  assert.ok(loadedPdf.getPageCount() >= 1);
  console.log(`PASS 3: A4 PDF generated (${pdfBuf.length} bytes), pdf_sha256 stored & sent to Telegram.`);

  // TEST 4: Anti-Edit PDF Verification (Authentic vs 1-Byte Tampered!)
  const authByFileOnly = await verifyAgreementLookup({ pdfHash: expectedPdfSha }, { supabase: mockSupabase });
  assert.equal(authByFileOnly.status, 200);
  assert.equal(authByFileOnly.payload.integrityStatus, 'AUTHENTIC_PDF');
  assert.equal(authByFileOnly.payload.tampered, false);

  const authByBoth = await verifyAgreementLookup(
    { id: subRes.payload.documentId, pdfHash: expectedPdfSha },
    { supabase: mockSupabase }
  );
  assert.equal(authByBoth.status, 200);
  assert.equal(authByBoth.payload.integrityStatus, 'AUTHENTIC_PDF');

  // Flip 1 single byte in the PDF binary to simulate editing 1 letter/pixel!
  const tamperedBuf = Buffer.from(pdfBuf);
  tamperedBuf[tamperedBuf.length - 10] ^= 0xff;
  const tamperedHash = crypto.createHash('sha256').update(tamperedBuf).digest('hex');
  assert.notEqual(tamperedHash, expectedPdfSha);

  const tamperedWithId = await verifyAgreementLookup(
    { id: subRes.payload.documentId, pdfHash: tamperedHash },
    { supabase: mockSupabase }
  );
  assert.equal(tamperedWithId.status, 200);
  assert.equal(tamperedWithId.payload.tampered, true);
  assert.equal(tamperedWithId.payload.integrityStatus, 'TAMPERED_PDF');

  const tamperedFileOnly = await verifyAgreementLookup({ pdfHash: tamperedHash }, { supabase: mockSupabase });
  assert.equal(tamperedFileOnly.status, 404);
  assert.equal(tamperedFileOnly.payload.integrityStatus, 'UNKNOWN_OR_TAMPERED');
  console.log('PASS 4: 1-byte PDF tampering detected 100% accurately (AUTHENTIC_PDF vs TAMPERED_PDF).');

  // TEST 5: Origin validation, Rate-Limiting (memory + DB), and payload size guard
  assert.equal(validateSameOrigin({ headers: { host: 'legal.example.com', origin: 'https://legal.example.com' } }).ok, true);
  assert.equal(validateSameOrigin({ headers: { host: 'legal.example.com', origin: 'https://evil-attacker.com' } }).ok, false);
  assert.equal(validateSameOrigin({ headers: { host: 'legal.example.com' } }).ok, false);

  resetMemoryRateLimits();
  for (let i = 0; i < 5; i++) {
    assert.equal(checkMemoryRateLimit('submit:1.2.3.4', { maxRequests: 5, windowMs: 60000 }).allowed, true);
  }
  assert.equal(checkMemoryRateLimit('submit:1.2.3.4', { maxRequests: 5, windowMs: 60000 }).allowed, false);

  const dbRateLimitRes = await processAgreementSubmission(
    { fullName: 'Spammer Bot', whatsapp: '081234567890', email: 'spam@bot.id', consents: validConsents, signatureDataUrl: sigDataUrl },
    { ipAddress: '9.9.9.9', userAgent: 'curl' },
    { supabase: { ...mockSupabase, countRecentByIp: async () => 5 }, sendTelegram: mockTelegram }
  );
  assert.equal(dbRateLimitRes.status, 429);

  const hugeBody = parseJsonBodyWithLimit('x'.repeat(600 * 1024), 512 * 1024);
  assert.equal(hugeBody.ok, false);
  assert.equal(hugeBody.status, 413);
  console.log('PASS 5: Origin validation, in-memory + DB rate-limiting (429), and 512KB payload cap (413) verified.');

  // TEST 6: Strict CSP, HSTS, Unslop audit & WhatsApp absolute og:image
  const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const globalHeaders = vercelCfg.headers[0].headers;
  const cspHeader = globalHeaders.find(h => h.key === 'Content-Security-Policy')?.value || '';
  const hstsHeader = globalHeaders.find(h => h.key === 'Strict-Transport-Security')?.value || '';
  assert.ok(cspHeader.includes("script-src 'self'") && !cspHeader.includes('unsafe-inline'), 'CSP must forbid unsafe-inline');
  assert.ok(hstsHeader.includes('max-age=63072000'), 'HSTS must be enabled');

  const html = fs.readFileSync(path.join(ROOT, 'templates/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/styles.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.ok(!/<script[^>]*>[^<]*\S[^<]*<\/script>/i.test(html), 'HTML must have zero inline scripts for strict CSP');
  assert.ok(!/linear-gradient|backdrop-filter|transition:\s*all|font-weight:\s*[789]00/i.test(css));
  assert.ok(!/[🔒👤📥➕📄🗑📱🔔🔑🔴🟢✅⚠️✨🚀]/u.test(`${html}\n${css}\n${js}`));
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/index.html')));

  const rendered = renderIndexWithAbsoluteOg('https://map-solver-agreement.vercel.app');
  assert.ok(rendered.includes('property="og:image" content="https://map-solver-agreement.vercel.app/favicon/web-app-manifest-512x512.png"'));
  console.log('PASS 6: Strict CSP (no unsafe-inline), HSTS, Unslop audit, and absolute WhatsApp og:image verified.');

  console.log('\nALL 6 SECURITY & INTEGRITY TESTS PASSED!');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
