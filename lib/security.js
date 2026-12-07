const rateStore = new Map();

export function extractClientIp(req) {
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

/**
 * Enforces Same-Origin check using Origin (or fallback Referer) against active Host header.
 * Blocks cross-origin form/fetch abuse and unauthorized external callers.
 */
export function validateSameOrigin(req) {
  const hostHeader = req.headers?.['x-forwarded-host'] || req.headers?.host || '';
  const expectedHost = String(hostHeader).split(',')[0].trim().toLowerCase();
  if (!expectedHost) {
    return { ok: false, error: 'Host header tidak valid.' };
  }

  const originHeader = String(req.headers?.origin || '').trim();
  const refererHeader = String(req.headers?.referer || '').trim();
  const candidate = originHeader || refererHeader;

  if (!candidate) {
    return { ok: false, error: 'Akses lintas asal atau tanpa header Origin ditolak.' };
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.host.toLowerCase() !== expectedHost) {
      return { ok: false, error: 'Permintaan lintas domain (Origin tidak cocok) ditolak.' };
    }
    return { ok: true, origin: parsed.origin };
  } catch {
    return { ok: false, error: 'Header Origin tidak valid.' };
  }
}

/**
 * Sliding-window in-memory rate limiter per IP + bucket.
 */
export function checkMemoryRateLimit(key, { maxRequests = 5, windowMs = 15 * 60 * 1000 } = {}) {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateStore.get(key) || []).filter(ts => ts > cutoff);

  if (timestamps.length >= maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
    rateStore.set(key, timestamps);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  timestamps.push(now);
  rateStore.set(key, timestamps);

  // Prevent unbounded memory growth
  if (rateStore.size > 2000) {
    for (const [k, list] of rateStore.entries()) {
      const fresh = list.filter(ts => ts > cutoff);
      if (fresh.length === 0) rateStore.delete(k);
      else rateStore.set(k, fresh);
    }
  }

  return { allowed: true, remaining: maxRequests - timestamps.length, retryAfterSec: 0 };
}

export function resetMemoryRateLimits() {
  rateStore.clear();
}

export function parseJsonBodyWithLimit(rawBody, maxBytes = 512 * 1024) {
  if (rawBody && typeof rawBody === 'object' && !Buffer.isBuffer(rawBody)) {
    const serializedLen = Buffer.byteLength(JSON.stringify(rawBody), 'utf8');
    if (serializedLen > maxBytes) {
      return { ok: false, status: 413, error: 'Ukuran payload melebihi batas maksimal (512 KB).' };
    }
    return { ok: true, data: rawBody };
  }

  const str = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody || '');
  if (Buffer.byteLength(str, 'utf8') > maxBytes) {
    return { ok: false, status: 413, error: 'Ukuran payload melebihi batas maksimal (512 KB).' };
  }
  try {
    return { ok: true, data: str ? JSON.parse(str) : {} };
  } catch {
    return { ok: false, status: 400, error: 'Format body JSON tidak valid.' };
  }
}
