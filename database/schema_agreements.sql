-- ============================================================================
-- MAP Solver Agreement — Audit Table for Electronic Legal Consent (Supabase)
-- ============================================================================
-- Jalankan SQL ini satu kali di Supabase SQL Editor pada PROJECT SUPABASE
-- KOMERSIAL yang sudah ada (sama dengan map-solver-commercial).
--
-- KEAMANAN:
-- - Row Level Security (RLS) diaktifkan penuh.
-- - Role `anon` dan `authenticated` TIDAK memiliki akses baca/tulis apa pun.
-- - Hanya Vercel Serverless Function via SUPABASE_SECRET_KEY yang dapat mengakses.
-- ============================================================================

CREATE TABLE IF NOT EXISTS agreements (
    document_id VARCHAR(32) PRIMARY KEY,
    agreement_version VARCHAR(16) NOT NULL DEFAULT '1.0',
    seller_entity_name VARCHAR(255) NOT NULL DEFAULT 'Pengembang MAP Solver',
    full_name VARCHAR(255) NOT NULL,
    whatsapp VARCHAR(32) NOT NULL,
    email VARCHAR(255) NOT NULL,
    agency_name VARCHAR(255),
    city VARCHAR(120),
    consents JSONB NOT NULL DEFAULT '[]'::jsonb,
    signature_sha256 VARCHAR(64) NOT NULL,
    document_sha256 VARCHAR(64) NOT NULL,
    ip_address VARCHAR(64),
    user_agent TEXT,
    signed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agreements_signed_at ON agreements (signed_at DESC);
CREATE INDEX IF NOT EXISTS idx_agreements_whatsapp ON agreements (whatsapp);
CREATE INDEX IF NOT EXISTS idx_agreements_email ON agreements (email);

ALTER TABLE agreements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE agreements FROM anon, authenticated;
