/**
 * Êm Êm Wellness — Booking Slot Engine
 * Shared between Frontend (Vite) and Backend (Vercel Serverless Functions).
 *
 * Rules:
 * - Monday: Always locked and returned as Full booked (both morning and afternoon).
 * - Morning: 1 slot only (09:00 - 10:30). If any active morning booking exists -> Full booked.
 * - Afternoon:
 *   - Empty afternoon: guest may pick any start time from 13:00 to 16:00 (30-min intervals)
 *     or the afternoon 2 slot.
 *   - 2nd guest onwards:
 *     - Weekday (Tue-Fri): 2 slots: 13:00 - 14:30 and 16:30 - 18:30
 *     - Weekend (Sat-Sun): 2 slots: 13:00 - 14:30 and 16:30 - 17:30
 *   - If an afternoon 1 booking spills into afternoon 2 (start > 14:30 or end >= 16:30):
 *     add 60 minutes spa prep time after its end time (rounded up to 15-min step) and shift
 *     afternoon 2 start accordingly. If the shifted start exceeds afternoon 2 maxTime ->
 *     Afternoon is Full booked.
 *   - If 1 of the 2 canonical slots is taken (without spillover) -> only the remaining slot is shown.
 */

export const MORNING_SLOT = Object.freeze({
  id: '09:00 - 10:30',
  label: '09:00 - 10:30',
  minTime: '09:00',
  maxTime: '10:30',
  minMinutes: 9 * 60,
  maxMinutes: 10 * 60 + 30,
  startTime: '09:00',
  session: 'morning',
  startMinutes: 9 * 60,
  endMinutes: 10 * 60 + 30,
});

