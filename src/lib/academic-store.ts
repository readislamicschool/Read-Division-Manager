import { Division, ParsedCsvStudentRow, Student, Teacher, UnavailableTimeRange } from '@/types/academic';
import {
  findTeacherConflict,
  getTeacherAssignmentBlockReason,
  isTeacherUnavailableAt,
  MAX_STUDENTS_PER_DIVISION,
  recalculateDivisionCodes,
} from './division-engine';
import { createDemoSeedData } from './seed-demo-data';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import {
  formatTime12h,
  getZoneFromTime,
  normalizeTimeToHHMM,
  timeToMinutes,
  validateTimeRange,
} from './time-utils';

function normalizeUnavailableTimes(times: unknown): string[] {
  if (!Array.isArray(times)) return [];
  const unique = new Set<string>();
  for (const item of times) {
    const norm = normalizeTimeToHHMM(String(item));
    if (norm) unique.add(norm);
  }
  return Array.from(unique).sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
}

function normalizeUnavailableRanges(ranges: unknown): UnavailableTimeRange[] {
  if (!Array.isArray(ranges)) return [];
  const unique = new Map<string, UnavailableTimeRange>();
  for (const item of ranges) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as { from?: unknown; to?: unknown };
    const validated = validateTimeRange(
      String(raw.from ?? ''),
      String(raw.to ?? '')
    );
    if (validated.valid) {
      const key = `${validated.range.from}__${validated.range.to}`;
      unique.set(key, validated.range);
    }
  }
  return Array.from(unique.values()).sort(
    (a, b) =>
      timeToMinutes(a.from) - timeToMinutes(b.from) ||
      timeToMinutes(a.to) - timeToMinutes(b.to)
  );
}

function validateAndNormalizeUnavailableRanges(
  ranges: UnavailableTimeRange[] | undefined
): UnavailableTimeRange[] {
  if (!ranges || ranges.length === 0) return [];
  const unique = new Map<string, UnavailableTimeRange>();
  for (const item of ranges) {
    const validated = validateTimeRange(item.from, item.to);
    if (!validated.valid) {
      throw new Error(validated.error);
    }
    const key = `${validated.range.from}__${validated.range.to}`;
    unique.set(key, validated.range);
  }
  return Array.from(unique.values()).sort(
    (a, b) =>
      timeToMinutes(a.from) - timeToMinutes(b.from) ||
      timeToMinutes(a.to) - timeToMinutes(b.to)
  );
}

export interface AcademicSnapshot {
  teachers: Teacher[];
  divisions: Division[];
  students: Student[];
  storageMode: 'supabase' | 'local-demo';
}

const LOCAL_STORAGE_KEY = 'read_school_division_manager_v1';

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLocalState(): {
  teachers: Teacher[];
  divisions: Division[];
  students: Student[];
} {
  if (typeof window === 'undefined') {
    return createDemoSeedData();
  }
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const seeded = createDemoSeedData();
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return {
      ...parsed,
      teachers: (parsed.teachers ?? []).map((t: Teacher) => ({
        ...t,
        unavailableTimes: normalizeUnavailableTimes(t.unavailableTimes),
        unavailableRanges: normalizeUnavailableRanges(t.unavailableRanges),
      })),
    };
  } catch {
    return createDemoSeedData();
  }
}

function writeLocalState(state: {
  teachers: Teacher[];
  divisions: Division[];
  students: Student[];
}) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(state));
}

