import {
  Division,
  DivisionWithMeta,
  SmartMergeSuggestion,
  Student,
  Teacher,
  TeacherWorkload,
  TimeZoneCode,
  UnavailableTimeRange,
} from '../types/academic';
import {
  formatTime12h,
  formatTimeRange12h,
  getZoneFromTime,
  isTimeInRange,
  normalizeTimeToHHMM,
  timeToMinutes,
} from './time-utils';

export const MAX_STUDENTS_PER_DIVISION = 10;

/**
 * Converts a 0-based slot index to Excel-style uppercase letters:
 * 0 -> A, 1 -> B, ..., 25 -> Z, 26 -> AA.
 */
export function slotIndexToLetter(index: number): string {
  let n = index;
  let result = '';
  while (n >= 0) {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  }
  return result;
}

/**
 * Deterministically assigns [Zone][Letter][ParallelNumber] codes to all divisions.
 * Within each (level, zone), the earliest timeSlot gets 'A', next gets 'B', etc.
 * Multiple divisions sharing the same (level, timeSlot) get '', '2', '3', ...
 */
export function recalculateDivisionCodes(divisions: Division[]): Division[] {
  const normalized = divisions.map((d) => {
    const timeSlot = normalizeTimeToHHMM(d.timeSlot) ?? d.timeSlot;
    return {
      ...d,
      timeSlot,
      zone: getZoneFromTime(timeSlot),
    };
  });

  // Group by level + zone
  const byLevelZone = new Map<string, Division[]>();
  for (const div of normalized) {
    const key = `${div.level}:${div.zone}`;
    const list = byLevelZone.get(key) ?? [];
    list.push(div);
    byLevelZone.set(key, list);
  }

  const updatedById = new Map<string, Division>();

  for (const group of byLevelZone.values()) {
    // Distinct chronological time slots
    const uniqueSlots = Array.from(new Set(group.map((d) => d.timeSlot))).sort(
      (a, b) => timeToMinutes(a) - timeToMinutes(b)
    );

    const slotToLetter = new Map<string, string>();
    uniqueSlots.forEach((slot, idx) => {
      slotToLetter.set(slot, slotIndexToLetter(idx));
    });

    // Group by exact time slot to number parallel divisions
    const bySlot = new Map<string, Division[]>();
    for (const div of group) {
      const slotList = bySlot.get(div.timeSlot) ?? [];
      slotList.push(div);
      bySlot.set(div.timeSlot, slotList);
    }

    for (const [slot, slotDivs] of bySlot.entries()) {
      slotDivs.sort((a, b) => {
        if (a.parallelIndex !== b.parallelIndex) {
          return a.parallelIndex - b.parallelIndex;
        }
        if (a.createdAt !== b.createdAt) {
          return a.createdAt.localeCompare(b.createdAt);
        }
        return a.id.localeCompare(b.id);
      });

      const letter = slotToLetter.get(slot) ?? 'A';
      slotDivs.forEach((div, idx) => {
        const parallelIndex = idx + 1;
        const suffix = parallelIndex > 1 ? String(parallelIndex) : '';
        updatedById.set(div.id, {
          ...div,
          parallelIndex,
          code: `${div.zone}${letter}${suffix}`,
        });
      });
    }
  }

  return normalized.map((d) => updatedById.get(d.id) ?? d);
}

/**
 * Joins divisions with their enrolled students and assigned teacher.
 */
export function enrichDivisions(
  divisions: Division[],
  students: Student[],
  teachers: Teacher[]
): DivisionWithMeta[] {
  const teacherMap = new Map(teachers.map((t) => [t.id, t]));
  const studentsByDiv = new Map<string, Student[]>();

  for (const student of students) {
    if (!student.divisionId) continue;
    const list = studentsByDiv.get(student.divisionId) ?? [];
    list.push(student);
    studentsByDiv.set(student.divisionId, list);
  }

  return divisions
    .map((div) => {
      const enrolled = (studentsByDiv.get(div.id) ?? []).sort((a, b) =>
        a.fullName.localeCompare(b.fullName)
      );
      const studentCount = enrolled.length;
      const cap = div.maxCapacity || MAX_STUDENTS_PER_DIVISION;
      return {
        ...div,
        students: enrolled,
        studentCount,
        remainingSeats: Math.max(0, cap - studentCount),
        isSingleStudent: studentCount === 1,
        teacher: div.teacherId ? teacherMap.get(div.teacherId) ?? null : null,
      };
    })
    .sort((a, b) => {
      if (a.level !== b.level) return a.level - b.level;
      const tDiff = timeToMinutes(a.timeSlot) - timeToMinutes(b.timeSlot);
      if (tDiff !== 0) return tDiff;
      return a.parallelIndex - b.parallelIndex;
    });
}

