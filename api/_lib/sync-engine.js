/**
 * Two-way sync engine between Google Sheets (Bookings!A2:P) and Google Calendar.
 * Deduplication guarantees:
 * - Never creates a duplicate Calendar event if an active event already matches Booking_ID or date+time.
 * - Never imports a Calendar event into Sheet if its Booking_ID or date+time already exists in Bookings.
 * - Parses "Service - CustomerName" and looks up Pricing_Sales for manual Calendar events.
 */

import { formatDateYYYYMMDD, isValidCalendarDate, parseStartMinutes } from '../../lib/booking-slots.js';
import { parseSheetNumber } from './security.js';
import {
  appendRow,
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEventStatus,
  isCalendarConfigured,
  isSheetsConfigured,
  listCalendarEvents,
  markCalendarEventSynced,
  readRange,
  updateCalendarEvent,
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

function getCalendarEventTiming(ev) {
  if (ev?.start?.dateTime) {
    const evDate = getVnDateStr(ev.start.dateTime);
    const startMins = getVnMinutes(ev.start.dateTime);
    const startMs = Date.parse(ev.start.dateTime);
    const endMs = Date.parse(ev.end?.dateTime || '');
    const rawDur =
      !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs > startMs
        ? Math.round((endMs - startMs) / 60000)
        : 0;
    return { evDate, startMins, durationMins: rawDur > 0 ? rawDur : 0 };
  }

  if (ev?.start?.date && isValidCalendarDate(ev.start.date)) {
    const evDate = ev.start.date;
    let durationMins = 1440;
    if (ev?.end?.date && isValidCalendarDate(ev.end.date)) {
      const [sy, sm, sd] = evDate.split('-').map(Number);
      const [ey, em, ed] = ev.end.date.split('-').map(Number);
      const days = Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(sy, sm - 1, sd)) / (24 * 60 * 60 * 1000));
      if (days > 0) durationMins = days * 1440;
    }
    return { evDate, startMins: 0, durationMins };
  }

  return { evDate: null, startMins: NaN, durationMins: 0 };
}

function extractBookingIdFromDescription(desc) {
  const match = String(desc || '').match(/Mã đặt chỗ:\s*(EM-[A-Z0-9-]+|CAL-[A-Z0-9-]+)/i);
  return match ? match[1].trim() : null;
}

export function extractPhoneFromDescription(desc) {
  const text = String(desc || '');
  const labeled = text.match(/(?:Số điện thoại|SĐT|SDT|Phone|Tel)\s*[:\-]?\s*([+0-9][0-9.\-\s]{7,16})/i);
  if (labeled) {
    return labeled[1].replace(/[\s.-]+/g, '');
  }
  const vnMatch = text.match(/(?:^|[^\d])((?:\+84|84|0)[35789][\d.\-\s]{7,11})(?:[^\d]|$)/);
  return vnMatch ? vnMatch[1].replace(/[\s.-]+/g, '') : '';
}

/**
 * Returns true only when an unknown Calendar event was genuinely synced before
 * and its Sheet row was hard-deleted (not when it is a user-duplicated copy of
 * an existing event).
 */
export function isPreviouslySyncedOrphan({ evId, ev, descBookingId, knownBookingIds }) {
  const syncedEventId = ev?.extendedProperties?.private?.ememEventId;
  if (syncedEventId) {
    return syncedEventId === evId;
  }

  if (descBookingId && knownBookingIds?.has(descBookingId)) {
    return false;
  }

  const createdByBot = String(ev?.creator?.email || '')
    .toLowerCase()
    .includes('gserviceaccount.com');
  return ev?.extendedProperties?.private?.ememSynced === '1' || createdByBot;
}

function parseSummaryParts(summary) {
  const clean = String(summary || '')
    .replace(/^\[êm êm\]\s*/i, '')
    .trim();
  const parts = clean.split(/\s+-\s+/);
  if (parts.length >= 2) {
    return {
      service: parts[0].trim(),
      customerName: parts.slice(1).join(' - ').trim(),
    };
  }
  return {
    service: clean || 'Lịch từ Google Calendar',
    customerName: clean || 'Khách Calendar',
  };
}

