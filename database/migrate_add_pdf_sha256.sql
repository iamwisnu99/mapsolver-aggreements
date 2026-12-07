-- ============================================================================
-- Migrasi Aman: Tambahkan kolom pdf_sha256 & index rate-limit per IP
-- Jalankan di Supabase SQL Editor jika tabel `agreements` sudah dibuat sebelumnya.
-- ============================================================================

ALTER TABLE agreements ADD COLUMN IF NOT EXISTS pdf_sha256 VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_agreements_pdf_sha256 ON agreements (pdf_sha256);
CREATE INDEX IF NOT EXISTS idx_agreements_ip_signed_at ON agreements (ip_address, signed_at DESC);
