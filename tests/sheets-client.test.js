import { describe, it, expect } from 'vitest';
import { findNextEmptyRow } from '../api/_lib/sheets-client.js';
import {
  buildEventDescription,
  extractPhoneFromDescription,
  isPreviouslySyncedOrphan,
} from '../api/_lib/sync-engine.js';

describe('findNextEmptyRow', () => {
  it('trả về hàng 2 khi sheet trống hoặc chỉ có dòng tiêu đề', () => {
    expect(findNextEmptyRow([])).toBe(2);
    expect(findNextEmptyRow(null)).toBe(2);
    expect(findNextEmptyRow([['Booking_ID', 'Date', 'Time_Slot']])).toBe(2);
  });

  it('trả về hàng 10 khi có tiêu đề và 8 dòng dữ liệu (hàng 2 đến hàng 9)', () => {
    const rows = [
      ['Booking_ID', 'Date', 'Time_Slot'],
      ...Array.from({ length: 8 }, (_, idx) => [`EM-${idx + 1}`, '2026-12-18', '09:00']),
    ];
    expect(findNextEmptyRow(rows)).toBe(10);
  });

  it('bỏ qua các dòng trống hoặc chỉ có khoảng trắng ở cuối bảng (ví dụ kéo dài tới hàng 1000)', () => {
    const rows = [
      ['Booking_ID', 'Date', 'Time_Slot'],
      ...Array.from({ length: 8 }, (_, idx) => [`EM-${idx + 1}`, '2026-12-18', '09:00']),
      ...Array.from({ length: 991 }, () => ['', '   ', null]),
    ];
    expect(findNextEmptyRow(rows)).toBe(10);
  });

  it('nhận diện dòng có dữ liệu ở cột B hoặc C ngay cả khi thiếu Booking_ID ở cột A', () => {
    const rows = [
      ['Booking_ID', 'Date', 'Time_Slot'],
      ['EM-1', '2026-12-18', '09:00'],
      ['', '2026-12-19', '10:00'],
      ['', '', ''],
    ];
    expect(findNextEmptyRow(rows)).toBe(4);
  });

  it('trả về hàng trống đầu tiên (hàng 10) ngay cả khi có dữ liệu cũ ở hàng 1000/1001', () => {
    const rows = [
      ['Booking_ID', 'Date', 'Time_Slot'],
      ...Array.from({ length: 8 }, (_, idx) => [`EM-${idx + 1}`, '2026-12-18', '09:00']),
      ...Array.from({ length: 990 }, () => ['', '', '']),
      ['EM-OLD', '2026-12-01', '14:00'],
    ];
    expect(findNextEmptyRow(rows)).toBe(10);
  });
});

describe('isPreviouslySyncedOrphan', () => {
  it('trả về false khi sự kiện được nhân bản từ sự kiện có Mã đặt chỗ còn trên Sheet', () => {
    const result = isPreviouslySyncedOrphan({
      evId: 'new-copy-id',
      ev: {
        extendedProperties: { private: { ememSynced: '1' } },
        creator: { email: 'user@gmail.com' },
      },
      descBookingId: 'EM-20261221-ABCD',
      knownBookingIds: new Set(['EM-20261221-ABCD']),
    });
    expect(result).toBe(false);
  });

  it('trả về false khi sự kiện được nhân bản mang ememEventId của sự kiện gốc', () => {
    const result = isPreviouslySyncedOrphan({
      evId: 'new-copy-id',
      ev: {
        extendedProperties: { private: { ememSynced: '1', ememEventId: 'original-id' } },
        creator: { email: 'user@gmail.com' },
      },
      descBookingId: null,
      knownBookingIds: new Set(),
    });
    expect(result).toBe(false);
  });

  it('trả về true khi sự kiện đã đồng bộ trước đó bị xóa dòng khỏi Sheet', () => {
    const result = isPreviouslySyncedOrphan({
      evId: 'original-id',
      ev: {
        extendedProperties: { private: { ememSynced: '1', ememEventId: 'original-id' } },
        creator: { email: 'user@gmail.com' },
      },
      descBookingId: 'EM-DELETED',
      knownBookingIds: new Set(['EM-OTHER']),
    });
    expect(result).toBe(true);
  });

  it('trả về true khi sự kiện bản sao đã từng sync (ememEventId === evId) bị xóa dòng khỏi Sheet dù mô tả vẫn chứa Mã đặt chỗ của sự kiện gốc', () => {
    const result = isPreviouslySyncedOrphan({
      evId: 'tuesday-copy-id',
      ev: {
        extendedProperties: { private: { ememSynced: '1', ememEventId: 'tuesday-copy-id' } },
        creator: { email: 'user@gmail.com' },
      },
      descBookingId: 'EM-MONDAY',
      knownBookingIds: new Set(['EM-MONDAY']),
    });
    expect(result).toBe(true);
  });
});

describe('buildEventDescription', () => {
  it('thay đổi mô tả khi sửa số điện thoại hoặc ghi chú trên Sheet', () => {
    const base = {
      bookingId: 'EM-20261221-ABCD',
      customerName: 'Minh Nguyễn',
      customerPhone: '0909000111',
      service: 'Trị Liệu Thân Trên',
      duration: '70 phút',
      finalPrice: 450000,
      healthConfirmed: 'YES',
      note: 'Không đau vai',
    };
    const initial = buildEventDescription(base);
    const phoneChanged = buildEventDescription({ ...base, customerPhone: '0909000222' });
    const noteChanged = buildEventDescription({ ...base, note: 'Đau nhẹ vùng cổ' });

    expect(phoneChanged).not.toBe(initial);
    expect(noteChanged).not.toBe(initial);
  });
});

describe('extractPhoneFromDescription', () => {
  it('trích xuất số điện thoại từ mô tả sự kiện được sao chép', () => {
    const desc = [
      'Mã đặt chỗ: EM-20261221-ABCD',
      'Khách hàng: Minh Nguyễn',
      'Số điện thoại: 0909245911',
      'Dịch vụ: Trị Liệu Thân Trên (70 phút)',
    ].join('\n');
    expect(extractPhoneFromDescription(desc)).toBe('0909245911');
  });

  it('trích xuất và chuẩn hóa số điện thoại viết có khoảng trắng hoặc dấu chấm', () => {
    expect(extractPhoneFromDescription('Khách quen - SĐT: 0909 245 911')).toBe('0909245911');
  });

  it('trả về chuỗi rỗng khi mô tả không có số điện thoại', () => {
    expect(extractPhoneFromDescription('Khách đặt trực tiếp tại quầy')).toBe('');
  });
});