export function buildEventDescription({
  bookingId,
  customerName,
  customerPhone,
  service,
  duration,
  finalPrice,
  healthConfirmed,
  note,
}) {
  return [
    bookingId ? `Mã đặt chỗ: ${bookingId}` : null,
    `Khách hàng: ${customerName}`,
    customerPhone ? `Số điện thoại: ${customerPhone}` : null,
    `Dịch vụ: ${service}${duration ? ` (${duration})` : ''}`,
    finalPrice > 0 ? `Chi phí: ${finalPrice.toLocaleString('vi-VN')} VNĐ` : null,
    healthConfirmed
      ? ['YES', 'TRUE', '1', 'ĐÃ XÁC NHẬN'].includes(String(healthConfirmed).trim().toUpperCase())
        ? 'Đã xác nhận hiện không có vấn đề sức khỏe cần lưu ý khi massage.'
        : String(healthConfirmed).trim()
      : null,
    note ? `Ghi chú: ${note}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function syncTwoWay({ dateStr = null } = {}) {
  const summary = {
    synced: false,
    createdOnCalendar: 0,
    updatedOnCalendar: 0,
    deletedOnCalendar: 0,
    importedFromCalendar: 0,
    updatedFromCalendar: 0,
    cancelledFromCalendar: 0,
  };

  if (!isSheetsConfigured() || !isCalendarConfigured()) {
    return summary;
  }

  let windowStart;
  let windowEnd = null;
  if (dateStr && isValidCalendarDate(dateStr)) {
    windowStart = dateStr;
    windowEnd = dateStr;
  } else {
    const nowVn = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const startLocal = new Date(nowVn.getUTCFullYear(), nowVn.getUTCMonth(), nowVn.getUTCDate());
    windowStart = formatDateYYYYMMDD(startLocal);
  }

  const timeMin = `${windowStart}T00:00:00+07:00`;
  const timeMax = windowEnd ? `${windowEnd}T23:59:59+07:00` : undefined;

  const [rows, pricingRows, calendarEvents] = await Promise.all([
    readRange('Bookings!A2:P'),
    readRange('Pricing_Sales!A2:F').catch(() => []),
    listCalendarEvents({ timeMin, timeMax }),
  ]);

  const activeEventsById = new Map();
  for (const ev of calendarEvents) {
    if (ev?.id && ev.status !== 'cancelled' && ev.start?.dateTime) {
      activeEventsById.set(ev.id, ev);
    }
  }

  const knownEventIds = new Set();
  const knownBookingIds = new Set();
  const activeSlotKeys = new Set();

  for (const row of rows) {
    const bId = String(row?.[0] || '').trim();
    const rDate = normalizeSheetDate(row?.[1]);
    const tSlot = String(row?.[2] || '').trim();
    const st = String(row?.[13] || 'confirmed').trim().toLowerCase();
    const cId = String(row?.[15] || '').trim();
    if (bId) knownBookingIds.add(bId);
    if (cId && cId !== 'DELETED') knownEventIds.add(cId);
    if (rDate && st !== 'cancelled' && st !== 'canceled') {
      const mins = parseStartMinutes(tSlot);
      if (!Number.isNaN(mins)) {
        activeSlotKeys.add(`${rDate}|${mins}`);
      }
    }
  }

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

    const inWindow = Boolean(
      rowDate && rowDate >= windowStart && (!windowEnd || rowDate <= windowEnd)
    );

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

    // 1c. Active Sheet row has Calendar_Event_ID, but it's not in activeEventsById -> verify real Calendar status
    let needsCreateOrLink = !calEventId;
    if (calEventId && calEventId !== 'DELETED' && !activeEventsById.has(calEventId)) {
      const evStatus = await getCalendarEventStatus(calEventId);
      if (evStatus === 'cancelled') {
        await updateRange(`Bookings!N${sheetRowNum}:P${sheetRowNum}`, [
          ['cancelled', row[14] || new Date().toISOString(), 'DELETED'],
        ]);
        summary.cancelledFromCalendar += 1;
        continue;
      } else if (evStatus === 'not_found') {
        // Fake/invalid Calendar ID typed manually -> do NOT cancel; create/link real Calendar event instead
        needsCreateOrLink = true;
      } else {
        continue;
      }
    }

    // 1b. Active Sheet row missing Calendar_Event_ID (or had invalid ID) -> link existing or create new on Calendar
    if (needsCreateOrLink) {
      const startMins = parseStartMinutes(timeSlot);
      if (Number.isNaN(startMins)) continue;

      let existingEv = null;
      for (const ev of activeEventsById.values()) {
        const descBookingId = extractBookingIdFromDescription(ev.description);
        const evDate = getVnDateStr(ev.start?.dateTime);
        const evMins = getVnMinutes(ev.start?.dateTime);
        if (
          (bookingId && descBookingId === bookingId) ||
          (evDate === rowDate && evMins === startMins)
        ) {
          existingEv = ev;
          break;
        }
      }

      if (existingEv?.id) {
        knownEventIds.add(existingEv.id);
        await updateRange(`Bookings!P${sheetRowNum}`, [[existingEv.id]]);
        continue;
      }

      const durationMins = duration.includes('90') ? 90 : duration.includes('40') ? 40 : 70;
      const ev = await createCalendarEvent({
        summary: `${service} - ${customerName}`,
        description: buildEventDescription({
          bookingId,
          customerName,
          customerPhone,
          service,
          duration,
          finalPrice,
          healthConfirmed,
          note,
        }),
        date: rowDate,
        startMinutes: startMins,
        endMinutes: startMins + durationMins,
      });
      if (ev?.id) {
        knownEventIds.add(ev.id);
        activeEventsById.set(ev.id, ev);
        await updateRange(`Bookings!O${sheetRowNum}:P${sheetRowNum}`, [
          [ev.updated || new Date().toISOString(), ev.id],
        ]);
        summary.createdOnCalendar += 1;
      }
      continue;
    }

    // 1d. Active Sheet row & Calendar event both exist -> two-way edit sync
    if (calEventId !== 'DELETED' && activeEventsById.has(calEventId)) {
      const ev = activeEventsById.get(calEventId);
      const startMins = parseStartMinutes(timeSlot);
      const { evDate, startMins: evMins, durationMins: evDurationMins } = getCalendarEventTiming(ev);
      const durMatch = String(duration || '').match(/(\d+)/);
      const sheetDurationMins = durMatch ? Number(durMatch[1]) : NaN;
      const durationChanged =
        evDurationMins > 0 &&
        (Number.isNaN(sheetDurationMins) || sheetDurationMins !== evDurationMins);
      const expectedSummary = `${service} - ${customerName}`;
      const currentSummary = String(ev.summary || '').trim();
      const expectedDescription = buildEventDescription({
        bookingId,
        customerName,
        customerPhone,
        service,
        duration,
        finalPrice,
        healthConfirmed,
        note,
      });
      const currentDescription = String(ev.description || '').trim();

      const hasDiff =
        !Number.isNaN(startMins) &&
        evDate &&
        !Number.isNaN(evMins) &&
        (rowDate !== evDate ||
          startMins !== evMins ||
          durationChanged ||
          expectedSummary !== currentSummary ||
          expectedDescription !== currentDescription);

      if (hasDiff) {
        const evUpdatedMs = Date.parse(ev.updated || '');
        const sheetSyncedMs = Date.parse(row[14] || '');
        const calendarIsNewer =
          !Number.isNaN(evUpdatedMs) &&
          (Number.isNaN(sheetSyncedMs) || evUpdatedMs > sheetSyncedMs + 5000);

        if (calendarIsNewer) {
          const parsed = parseSummaryParts(currentSummary);
          const matchedPrice = pricingRows.find(
            (r) => String(r[1] || '').trim().toLowerCase() === parsed.service.toLowerCase()
          );
          const newDuration = matchedPrice
            ? matchedPrice[2] || duration
            : evDurationMins > 0
              ? `${evDurationMins} phút`
              : duration;
          const newBasePrice = matchedPrice
            ? Number(String(matchedPrice[3] || '0').replace(/[^\d]/g, ''))
            : Number(row[6] || 0) || 0;
          const newDiscountPct = matchedPrice
            ? parseSheetNumber(matchedPrice[4])
            : parseSheetNumber(row[7]);
          const newFinalPrice = matchedPrice
            ? Math.round(newBasePrice * (1 - Math.min(Math.max(newDiscountPct, 0), 100) / 100))
            : finalPrice;

          await updateRange(`Bookings!B${sheetRowNum}:J${sheetRowNum}`, [
            [
              evDate,
              formatHHMM(evMins),
              evMins < 12 * 60 ? 'Sáng' : 'Chiều',
              parsed.service,
              newDuration,
              newBasePrice,
              newDiscountPct,
              newFinalPrice,
              parsed.customerName,
            ],
          ]);
          await updateRange(`Bookings!O${sheetRowNum}`, [[ev.updated || new Date().toISOString()]]);
          summary.updatedFromCalendar += 1;
        } else {
          const durationMins =
            !Number.isNaN(sheetDurationMins) && sheetDurationMins > 0
              ? sheetDurationMins
              : duration.includes('90')
                ? 90
                : duration.includes('40')
                  ? 40
                  : 70;
          const updatedEv = await updateCalendarEvent(calEventId, {
            summary: expectedSummary,
            description: expectedDescription,
            date: rowDate,
            startMinutes: startMins,
            endMinutes: startMins + durationMins,
          });
          await updateRange(`Bookings!O${sheetRowNum}`, [
            [updatedEv?.updated || new Date().toISOString()],
          ]);
          summary.updatedOnCalendar += 1;
        }
      }
    }
  }

  // 2. Reconcile Calendar events that are not in Sheet
  for (const [evId, ev] of activeEventsById.entries()) {
    if (knownEventIds.has(evId)) continue;

    const descBookingId = extractBookingIdFromDescription(ev.description);
    if (isPreviouslySyncedOrphan({ evId, ev, descBookingId, knownBookingIds })) {
      // Event was previously synced to Sheet, and its row was hard-deleted on Sheet -> delete from Calendar.
      await deleteCalendarEvent(evId);
      summary.deletedOnCalendar += 1;
      continue;
    }

    const { evDate, startMins, durationMins: evDurationMins } = getCalendarEventTiming(ev);
    if (!evDate || Number.isNaN(startMins)) continue;

    const slotKey = `${evDate}|${startMins}`;
    if (activeSlotKeys.has(slotKey)) continue;

    const timeStr = formatHHMM(startMins);
    const sessionLabel = startMins < 12 * 60 ? 'Sáng' : 'Chiều';
    const { service, customerName } = parseSummaryParts(ev.summary);
    const matchedPrice = pricingRows.find(
      (r) => String(r[1] || '').trim().toLowerCase() === service.toLowerCase()
    );
    const duration = matchedPrice
      ? matchedPrice[2] || ''
      : evDurationMins > 0
        ? `${evDurationMins} phút`
        : '';
    const basePrice = matchedPrice ? Number(String(matchedPrice[3] || '0').replace(/[^\d]/g, '')) : 0;
    const discountPct = matchedPrice ? parseSheetNumber(matchedPrice[4]) : 0;
    const finalPrice = Math.round(basePrice * (1 - Math.min(Math.max(discountPct, 0), 100) / 100));
    const shortId = `CAL-${evId.slice(0, 6).toUpperCase()}`;

    await appendRow('Bookings!A:P', [
      shortId,
      evDate,
      timeStr,
      sessionLabel,
      service,
      duration,
      basePrice,
      discountPct,
      finalPrice,
      customerName,
      extractPhoneFromDescription(ev.description),
      'YES',
      String(ev.description || 'Thêm từ Google Calendar').slice(0, 200),
      'confirmed',
      ev.updated || new Date().toISOString(),
      evId,
    ]);
    await markCalendarEventSynced(evId).catch(() => {});
    knownEventIds.add(evId);
    activeSlotKeys.add(slotKey);
    summary.importedFromCalendar += 1;
  }

  summary.synced = true;
  return summary;
}