function mapSupabaseTeacher(row: Record<string, unknown>): Teacher {
  return {
    id: String(row.id),
    name: String(row.name),
    email: row.email ? String(row.email) : null,
    phone: row.phone ? String(row.phone) : null,
    specialization: row.specialization ? String(row.specialization) : null,
    maxDivisions: Number(row.max_divisions ?? 6),
    unavailableTimes: normalizeUnavailableTimes(row.unavailable_times),
    unavailableRanges: normalizeUnavailableRanges(row.unavailable_ranges),
    isActive: Boolean(row.is_active ?? true),
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapSupabaseDivision(row: Record<string, unknown>): Division {
  const timeSlot = normalizeTimeToHHMM(String(row.time_slot)) ?? '19:00';
  return {
    id: String(row.id),
    level: Number(row.level),
    zone: (row.zone ? String(row.zone) : getZoneFromTime(timeSlot)) as 'A' | 'B' | 'C',
    timeSlot,
    code: String(row.code),
    parallelIndex: Number(row.parallel_index ?? 1),
    teacherId: row.teacher_id ? String(row.teacher_id) : null,
    maxCapacity: Number(row.max_capacity ?? MAX_STUDENTS_PER_DIVISION),
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

function mapSupabaseStudent(row: Record<string, unknown>): Student {
  const preferredTime = normalizeTimeToHHMM(String(row.preferred_time)) ?? '19:00';
  return {
    id: String(row.id),
    admissionNo: row.admission_no ? String(row.admission_no) : null,
    fullName: String(row.full_name),
    level: Number(row.level),
    preferredTime,
    preferredZone: (row.preferred_zone
      ? String(row.preferred_zone)
      : getZoneFromTime(preferredTime)) as 'A' | 'B' | 'C',
    divisionId: row.division_id ? String(row.division_id) : null,
    guardianContact: row.guardian_contact ? String(row.guardian_contact) : null,
    notes: row.notes ? String(row.notes) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
  };
}

async function syncSupabaseDivisionCodes(level?: number, zone?: 'A' | 'B' | 'C') {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase.rpc('recalculate_division_codes', {
    p_level: level ?? null,
    p_zone: zone ?? null,
  });
  if (error) {
    throw new Error(`Failed to recalculate division codes: ${error.message}`);
  }
}

export async function loadAcademicSnapshot(): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured()) {
    const local = readLocalState();
    return {
      ...local,
      divisions: recalculateDivisionCodes(local.divisions),
      storageMode: 'local-demo',
    };
  }

  const [tRes, dRes, sRes] = await Promise.all([
    supabase.from('teachers').select('*').order('name', { ascending: true }),
    supabase.from('divisions').select('*').order('level', { ascending: true }),
    supabase.from('students').select('*').order('full_name', { ascending: true }),
  ]);

  if (tRes.error) throw new Error(tRes.error.message);
  if (dRes.error) throw new Error(dRes.error.message);
  if (sRes.error) throw new Error(sRes.error.message);

  return {
    teachers: (tRes.data ?? []).map(mapSupabaseTeacher),
    divisions: (dRes.data ?? []).map(mapSupabaseDivision),
    students: (sRes.data ?? []).map(mapSupabaseStudent),
    storageMode: 'supabase',
  };
}

export async function resetDemoData(): Promise<AcademicSnapshot> {
  const seeded = createDemoSeedData();
  writeLocalState(seeded);
  return { ...seeded, storageMode: 'local-demo' };
}

export async function addStudentsBatch(
  rows: ParsedCsvStudentRow[]
): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const now = new Date().toISOString();
    const newStudents: Student[] = rows.map((r) => ({
      id: generateId('s'),
      admissionNo: r.admissionNo,
      fullName: r.fullName,
      level: r.level,
      preferredTime: r.preferredTime,
      preferredZone: getZoneFromTime(r.preferredTime),
      divisionId: null,
      guardianContact: r.guardianContact,
      notes: r.notes,
      createdAt: now,
    }));
    const next = { ...state, students: [...state.students, ...newStudents] };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const payload = rows.map((r) => ({
    admission_no: r.admissionNo,
    full_name: r.fullName,
    level: r.level,
    preferred_time: `${r.preferredTime}:00`,
    guardian_contact: r.guardianContact,
    notes: r.notes,
  }));

  const { error } = await supabase.from('students').insert(payload);
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}

export async function deleteStudent(studentId: string): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const next = {
      ...state,
      students: state.students.filter((s) => s.id !== studentId),
    };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const { error } = await supabase.from('students').delete().eq('id', studentId);
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}

export async function assignStudentToDivision(
  studentId: string,
  divisionId: string | null
): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const student = state.students.find((s) => s.id === studentId);
    if (!student) throw new Error('Student not found.');

    if (divisionId) {
      const targetDiv = state.divisions.find((d) => d.id === divisionId);
      if (!targetDiv) throw new Error('Target division not found.');
      if (targetDiv.level !== student.level) {
        throw new Error(`Student is Level ${student.level}, but division is Level ${targetDiv.level}.`);
      }
      const currentCount = state.students.filter(
        (s) => s.divisionId === divisionId && s.id !== studentId
      ).length;
      if (currentCount >= targetDiv.maxCapacity) {
        throw new Error(`Division ${targetDiv.code} is already full (${targetDiv.maxCapacity} max).`);
      }
    }

    const next = {
      ...state,
      students: state.students.map((s) =>
        s.id === studentId ? { ...s, divisionId } : s
      ),
    };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const { error } = await supabase
    .from('students')
    .update({ division_id: divisionId })
    .eq('id', studentId);
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}

