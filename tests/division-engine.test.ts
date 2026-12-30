import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getZoneFromTime,
  normalizeTimeToHHMM,
  formatTime12h,
  validateTimeRange,
  isTimeInRange,
  formatTimeRange12h,
  formatRangeDuration,
} from '../src/lib/time-utils';
import {
  recalculateDivisionCodes,
  enrichDivisions,
  detectSmartMergeSuggestions,
  findTeacherConflict,
  getTeacherAssignmentBlockReason,
  getTeacherUnavailabilityMatch,
  isTeacherUnavailableAt,
  computeTeacherWorkloads,
} from '../src/lib/division-engine';
import { parseStudentsCsv, SAMPLE_STUDENTS_CSV } from '../src/lib/csv-parser';
import type { Division, Student, Teacher } from '../src/types/academic';

describe('IST Time Zone Classification', () => {
  it('assigns Zone A for 06:00 AM to 09:00 AM block', () => {
    assert.equal(getZoneFromTime('06:00'), 'A');
    assert.equal(getZoneFromTime('09:00'), 'A');
    assert.equal(getZoneFromTime('09:30'), 'A');
  });

  it('assigns Zone B for 10:00 AM to 05:00 PM block', () => {
    assert.equal(getZoneFromTime('10:00'), 'B');
    assert.equal(getZoneFromTime('14:30'), 'B');
    assert.equal(getZoneFromTime('17:00'), 'B');
  });

  it('assigns Zone C for evening/night hours after 05:00 PM', () => {
    assert.equal(getZoneFromTime('17:01'), 'C');
    assert.equal(getZoneFromTime('19:30'), 'C');
    assert.equal(getZoneFromTime('22:00'), 'C');
    assert.equal(getZoneFromTime('05:30'), 'C');
  });

  it('normalizes 12h and 24h formats cleanly', () => {
    assert.equal(normalizeTimeToHHMM('7:30 PM'), '19:30');
    assert.equal(normalizeTimeToHHMM('6:00 am'), '06:00');
    assert.equal(normalizeTimeToHHMM('17:00:00'), '17:00');
    assert.equal(formatTime12h('19:30'), '07:30 PM');
  });

  it('validates From-To unavailable time ranges and rejects To earlier than From', () => {
    const valid = validateTimeRange('06:00 AM', '12:00 PM');
    assert.equal(valid.valid, true);
    if (valid.valid) {
      assert.deepEqual(valid.range, { from: '06:00', to: '12:00' });
      assert.equal(formatTimeRange12h(valid.range), '06:00 AM – 12:00 PM');
      assert.equal(formatRangeDuration(valid.range), '6h');
      assert.equal(isTimeInRange('06:00', valid.range), true);
      assert.equal(isTimeInRange('09:30', valid.range), true);
      assert.equal(isTimeInRange('12:00', valid.range), true);
      assert.equal(isTimeInRange('05:59', valid.range), false);
      assert.equal(isTimeInRange('12:01', valid.range), false);
    }

    const equalBounds = validateTimeRange('08:00', '08:00');
    assert.equal(equalBounds.valid, true);

    const invalid = validateTimeRange('12:00', '06:00');
    assert.equal(invalid.valid, false);
    if (!invalid.valid) {
      assert.match(invalid.error, /cannot be earlier/i);
    }
  });
});

describe('Division Naming Convention [Zone][Letter][Parallel#]', () => {
  it('assigns CA, CA2, CB chronologically within Level & Zone', () => {
    const raw: Division[] = [
      {
        id: 'd-late',
        level: 1,
        zone: 'C',
        timeSlot: '20:30',
        code: 'TMP',
        parallelIndex: 1,
        teacherId: null,
        maxCapacity: 10,
        notes: null,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'd-early-1',
        level: 1,
        zone: 'C',
        timeSlot: '19:00',
        code: 'TMP',
        parallelIndex: 1,
        teacherId: null,
        maxCapacity: 10,
        notes: null,
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'd-early-2',
        level: 1,
        zone: 'C',
        timeSlot: '19:00',
        code: 'TMP',
        parallelIndex: 2,
        teacherId: null,
        maxCapacity: 10,
        notes: null,
        createdAt: '2026-01-01T00:05:00Z',
      },
    ];

    const named = recalculateDivisionCodes(raw);
    const byId = new Map(named.map((d) => [d.id, d]));

    assert.equal(byId.get('d-early-1')?.code, 'CA');
    assert.equal(byId.get('d-early-2')?.code, 'CA2');
    assert.equal(byId.get('d-late')?.code, 'CB');
  });
});