function formatMinutesToHHMM(totalMinutes) {
  const h = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const m = String(totalMinutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export const AFTERNOON_FREE_START_TIMES = Object.freeze([
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
]);

export const DEFAULT_LEAD_TIME_MINUTES = 0;

/**
 * Parse "YYYY-MM-DD" into a local Date without UTC offset drift.
 * Rejects impossible calendar dates such as "2026-02-31" or "2026-13-01".
 */
export function parseLocalDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid dateStr format: ${dateStr}`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  if (
    dateObj.getFullYear() !== y ||
    dateObj.getMonth() !== m - 1 ||
    dateObj.getDate() !== d
  ) {
    throw new Error(`Invalid calendar date: ${dateStr}`);
  }
  return dateObj;
}

/**
 * Returns true if dateStr is a real YYYY-MM-DD calendar date.
 */
export function isValidCalendarDate(dateStr) {
  try {
    parseLocalDate(dateStr);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns true if dateStr (YYYY-MM-DD) is Saturday (6) or Sunday (0).
 */
export function isWeekendDate(dateStr) {
  const day = parseLocalDate(dateStr).getDay();
  return day === 0 || day === 6;
}

/**
 * Returns true if dateStr (YYYY-MM-DD) is Monday (1).
 */
export function isMondayDate(dateStr) {
  return parseLocalDate(dateStr).getDay() === 1;
}

/**
 * Parse "HH:MM" or "HH:MM - HH:MM" into start minutes from midnight.
 */
export function parseStartMinutes(timeStr) {
  if (typeof timeStr !== 'string') return NaN;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return NaN;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return NaN;
  return h * 60 + m;
}

/**
 * Determine booking end minutes from explicit endMinutes, timeSlot range, duration string, or 90-min default.
 */
function parseEndMinutes(booking, startMinutes) {
  if (typeof booking?.endMinutes === 'number' && Number.isFinite(booking.endMinutes)) {
    return booking.endMinutes;
  }
  if (typeof booking?.timeSlot === 'string') {
    const rangeMatch = booking.timeSlot.trim().match(/^\d{1,2}:\d{2}\s*-\s*(\d{1,2}):(\d{2})/);
    if (rangeMatch) {
      const h = Number(rangeMatch[1]);
      const m = Number(rangeMatch[2]);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        const endMins = h * 60 + m;
        if (endMins > startMinutes) return endMins;
      }
    }
  }
  if (booking?.duration != null) {
    const durMatch = String(booking.duration).match(/(\d+)/);
    if (durMatch) {
      const durMins = Number(durMatch[1]);
      if (Number.isFinite(durMins) && durMins > 0) {
        return startMinutes + durMins;
      }
    }
  }
  return startMinutes + 90;
}

/**
 * Format a Date object as "YYYY-MM-DD" in local time.
 */
export function formatDateYYYYMMDD(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Return signed integer day difference (endDateStr - startDateStr) using UTC dates to avoid DST drift.
 */
function daysBetweenLocalDates(startDateStr, endDateStr) {
  const [sy, sm, sd] = startDateStr.split('-').map(Number);
  const [ey, em, ed] = endDateStr.split('-').map(Number);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((endUtc - startUtc) / (24 * 60 * 60 * 1000));
}

/**
 * Compute available morning and afternoon slots for a given date.
 *
 * @param {Object} params
 * @param {string} params.dateStr - "YYYY-MM-DD"
 * @param {Array<{date?: string, timeSlot?: string, startTime?: string, status?: string}>} [params.existingBookings=[]]
 * @param {Date|null} [params.nowDate=null] - Current time for same-day lead time filtering
 * @param {number} [params.leadTimeMinutes=45] - Minimum lead time in minutes for same-day bookings
 */
export function getAvailableSlots({
  dateStr,
  existingBookings = [],
  nowDate = null,
  leadTimeMinutes = DEFAULT_LEAD_TIME_MINUTES,
}) {
  if (isMondayDate(dateStr)) {
    return {
      date: dateStr,
      isWeekend: false,
      morningFull: true,
      afternoonFull: true,
      afternoonMode: 'fixed',
      morningSlots: [],
      afternoonSlots: [],
      allSlots: [],
    };
  }

  const weekend = isWeekendDate(dateStr);

  // Filter active bookings starting on or before this date (supports multi-day single-row blocks)
  const activeForDate = (existingBookings || []).filter((b) => {
    if (!b) return false;
    const status = String(b.status || 'confirmed').toLowerCase();
    if (status === 'cancelled' || status === 'canceled') return false;
    if (b.date) {
      if (!isValidCalendarDate(b.date)) return false;
      if (b.date > dateStr) return false;
    }
    return true;
  });

  const morningBookings = [];
  const afternoonBookings = [];

  for (const b of activeForDate) {
    const startMins = parseStartMinutes(b.startTime || b.timeSlot || '');
    if (Number.isNaN(startMins)) continue;
    const rawEndMins = parseEndMinutes(b, startMins);
    const dayOffset = b.date ? daysBetweenLocalDates(b.date, dateStr) : 0;
    if (dayOffset < 0) continue;

    if (dayOffset === 0) {
      if (startMins < 12 * 60) {
        morningBookings.push({
          ...b,
          startMinutes: startMins,
          endMinutes: Math.min(rawEndMins, 12 * 60),
        });
        if (rawEndMins > 12 * 60) {
          afternoonBookings.push({
            ...b,
            startMinutes: 12 * 60,
            endMinutes: Math.min(rawEndMins, 24 * 60),
          });
        }
      } else {
        afternoonBookings.push({
          ...b,
          startMinutes: startMins,
          endMinutes: Math.min(rawEndMins, 24 * 60),
        });
      }
    } else {
      const projectedEnd = rawEndMins - dayOffset * 24 * 60;
      if (projectedEnd <= 0) continue;
      const dayEnd = Math.min(projectedEnd, 24 * 60);
      morningBookings.push({
        ...b,
        startMinutes: 0,
        endMinutes: Math.min(dayEnd, 12 * 60),
      });
      if (dayEnd > 12 * 60) {
        afternoonBookings.push({
          ...b,
          startMinutes: 12 * 60,
          endMinutes: dayEnd,
        });
      }
    }
  }

  // 1. Morning: 1 slot (09:00 - 10:30)
  let morningSlots = morningBookings.length === 0 ? [{ ...MORNING_SLOT }] : [];

  // 2. Afternoon
  const slot1Free = {
    id: '13:00 - 16:00',
    label: '13:00 - 16:00',
    minTime: '13:00',
    maxTime: '16:00',
    minMinutes: 13 * 60,
    maxMinutes: 16 * 60,
    startTime: '13:00',
    session: 'afternoon',
    startMinutes: 13 * 60,
    endMinutes: 14 * 60 + 30,
  };
  const slot1Compact = {
    id: '13:00 - 14:30',
    label: '13:00 - 14:30',
    minTime: '13:00',
    maxTime: '14:30',
    minMinutes: 13 * 60,
    maxMinutes: 14 * 60 + 30,
    startTime: '13:00',
    session: 'afternoon',
    startMinutes: 13 * 60,
    endMinutes: 14 * 60 + 30,
  };
  const slot2 = weekend
    ? {
        id: '16:30 - 17:30',
        label: '16:30 - 17:30',
        minTime: '16:30',
        maxTime: '17:30',
        minMinutes: 16 * 60 + 30,
        maxMinutes: 17 * 60 + 30,
        startTime: '16:30',
        session: 'afternoon',
        startMinutes: 16 * 60 + 30,
        endMinutes: 17 * 60 + 30,
      }
    : {
        id: '16:30 - 18:30',
        label: '16:30 - 18:30',
        minTime: '16:30',
        maxTime: '18:30',
        minMinutes: 16 * 60 + 30,
        maxMinutes: 18 * 60 + 30,
        startTime: '16:30',
        session: 'afternoon',
        startMinutes: 16 * 60 + 30,
        endMinutes: 18 * 60 + 30,
      };

  let afternoonMode = 'fixed';
  let afternoonSlots = [];

  if (afternoonBookings.length === 0) {
    afternoonMode = 'free';
    afternoonSlots = [slot1Free, slot2];
  } else {
    const slot1Bookings = afternoonBookings.filter((b) => b.startMinutes < 16 * 60 + 30);
    const slot2Taken = afternoonBookings.some((b) => b.startMinutes >= 16 * 60 + 30);
    const slot1Taken = slot1Bookings.length > 0;

    if (!slot1Taken) afternoonSlots.push(slot1Compact);
    if (!slot2Taken) {
      const spillingBookings = slot1Bookings.filter(
        (b) => b.startMinutes > 14 * 60 + 30 || parseEndMinutes(b, b.startMinutes) >= 16 * 60 + 30
      );

      if (spillingBookings.length === 0) {
        afternoonSlots.push(slot2);
      } else {
        const maxPrepEnd = Math.max(
          ...spillingBookings.map((b) => Math.ceil((parseEndMinutes(b, b.startMinutes) + 60) / 15) * 15)
        );
        const newMin = Math.max(slot2.minMinutes, maxPrepEnd);
        if (newMin <= slot2.maxMinutes) {
          const newMinTime = formatMinutesToHHMM(newMin);
          const isSpecialWeekendEnd = weekend && newMin === 17 * 60 + 30;
          const adjustedMaxMinutes = isSpecialWeekendEnd ? 18 * 60 : slot2.maxMinutes;
          const adjustedMaxTime = isSpecialWeekendEnd ? '18:00' : slot2.maxTime;
          const adjustedEndMinutes = isSpecialWeekendEnd ? 18 * 60 : slot2.endMinutes;
          afternoonSlots.push({
            ...slot2,
            id: `${newMinTime} - ${adjustedMaxTime}`,
            label: `${newMinTime} - ${adjustedMaxTime}`,
            minTime: newMinTime,
            minMinutes: newMin,
            maxTime: adjustedMaxTime,
            maxMinutes: adjustedMaxMinutes,
            startTime: newMinTime,
            startMinutes: newMin,
            endMinutes: adjustedEndMinutes,
          });
        }
      }
    }
  }

  // 3. Apply same-day lead time filter if nowDate is provided
  if (nowDate instanceof Date && !Number.isNaN(nowDate.getTime())) {
    const todayStr = formatDateYYYYMMDD(nowDate);
    if (dateStr < todayStr) {
      morningSlots = [];
      afternoonSlots = [];
    } else if (dateStr === todayStr) {
      const rawCutoff = nowDate.getHours() * 60 + nowDate.getMinutes() + leadTimeMinutes;
      const cutoffMinutes = Math.ceil(rawCutoff / 15) * 15;
      const applyLeadTime = (slots) =>
        slots
          .filter((s) => s.maxMinutes >= cutoffMinutes)
          .map((s) =>
            cutoffMinutes > s.minMinutes
              ? {
                  ...s,
                  minMinutes: cutoffMinutes,
                  minTime: formatMinutesToHHMM(cutoffMinutes),
                }
              : s
          );
      morningSlots = applyLeadTime(morningSlots);
      afternoonSlots = applyLeadTime(afternoonSlots);
    }
  }

  return {
    date: dateStr,
    isWeekend: weekend,
    morningFull: morningSlots.length === 0,
    afternoonFull: afternoonSlots.length === 0,
    afternoonMode,
    morningSlots,
    afternoonSlots,
    allSlots: [...morningSlots, ...afternoonSlots],
  };
}

/**
 * Validate whether a requested timeSlot/startTime is currently bookable.
 */
export function validateSlotSelection({
  dateStr,
  timeSlot,
  existingBookings = [],
  nowDate = null,
  leadTimeMinutes = DEFAULT_LEAD_TIME_MINUTES,
}) {
  const { allSlots } = getAvailableSlots({
    dateStr,
    existingBookings,
    nowDate,
    leadTimeMinutes,
  });
  const reqMins = parseStartMinutes(timeSlot);
  if (Number.isNaN(reqMins)) {
    return { valid: false, reason: 'INVALID_TIME_FORMAT' };
  }
  const match = allSlots.find((s) => reqMins >= s.minMinutes && reqMins <= s.maxMinutes);
  if (!match) {
    return { valid: false, reason: 'SLOT_UNAVAILABLE' };
  }
  const normalizedTime = formatMinutesToHHMM(reqMins);
  return {
    valid: true,
    slot: {
      ...match,
      id: normalizedTime,
      startTime: normalizedTime,
      startMinutes: reqMins,
      endMinutes: reqMins + 90,
    },
  };
}