export async function createDivision(input: {
  level: number;
  timeSlot: string;
  teacherId: string | null;
  notes?: string | null;
}): Promise<AcademicSnapshot> {
  const timeSlot = normalizeTimeToHHMM(input.timeSlot);
  if (!timeSlot) throw new Error('Invalid time slot.');
  const zone = getZoneFromTime(timeSlot);

  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    if (input.teacherId) {
      const teacher = state.teachers.find((t) => t.id === input.teacherId);
      if (teacher) {
        const block = getTeacherAssignmentBlockReason(
          teacher,
          timeSlot,
          state.divisions
        );
        if (block) {
          throw new Error(`${teacher.name}: ${block.message}`);
        }
      }
    }
    const existingSameSlot = state.divisions.filter(
      (d) => d.level === input.level && d.timeSlot === timeSlot
    );
    const newDiv: Division = {
      id: generateId('d'),
      level: input.level,
      zone,
      timeSlot,
      code: `${zone}Z`,
      parallelIndex: existingSameSlot.length + 1,
      teacherId: input.teacherId,
      maxCapacity: MAX_STUDENTS_PER_DIVISION,
      notes: input.notes ?? null,
      createdAt: new Date().toISOString(),
    };
    const nextDivisions = recalculateDivisionCodes([...state.divisions, newDiv]);
    const next = { ...state, divisions: nextDivisions };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  // Insert with temporary unique code, then recalculate via RPC
  const tempCode = `TMP-${Date.now().toString(36).slice(-5)}`;
  const { error } = await supabase.from('divisions').insert({
    level: input.level,
    zone,
    time_slot: `${timeSlot}:00`,
    code: tempCode,
    parallel_index: 99,
    teacher_id: input.teacherId,
    max_capacity: MAX_STUDENTS_PER_DIVISION,
    notes: input.notes ?? null,
  });
  if (error) throw new Error(error.message);

  await syncSupabaseDivisionCodes(input.level, zone);
  return loadAcademicSnapshot();
}

export async function deleteDivision(divisionId: string): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const nextStudents = state.students.map((s) =>
      s.divisionId === divisionId ? { ...s, divisionId: null } : s
    );
    const nextDivisions = recalculateDivisionCodes(
      state.divisions.filter((d) => d.id !== divisionId)
    );
    const next = { ...state, students: nextStudents, divisions: nextDivisions };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const target = await supabase
    .from('divisions')
    .select('level, zone')
    .eq('id', divisionId)
    .single();
  const { error } = await supabase.from('divisions').delete().eq('id', divisionId);
  if (error) throw new Error(error.message);
  if (target.data) {
    await syncSupabaseDivisionCodes(target.data.level, target.data.zone);
  }
  return loadAcademicSnapshot();
}

export async function assignTeacherToDivision(
  divisionId: string,
  teacherId: string | null
): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const targetDiv = state.divisions.find((d) => d.id === divisionId);
    if (!targetDiv) throw new Error('Division not found.');

    if (teacherId) {
      const teacher = state.teachers.find((t) => t.id === teacherId);
      if (teacher) {
        const block = getTeacherAssignmentBlockReason(
          teacher,
          targetDiv.timeSlot,
          state.divisions,
          divisionId
        );
        if (block) {
          throw new Error(`${teacher.name}: ${block.message}`);
        }
      }
    }

    const next = {
      ...state,
      divisions: state.divisions.map((d) =>
        d.id === divisionId ? { ...d, teacherId } : d
      ),
    };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const { error } = await supabase
    .from('divisions')
    .update({ teacher_id: teacherId })
    .eq('id', divisionId);
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}

/**
 * Merges `sourceDivisionId` into `targetDivisionId`.
 * All students move to `targetDivisionId`, `sourceDivisionId` is deleted,
 * and division codes for that level are recalculated.
 */
