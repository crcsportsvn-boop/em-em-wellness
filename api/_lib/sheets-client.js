/**
 * Zero-dependency Google Sheets REST v4 client using Service Account JWT (RS256).
 * Required Vercel Environment Variables:
 * - GOOGLE_SERVICE_ACCOUNT_EMAIL
 * - GOOGLE_PRIVATE_KEY (with \n newlines)
 * - GOOGLE_SHEET_ID (default: 1mDYbY3Hycci2YFlhWNFJDqYaGQbyt3WVBKJhGIWvqS0)
 */

import crypto from 'node:crypto';

const DEFAULT_SHEET_ID = '1mDYbY3Hycci2YFlhWNFJDqYaGQbyt3WVBKJhGIWvqS0';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SHEETS_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const CALENDAR_BASE = 'https://www.googleapis.com/calendar/v3/calendars';
const GOOGLE_SCOPES =
  'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/calendar.events';

let cachedToken = null;
let cachedTokenExp = 0;

function getServiceAccountCredentials() {
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed?.client_email && parsed?.private_key) {
        return {
          email: parsed.client_email,
          privateKey: String(parsed.private_key).replace(/\\n/g, '\n'),
        };
      }
    } catch {
      // Fallback to individual env vars below
    }
  }

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = (process.env.GOOGLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
  if (email && privateKey) {
    return { email, privateKey };
  }
  return null;
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

export function isSheetsConfigured() {
  return Boolean(getServiceAccountCredentials());
}

export function isCalendarConfigured() {
  return Boolean(getServiceAccountCredentials() && process.env.GOOGLE_CALENDAR_ID);
}

export function getSheetId() {
  return process.env.GOOGLE_SHEET_ID || DEFAULT_SHEET_ID;
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedTokenExp - 60 > now) {
    return cachedToken;
  }

  const creds = getServiceAccountCredentials();
  if (!creds) {
    throw new Error('Google Service Account credentials are not configured');
  }
  const { email, privateKey: rawKey } = creds;

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: email,
      scope: GOOGLE_SCOPES,
      aud: TOKEN_URL,
      exp: now + 3600,
      iat: now,
    })
  );

  const signatureInput = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signatureInput);
  const signature = signer
    .sign(rawKey, 'base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const jwt = `${signatureInput}.${signature}`;

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google OAuth failed (${res.status}): ${errText}`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  cachedTokenExp = now + (data.expires_in || 3600);
  return cachedToken;
}

export async function readRange(range) {
  const token = await getAccessToken();
  const sheetId = getSheetId();
  const url = `${SHEETS_BASE}/${sheetId}/values/${encodeURIComponent(range)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Sheets readRange failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.values || [];
}

/**
 * Returns the 1-based row index of the first empty row starting from row 2
 * (preserves header row 1 and skips any stray rows at the bottom of the sheet).
 */
export function findNextEmptyRow(rows) {
  if (!Array.isArray(rows) || rows.length <= 1) return 2;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const hasValue =
      Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '');
    if (!hasValue) {
      return i + 1;
    }
  }
  return Math.max(rows.length + 1, 2);
}

