import { CsvParseResult, ParsedCsvStudentRow } from '../types/academic';
import { normalizeTimeToHHMM } from './time-utils';

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseLevel(raw: string): number | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^level\s*/i, '').replace(/^l\s*/i, '');
  const num = Number(cleaned);
  if (!Number.isInteger(num) || num < 1 || num > 14) return null;
  return num;
}

export const SAMPLE_STUDENTS_CSV = `admission_no,full_name,level,preferred_time,guardian_contact,notes
READ-101,Zayd Ibn Harith,1,06:30 AM,+91-98450-11001,Morning beginner
READ-102,Mariam Siddiqui,1,06:30 AM,+91-98450-11002,
READ-103,Umar Farooq,1,07:15 AM,+91-98450-11003,Can merge with 6:30 AM if needed
READ-104,Hafsa Bint Umar,3,07:30 PM,+91-98450-11004,Evening slot
READ-105,Ibrahim Khalil,3,08:15 PM,+91-98450-11005,Evening slot
READ-106,Sumayyah Noor,5,10:30 AM,+91-98450-11006,Daytime Zone B
READ-107,Hamza Tariq,5,11:15 AM,+91-98450-11007,Daytime Zone B`;

/**
 * Parses a student CSV string into validated rows and row-level errors.
 * Flexible column matching for name, level, preferred_time, admission_no, guardian_contact, notes.
 */
export function parseStudentsCsv(csvText: string): CsvParseResult {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { validRows: [], errors: [{ rowNumber: 1, raw: '', message: 'CSV is empty.' }] };
  }

  const firstRowCols = splitCsvLine(lines[0]).map(normalizeHeader);
  const hasHeader =
    firstRowCols.some((h) => ['fullname', 'name', 'studentname', 'student'].includes(h)) ||
    firstRowCols.some((h) => ['level', 'grade'].includes(h));

  let startIndex = 0;
  let idxName = 0;
  let idxLevel = 1;
  let idxTime = 2;
  let idxAdmission = -1;
  let idxContact = -1;
  let idxNotes = -1;

  if (hasHeader) {
    startIndex = 1;
    idxName = firstRowCols.findIndex((h) =>
      ['fullname', 'name', 'studentname', 'student'].includes(h)
    );
    idxLevel = firstRowCols.findIndex((h) => ['level', 'grade', 'classlevel'].includes(h));
    idxTime = firstRowCols.findIndex((h) =>
      ['preferredtime', 'time', 'timeslot', 'isttime', 'slot'].includes(h)
    );
    idxAdmission = firstRowCols.findIndex((h) =>
      ['admissionno', 'admissionid', 'regno', 'studentid', 'rollno'].includes(h)
    );
    idxContact = firstRowCols.findIndex((h) =>
      ['guardiancontact', 'contact', 'phone', 'mobile', 'parentphone'].includes(h)
    );
    idxNotes = firstRowCols.findIndex((h) => ['notes', 'remarks', 'note'].includes(h));

    if (idxName === -1 || idxLevel === -1 || idxTime === -1) {
      return {
        validRows: [],
        errors: [
          {
            rowNumber: 1,
            raw: lines[0],
            message:
              'CSV header must include columns for name (full_name/name), level (1-14), and preferred_time.',
          },
        ],
      };
    }
  }

  const validRows: ParsedCsvStudentRow[] = [];
  const errors: { rowNumber: number; raw: string; message: string }[] = [];

  for (let i = startIndex; i < lines.length; i++) {
    const rowNumber = i + 1;
    const cols = splitCsvLine(lines[i]);
    const fullName = (cols[idxName] ?? '').trim();
    const level = parseLevel(cols[idxLevel] ?? '');
    const preferredTime = normalizeTimeToHHMM(cols[idxTime] ?? '');

    if (!fullName) {
      errors.push({ rowNumber, raw: lines[i], message: 'Missing student name.' });
      continue;
    }
    if (level === null) {
      errors.push({
        rowNumber,
        raw: lines[i],
        message: `Invalid level "${cols[idxLevel] ?? ''}" (must be 1–14).`,
      });
      continue;
    }
    if (!preferredTime) {
      errors.push({
        rowNumber,
        raw: lines[i],
        message: `Invalid preferred_time "${cols[idxTime] ?? ''}" (e.g. 07:30 PM or 19:30).`,
      });
      continue;
    }

    validRows.push({
      rowNumber,
      admissionNo: idxAdmission >= 0 ? cols[idxAdmission]?.trim() || null : null,
      fullName,
      level,
      preferredTime,
      guardianContact: idxContact >= 0 ? cols[idxContact]?.trim() || null : null,
      notes: idxNotes >= 0 ? cols[idxNotes]?.trim() || null : null,
    });
  }

  return { validRows, errors };
}
