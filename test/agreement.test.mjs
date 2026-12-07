import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { PDFDocument } from 'pdf-lib';
import { resolveSellerEntity, buildAgreementDocument } from '../lib/agreement-content.js';
import { processAgreementSubmission } from '../api/submit-agreement.js';
import { verifyAgreementLookup } from '../api/verify-agreement.js';
import { renderIndexWithAbsoluteOg } from '../api/page.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// Helper: generate a real valid 240x80 RGBA PNG with a drawn signature stroke
function makeTestSignaturePng() {
  const width = 240;
  const height = 80;
  const raw = Buffer.alloc((width * 4 + 1) * height, 0);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter none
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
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
  assert.ok(customAgr.consents[2].label.includes('CV Solusi Digital'));
  console.log('PASS 1: SELLER_ENTITY_NAME defaults to "Pengembang MAP Solver" and updates dynamically when env is set.');

  // TEST 2: Validation guards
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

  const badSigRes = await processAgreementSubmission(
    { fullName: 'Budi Santoso', whatsapp: '081234567890', email: 'budi@example.com', consents: validConsents, signatureDataUrl: 'data:image/png;base64,AAAA' },
    { ipAddress: '103.10.20.30', userAgent: 'Mozilla/5.0' },
    { supabase: null, sendTelegram: async () => ({ sent: false }) }
  );
  assert.equal(badSigRes.status, 400);
  console.log('PASS 2: Input, consent, and PNG signature validation reject invalid submissions.');

  // TEST 3: End-to-end submission + real A4 PDF generation + Supabase + Telegram attachment
  const dbStore = new Map();
  let telegramCapture = null;

  const mockSupabase = {
    insertAgreement: async (rec) => {
      dbStore.set(rec.document_id, rec);
      return [rec];
    },
    getAgreementById: async (id) => dbStore.get(id) || null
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
  assert.equal(subRes.payload.ok, true);
  assert.match(subRes.payload.documentId, /^AGR-\d{8}-[A-Z0-9]{6}$/);
  assert.equal(subRes.payload.sellerEntityName, 'Pengembang MAP Solver');
  assert.equal(subRes.payload.dbSaved, true);
  assert.equal(subRes.payload.telegramSent, true);
  assert.equal(subRes.payload.documentSha256.length, 64);

  const pdfBuf = Buffer.from(subRes.payload.pdfBase64, 'base64');
  assert.equal(pdfBuf.subarray(0, 5).toString('ascii'), '%PDF-');
  const loadedPdf = await PDFDocument.load(pdfBuf);
  assert.ok(loadedPdf.getPageCount() >= 1, 'PDF must have at least 1 page');
  const firstPageSize = loadedPdf.getPage(0).getSize();
  assert.ok(Math.abs(firstPageSize.width - 595.28) < 1 && Math.abs(firstPageSize.height - 841.89) < 1, 'PDF must be A4');

  assert.ok(telegramCapture && telegramCapture.pdfBytes.length === pdfBuf.length);
  assert.ok(telegramCapture.fileName.endsWith('.pdf'));
  assert.equal(dbStore.size, 1);
  console.log(`PASS 3: Real A4 PDF generated (${pdfBuf.length} bytes, ${loadedPdf.getPageCount()} pages), archived to Supabase & sent to Telegram.`);

  // TEST 4: Document verification lookup (PII masking & 404/400)
  const verOk = await verifyAgreementLookup(subRes.payload.documentId, { supabase: mockSupabase });
  assert.equal(verOk.status, 200);
  assert.equal(verOk.payload.found, true);
  assert.equal(verOk.payload.document.maskedName, 'B*** S******');
  assert.equal(verOk.payload.document.maskedWhatsapp, '0812****890');
  assert.equal(verOk.payload.document.documentSha256Prefix, subRes.payload.documentSha256.slice(0, 24));

  const ver404 = await verifyAgreementLookup('AGR-20261207-ZZZZZZ', { supabase: mockSupabase });
  assert.equal(ver404.status, 404);
  const ver400 = await verifyAgreementLookup('INVALID-ID', { supabase: mockSupabase });
  assert.equal(ver400.status, 400);
  console.log('PASS 4: Verification lookup confirms genuine document with masked PII and rejects unknown/malformed IDs.');

  // TEST 5: Unslop visual audit on frontend files
  const html = fs.readFileSync(path.join(ROOT, 'templates/index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'public/styles.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  const combined = `${html}\n${css}\n${js}`;
  assert.ok(!/linear-gradient|backdrop-filter|transition:\s*all|font-weight:\s*[789]00/i.test(css), 'CSS must have zero gradients, glassmorphism, transition: all, or heavy 700-900 weights');
  assert.ok(!/[🔒👤📥➕📄🗑📱🔔🔑🔴🟢✅⚠️✨🚀]/u.test(combined), 'UI must contain zero emojis');
  console.log('PASS 5: Unslop audit passed (0 gradients, 0 glassmorphism, 0 transition:all, 0 emojis, weights 400-600 only).');

  // TEST 6: Favicons & dynamic absolute WhatsApp Open Graph metadata (no public/index.html shadowing!)
  assert.ok(!fs.existsSync(path.join(ROOT, 'public/index.html')), 'public/index.html must NOT exist so Vercel routes / through api/page.js');
  const requiredIcons = [
    'public/favicon/favicon-96x96.png',
    'public/favicon/favicon.ico',
    'public/favicon/apple-touch-icon.png',
    'public/favicon/site.webmanifest',
    'public/favicon/web-app-manifest-192x192.png',
    'public/favicon/web-app-manifest-512x512.png'
  ];
  for (const rel of requiredIcons) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing favicon asset: ${rel}`);
  }
  const ogPngSize = fs.statSync(path.join(ROOT, 'public/favicon/web-app-manifest-512x512.png')).size;
  assert.ok(ogPngSize < 300 * 1024, `og:image exceeds WhatsApp 300KB limit: ${ogPngSize} bytes`);

  const rendered = renderIndexWithAbsoluteOg('https://map-solver-agreement.vercel.app');
  assert.ok(rendered.includes('property="og:url" content="https://map-solver-agreement.vercel.app/"'));
  assert.ok(rendered.includes('property="og:image" content="https://map-solver-agreement.vercel.app/favicon/web-app-manifest-512x512.png"'));
  assert.ok(rendered.includes('property="og:image:secure_url" content="https://map-solver-agreement.vercel.app/favicon/web-app-manifest-512x512.png"'));
  assert.ok(rendered.includes('itemprop="image" content="https://map-solver-agreement.vercel.app/favicon/web-app-manifest-512x512.png"'));
  assert.ok(rendered.includes('name="twitter:image" content="https://map-solver-agreement.vercel.app/favicon/web-app-manifest-512x512.png"'));
  console.log(`PASS 6: Favicons & WhatsApp absolute og:image verified (${(ogPngSize / 1024).toFixed(1)} KB < 300 KB, no static shadowing).`);

  console.log('\nALL 6 AGREEMENT PORTAL TESTS PASSED!');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
