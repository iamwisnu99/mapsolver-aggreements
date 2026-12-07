import {
  buildAgreementDocument,
  resolveAgreementVersion,
  resolveSellerEntity
} from '../lib/agreement-content.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ok: false, error: 'Method tidak diizinkan.' });
    return;
  }

  const sellerEntityName = resolveSellerEntity(process.env);
  const agreementVersion = resolveAgreementVersion(process.env);
  const agreement = buildAgreementDocument(sellerEntityName, agreementVersion);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, agreement });
}