export async function appendRow(range, rowValues) {
  const match = String(range || '').match(/^([^!]+)!([A-Z]+):([A-Z]+)$/i);
  if (match) {
    const [, sheetName, startCol, endCol] = match;
    const probeRange =
      startCol.toUpperCase() === 'A'
        ? `${sheetName}!A:C`
        : `${sheetName}!${startCol}:${startCol}`;
    const existingRows = await readRange(probeRange);
    const nextRow = findNextEmptyRow(existingRows);
    try {
      return await updateRange(`${sheetName}!${startCol}${nextRow}:${endCol}${nextRow}`, [rowValues]);
    } catch (err) {
      const msg = String(err?.message || '');
      if (!/exceeds grid limits|Unable to parse range/i.test(msg)) {
        throw err;
      }
      // Fall through to :append when the sheet grid is genuinely full
    }
  }

  const token = await getAccessToken();
  const sheetId = getSheetId();
  const url = `${SHEETS_BASE}/${sheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ values: [rowValues] }),
  });
  if (!res.ok) {
    throw new Error(`Sheets appendRow failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

export async function updateRange(range, values) {
  const token = await getAccessToken();
  const sheetId = getSheetId();
  const url = `${SHEETS_BASE}/${sheetId}/values/${encodeURIComponent(range)}?valueInputOption=USER_ENTERED`;
  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ values }),
  });
  if (!res.ok) {
    throw new Error(`Sheets updateRange failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

function formatTimeIsoOffset(date, totalMinutes) {
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${date}T${hh}:${mm}:00+07:00`;
}

export async function createCalendarEvent({ summary, description, date, startMinutes, endMinutes }) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!calendarId) return null;

  const token = await getAccessToken();
  const url = `${CALENDAR_BASE}/${encodeURIComponent(calendarId)}/events`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary,
      description,
      start: {
        dateTime: formatTimeIsoOffset(date, startMinutes),
        timeZone: 'Asia/Ho_Chi_Minh',
      },
      end: {
        dateTime: formatTimeIsoOffset(date, endMinutes),
        timeZone: 'Asia/Ho_Chi_Minh',
      },
      extendedProperties: {
        private: {
          ememSynced: '1',
        },
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Calendar createEvent failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

export async function listCalendarEvents({ timeMin, timeMax }) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!calendarId) return [];

  const token = await getAccessToken();
  const params = new URLSearchParams({
    singleEvents: 'true',
    showDeleted: 'false',
    maxResults: '250',
  });
  if (timeMin) params.set('timeMin', timeMin);
  if (timeMax) params.set('timeMax', timeMax);

  const url = `${CALENDAR_BASE}/${encodeURIComponent(calendarId)}/events?${params.toString()}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Calendar listEvents failed (${res.status}): ${await res.text()}`);
  }
  const data = await res.json();
  return data.items || [];
}

export async function deleteCalendarEvent(eventId) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!calendarId || !eventId) return false;

  const token = await getAccessToken();
  const url = `${CALENDAR_BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404 || res.status === 410) {
    return true;
  }
  if (!res.ok) {
    throw new Error(`Calendar deleteEvent failed (${res.status}): ${await res.text()}`);
  }
  return true;
}

export async function markCalendarEventSynced(eventId) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!calendarId || !eventId) return false;

  const token = await getAccessToken();
  const url = `${CALENDAR_BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      extendedProperties: {
        private: {
          ememSynced: '1',
          ememEventId: eventId,
        },
      },
    }),
  });
  return res.ok;
}

export async function updateCalendarEvent(eventId, { summary, description, date, startMinutes, endMinutes }) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!calendarId || !eventId) return null;

  const token = await getAccessToken();
  const url = `${CALENDAR_BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary,
      description,
      start: {
        dateTime: formatTimeIsoOffset(date, startMinutes),
        timeZone: 'Asia/Ho_Chi_Minh',
      },
      end: {
        dateTime: formatTimeIsoOffset(date, endMinutes),
        timeZone: 'Asia/Ho_Chi_Minh',
      },
      extendedProperties: {
        private: {
          ememSynced: '1',
          ememEventId: eventId,
        },
      },
    }),
  });
  if (!res.ok) {
    throw new Error(`Calendar updateEvent failed (${res.status}): ${await res.text()}`);
  }
  return res.json();
}

export async function getCalendarEventStatus(eventId) {
  const calendarId = process.env.GOOGLE_CALENDAR_ID;
  if (!calendarId || !eventId) return 'not_found';

  const token = await getAccessToken();
  const url = `${CALENDAR_BASE}/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404 || res.status === 410) {
    return 'not_found';
  }
  if (!res.ok) {
    return 'unknown';
  }
  const data = await res.json();
  return data?.status === 'cancelled' ? 'cancelled' : 'confirmed';
}