/**
 * Detects same-level divisions within 30-60 minutes (or <= 60 min) of each other
 * whose combined student count is strictly < 10.
 */
export function detectSmartMergeSuggestions(
  divisions: DivisionWithMeta[]
): SmartMergeSuggestion[] {
  const byLevel = new Map<number, DivisionWithMeta[]>();
  for (const div of divisions) {
    const list = byLevel.get(div.level) ?? [];
    list.push(div);
    byLevel.set(div.level, list);
  }

  const suggestions: SmartMergeSuggestion[] = [];

  for (const [level, levelDivs] of byLevel.entries()) {
    const sorted = [...levelDivs].sort(
      (a, b) => timeToMinutes(a.timeSlot) - timeToMinutes(b.timeSlot)
    );

    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const divA = sorted[i];
        const divB = sorted[j];

        const gapMinutes = Math.abs(
          timeToMinutes(divB.timeSlot) - timeToMinutes(divA.timeSlot)
        );
        if (gapMinutes === 0 || gapMinutes > 60) continue;

        const combinedStudents = divA.studentCount + divB.studentCount;
        if (combinedStudents >= MAX_STUDENTS_PER_DIVISION) continue;

        const in30To60Window = gapMinutes >= 30 && gapMinutes <= 60;
        const sameZone = divA.zone === divB.zone;
        const hasSingle = divA.isSingleStudent || divB.isSingleStudent;

        const reason = hasSingle
          ? `Eliminates a single-student division (${gapMinutes} min apart, ${combinedStudents} total students < 10).`
          : `Both Level ${level} divisions are ${gapMinutes} min apart with only ${combinedStudents} combined students (< 10).`;

        suggestions.push({
          id: `${divA.id}__${divB.id}`,
          level,
          divisionA: divA,
          divisionB: divB,
          gapMinutes,
          combinedStudents,
          sameZone,
          in30To60Window,
          reason,
        });
      }
    }
  }

  return suggestions.sort((a, b) => {
    // Prioritize pairs containing single-student divisions, then 30-60 min window, then smallest combined count
    const aSingle = a.divisionA.isSingleStudent || a.divisionB.isSingleStudent ? 0 : 1;
    const bSingle = b.divisionA.isSingleStudent || b.divisionB.isSingleStudent ? 0 : 1;
    if (aSingle !== bSingle) return aSingle - bSingle;
    if (a.in30To60Window !== b.in30To60Window) return a.in30To60Window ? -1 : 1;
    if (a.combinedStudents !== b.combinedStudents) {
      return a.combinedStudents - b.combinedStudents;
    }
    return a.gapMinutes - b.gapMinutes;
  });
}

export type TeacherUnavailabilityMatch =
  | { kind: 'slot'; slot: string }
  | { kind: 'range'; range: UnavailableTimeRange };

/**
 * Finds whether a teacher is unavailable at `timeSlot` via an interval range
 * or an individual blocked time slot.
 */
