/**
 * Security utilities for Êm Êm Wellness Vercel Serverless API
 * - CORS allowlist
 * - Formula injection protection for Google Sheets
 * - Input validation & sanitization
 * - Lightweight per-instance IP rate limiter
 */

import crypto from 'node:crypto';
import { isValidCalendarDate } from '../../lib/booking-slots.js';

const ALLOWED_ORIGINS = new Set([
  'https://emem.vn',
  'https://www.emem.vn',
  'https://em-em-wellness.vercel.app',
  'https://ememwellness.com',
  'https://www.ememwellness.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_REQUESTS = 15;

export function applySecurityHeaders(req, res) {
  const origin = req.headers?.origin || '';
  if (ALLOWED_ORIGINS.has(origin) || /^https:\/\/em-em-wellness-[a-z0-9-]+\.vercel\.app$/.test(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Sync-Secret');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
}

export function checkRateLimit(req) {
  const ip =
    (req.headers?.['x-forwarded-for'] || '').split(',')[0].trim() ||
    req.socket?.remoteAddress ||
    'unknown';
  const now = Date.now();
  if (rateLimitStore.size > 500) {
    for (const [key, val] of rateLimitStore.entries()) {
      if (now - val.windowStart > RATE_LIMIT_WINDOW_MS) {
        rateLimitStore.delete(key);
      }
    }
  }
  const entry = rateLimitStore.get(ip);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    rateLimitStore.set(ip, { windowStart: now, count: 1 });
    return { allowed: true };
  }

  entry.count += 1;
  if (entry.count > RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, retryAfterSec: Math.ceil((RATE_LIMIT_WINDOW_MS - (now - entry.windowStart)) / 1000) };
  }
  return { allowed: true };
}

/**
 * Prevent CSV / Google Sheets formula injection (=, +, -, @, tab, CR)
 * and strip control characters.
 */
export function sanitizeSheetCell(value, maxLen = 200) {
  let str = String(value ?? '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, maxLen);

  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return str;
}

/**
 * Parse numeric values from Google Sheets (supports vi_VN decimal comma, e.g. "12,5" -> 12.5).
 */
export function parseSheetNumber(value) {
  const normalized = String(value ?? '0')
    .trim()
    .replace(',', '.')
    .replace(/[^\d.]/g, '');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : 0;
}

export function isSyncAuthorized(req) {
  const expected = process.env.SYNC_SECRET;
  if (!expected) return true;

  const provided = String(req.headers?.['x-sync-secret'] || req.query?.secret || '');
  const a = Buffer.from(provided);
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function verifyTurnstileToken(token, ip) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return { ok: true, skipped: true };
  if (!token || typeof token !== 'string') {
    if (process.env.TURNSTILE_STRICT === 'true') {
      return { ok: false };
    }
    return { ok: true, skipped: true };
  }

  const body = new URLSearchParams({ secret, response: token });
  if (ip && ip !== 'unknown') body.set('remoteip', ip);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!res.ok) return { ok: false };
  const data = await res.json();
  return { ok: Boolean(data?.success) };
}

export function validateBookingPayload(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Invalid request body' };
  }

  if (String(body.website || '').trim() !== '') {
    return { valid: false, error: 'Yêu cầu đặt lịch không hợp lệ.' };
  }
  if (
    typeof body.formOpenedAt === 'number' &&
    Number.isFinite(body.formOpenedAt) &&
    Date.now() - body.formOpenedAt < 1500
  ) {
    return { valid: false, error: 'Bạn thao tác quá nhanh. Vui lòng kiểm tra lại thông tin và thử lại.' };
  }

  const date = String(body.date || '').trim();
  const timeSlot = String(body.timeSlot || '').trim();
  const service = String(body.service || '').trim();
  const customerName = String(body.customerName || '').trim();
  const customerPhone = String(body.customerPhone || '').replace(/[\s.-]/g, '');
  const note = String(body.note || '').trim();
  const healthConfirmed = body.healthConfirmed === true;

  if (!isValidCalendarDate(date)) {
    return { valid: false, error: 'Ngày hẹn không hợp lệ (YYYY-MM-DD).' };
  }
  if (!timeSlot || timeSlot.length > 30) {
    return { valid: false, error: 'Khung giờ không hợp lệ.' };
  }
  if (!service || service.length > 100) {
    return { valid: false, error: 'Dịch vụ không hợp lệ.' };
  }
  if (customerName.length < 2 || customerName.length > 80) {
    return { valid: false, error: 'Vui lòng nhập họ tên hợp lệ (2-80 ký tự).' };
  }
  if (!/^(0|\+84)\d{8,10}$/.test(customerPhone)) {
    return { valid: false, error: 'Số điện thoại không hợp lệ.' };
  }
  if (!healthConfirmed) {
    return { valid: false, error: 'Vui lòng xác nhận điều kiện sức khỏe trước khi đặt chỗ' };
  }

  return {
    valid: true,
    data: {
      date,
      timeSlot,
      service: sanitizeSheetCell(service, 100),
      customerName: sanitizeSheetCell(customerName, 80),
      customerPhone: sanitizeSheetCell(customerPhone, 20),
      note: sanitizeSheetCell(note, 300),
      healthConfirmed: true,
    },
  };
}
