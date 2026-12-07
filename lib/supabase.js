/**
 * Server-side Supabase REST client supporting both the new Secret Key (sb_secret_...)
 * and legacy service_role JWT keys (eyJ...).
 */
export function createSupabaseClient(env = process.env) {
  const baseUrl = String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = String(env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!baseUrl || !serviceKey) {
    return null;
  }

  const isNewSecretKey = serviceKey.startsWith('sb_secret_');
  const defaultHeaders = {
    apikey: serviceKey,
    'Content-Type': 'application/json',
    Prefer: 'return=representation'
  };
  if (!isNewSecretKey) {
    defaultHeaders.Authorization = `Bearer ${serviceKey}`;
  }

  const SELECT_PUBLIC_FIELDS = 'document_id,agreement_version,seller_entity_name,full_name,whatsapp,agency_name,city,document_sha256,pdf_sha256,signed_at';

  async function request(table, { method = 'GET', query = '', body = undefined, prefer = null } = {}) {
    const url = `${baseUrl}/rest/v1/${table}${query ? `?${query}` : ''}`;
    const headers = { ...defaultHeaders };
    if (prefer) headers.Prefer = prefer;

    const opts = { method, headers };
    if (body !== undefined) {
      opts.body = JSON.stringify(body);
    }

    const res = await fetch(url, opts);
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!res.ok) {
      const msg = (data && data.message) ? data.message : `Supabase HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;
      err.details = data;
      throw err;
    }
    return data;
  }

  return {
    insertAgreement: (record) => request('agreements', {
      method: 'POST',
      body: record,
      prefer: 'return=representation'
    }),
    getAgreementById: async (documentId) => {
      const rows = await request('agreements', {
        method: 'GET',
        query: `document_id=eq.${encodeURIComponent(documentId)}&select=${SELECT_PUBLIC_FIELDS}`
      });
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    },
    getAgreementByPdfHash: async (pdfSha256) => {
      const rows = await request('agreements', {
        method: 'GET',
        query: `pdf_sha256=eq.${encodeURIComponent(pdfSha256)}&select=${SELECT_PUBLIC_FIELDS}&limit=1`
      });
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    },
    countRecentByIp: async (ipAddress, windowMinutes = 15) => {
      if (!ipAddress || ipAddress === 'unknown') return 0;
      const sinceIso = new Date(Date.now() - windowMinutes * 60 * 1000).toISOString();
      const rows = await request('agreements', {
        method: 'GET',
        query: `ip_address=eq.${encodeURIComponent(ipAddress)}&signed_at=gte.${encodeURIComponent(sinceIso)}&select=document_id`
      });
      return Array.isArray(rows) ? rows.length : 0;
    }
  };
}