export async function mergeDivisions(
  targetDivisionId: string,
  sourceDivisionId: string
): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const target = state.divisions.find((d) => d.id === targetDivisionId);
    const source = state.divisions.find((d) => d.id === sourceDivisionId);
    if (!target || !source) throw new Error('Both divisions must exist to merge.');
    if (target.level !== source.level) {
      throw new Error('Only same-level divisions can be merged.');
    }

    const combinedCount = state.students.filter(
      (s) => s.divisionId === target.id || s.divisionId === source.id
    ).length;
    if (combinedCount > MAX_STUDENTS_PER_DIVISION) {
      throw new Error(
        `Cannot merge: combined students (${combinedCount}) exceed max capacity (${MAX_STUDENTS_PER_DIVISION}).`
      );
    }

    // Keep target's teacher, or inherit source's teacher if target has none and no conflict/unavailability
    let resolvedTeacherId = target.teacherId;
    if (!resolvedTeacherId && source.teacherId) {
      const sourceTeacher = state.teachers.find((t) => t.id === source.teacherId);
      const block = sourceTeacher
        ? getTeacherAssignmentBlockReason(
            sourceTeacher,
            target.timeSlot,
            state.divisions.filter((d) => d.id !== source.id),
            target.id
          )
        : findTeacherConflict(
            source.teacherId,
            target.timeSlot,
            state.divisions.filter((d) => d.id !== source.id),
            target.id
          );
      if (!block) resolvedTeacherId = source.teacherId;
    }

    const nextStudents = state.students.map((s) =>
      s.divisionId === source.id ? { ...s, divisionId: target.id } : s
    );
    const nextDivisions = recalculateDivisionCodes(
      state.divisions
        .filter((d) => d.id !== source.id)
        .map((d) => (d.id === target.id ? { ...d, teacherId: resolvedTeacherId } : d))
    );

    const next = { ...state, students: nextStudents, divisions: nextDivisions };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  // Supabase merge
  const { data: divs, error: fetchErr } = await supabase
    .from('divisions')
    .select('*')
    .in('id', [targetDivisionId, sourceDivisionId]);
  if (fetchErr || !divs || divs.length !== 2) {
    throw new Error(fetchErr?.message ?? 'Could not load divisions to merge.');
  }

  const targetRow = divs.find((d) => d.id === targetDivisionId)!;
  const sourceRow = divs.find((d) => d.id === sourceDivisionId)!;

  const { count: combinedCount, error: countErr } = await supabase
    .from('students')
    .select('id', { count: 'exact', head: true })
    .in('division_id', [targetDivisionId, sourceDivisionId]);
  if (countErr) throw new Error(countErr.message);
  if ((combinedCount ?? 0) > MAX_STUDENTS_PER_DIVISION) {
    throw new Error(`Combined count (${combinedCount}) exceeds 10 students.`);
  }

  const { error: moveErr } = await supabase
    .from('students')
    .update({ division_id: targetDivisionId })
    .eq('division_id', sourceDivisionId);
  if (moveErr) throw new Error(moveErr.message);

  const { error: delErr } = await supabase
    .from('divisions')
    .delete()
    .eq('id', sourceDivisionId);
  if (delErr) throw new Error(delErr.message);

  await syncSupabaseDivisionCodes(targetRow.level, targetRow.zone);
  if (sourceRow.zone !== targetRow.zone) {
    await syncSupabaseDivisionCodes(sourceRow.level, sourceRow.zone);
  }
  return loadAcademicSnapshot();
}

/**
 * Automatically groups unassigned students (filtered optionally by level)
 * into divisions by (level, preferredTime) with max 10 students per division,
 * filling open seats in matching divisions first and creating parallel CA2/CA3 divisions when >10.
 */
