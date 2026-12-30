import { TimeZoneCode, UnavailableTimeRange } from '../types/academic';

export const LEVELS = Array.from({ length: 14 }, (_, i) => i + 1);

export const ZONE_METADATA: Record<
  TimeZoneCode,
  {
    code: TimeZoneCode;
    label: string;
    shortLabel: string;
    rangeLabel: string;
    badgeClass: string;
    bgClass: string;
    borderClass: string;
  }
> = {
  A: {
    code: 'A',
    label: 'Zone A — Morning',
    shortLabel: 'Morning (A)',
    rangeLabel: '06:00 AM – 09:00 AM IST',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    bgClass: 'bg-amber-50/70',
    borderClass: 'border-amber-200',
  },
  B: {
    code: 'B',
    label: 'Zone B — Daytime',
    shortLabel: 'Daytime (B)',
    rangeLabel: '10:00 AM – 05:00 PM IST',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    bgClass: 'bg-sky-50/70',
    borderClass: 'border-sky-200',
  },
  C: {
    code: 'C',
    label: 'Zone C — Evening / Night',
    shortLabel: 'Evening (C)',
    rangeLabel: 'After 05:00 PM IST',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    bgClass: 'bg-indigo-50/70',
    borderClass: 'border-indigo-200',
  },
};

/**
 * Normalizes various time inputs ("7:30 PM", "19:30", "19:30:00", "06:00 AM", "6:00am")
 * into canonical 24-hour "HH:MM" string. Returns null if invalid.
 */
export function normalizeTimeToHHMM(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, ' ');

  // Match 12-hour format e.g. "7:30 PM", "06:00AM", "12:15 pm"
  const match12 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
  if (match12) {
    let hours = Number(match12[1]);
    const minutes = Number(match12[2]);
    const period = match12[3];
    if (hours < 1 || hours > 12 || minutes < 0 || minutes > 59) return null;
    if (period === 'AM') {
      if (hours === 12) hours = 0;
    } else {
      if (hours !== 12) hours += 12;
    }
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  // Match 24-hour format e.g. "06:00", "19:30", "7:00", "17:00:00"
  const match24 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    const hours = Number(match24[1]);
    const minutes = Number(match24[2]);
    if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }

  return null;
}

/**
 * Converts "HH:MM" (or "HH:MM:SS") to minutes since midnight [0..1439].
 */
export function timeToMinutes(timeStr: string): number {
  const normalized = normalizeTimeToHHMM(timeStr);
  if (!normalized) return 0;
  const [h, m] = normalized.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Formats "HH:MM" into readable 12-hour IST string, e.g. "07:30 PM".
 */
export function formatTime12h(timeStr: string): string {
  const normalized = normalizeTimeToHHMM(timeStr);
  if (!normalized) return timeStr;
  const [h, m] = normalized.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Determines IST Time Zone:
 * - Zone A: 06:00 AM to 09:59 AM (covers 06:00 - 09:00 AM morning slots)
 * - Zone B: 10:00 AM to 05:00 PM (10:00 - 17:00 inclusive)
 * - Zone C: All other evening/night hours (> 17:00 or < 06:00)
 */
export function getZoneFromTime(timeStr: string): TimeZoneCode {
  const mins = timeToMinutes(timeStr);
  if (mins >= 6 * 60 && mins < 10 * 60) return 'A';
  if (mins >= 10 * 60 && mins <= 17 * 60) return 'B';
  return 'C';
}

/**
 * Validates and normalizes a From–To unavailable time range.
 * Ensures both times are valid and To Time is not earlier than From Time.
 */
export function validateTimeRange(
  fromRaw: string,
  toRaw: string
):
  | { valid: true; range: UnavailableTimeRange }
  | { valid: false; error: string } {
  const from = normalizeTimeToHHMM(fromRaw);
  const to = normalizeTimeToHHMM(toRaw);

  if (!from || !to) {
    return { valid: false, error: 'Please enter valid From and To times.' };
  }

  if (timeToMinutes(to) < timeToMinutes(from)) {
    return {
      valid: false,
      error: 'To Time cannot be earlier than From Time.',
    };
  }

  return { valid: true, range: { from, to } };
}

/**
 * Checks whether `timeSlot` falls within `[range.from, range.to]` inclusive.
 */
export function isTimeInRange(
  timeSlot: string,
  range: UnavailableTimeRange
): boolean {
  const normSlot = normalizeTimeToHHMM(timeSlot);
  const normFrom = normalizeTimeToHHMM(range.from);
  const normTo = normalizeTimeToHHMM(range.to);
  if (!normSlot || !normFrom || !normTo) return false;

  const slotMins = timeToMinutes(normSlot);
  const fromMins = timeToMinutes(normFrom);
  const toMins = timeToMinutes(normTo);
  if (toMins < fromMins) return false;

  return slotMins >= fromMins && slotMins <= toMins;
}

/**
 * Formats an UnavailableTimeRange as "06:00 AM – 12:00 PM".
 */
export function formatTimeRange12h(range: UnavailableTimeRange): string {
  return `${formatTime12h(range.from)} – ${formatTime12h(range.to)}`;
}

/**
 * Formats the duration of a valid UnavailableTimeRange, e.g. "6h" or "4h 30m".
 */
export function formatRangeDuration(range: UnavailableTimeRange): string {
  const from = normalizeTimeToHHMM(range.from);
  const to = normalizeTimeToHHMM(range.to);
  if (!from || !to) return '';
  const diff = timeToMinutes(to) - timeToMinutes(from);
  if (diff < 0) return '';
  if (diff === 0) return 'Exact slot';
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}
