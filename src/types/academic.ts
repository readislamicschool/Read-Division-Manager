export type TimeZoneCode = 'A' | 'B' | 'C';

export interface UnavailableTimeRange {
  from: string; // Canonical "HH:MM" 24-hour IST
  to: string; // Canonical "HH:MM" 24-hour IST
}

export interface Teacher {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  specialization: string | null;
  maxDivisions: number;
  unavailableTimes: string[]; // Canonical "HH:MM" IST slots when teacher cannot teach
  unavailableRanges: UnavailableTimeRange[]; // Canonical "HH:MM"-"HH:MM" IST unavailable intervals
  isActive: boolean;
  createdAt: string;
}

export interface Division {
  id: string;
  level: number; // 1..14
  zone: TimeZoneCode;
  timeSlot: string; // Canonical "HH:MM" 24-hour IST
  code: string; // e.g. "CA", "CB", "CA2"
  parallelIndex: number; // 1, 2, 3...
  teacherId: string | null;
  maxCapacity: number; // max 10
  notes: string | null;
  createdAt: string;
}

export interface Student {
  id: string;
  admissionNo: string | null;
  fullName: string;
  level: number; // 1..14
  preferredTime: string; // Canonical "HH:MM" 24-hour IST
  preferredZone: TimeZoneCode;
  divisionId: string | null;
  guardianContact: string | null;
  notes: string | null;
  createdAt: string;
}

export interface DivisionWithMeta extends Division {
  students: Student[];
  studentCount: number;
  remainingSeats: number;
  isSingleStudent: boolean;
  teacher: Teacher | null;
}

export interface SmartMergeSuggestion {
  id: string;
  level: number;
  divisionA: DivisionWithMeta;
  divisionB: DivisionWithMeta;
  gapMinutes: number;
  combinedStudents: number;
  sameZone: boolean;
  in30To60Window: boolean;
  reason: string;
}

export interface TeacherWorkload {
  teacher: Teacher;
  totalDivisions: number;
  totalStudents: number;
  zoneCounts: Record<TimeZoneCode, number>;
  divisions: DivisionWithMeta[];
  utilizationPct: number;
  isAtOrOverLimit: boolean;
}

export interface ParsedCsvStudentRow {
  rowNumber: number;
  admissionNo: string | null;
  fullName: string;
  level: number;
  preferredTime: string;
  guardianContact: string | null;
  notes: string | null;
}

export interface CsvParseResult {
  validRows: ParsedCsvStudentRow[];
  errors: { rowNumber: number; raw: string; message: string }[];
}

export type AppViewTab =
  | 'students'
  | 'divisions'
  | 'timetable'
  | 'teachers';
