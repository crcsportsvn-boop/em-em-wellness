import crypto from 'node:crypto';
import { isValidCalendarDate, validateSlotSelection } from '../lib/booking-slots.js';
import {
  applySecurityHeaders,
  checkRateLimit,
  parseSheetNumber,
  validateBookingPayload,
  verifyTurnstileToken,
} from './_lib/security.js';
import { appendRow, createCalendarEvent, isCalendarConfigured, isSheetsConfigured, readRange } from './_lib/sheets-client.js';
import { syncTwoWay } from './_lib/sync-engine.js';

function normalizeRowDate(raw) {
  const s = String(raw || '').trim();
  if (isValidCalendarDate(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const candidate = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    if (isValidCalendarDate(candidate)) return candidate;
  }
  return s;
}

export default async function handler(req, res) {
  applySecurityHeaders(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const rate = checkRateLimit(req);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ error: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.' });
  }

  let rawBody = req.body;
  if (typeof rawBody === 'string') {
    try {
      rawBody = JSON.parse(rawBody);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body' });
    }
  }

  const parsed = validateBookingPayload(rawBody);
  if (!parsed.valid) {
    return res.status(400).json({ error: parsed.error });
  }

  const clientIp =
    (req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown';
  const turnstile = await verifyTurnstileToken(rawBody?.turnstileToken, clientIp);
  if (!turnstile.ok) {
    return res.status(403).json({ error: 'Xác minh chống bot thất bại. Vui lòng thử lại.' });
  }

  const { date, timeSlot, service, customerName, customerPhone, note, healthConfirmed } = parsed.data;

  try {
    let existingBookings = [];
    let pricingRows = [];

    if (isSheetsConfigured()) {
      await syncTwoWay({ dateStr: date }).catch(() => {});
      const [bookingRows, priceRows] = await Promise.all([
        readRange('Bookings!A2:N'),
        readRange('Pricing_Sales!A2:F').catch(() => []),
      ]);
      existingBookings = bookingRows
        .map((r) => ({
          date: normalizeRowDate(r[1]),
          timeSlot: r[2],
          duration: r[5] || '',
          status: r[13] || 'confirmed',
        }))
        .filter((b) => isValidCalendarDate(b.date) && b.date <= date);
      pricingRows = priceRows;
    }

    const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const nowLocal = new Date(
      nowVn.getUTCFullYear(),
      nowVn.getUTCMonth(),
      nowVn.getUTCDate(),
      nowVn.getUTCHours(),
      nowVn.getUTCMinutes()
    );

    const slotCheck = validateSlotSelection({
      dateStr: date,
      timeSlot,
      existingBookings,
      nowDate: nowLocal,
    });

    if (!slotCheck.valid) {
      return res.status(409).json({
        error: 'Khung giờ này vừa có khách đặt hoặc không còn khả dụng. Vui lòng chọn khung giờ khác.',
        reason: slotCheck.reason,
      });
    }

    // Look up authoritative pricing from Pricing_Sales sheet if configured
    const matchedPrice = pricingRows.find(
      (r) => String(r[1] || '').trim().toLowerCase() === service.toLowerCase()
    );
    const duration = matchedPrice ? matchedPrice[2] || '' : '';
    const basePrice = matchedPrice ? Number(String(matchedPrice[3] || '0').replace(/[^\d]/g, '')) : 0;
    const discountPct = matchedPrice ? parseSheetNumber(matchedPrice[4]) : 0;
    const finalPrice = Math.round(basePrice * (1 - Math.min(Math.max(discountPct, 0), 100) / 100));

    const bookingId = `EM-${date.replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const createdAt = new Date().toISOString();

    let calendarSynced = false;
    let calendarEventId = '';
    let calendarUpdatedAt = createdAt;
    let calendarError = null;
    if (isCalendarConfigured()) {
      try {
        const calRes = await createCalendarEvent({
          summary: `${service} - ${customerName}`,
          description: [
            `Mã đặt chỗ: ${bookingId}`,
            `Khách hàng: ${customerName}`,
            `Số điện thoại: ${customerPhone}`,
            `Dịch vụ: ${service} (${duration || 'Chưa rõ'})`,
            `Chi phí: ${finalPrice.toLocaleString('vi-VN')} VNĐ`,
            healthConfirmed
              ? 'Đã xác nhận hiện không có vấn đề sức khỏe cần lưu ý khi massage.'
              : 'Chưa xác nhận tình trạng sức khỏe.',
            note ? `Ghi chú: ${note}` : null,
          ]
            .filter(Boolean)
            .join('\n'),
          date,
          startMinutes: slotCheck.slot.startMinutes,
          endMinutes: slotCheck.slot.endMinutes,
        });
        calendarEventId = calRes?.id || '';
        calendarUpdatedAt = calRes?.updated || createdAt;
        calendarSynced = Boolean(calendarEventId);
      } catch (calErr) {
        calendarError = calErr?.message || 'Calendar sync failed';
        console.error('[POST /api/bookings] Calendar sync error:', calErr);
      }
    }

    if (isSheetsConfigured()) {
      await appendRow('Bookings!A:P', [
        bookingId,
        date,
        slotCheck.slot.id,
        slotCheck.slot.session === 'morning' ? 'Sáng' : 'Chiều',
        service,
        duration,
        basePrice,
        discountPct,
        finalPrice,
        customerName,
        customerPhone,
        healthConfirmed ? 'YES' : 'NO',
        note,
        'confirmed',
        calendarUpdatedAt,
        calendarEventId,
      ]);
    }

    return res.status(201).json({
      success: true,
      bookingId,
      date,
      timeSlot: slotCheck.slot.id,
      session: slotCheck.slot.session,
      service,
      basePrice,
      discountPct,
      finalPrice,
      persisted: isSheetsConfigured(),
      calendarSynced,
      ...(calendarEventId ? { calendarEventId } : {}),
      ...(calendarError ? { calendarError } : {}),
    });
  } catch (err) {
    console.error('[POST /api/bookings] Error:', err);
    return res.status(500).json({ error: 'Lỗi hệ thống khi ghi nhận lịch hẹn. Vui lòng liên hệ Hotline 0906 247 541.' });
  }
}
