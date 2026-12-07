function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Sends instant Telegram notification + official A4 PDF attachment (sendDocument)
 * to the Admin Bot so the developer keeps a permanent backup in Telegram.
 */
export async function sendAgreementToTelegram(env, {
  documentId,
  signedAtWib,
  buyer,
  ipAddress,
  documentSha256,
  pdfSha256,
  fileName,
  pdfBytes
}) {
  const botToken = String(env?.ADMIN_TG_BOT_TOKEN || '').trim();
  const chatId = String(env?.ADMIN_TG_CHAT_ID || '').trim();

  if (!botToken || !chatId) {
    return { sent: false, skipped: true, reason: 'Telegram env vars not configured' };
  }

  const safeCmdName = String(buyer.fullName || 'Pelanggan')
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .slice(0, 40) || 'Pelanggan';

  const caption =
    `<b>Persetujuan Lisensi Baru Ditandatangani</b>\n\n` +
    `<b>No. Dokumen:</b> <code>${escapeHtml(documentId)}</code>\n` +
    `<b>Nama:</b> ${escapeHtml(buyer.fullName)}\n` +
    `<b>WhatsApp:</b> <code>${escapeHtml(buyer.whatsapp)}</code>\n` +
    `<b>Email:</b> ${escapeHtml(buyer.email)}\n` +
    (buyer.agencyName ? `<b>Agen/Pangkalan:</b> ${escapeHtml(buyer.agencyName)}\n` : '') +
    (buyer.city ? `<b>Kota:</b> ${escapeHtml(buyer.city)}\n` : '') +
    `<b>Waktu:</b> ${escapeHtml(signedAtWib)}\n` +
    `<b>IP Address:</b> <code>${escapeHtml(ipAddress || '-')}</code>\n` +
    `<b>PDF SHA-256:</b> <code>${escapeHtml(String(pdfSha256 || documentSha256 || '').slice(0, 24))}...</code>\n\n` +
    `<b>Buat lisensi cepat:</b>\n` +
    `<code>/newlicense ${escapeHtml(safeCmdName)} 30 1</code>`;

  const form = new FormData();
  form.append('chat_id', chatId);
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  form.append('document', blob, fileName);

  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
    method: 'POST',
    body: form
  });

  const data = await res.json().catch(() => ({ ok: false }));
  if (!res.ok || !data.ok) {
    throw new Error(`Telegram sendDocument gagal: ${data.description || `HTTP ${res.status}`}`);
  }

  return { sent: true, messageId: data.result?.message_id || null };
}
