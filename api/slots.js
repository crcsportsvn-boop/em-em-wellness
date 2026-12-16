import { getAvailableSlots, isValidCalendarDate } from '../lib/booking-slots.js';
import { applySecurityHeaders } from './_lib/security.js';
import { isSheetsConfigured, readRange } from './_lib/sheets-client.js';

export default async function handler(req, res) {
  applySecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const dateStr = String(req.query?.date || '').trim();
  if (!isValidCalendarDate(dateStr)) {
    return res.status(400).json({ error: 'Missing or invalid date parameter (YYYY-MM-DD)' });
  }

  try {
    let existingBookings = [];
    if (isSheetsConfigured()) {
      const rows = await readRange('Bookings!A2:N');
      existingBookings = rows
        .filter((r) => r[1] === dateStr)
        .map((r) => ({
          id: r[0],
          date: r[1],
          timeSlot: r[2],
          session: r[3],
          status: r[13] || 'confirmed',
        }));
    }

    // Current time in Asia/Ho_Chi_Minh (UTC+7)
    const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const nowLocal = new Date(
      nowVn.getUTCFullYear(),
      nowVn.getUTCMonth(),
      nowVn.getUTCDate(),
      nowVn.getUTCHours(),
      nowVn.getUTCMinutes()
    );

    const availability = getAvailableSlots({
      dateStr,
      existingBookings,
      nowDate: nowLocal,
    });

    return res.status(200).json({
      ...availability,
      source: isSheetsConfigured() ? 'google-sheets' : 'local-fallback',
    });
  } catch (err) {
    console.error('[GET /api/slots] Error:', err);
    return res.status(500).json({ error: 'Không thể tải lịch trống lúc này.' });
  }
}
