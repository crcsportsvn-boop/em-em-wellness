/**
 * Two-way sync engine between Google Sheets (Bookings!A2:P) and Google Calendar.
 * - Sheet -> Calendar:
 *   - Rows with Status === 'cancelled' and a Calendar_Event_ID -> delete event on Calendar and mark 'DELETED'.
 *   - Active rows within window without a Calendar_Event_ID -> create event on Calendar and write ID to col P.
 * - Calendar -> Sheet:
 *   - Calendar events within window whose ID is not in col P -> append row to Bookings!A:P.
 *   - Active Sheet rows within window whose Calendar_Event_ID no longer exists on Calendar -> mark Status = 'cancelled', col P = 'DELETED'.
 */

import { formatDateYYYYMMDD, isValidCalendarDate, parseStartMinutes } from '../../lib/booking-slots.js';
import {
  appendRow,
  createCalendarEvent,
  deleteCalendarEvent,
  isCalendarConfigured,
  isSheetsConfigured,
  listCalendarEvents,
  readRange,
  updateRange,
} from './sheets-client.js';

function normalizeSheetDate(raw) {
  const s = String(raw || '').trim();
  if (isValidCalendarDate(s)) return s;
  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const candidate = `${slashMatch[3]}-${slashMatch[2].padStart(2, '0')}-${slashMatch[1].padStart(2, '0')}`;
    if (isValidCalendarDate(candidate)) return candidate;
  }
  return null;
}