export function getTeacherUnavailabilityMatch(
  teacher:
    | (Pick<Teacher, 'unavailableTimes'> &
        Partial<Pick<Teacher, 'unavailableRanges'>>)
    | null
    | undefined,
  timeSlot: string
): TeacherUnavailabilityMatch | null {
  if (!teacher) return null;
  const targetSlot = normalizeTimeToHHMM(timeSlot) ?? timeSlot;

  const matchedRange = teacher.unavailableRanges?.find((range) =>
    isTimeInRange(targetSlot, range)
  );
  if (matchedRange) {
    return {
      kind: 'range',
      range: {
        from: normalizeTimeToHHMM(matchedRange.from) ?? matchedRange.from,
        to: normalizeTimeToHHMM(matchedRange.to) ?? matchedRange.to,
      },
    };
  }

  const matchedSlot = teacher.unavailableTimes?.find(
    (t) => (normalizeTimeToHHMM(t) ?? t) === targetSlot
  );
  if (matchedSlot) {
    return {
      kind: 'slot',
      slot: normalizeTimeToHHMM(matchedSlot) ?? matchedSlot,
    };
  }

  return null;
}

/**
 * Checks if a teacher has marked `timeSlot` as unavailable (either exact slot or within a range).
 */
export function isTeacherUnavailableAt(
  teacher:
    | (Pick<Teacher, 'unavailableTimes'> &
        Partial<Pick<Teacher, 'unavailableRanges'>>)
    | null
    | undefined,
  timeSlot: string
): boolean {
  return getTeacherUnavailabilityMatch(teacher, timeSlot) !== null;
}

/**
 * Checks if assigning `teacherId` to `timeSlot` creates a double-booking conflict.
 */
export function findTeacherConflict(
  teacherId: string | null,
  timeSlot: string,
  divisions: Division[],
  excludeDivisionId?: string
): Division | null {
  if (!teacherId) return null;
  const targetSlot = normalizeTimeToHHMM(timeSlot) ?? timeSlot;
  return (
    divisions.find(
      (d) =>
        d.id !== excludeDivisionId &&
        d.teacherId === teacherId &&
        (normalizeTimeToHHMM(d.timeSlot) ?? d.timeSlot) === targetSlot
    ) ?? null
  );
}

/**
 * Returns a human-readable block reason if `teacher` cannot be assigned at `timeSlot`
 * (either due to unavailable time constraint OR already booked in another division).
 */
export function getTeacherAssignmentBlockReason(
  teacher: Teacher,
  timeSlot: string,
  divisions: Division[],
  excludeDivisionId?: string
): { type: 'unavailable' | 'booked'; message: string } | null {
  const unavailableMatch = getTeacherUnavailabilityMatch(teacher, timeSlot);
  if (unavailableMatch) {
    return {
      type: 'unavailable',
      message:
        unavailableMatch.kind === 'range'
          ? `Unavailable (${formatTimeRange12h(unavailableMatch.range)})`
          : `Unavailable @ ${formatTime12h(timeSlot)}`,
    };
  }
  const conflict = findTeacherConflict(
    teacher.id,
    timeSlot,
    divisions,
    excludeDivisionId
  );
  if (conflict) {
    return {
      type: 'booked',
      message: `Busy @ ${formatTime12h(timeSlot)}: L${conflict.level} ${conflict.code}`,
    };
  }
  return null;
}

/**
 * Computes live Teacher Workload metrics across all active/existing teachers.
 */
export function computeTeacherWorkloads(
  teachers: Teacher[],
  divisions: DivisionWithMeta[]
): TeacherWorkload[] {
  return teachers
    .map((teacher) => {
      const assigned = divisions
        .filter((d) => d.teacherId === teacher.id)
        .sort((a, b) => timeToMinutes(a.timeSlot) - timeToMinutes(b.timeSlot));

      const zoneCounts: Record<TimeZoneCode, number> = { A: 0, B: 0, C: 0 };
      let totalStudents = 0;

      for (const div of assigned) {
        zoneCounts[div.zone] += 1;
        totalStudents += div.studentCount;
      }

      const totalDivisions = assigned.length;
      const maxDiv = teacher.maxDivisions || 6;
      const utilizationPct = Math.round((totalDivisions / maxDiv) * 100);

      return {
        teacher,
        totalDivisions,
        totalStudents,
        zoneCounts,
        divisions: assigned,
        utilizationPct,
        isAtOrOverLimit: totalDivisions >= maxDiv,
      };
    })
    .sort((a, b) => b.totalDivisions - a.totalDivisions || a.teacher.name.localeCompare(b.teacher.name));
}
