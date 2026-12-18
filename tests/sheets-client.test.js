import { describe, it, expect } from 'vitest';
import { findNextEmptyRow } from '../api/_lib/sheets-client.js';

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
