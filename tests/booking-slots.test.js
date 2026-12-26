import { describe, it, expect } from 'vitest';
import {
  getAvailableSlots,
  validateSlotSelection,
  isWeekendDate,
  isMondayDate,
  parseStartMinutes,
} from '../lib/booking-slots.js';

describe('Booking Slot Engine - Êm Êm Wellness', () => {
  const WEEKDAY = '2026-05-06'; // Wednesday
  const WEEKEND = '2026-05-09'; // Saturday

  it('nhận diện đúng ngày thường (Weekday) và cuối tuần (Weekend)', () => {
    expect(isWeekendDate(WEEKDAY)).toBe(false);
    expect(isWeekendDate(WEEKEND)).toBe(true);
    expect(isWeekendDate('2026-05-10')).toBe(true); // Sunday
  });

  it('parseStartMinutes hoạt động với cả "HH:MM" và "HH:MM - HH:MM"', () => {
    expect(parseStartMinutes('09:00 - 10:30')).toBe(540);
    expect(parseStartMinutes('14:30')).toBe(870);
    expect(parseStartMinutes('invalid')).toBeNaN();
  });

  it('Buổi sáng: 1 slot duy nhất 09:00 - 10:30 khi trống, và Full booked khi có 1 khách đặt', () => {
    const empty = getAvailableSlots({ dateStr: WEEKDAY, existingBookings: [] });
    expect(empty.morningFull).toBe(false);
    expect(empty.morningSlots).toHaveLength(1);
    expect(empty.morningSlots[0].id).toBe('09:00 - 10:30');

    const booked = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [{ date: WEEKDAY, timeSlot: '09:00 - 10:30', status: 'confirmed' }],
    });
    expect(booked.morningFull).toBe(true);
    expect(booked.morningSlots).toHaveLength(0);
  });

  it('Buổi sáng: đơn đã cancelled sẽ giải phóng lại slot sáng', () => {
    const res = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [{ date: WEEKDAY, timeSlot: '09:00 - 10:30', status: 'cancelled' }],
    });
    expect(res.morningFull).toBe(false);
    expect(res.morningSlots).toHaveLength(1);
  });

  it('Buổi chiều trống: hiển thị 2 slot mặc định (13:00 - 16:00 và 16:30 - 18:30 ngày thường / 17:30 cuối tuần)', () => {
    const wd = getAvailableSlots({ dateStr: WEEKDAY, existingBookings: [] });
    expect(wd.afternoonMode).toBe('free');
    expect(wd.afternoonSlots.map((s) => s.id)).toEqual(['13:00 - 16:00', '16:30 - 18:30']);

    const we = getAvailableSlots({ dateStr: WEEKEND, existingBookings: [] });
    expect(we.afternoonMode).toBe('free');
    expect(we.afternoonSlots.map((s) => s.id)).toEqual(['13:00 - 16:00', '16:30 - 17:30']);
  });

  it('Buổi chiều Weekday: chiều 1 lố sang chiều 2 -> cộng thêm 1h chuẩn bị và dời giờ bắt đầu chiều 2', () => {
    const cases = [
      { timeSlot: '15:00', expectedId: '17:30 - 18:30', expectedMin: '17:30' }, // 15:00 + 90m = 16:30, +60m = 17:30
      { timeSlot: '15:30', expectedId: '18:00 - 18:30', expectedMin: '18:00' }, // 15:30 + 90m = 17:00, +60m = 18:00
      { timeSlot: '16:00', expectedId: '18:30 - 18:30', expectedMin: '18:30' }, // 16:00 + 90m = 17:30, +60m = 18:30
    ];
    for (const c of cases) {
      const res = getAvailableSlots({
        dateStr: WEEKDAY,
        existingBookings: [{ date: WEEKDAY, timeSlot: c.timeSlot, status: 'confirmed' }],
      });
      expect(res.afternoonFull).toBe(false);
      expect(res.afternoonSlots).toHaveLength(1);
      expect(res.afternoonSlots[0].id).toBe(c.expectedId);
      expect(res.afternoonSlots[0].minTime).toBe(c.expectedMin);
      expect(res.afternoonSlots[0].maxTime).toBe('18:30');
    }
  });

  it('Buổi chiều Weekend: chiều 1 lố sang chiều 2 -> cộng 1h chuẩn bị; vượt 17:30 thì Full booked', () => {
    const shifted = getAvailableSlots({
      dateStr: WEEKEND,
      existingBookings: [{ date: WEEKEND, timeSlot: '15:00', status: 'confirmed' }],
    });
    expect(shifted.afternoonFull).toBe(false);
    expect(shifted.afternoonSlots).toHaveLength(1);
    expect(shifted.afternoonSlots[0].id).toBe('17:30 - 18:00');
    expect(shifted.afternoonSlots[0].minTime).toBe('17:30');
    expect(shifted.afternoonSlots[0].maxTime).toBe('18:00');

    const full = getAvailableSlots({
      dateStr: WEEKEND,
      existingBookings: [{ date: WEEKEND, timeSlot: '15:30', status: 'confirmed' }],
    });
    expect(full.afternoonFull).toBe(true);
    expect(full.afternoonSlots).toHaveLength(0);
  });

  it('Buổi chiều: 14:30 với duration 120 phút (kết thúc 16:30) dời chiều 2 sang 17:30; mặc định 90 phút giữ nguyên 16:30', () => {
    const longDur = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [
        { date: WEEKDAY, timeSlot: '14:30', duration: '120 phút', status: 'confirmed' },
      ],
    });
    expect(longDur.afternoonFull).toBe(false);
    expect(longDur.afternoonSlots).toHaveLength(1);
    expect(longDur.afternoonSlots[0].id).toBe('17:30 - 18:30');

    const explicitRange = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [{ date: WEEKDAY, timeSlot: '14:30 - 16:30', status: 'confirmed' }],
    });
    expect(explicitRange.afternoonSlots[0].id).toBe('17:30 - 18:30');

    const defaultDur = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [{ date: WEEKDAY, timeSlot: '14:30', status: 'confirmed' }],
    });
    expect(defaultDur.afternoonFull).toBe(false);
    expect(defaultDur.afternoonSlots).toHaveLength(1);
    expect(defaultDur.afternoonSlots[0].id).toBe('16:30 - 18:30');
  });

  it('Thứ 2 luôn khóa và hiển thị Full booked như các ngày kín lịch khác', () => {
    const MONDAY = '2026-05-04'; // Monday
    expect(isMondayDate(MONDAY)).toBe(true);
    expect(isMondayDate(WEEKDAY)).toBe(false);

    const res = getAvailableSlots({ dateStr: MONDAY, existingBookings: [] });
    expect(res.morningFull).toBe(true);
    expect(res.afternoonFull).toBe(true);
    expect(res.morningSlots).toHaveLength(0);
    expect(res.afternoonSlots).toHaveLength(0);
    expect(res.allSlots).toHaveLength(0);

    const check = validateSlotSelection({
      dateStr: MONDAY,
      timeSlot: '09:00',
      existingBookings: [],
    });
    expect(check.valid).toBe(false);
    expect(check.reason).toBe('SLOT_UNAVAILABLE');
  });

  it('Buổi chiều Weekday: khách 1 chọn 13:00-14:30 -> khách 2 chỉ thấy 16:30 - 18:30', () => {
    const res = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [{ date: WEEKDAY, timeSlot: '13:30', status: 'confirmed' }],
    });
    expect(res.afternoonFull).toBe(false);
    expect(res.afternoonSlots).toHaveLength(1);
    expect(res.afternoonSlots[0].id).toBe('16:30 - 18:30');
  });

  it('Buổi chiều Weekend: khách 1 chọn 13:00-14:30 -> khách 2 chỉ thấy 16:30 - 17:30', () => {
    const res = getAvailableSlots({
      dateStr: WEEKEND,
      existingBookings: [{ date: WEEKEND, timeSlot: '14:30', status: 'confirmed' }],
    });
    expect(res.afternoonFull).toBe(false);
    expect(res.afternoonSlots).toHaveLength(1);
    expect(res.afternoonSlots[0].id).toBe('16:30 - 17:30');
  });

  it('Buổi chiều: khách 1 chọn 16:30 -> khách 2 chỉ thấy 13:00 - 14:30', () => {
    const res = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [{ date: WEEKDAY, timeSlot: '16:30 - 18:30', status: 'confirmed' }],
    });
    expect(res.afternoonSlots).toHaveLength(1);
    expect(res.afternoonSlots[0].id).toBe('13:00 - 14:30');
  });

  it('Buổi chiều: cả 2 slot đã có khách -> Full booked', () => {
    const res = getAvailableSlots({
      dateStr: WEEKDAY,
      existingBookings: [
        { date: WEEKDAY, timeSlot: '13:00 - 14:30', status: 'confirmed' },
        { date: WEEKDAY, timeSlot: '16:30 - 18:30', status: 'confirmed' },
      ],
    });
    expect(res.afternoonFull).toBe(true);
    expect(res.afternoonSlots).toHaveLength(0);
  });

  it('validateSlotSelection chấp nhận giờ check-in trong khoảng hợp lệ và chặn giờ ngoài khoảng / trùng', () => {
    const existing = [{ date: WEEKDAY, timeSlot: '09:45', status: 'confirmed' }];
    expect(
      validateSlotSelection({ dateStr: WEEKDAY, timeSlot: '09:00', existingBookings: existing }).valid
    ).toBe(false);
    expect(
      validateSlotSelection({ dateStr: WEEKDAY, timeSlot: '09:45', existingBookings: [] }).valid
    ).toBe(true);
    expect(
      validateSlotSelection({ dateStr: WEEKDAY, timeSlot: '11:00', existingBookings: [] }).valid
    ).toBe(false);
    expect(
      validateSlotSelection({ dateStr: WEEKDAY, timeSlot: '15:15', existingBookings: existing }).valid
    ).toBe(true);

    const withSlot2 = [{ date: WEEKDAY, timeSlot: '17:00', status: 'confirmed' }];
    expect(
      validateSlotSelection({ dateStr: WEEKDAY, timeSlot: '15:00', existingBookings: withSlot2 }).valid
    ).toBe(false);
    expect(
      validateSlotSelection({ dateStr: WEEKDAY, timeSlot: '14:00', existingBookings: withSlot2 }).valid
    ).toBe(true);
  });

  it('Khóa lịch nhiều ngày bằng 1 dòng duy nhất (01/05 10:00 -> 03/05 20:00, duration 3480 phút)', () => {
    const existing = [
      { date: '2026-05-01', timeSlot: '10:00', duration: '3480 phút', status: 'confirmed' },
    ];
    for (const d of ['2026-05-01', '2026-05-02', '2026-05-03']) {
      const res = getAvailableSlots({ dateStr: d, existingBookings: existing });
      expect(res.morningFull).toBe(true);
      expect(res.afternoonFull).toBe(true);
      expect(res.allSlots).toHaveLength(0);
    }

    // 2026-05-04 is Monday (locked by Monday rule); 2026-05-05 (Tuesday) is open again
    const tue = getAvailableSlots({ dateStr: '2026-05-05', existingBookings: existing });
    expect(tue.morningFull).toBe(false);
    expect(tue.afternoonFull).toBe(false);
    expect(tue.allSlots.length).toBeGreaterThan(0);
  });

  it('Khóa cả sáng và chiều trong 1 ngày bằng 1 dòng (10:00, duration 600 phút -> 20:00)', () => {
    const existing = [
      { date: WEEKDAY, timeSlot: '10:00', duration: '600 phút', status: 'confirmed' },
    ];
    const res = getAvailableSlots({ dateStr: WEEKDAY, existingBookings: existing });
    expect(res.morningFull).toBe(true);
    expect(res.afternoonFull).toBe(true);
    expect(res.allSlots).toHaveLength(0);
  });

  it('Khóa nhiều ngày kết thúc sớm ở ngày cuối (15:00) -> sáng kín, chiều 2 (16:30 - 18:30) vẫn mở', () => {
    const existing = [
      { date: '2026-05-06', timeSlot: '10:00', duration: '1740 phút', status: 'confirmed' },
    ];
    const day2 = getAvailableSlots({ dateStr: '2026-05-07', existingBookings: existing });
    expect(day2.morningFull).toBe(true);
    expect(day2.afternoonFull).toBe(false);
    expect(day2.afternoonSlots).toHaveLength(1);
    expect(day2.afternoonSlots[0].id).toBe('16:30 - 18:30');
  });
});
