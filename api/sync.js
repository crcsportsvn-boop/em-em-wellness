import { applySecurityHeaders, isSyncAuthorized } from './_lib/security.js';
import { syncTwoWay } from './_lib/sync-engine.js';

export default async function handler(req, res) {
  applySecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!isSyncAuthorized(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const dateStr = req.query?.date ? String(req.query.date).trim() : null;
    const result = await syncTwoWay({ dateStr });
    return res.status(200).json(result);
  } catch (err) {
    console.error('[GET/POST /api/sync] Error:', err);
    return res.status(500).json({ error: 'Không thể đồng bộ hai chiều lúc này.' });
  }
}