function getVnDateStr(dateTimeIso) {
  if (!dateTimeIso) return null;
  const ms = Date.parse(dateTimeIso);
  if (Number.isNaN(ms)) return null;
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const d = String(vn.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getVnMinutes(dateTimeIso) {
  if (!dateTimeIso) return NaN;
  const ms = Date.parse(dateTimeIso);
  if (Number.isNaN(ms)) return NaN;
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  return vn.getUTCHours() * 60 + vn.getUTCMinutes();
}

function formatHHMM(totalMinutes) {
  const h = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const m = String(totalMinutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export async function syncTwoWay({ dateStr = null } = {}) {
  const summary = {
    synced: false,
    createdOnCalendar: 0,
    deletedOnCalendar: 0,
    importedFromCalendar: 0,
    cancelledFromCalendar: 0,
  };

  if (!isSheetsConfigured() || !isCalendarConfigured()) {
    return summary;
  }

  let windowStart;
  let windowEnd;
  if (dateStr && isValidCalendarDate(dateStr)) {
    windowStart = dateStr;
    windowEnd = dateStr;
  } else {
    const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const startLocal = new Date(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate());
    const endLocal = new Date(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate() + 14);
    windowStart = formatDateYYYYMMDD(startLocal);
    windowEnd = formatDateYYYYMMDD(endLocal);
  }

  const timeMin = `${windowStart}T00:00:00+07:00`;
  const timeMax = `${windowEnd}T23:59:59+07:00`;

  const [rows, calendarEvents] = await Promise.all([
    readRange('Bookings!A2:P'),
    listCalendarEvents({ timeMin, timeMax }),
  ]);

  const activeEventsById = new Map();
  for (const ev of calendarEvents) {
    if (ev?.id && ev.status !== 'cancelled' && ev.start?.dateTime) {
      activeEventsById.set(ev.id, ev);
    }
  }

  const knownEventIds = new Set();

  // 1. Reconcile Sheet rows against Calendar
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] || [];
    const sheetRowNum = i + 2;
    const bookingId = String(row[0] || '').trim();
    const rowDate = normalizeSheetDate(row[1]);
    const timeSlot = String(row[2] || '').trim();
    const service = String(row[4] || '').trim() || 'Lịch hẹn';
    const duration = String(row[5] || '').trim();
    const finalPrice = Number(row[8] || 0) || 0;
    const customerName = String(row[9] || '').trim() || 'Khách';
    const customerPhone = String(row[10] || '').trim();
    const healthConfirmed = String(row[11] || '').trim();
    const note = String(row[12] || '').trim();
    const status = String(row[13] || 'confirmed').trim().toLowerCase();
    const calEventId = String(row[15] || '').trim();

    if (calEventId && calEventId !== 'DELETED') {
      knownEventIds.add(calEventId);
    }

    const inWindow = Boolean(rowDate && rowDate >= windowStart && rowDate <= windowEnd);

    // 1a. Sheet cancelled -> delete from Calendar
    if ((status === 'cancelled' || status === 'canceled') && calEventId && calEventId !== 'DELETED') {
      await deleteCalendarEvent(calEventId);
      await updateRange(`Bookings!P${sheetRowNum}`, [['DELETED']]);
      summary.deletedOnCalendar += 1;
      continue;
    }

    if (!inWindow || status === 'cancelled' || status === 'canceled') {
      continue;
    }

    // 1b. Active Sheet row missing Calendar_Event_ID -> create on Calendar
    if (!calEventId) {
      const startMins = parseStartMinutes(timeSlot);
      if (Number.isNaN(startMins)) continue;
      const durationMins = duration.includes('90') ? 90 : duration.includes('40') ? 40 : 70;
      const ev = await createCalendarEvent({
        summary: `${service} - ${customerName}`,
        description: [
          bookingId ? `Mã đặt chỗ: ${bookingId}` : null,
          `Khách hàng: ${customerName}`,
          customerPhone ? `Số điện thoại: ${customerPhone}` : null,
          `Dịch vụ: ${service}${duration ? ` (${duration})` : ''}`,
          finalPrice > 0 ? `Chi phí: ${finalPrice.toLocaleString('vi-VN')} VNĐ` : null,
          healthConfirmed ? `Xác nhận sức khỏe (không mang thai / chống chỉ định): ${healthConfirmed}` : null,
          note ? `Ghi chú: ${note}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        date: rowDate,
        startMinutes: startMins,
        endMinutes: startMins + durationMins,
      });
      if (ev?.id) {
        knownEventIds.add(ev.id);
        activeEventsById.set(ev.id, ev);
        await updateRange(`Bookings!P${sheetRowNum}`, [[ev.id]]);
        summary.createdOnCalendar += 1;
      }
      continue;
    }

    // 1c. Active Sheet row has Calendar_Event_ID, but event was deleted on Calendar -> mark cancelled
    if (calEventId !== 'DELETED' && !activeEventsById.has(calEventId)) {
      await updateRange(`Bookings!N${sheetRowNum}:P${sheetRowNum}`, [
        ['cancelled', row[14] || new Date().toISOString(), 'DELETED'],
      ]);
      summary.cancelledFromCalendar += 1;
    }
  }

  // 2. Import Calendar-created events that are not yet in Sheet
  for (const [evId, ev] of activeEventsById.entries()) {
    if (knownEventIds.has(evId)) continue;

    const evDate = getVnDateStr(ev.start?.dateTime);
    const startMins = getVnMinutes(ev.start?.dateTime);
    if (!evDate || Number.isNaN(startMins)) continue;

    const timeStr = formatHHMM(startMins);
    const sessionLabel = startMins < 12 * 60 ? 'Sáng' : 'Chiều';
    const rawTitle = String(ev.summary || 'Lịch từ Google Calendar').trim();
    const shortId = `CAL-${evId.slice(0, 6).toUpperCase()}`;

    await appendRow('Bookings!A:P', [
      shortId,
      evDate,
      timeStr,
      sessionLabel,
      rawTitle,
      '',
      0,
      0,
      0,
      rawTitle,
      '',
      'YES',
      String(ev.description || 'Thêm từ Google Calendar').slice(0, 200),
      'confirmed',
      new Date().toISOString(),
      evId,
    ]);
    summary.importedFromCalendar += 1;
  }

  summary.synced = true;
  return summary;
}
