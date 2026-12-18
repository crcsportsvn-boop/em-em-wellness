import { describe, it, expect, afterEach } from 'vitest';
import { isSyncAuthorized, parseSheetNumber, sanitizeSheetCell, validateBookingPayload } from '../api/_lib/security.js';
import { isValidCalendarDate } from '../lib/booking-slots.js';

describe('API Security & Validation', () => {
  it('sanitizeSheetCell chống Google Sheets formula injection (=, +, -, @)', () => {
    expect(sanitizeSheetCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(sanitizeSheetCell('+cmd|"/C calc"!A0')).toBe('\'+cmd|"/C calc"!A0');
    expect(sanitizeSheetCell('-1+1')).toBe("'-1+1");
    expect(sanitizeSheetCell('@IMPORTXML()')).toBe("'@IMPORTXML()");
    expect(sanitizeSheetCell('Minh Nguyễn')).toBe('Minh Nguyễn');
  });

  it('validateBookingPayload bắt buộc healthConfirmed === true', () => {
    const res = validateBookingPayload({
      date: '2026-05-06',
      timeSlot: '09:00 - 10:30',
      service: 'Trị Liệu Thân Trên',
      customerName: 'Minh Nguyễn',
      customerPhone: '0909245911',
      healthConfirmed: false,
    });
    expect(res.valid).toBe(false);
    expect(res.error).toContain('Vui lòng xác nhận điều kiện sức khỏe trước khi đặt chỗ');
  });

  it('validateBookingPayload chặn số điện thoại và ngày không hợp lệ', () => {
    expect(
      validateBookingPayload({
        date: '06-05-2026',
        timeSlot: '09:00 - 10:30',
        service: 'Trị Liệu Thân Trên',
        customerName: 'Minh',
        customerPhone: '0909245911',
        healthConfirmed: true,
      }).valid
    ).toBe(false);

    expect(
      validateBookingPayload({
        date: '2026-05-06',
        timeSlot: '09:00 - 10:30',
        service: 'Trị Liệu Thân Trên',
        customerName: 'Minh',
        customerPhone: '12345',
        healthConfirmed: true,
      }).valid
    ).toBe(false);
  });

  it('validateBookingPayload chấp nhận payload hợp lệ', () => {
    const res = validateBookingPayload({
      date: '2026-05-06',
      timeSlot: '09:00 - 10:30',
      service: 'Trị Liệu Thân Trên',
      customerName: 'Minh Nguyễn',
      customerPhone: '0909 245 911',
      note: 'Mỏi cổ vai gáy',
      healthConfirmed: true,
    });
    expect(res.valid).toBe(true);
    expect(res.data.customerPhone).toBe('0909245911');
  });

  it('chặn ngày không tồn tại trên lịch (2026-02-31, 2026-13-01) và chấp nhận năm nhuận', () => {
    expect(isValidCalendarDate('2026-02-31')).toBe(false);
    expect(isValidCalendarDate('2026-02-29')).toBe(false);
    expect(isValidCalendarDate('2026-13-01')).toBe(false);
    expect(isValidCalendarDate('2028-02-29')).toBe(true);

    expect(
      validateBookingPayload({
        date: '2026-02-31',
        timeSlot: '09:00 - 10:30',
        service: 'Trị Liệu Thân Trên',
        customerName: 'Minh',
        customerPhone: '0909245911',
        healthConfirmed: true,
      }).valid
    ).toBe(false);
  });

  it('parseSheetNumber xử lý đúng dấu phẩy thập phân vi_VN (12,5 -> 12.5)', () => {
    expect(parseSheetNumber('12,5')).toBe(12.5);
    expect(parseSheetNumber('10%')).toBe(10);
    expect(parseSheetNumber('0')).toBe(0);
    expect(parseSheetNumber('')).toBe(0);
  });

  describe('anti-bot & sync auth', () => {
    const originalSyncSecret = process.env.SYNC_SECRET;

    afterEach(() => {
      if (originalSyncSecret === undefined) {
        delete process.env.SYNC_SECRET;
      } else {
        process.env.SYNC_SECRET = originalSyncSecret;
      }
    });

    it('validateBookingPayload chặn bot điền honeypot hoặc gửi quá nhanh (<1.5s)', () => {
      const base = {
        date: '2026-12-20',
        timeSlot: '09:00 - 10:30',
        service: 'Trị Liệu Thân Trên',
        customerName: 'Minh Nguyễn',
        customerPhone: '0909245911',
        healthConfirmed: true,
      };
      expect(validateBookingPayload({ ...base, website: 'https://spam.bot' }).valid).toBe(false);
      expect(validateBookingPayload({ ...base, formOpenedAt: Date.now() - 200 }).valid).toBe(false);
      expect(validateBookingPayload({ ...base, formOpenedAt: Date.now() - 5000 }).valid).toBe(true);
    });

    it('isSyncAuthorized cho phép khi chưa đặt SYNC_SECRET và kiểm tra đúng secret khi đã đặt', () => {
      delete process.env.SYNC_SECRET;
      expect(isSyncAuthorized({ headers: {}, query: {} })).toBe(true);

      process.env.SYNC_SECRET = 'super-secret-123';
      expect(isSyncAuthorized({ headers: {}, query: {} })).toBe(false);
      expect(isSyncAuthorized({ headers: { 'x-sync-secret': 'wrong' }, query: {} })).toBe(false);
      expect(isSyncAuthorized({ headers: { 'x-sync-secret': 'super-secret-123' }, query: {} })).toBe(true);
      expect(isSyncAuthorized({ headers: {}, query: { secret: 'super-secret-123' } })).toBe(true);
    });
  });
});