export async function autoAllocateUnassigned(filterLevel?: number): Promise<{
  snapshot: AcademicSnapshot;
  allocatedCount: number;
  createdDivisionsCount: number;
}> {
  const supabase = getSupabaseClient();

  if (!supabase) {
    const state = readLocalState();
    const unassigned = state.students.filter(
      (s) => !s.divisionId && (filterLevel === undefined || s.level === filterLevel)
    );
    if (unassigned.length === 0) {
      return { snapshot: { ...state, storageMode: 'local-demo' }, allocatedCount: 0, createdDivisionsCount: 0 };
    }

    const divisions = [...state.divisions];
    const students = [...state.students];
    const seatCounts = new Map<string, number>();
    for (const st of students) {
      if (st.divisionId) {
        seatCounts.set(st.divisionId, (seatCounts.get(st.divisionId) ?? 0) + 1);
      }
    }

    let createdDivisionsCount = 0;
    let allocatedCount = 0;

    // Group unassigned by (level, preferredTime)
    const buckets = new Map<string, Student[]>();
    for (const st of unassigned) {
      const key = `${st.level}__${st.preferredTime}`;
      const list = buckets.get(key) ?? [];
      list.push(st);
      buckets.set(key, list);
    }

    for (const [key, bucketStudents] of buckets.entries()) {
      const [lvlStr, timeSlot] = key.split('__');
      const level = Number(lvlStr);
      const zone = getZoneFromTime(timeSlot);

      // Existing matching divisions with open seats
      const matchingDivs = divisions
        .filter((d) => d.level === level && d.timeSlot === timeSlot)
        .sort((a, b) => a.parallelIndex - b.parallelIndex);

      for (const st of bucketStudents) {
        let targetDiv = matchingDivs.find(
          (d) => (seatCounts.get(d.id) ?? 0) < (d.maxCapacity || MAX_STUDENTS_PER_DIVISION)
        );

        if (!targetDiv) {
          const newDiv: Division = {
            id: generateId('d'),
            level,
            zone,
            timeSlot,
            code: `${zone}Z`,
            parallelIndex: matchingDivs.length + 1,
            teacherId: null,
            maxCapacity: MAX_STUDENTS_PER_DIVISION,
            notes: 'Auto-created from unassigned pool',
            createdAt: new Date().toISOString(),
          };
          divisions.push(newDiv);
          matchingDivs.push(newDiv);
          seatCounts.set(newDiv.id, 0);
          targetDiv = newDiv;
          createdDivisionsCount++;
        }

        const idx = students.findIndex((s) => s.id === st.id);
        if (idx >= 0) {
          students[idx] = { ...students[idx], divisionId: targetDiv.id };
          seatCounts.set(targetDiv.id, (seatCounts.get(targetDiv.id) ?? 0) + 1);
          allocatedCount++;
        }
      }
    }

    const next = {
      ...state,
      divisions: recalculateDivisionCodes(divisions),
      students,
    };
    writeLocalState(next);
    return {
      snapshot: { ...next, storageMode: 'local-demo' },
      allocatedCount,
      createdDivisionsCount,
    };
  }

  // Supabase implementation
  const snapshot = await loadAcademicSnapshot();
  const unassigned = snapshot.students.filter(
    (s) => !s.divisionId && (filterLevel === undefined || s.level === filterLevel)
  );
  if (unassigned.length === 0) {
    return { snapshot, allocatedCount: 0, createdDivisionsCount: 0 };
  }

  const seatCounts = new Map<string, number>();
  for (const st of snapshot.students) {
    if (st.divisionId) {
      seatCounts.set(st.divisionId, (seatCounts.get(st.divisionId) ?? 0) + 1);
    }
  }

  const matchingPool = [...snapshot.divisions];
  const touchedLevelZones = new Set<string>();
  let createdDivisionsCount = 0;
  let allocatedCount = 0;

  const buckets = new Map<string, Student[]>();
  for (const st of unassigned) {
    const key = `${st.level}__${st.preferredTime}`;
    const list = buckets.get(key) ?? [];
    list.push(st);
    buckets.set(key, list);
  }

  for (const [key, bucketStudents] of buckets.entries()) {
    const [lvlStr, timeSlot] = key.split('__');
    const level = Number(lvlStr);
    const zone = getZoneFromTime(timeSlot);
    const matchingDivs = matchingPool
      .filter((d) => d.level === level && d.timeSlot === timeSlot)
      .sort((a, b) => a.parallelIndex - b.parallelIndex);

    for (const st of bucketStudents) {
      let targetDiv = matchingDivs.find(
        (d) => (seatCounts.get(d.id) ?? 0) < (d.maxCapacity || MAX_STUDENTS_PER_DIVISION)
      );

      if (!targetDiv) {
        const tempCode = `TMP-${Date.now().toString(36).slice(-4)}-${createdDivisionsCount}`;
        const { data: inserted, error: insErr } = await supabase
          .from('divisions')
          .insert({
            level,
            zone,
            time_slot: `${timeSlot}:00`,
            code: tempCode,
            parallel_index: matchingDivs.length + 1,
            max_capacity: MAX_STUDENTS_PER_DIVISION,
            notes: 'Auto-created from unassigned pool',
          })
          .select('*')
          .single();

        if (insErr || !inserted) {
          throw new Error(insErr?.message ?? 'Failed to auto-create division.');
        }

        targetDiv = mapSupabaseDivision(inserted);
        matchingDivs.push(targetDiv);
        matchingPool.push(targetDiv);
        seatCounts.set(targetDiv.id, 0);
        createdDivisionsCount++;
        touchedLevelZones.add(`${level}:${zone}`);
      }

      const { error: updErr } = await supabase
        .from('students')
        .update({ division_id: targetDiv.id })
        .eq('id', st.id);
      if (updErr) throw new Error(updErr.message);

      seatCounts.set(targetDiv.id, (seatCounts.get(targetDiv.id) ?? 0) + 1);
      allocatedCount++;
    }
  }

  for (const lz of touchedLevelZones) {
    const [lvl, z] = lz.split(':');
    await syncSupabaseDivisionCodes(Number(lvl), z as 'A' | 'B' | 'C');
  }

  const refreshed = await loadAcademicSnapshot();
  return { snapshot: refreshed, allocatedCount, createdDivisionsCount };
}

