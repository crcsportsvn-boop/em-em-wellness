import { applySecurityHeaders, parseSheetNumber } from './_lib/security.js';
import { isSheetsConfigured, readRange } from './_lib/sheets-client.js';

export default async function handler(req, res) {
  applySecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const turnstileSiteKey = process.env.TURNSTILE_SITE_KEY || '';
    if (!isSheetsConfigured()) {
      return res.status(200).json({ source: 'default', services: [], turnstileSiteKey });
    }

    const rows = await readRange('Pricing_Sales!A2:F');
    const services = rows
      .filter((r) => r[0] && r[1])
      .map((r) => {
        const basePrice = Number(String(r[3] || '0').replace(/[^\d]/g, '')) || 0;
        const discountPct = parseSheetNumber(r[4]);
        const clampedDiscount = Math.min(Math.max(discountPct, 0), 100);
        const finalPrice = Math.round(basePrice * (1 - clampedDiscount / 100));
        return {
          key: String(r[0]).trim(),
          name: String(r[1]).trim(),
          duration: String(r[2] || '').trim(),
          basePrice,
          discountPct: clampedDiscount,
          finalPrice,
        };
      });

    // Allow short CDN cache (60s) so price updates from Sheet reflect quickly
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120');
    return res.status(200).json({ source: 'google-sheets', services, turnstileSiteKey });
  } catch (err) {
    console.error('[GET /api/pricing] Error:', err);
    return res.status(500).json({ error: 'Không thể tải bảng giá.' });
  }
}
