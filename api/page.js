import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_PATH = path.resolve(__dirname, '../templates/index.html');
const RAW_HTML = fs.readFileSync(INDEX_PATH, 'utf8');

/**
 * Injects absolute HTTPS URLs for og:url, og:image, og:image:secure_url, itemprop="image",
 * and twitter:image based on the active request host so WhatsApp & social crawlers always load the image.
 */
export function renderIndexWithAbsoluteOg(origin) {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  if (!cleanOrigin) return RAW_HTML;

  return RAW_HTML
    .replace('property="og:url" content="/"', `property="og:url" content="${cleanOrigin}/"`)
    .replaceAll('content="/favicon/web-app-manifest-512x512.png"', `content="${cleanOrigin}/favicon/web-app-manifest-512x512.png"`);
}

export default function handler(req, res) {
  const protoHeader = req.headers?.['x-forwarded-proto'];
  const proto = typeof protoHeader === 'string' && protoHeader.trim()
    ? protoHeader.split(',')[0].trim()
    : 'https';
  const hostHeader = req.headers?.['x-forwarded-host'] || req.headers?.host || '';
  const host = typeof hostHeader === 'string' ? hostHeader.split(',')[0].trim() : '';
  const origin = host ? `${proto}://${host}` : '';

  const html = renderIndexWithAbsoluteOg(origin);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=600');
  if (typeof res.status === 'function' && typeof res.send === 'function') {
    res.status(200).send(html);
  } else {
    res.statusCode = 200;
    res.end(html);
  }
}
