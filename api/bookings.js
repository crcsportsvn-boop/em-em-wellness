import crypto from 'node:crypto';
import { validateSlotSelection } from '../lib/booking-slots.js';
import { applySecurityHeaders, checkRateLimit, parseSheetNumber, validateBookingPayload } from './_lib/security.js';
import { appendRow, createCalendarEvent, isCalendarConfigured, isSheetsConfigured, readRange } from './_lib/sheets-client.js';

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

  const { date, timeSlot, service, customerName, customerPhone, note, healthConfirmed } = parsed.data;

  try {
    let existingBookings = [];
    let pricingRows = [];

    if (isSheetsConfigured()) {
      const [bookingRows, priceRows] = await Promise.all([
        readRange('Bookings!A2:N'),
        readRange('Pricing_Sales!A2:F').catch(() => []),
      ]);
      existingBookings = bookingRows
        .filter((r) => r[1] === date)
        .map((r) => ({
          date: r[1],
          timeSlot: r[2],
          status: r[13] || 'confirmed',
        }));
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

    if (isSheetsConfigured()) {
      await appendRow('Bookings!A:O', [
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
        createdAt,
      ]);
    }

    let calendarSynced = false;
    let calendarError = null;
    if (isCalendarConfigured()) {
      try {
        await createCalendarEvent({
          summary: `${service} - ${customerName}`,
          description: [
            `Mã đặt chỗ: ${bookingId}`,
            `Khách hàng: ${customerName}`,
            `Số điện thoại: ${customerPhone}`,
            `Dịch vụ: ${service} (${duration || 'Chưa rõ'})`,
            `Chi phí: ${finalPrice.toLocaleString('vi-VN')} VNĐ`,
            `Xác nhận sức khỏe (không mang thai / chống chỉ định): ${healthConfirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}`,
            note ? `Ghi chú: ${note}` : null,
          ]
            .filter(Boolean)
            .join('\n'),
          date,
          startMinutes: slotCheck.slot.startMinutes,
          endMinutes: slotCheck.slot.endMinutes,
        });
        calendarSynced = true;
      } catch (calErr) {
        calendarError = calErr?.message || 'Calendar sync failed';
        console.error('[POST /api/bookings] Calendar sync error:', calErr);
      }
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
      ...(calendarError ? { calendarError } : {}),
    });
  } catch (err) {
    console.error('[POST /api/bookings] Error:', err);
    return res.status(500).json({ error: 'Lỗi hệ thống khi ghi nhận lịch hẹn. Vui lòng liên hệ Hotline 0906 247 541.' });
  }
}