export async function addTeacher(input: {
  name: string;
  email: string | null;
  phone: string | null;
  specialization: string | null;
  maxDivisions: number;
  unavailableTimes?: string[];
  unavailableRanges?: UnavailableTimeRange[];
}): Promise<AcademicSnapshot> {
  const unavailableTimes = normalizeUnavailableTimes(input.unavailableTimes ?? []);
  const unavailableRanges = validateAndNormalizeUnavailableRanges(
    input.unavailableRanges
  );
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const newTeacher: Teacher = {
      id: generateId('t'),
      name: input.name.trim(),
      email: input.email?.trim() || null,
      phone: input.phone?.trim() || null,
      specialization: input.specialization?.trim() || 'Quran & Islamic Studies',
      maxDivisions: input.maxDivisions,
      unavailableTimes,
      unavailableRanges,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    const next = { ...state, teachers: [...state.teachers, newTeacher] };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const { error } = await supabase.from('teachers').insert({
    name: input.name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    specialization: input.specialization?.trim() || 'Quran & Islamic Studies',
    max_divisions: input.maxDivisions,
    unavailable_times: unavailableTimes.map((t) => `${t}:00`),
    unavailable_ranges: unavailableRanges,
  });
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}

export async function updateTeacherAvailability(
  teacherId: string,
  input: {
    unavailableTimes: string[];
    unavailableRanges: UnavailableTimeRange[];
  }
): Promise<AcademicSnapshot> {
  const unavailableTimes = normalizeUnavailableTimes(input.unavailableTimes);
  const unavailableRanges = validateAndNormalizeUnavailableRanges(
    input.unavailableRanges
  );
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const teacher = state.teachers.find((t) => t.id === teacherId);
    if (!teacher) throw new Error('Teacher not found.');

    const conflictDiv = state.divisions.find(
      (d) =>
        d.teacherId === teacherId &&
        isTeacherUnavailableAt({ unavailableTimes, unavailableRanges }, d.timeSlot)
    );
    if (conflictDiv) {
      throw new Error(
        `${teacher.name} is currently assigned to Level ${conflictDiv.level} Division ${conflictDiv.code} at ${formatTime12h(conflictDiv.timeSlot)}. Unassign that division first.`
      );
    }

    const next = {
      ...state,
      teachers: state.teachers.map((t) =>
        t.id === teacherId
          ? { ...t, unavailableTimes, unavailableRanges }
          : t
      ),
    };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const { error } = await supabase
    .from('teachers')
    .update({
      unavailable_times: unavailableTimes.map((t) => `${t}:00`),
      unavailable_ranges: unavailableRanges,
    })
    .eq('id', teacherId);
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}

export async function updateTeacherUnavailableTimes(
  teacherId: string,
  unavailableTimesInput: string[]
): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const teacher = state.teachers.find((t) => t.id === teacherId);
    if (!teacher) throw new Error('Teacher not found.');
    return updateTeacherAvailability(teacherId, {
      unavailableTimes: unavailableTimesInput,
      unavailableRanges: teacher.unavailableRanges,
    });
  }

  const unavailableTimes = normalizeUnavailableTimes(unavailableTimesInput);
  const { error } = await supabase
    .from('teachers')
    .update({
      unavailable_times: unavailableTimes.map((t) => `${t}:00`),
    })
    .eq('id', teacherId);
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}

export async function deleteTeacher(teacherId: string): Promise<AcademicSnapshot> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const state = readLocalState();
    const next = {
      ...state,
      teachers: state.teachers.filter((t) => t.id !== teacherId),
      divisions: state.divisions.map((d) =>
        d.teacherId === teacherId ? { ...d, teacherId: null } : d
      ),
    };
    writeLocalState(next);
    return { ...next, storageMode: 'local-demo' };
  }

  const { error } = await supabase.from('teachers').delete().eq('id', teacherId);
  if (error) throw new Error(error.message);
  return loadAcademicSnapshot();
}