describe('Smart Clubbing, Single-Student Alert & Teacher Conflict Prevention', () => {
  const teachers: Teacher[] = [
    {
      id: 't1',
      name: 'Ustadh Ahmad',
      email: null,
      phone: null,
      specialization: null,
      maxDivisions: 4,
      unavailableTimes: ['20:30'],
      unavailableRanges: [{ from: '06:00', to: '12:00' }],
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  const divisions = recalculateDivisionCodes([
    {
      id: 'd1',
      level: 3,
      zone: 'C',
      timeSlot: '18:30',
      code: 'CA',
      parallelIndex: 1,
      teacherId: 't1',
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'd2',
      level: 3,
      zone: 'C',
      timeSlot: '19:15',
      code: 'CB',
      parallelIndex: 1,
      teacherId: null,
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-01-01T00:01:00Z',
    },
  ]);

  const students: Student[] = [
    {
      id: 's1',
      admissionNo: 'R1',
      fullName: 'Student One',
      level: 3,
      preferredTime: '18:30',
      preferredZone: 'C',
      divisionId: 'd1',
      guardianContact: null,
      notes: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 's2',
      admissionNo: 'R2',
      fullName: 'Student Two',
      level: 3,
      preferredTime: '19:15',
      preferredZone: 'C',
      divisionId: 'd2',
      guardianContact: null,
      notes: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 's3',
      admissionNo: 'R3',
      fullName: 'Student Three',
      level: 3,
      preferredTime: '19:15',
      preferredZone: 'C',
      divisionId: 'd2',
      guardianContact: null,
      notes: null,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  it('flags Single-Student Alert and detects 45-min merge suggestion (<10 combined)', () => {
    const enriched = enrichDivisions(divisions, students, teachers);
    const d1 = enriched.find((d) => d.id === 'd1')!;
    const d2 = enriched.find((d) => d.id === 'd2')!;

    assert.equal(d1.isSingleStudent, true);
    assert.equal(d2.isSingleStudent, false);

    const suggestions = detectSmartMergeSuggestions(enriched);
    assert.equal(suggestions.length, 1);
    assert.equal(suggestions[0].gapMinutes, 45);
    assert.equal(suggestions[0].combinedStudents, 3);
    assert.equal(suggestions[0].in30To60Window, true);
  });

  it('prevents double-booking teacher at same time slot and computes workload', () => {
    const conflict = findTeacherConflict('t1', '18:30', divisions, 'd2');
    assert.ok(conflict);
    assert.equal(conflict.id, 'd1');

    const noConflict = findTeacherConflict('t1', '19:15', divisions, 'd2');
    assert.equal(noConflict, null);

    const enriched = enrichDivisions(divisions, students, teachers);
    const workloads = computeTeacherWorkloads(teachers, enriched);
    assert.equal(workloads[0].totalDivisions, 1);
    assert.equal(workloads[0].totalStudents, 1);
    assert.equal(workloads[0].zoneCounts.C, 1);
  });

  it('blocks assignment when teacher is marked unavailable at a specific time', () => {
    assert.equal(isTeacherUnavailableAt(teachers[0], '20:30'), true);
    assert.equal(isTeacherUnavailableAt(teachers[0], '19:15'), false);

    const unavailableBlock = getTeacherAssignmentBlockReason(
      teachers[0],
      '20:30',
      divisions
    );
    assert.ok(unavailableBlock);
    assert.equal(unavailableBlock.type, 'unavailable');

    const bookedBlock = getTeacherAssignmentBlockReason(
      teachers[0],
      '18:30',
      divisions,
      'd2'
    );
    assert.ok(bookedBlock);
    assert.equal(bookedBlock.type, 'booked');

    const allowed = getTeacherAssignmentBlockReason(
      teachers[0],
      '19:15',
      divisions,
      'd2'
    );
    assert.equal(allowed, null);
  });

  it('blocks any time slot falling within a teacher unavailable From-To range', () => {
    const teacherWithRanges: Teacher = {
      ...teachers[0],
      unavailableTimes: [],
      unavailableRanges: [
        { from: '06:00', to: '12:00' },
        { from: '14:00', to: '16:30' },
      ],
    };

    assert.equal(isTeacherUnavailableAt(teacherWithRanges, '06:00'), true);
    assert.equal(isTeacherUnavailableAt(teacherWithRanges, '09:30'), true);
    assert.equal(isTeacherUnavailableAt(teacherWithRanges, '12:00'), true);
    assert.equal(isTeacherUnavailableAt(teacherWithRanges, '15:15'), true);
    assert.equal(isTeacherUnavailableAt(teacherWithRanges, '12:30'), false);
    assert.equal(isTeacherUnavailableAt(teacherWithRanges, '19:00'), false);

    const match = getTeacherUnavailabilityMatch(teacherWithRanges, '09:30');
    assert.ok(match);
    assert.equal(match.kind, 'range');
    if (match.kind === 'range') {
      assert.deepEqual(match.range, { from: '06:00', to: '12:00' });
    }

    const block = getTeacherAssignmentBlockReason(
      teacherWithRanges,
      '10:30',
      divisions
    );
    assert.ok(block);
    assert.equal(block.type, 'unavailable');
    assert.match(block.message, /06:00 AM – 12:00 PM/);
  });
});

describe('CSV Importer', () => {
  it('parses valid sample CSV cleanly without errors', () => {
    const result = parseStudentsCsv(SAMPLE_STUDENTS_CSV);
    assert.equal(result.errors.length, 0);
    assert.equal(result.validRows.length, 7);
    assert.equal(result.validRows[0].preferredTime, '06:30');
  });
});
