'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CalendarRange,
  CheckCircle2,
  Clock,
  GraduationCap,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  DivisionWithMeta,
  TeacherWorkload,
  UnavailableTimeRange,
} from '@/types/academic';
import { getTeacherUnavailabilityMatch } from '@/lib/division-engine';
import {
  formatRangeDuration,
  formatTime12h,
  formatTimeRange12h,
  getZoneFromTime,
  normalizeTimeToHHMM,
  timeToMinutes,
  validateTimeRange,
} from '@/lib/time-utils';
import { ZoneBadge } from './ZoneBadge';

interface TeacherMatrixViewProps {
  workloads: TeacherWorkload[];
  divisions: DivisionWithMeta[];
  busy: boolean;
  onAddTeacher: (input: {
    name: string;
    email: string | null;
    phone: string | null;
    specialization: string | null;
    maxDivisions: number;
    unavailableTimes: string[];
    unavailableRanges: UnavailableTimeRange[];
  }) => Promise<void>;
  onUpdateTeacherAvailability: (
    teacherId: string,
    unavailableTimes: string[],
    unavailableRanges: UnavailableTimeRange[]
  ) => Promise<void>;
  onDeleteTeacher: (teacherId: string) => Promise<void>;
  onAssignTeacher: (divisionId: string, teacherId: string | null) => Promise<void>;
}

function isSameRange(a: UnavailableTimeRange, b: UnavailableTimeRange): boolean {
  return a.from === b.from && a.to === b.to;
}

function sortRanges(ranges: UnavailableTimeRange[]): UnavailableTimeRange[] {
  return [...ranges].sort(
    (a, b) =>
      timeToMinutes(a.from) - timeToMinutes(b.from) ||
      timeToMinutes(a.to) - timeToMinutes(b.to)
  );
}

export function TeacherMatrixView({
  workloads,
  divisions,
  busy,
  onAddTeacher,
  onUpdateTeacherAvailability,
  onDeleteTeacher,
  onAssignTeacher,
}: TeacherMatrixViewProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [specialization, setSpecialization] = useState('Quran & Tajweed');
  const [maxDivisions, setMaxDivisions] = useState(6);

  // Add-teacher Form From-To range picker state
  const [newFromTime, setNewFromTime] = useState('06:00');
  const [newToTime, setNewToTime] = useState('12:00');
  const [newRangeError, setNewRangeError] = useState<string | null>(null);
  const [newUnavailableRanges, setNewUnavailableRanges] = useState<
    UnavailableTimeRange[]
  >([]);

  // Inline constraint editing state for existing teachers
  const [editingTeacherId, setEditingTeacherId] = useState<string | null>(null);
  const [editFromTime, setEditFromTime] = useState('06:00');
  const [editToTime, setEditToTime] = useState('12:00');
  const [editRangeError, setEditRangeError] = useState<string | null>(null);

  const newRangeValidation = useMemo(
    () => validateTimeRange(newFromTime, newToTime),
    [newFromTime, newToTime]
  );

  const editRangeValidation = useMemo(
    () => validateTimeRange(editFromTime, editToTime),
    [editFromTime, editToTime]
  );

  const activeTimeSlots = useMemo(() => {
    const slots = Array.from(new Set(divisions.map((d) => d.timeSlot)));
    return slots.sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
  }, [divisions]);

  const unassignedDivisionsBySlot = useMemo(() => {
    const map = new Map<string, DivisionWithMeta[]>();
    for (const d of divisions) {
      if (d.teacherId) continue;
      const list = map.get(d.timeSlot) ?? [];
      list.push(d);
      map.set(d.timeSlot, list);
    }
    return map;
  }, [divisions]);

  const handleAddNewRange = () => {
    if (!newRangeValidation.valid) {
      setNewRangeError(newRangeValidation.error);
      return;
    }
    setNewRangeError(null);
    const range = newRangeValidation.range;
    setNewUnavailableRanges((prev) => {
      if (prev.some((r) => isSameRange(r, range))) return prev;
      return sortRanges([...prev, range]);
    });
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onAddTeacher({
      name,
      email: email.trim() || null,
      phone: null,
      specialization: specialization.trim() || null,
      maxDivisions,
      unavailableTimes: [],
      unavailableRanges: newUnavailableRanges,
    });
    setName('');
    setEmail('');
    setNewUnavailableRanges([]);
    setNewRangeError(null);
  };

  const handleToggleTeacherSlotConstraint = async (
    teacherId: string,
    currentTimes: string[],
    currentRanges: UnavailableTimeRange[],
    slot: string,
    makeUnavailable: boolean
  ) => {
    const norm = normalizeTimeToHHMM(slot);
    if (!norm) return;
    const nextTimes = makeUnavailable
      ? Array.from(new Set([...currentTimes, norm]))
      : currentTimes.filter((t) => (normalizeTimeToHHMM(t) ?? t) !== norm);
    await onUpdateTeacherAvailability(teacherId, nextTimes, currentRanges);
  };

  const handleAddTeacherRange = async (
    teacherId: string,
    currentTimes: string[],
    currentRanges: UnavailableTimeRange[]
  ) => {
    if (!editRangeValidation.valid) {
      setEditRangeError(editRangeValidation.error);
      return;
    }
    setEditRangeError(null);
    const range = editRangeValidation.range;
    if (currentRanges.some((r) => isSameRange(r, range))) {
      return;
    }
    const nextRanges = sortRanges([...currentRanges, range]);
    await onUpdateTeacherAvailability(teacherId, currentTimes, nextRanges);
  };

  const handleRemoveTeacherRange = async (
    teacherId: string,
    currentTimes: string[],
    currentRanges: UnavailableTimeRange[],
    targetRange: UnavailableTimeRange
  ) => {
    const nextRanges = currentRanges.filter((r) => !isSameRange(r, targetRange));
    await onUpdateTeacherAvailability(teacherId, currentTimes, nextRanges);
  };

  return (
    <div className="space-y-6">
      {/* Add Teacher + Live Workload Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Add Teacher Card */}
        <form
          onSubmit={handleAdd}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <div className="flex items-center gap-2.5 mb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Add Faculty Member
              </h2>
              <p className="text-xs text-slate-500">
                Set workload limit &amp; unavailable IST time ranges
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Teacher Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ustadha Zainab Ali"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teacher@readschool.edu"
                className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Specialization
                </label>
                <input
                  type="text"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Max Divisions
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={maxDivisions}
                  onChange={(e) => setMaxDivisions(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Unavailable From–To Time Ranges Selector */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-2">
                <CalendarRange className="h-3.5 w-3.5 text-rose-500" />
                Unavailable Time Ranges (IST)
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="block text-[10px] font-medium text-slate-500 mb-0.5">
                    From Time
                  </span>
                  <input
                    type="time"
                    aria-label="Unavailable From Time"
                    value={newFromTime}
                    onChange={(e) => {
                      setNewFromTime(e.target.value);
                      setNewRangeError(null);
                    }}
                    className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[10px] font-medium text-slate-500 mb-0.5">
                    To Time
                  </span>
                  <input
                    type="time"
                    aria-label="Unavailable To Time"
                    value={newToTime}
                    onChange={(e) => {
                      setNewToTime(e.target.value);
                      setNewRangeError(null);
                    }}
                    className={`w-full rounded-md border bg-white px-2 py-1 text-xs ${
                      !newRangeValidation.valid
                        ? 'border-rose-400 focus:outline-rose-500'
                        : 'border-slate-200'
                    }`}
                  />
                </div>
              </div>

              {(!newRangeValidation.valid || newRangeError) && (
                <p
                  role="alert"
                  className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-rose-600"
                >
                  <AlertCircle className="h-3 w-3 shrink-0" />
                  {newRangeError ??
                    (!newRangeValidation.valid ? newRangeValidation.error : '')}
                </p>
              )}

              <button
                type="button"
                disabled={!newRangeValidation.valid}
                onClick={handleAddNewRange}
                className="mt-2 w-full rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 disabled:cursor-not-allowed disabled:opacity-50"
              >
                + Add Unavailability Interval
              </button>

              {newUnavailableRanges.length > 0 ? (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {newUnavailableRanges.map((range) => (
                    <span
                      key={`${range.from}-${range.to}`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-medium text-rose-800"
                    >
                      <span>{formatTimeRange12h(range)}</span>
                      <span className="text-[10px] text-rose-500">
                        ({formatRangeDuration(range)})
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${formatTimeRange12h(range)}`}
                        onClick={() =>
                          setNewUnavailableRanges((prev) =>
                            prev.filter((item) => !isSameRange(item, range))
                          )
                        }
                        className="rounded-full p-0.5 hover:bg-rose-100 hover:text-rose-950"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-slate-400">
                  Optional: block one or more From–To periods (e.g. 06:00 AM – 12:00 PM).
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-2 w-full rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Add Teacher
            </button>
          </div>
        </form>

        {/* Live Teacher Workload Summary */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                <GraduationCap className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Live Teacher Workload &amp; Availability ({workloads.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Total divisions, student count, Zone A/B/C distribution, and unavailable periods
                </p>
              </div>
            </div>
          </div>

          {workloads.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No teachers added yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Teacher</th>
                    <th className="px-3 py-2 font-semibold">Divisions</th>
                    <th className="px-3 py-2 font-semibold">Students</th>
                    <th className="px-3 py-2 font-semibold">Zones (A/B/C)</th>
                    <th className="px-3 py-2 font-semibold">Unavailable Periods</th>
                    <th className="px-3 py-2 font-semibold">Load</th>
                    <th className="px-3 py-2 text-right font-semibold">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workloads.map((w) => {
                    const isEditing = editingTeacherId === w.teacher.id;
                    const hasRanges = w.teacher.unavailableRanges.length > 0;
                    const hasSlots = w.teacher.unavailableTimes.length > 0;

                    return (
                      <React.Fragment key={w.teacher.id}>
                        <tr className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-slate-900">
                              {w.teacher.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {w.teacher.specialization ?? 'General'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-bold text-white">
                              {w.totalDivisions} / {w.teacher.maxDivisions}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                              <Users className="h-3.5 w-3.5 text-slate-400" />
                              {w.totalStudents}
                            </span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-1">
                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                                A:{w.zoneCounts.A}
                              </span>
                              <span className="rounded bg-sky-100 px-1.5 py-0.5 font-semibold text-sky-800">
                                B:{w.zoneCounts.B}
                              </span>
                              <span className="rounded bg-indigo-100 px-1.5 py-0.5 font-semibold text-indigo-800">
                                C:{w.zoneCounts.C}
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1 max-w-[240px]">
                              {!hasRanges && !hasSlots ? (
                                <span className="text-[11px] text-slate-400">
                                  Available Anytime
                                </span>
                              ) : (
                                <>
                                  {w.teacher.unavailableRanges.map((range) => (
                                    <span
                                      key={`${range.from}-${range.to}`}
                                      className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-800"
                                      title={`Unavailable interval (${formatRangeDuration(range)})`}
                                    >
                                      <CalendarRange className="h-2.5 w-2.5 shrink-0 text-rose-600" />
                                      {formatTimeRange12h(range)}
                                      <button
                                        type="button"
                                        disabled={busy}
                                        aria-label={`Delete unavailable range ${formatTimeRange12h(range)}`}
                                        onClick={() =>
                                          handleRemoveTeacherRange(
                                            w.teacher.id,
                                            w.teacher.unavailableTimes,
                                            w.teacher.unavailableRanges,
                                            range
                                          )
                                        }
                                        className="rounded-full p-0.5 text-rose-600 hover:bg-rose-200/70 hover:text-rose-900"
                                      >
                                        <X className="h-2.5 w-2.5" />
                                      </button>
                                    </span>
                                  ))}
                                  {w.teacher.unavailableTimes.map((t) => (
                                    <span
                                      key={t}
                                      className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50/70 px-1.5 py-0.5 text-[10px] font-medium text-rose-700"
                                    >
                                      {formatTime12h(t)}
                                      <button
                                        type="button"
                                        disabled={busy}
                                        aria-label={`Delete unavailable slot ${formatTime12h(t)}`}
                                        onClick={() =>
                                          handleToggleTeacherSlotConstraint(
                                            w.teacher.id,
                                            w.teacher.unavailableTimes,
                                            w.teacher.unavailableRanges,
                                            t,
                                            false
                                          )
                                        }
                                        className="rounded-full p-0.5 text-rose-500 hover:bg-rose-200/70 hover:text-rose-900"
                                      >
                                        <X className="h-2.5 w-2.5" />
                                      </button>
                                    </span>
                                  ))}
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditRangeError(null);
                                  setEditingTeacherId(
                                    isEditing ? null : w.teacher.id
                                  );
                                }}
                                className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-50"
                              >
                                {isEditing ? 'Done' : '+ Range / Edit'}
                              </button>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="w-24">
                              <div className="flex items-center justify-between text-[10px] mb-1">
                                <span
                                  className={
                                    w.isAtOrOverLimit
                                      ? 'font-semibold text-amber-700'
                                      : 'text-emerald-700 font-medium'
                                  }
                                >
                                  {w.utilizationPct}%
                                </span>
                                {w.isAtOrOverLimit ? (
                                  <AlertCircle className="h-3 w-3 text-amber-600" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                )}
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className={`h-full rounded-full ${
                                    w.isAtOrOverLimit
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-600'
                                  }`}
                                  style={{
                                    width: `${Math.min(100, w.utilizationPct)}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onDeleteTeacher(w.teacher.id)}
                              title="Remove teacher"
                              className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>

                        {isEditing && (
                          <tr className="bg-rose-50/40">
                            <td colSpan={7} className="px-4 py-3.5">
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                                    <Clock className="h-3.5 w-3.5 text-rose-600" />
                                    Manage Availability for {w.teacher.name}
                                  </span>
                                  <span className="text-[11px] text-slate-500">
                                    Any division slot inside these intervals is automatically blocked
                                  </span>
                                </div>

                                {/* Saved intervals and slots */}
                                <div className="flex flex-wrap items-center gap-2">
                                  {w.teacher.unavailableRanges.length === 0 &&
                                  w.teacher.unavailableTimes.length === 0 ? (
                                    <span className="text-xs italic text-slate-400">
                                      No unavailability intervals or blocked slots configured.
                                    </span>
                                  ) : (
                                    <>
                                      {w.teacher.unavailableRanges.map(
                                        (range) => (
                                          <span
                                            key={`${range.from}-${range.to}`}
                                            className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-3 py-1 text-[11px] font-semibold text-rose-800 shadow-2xs"
                                          >
                                            <CalendarRange className="h-3 w-3 text-rose-600" />
                                            <span>{formatTimeRange12h(range)}</span>
                                            <span className="text-[10px] font-normal text-rose-500">
                                              ({formatRangeDuration(range)})
                                            </span>
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() =>
                                                handleRemoveTeacherRange(
                                                  w.teacher.id,
                                                  w.teacher.unavailableTimes,
                                                  w.teacher.unavailableRanges,
                                                  range
                                                )
                                              }
                                              title="Delete interval"
                                              className="rounded-full p-0.5 text-rose-600 hover:bg-rose-100"
                                            >
                                              <X className="h-3 w-3" />
                                            </button>
                                          </span>
                                        )
                                      )}
                                      {w.teacher.unavailableTimes.map((t) => (
                                        <span
                                          key={t}
                                          className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-700"
                                        >
                                          <span>Slot: {formatTime12h(t)}</span>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() =>
                                              handleToggleTeacherSlotConstraint(
                                                w.teacher.id,
                                                w.teacher.unavailableTimes,
                                                w.teacher.unavailableRanges,
                                                t,
                                                false
                                              )
                                            }
                                            title="Remove blocked slot"
                                            className="rounded-full p-0.5 hover:bg-rose-100"
                                          >
                                            <X className="h-3 w-3" />
                                          </button>
                                        </span>
                                      ))}
                                    </>
                                  )}
                                </div>

                                {/* Add From-To Interval Controls */}
                                <div className="flex flex-wrap items-end gap-2.5 rounded-lg border border-rose-200/80 bg-white p-2.5">
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                      From Time
                                    </label>
                                    <input
                                      type="time"
                                      aria-label={`From Time for ${w.teacher.name}`}
                                      value={editFromTime}
                                      onChange={(e) => {
                                        setEditFromTime(e.target.value);
                                        setEditRangeError(null);
                                      }}
                                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                                      To Time
                                    </label>
                                    <input
                                      type="time"
                                      aria-label={`To Time for ${w.teacher.name}`}
                                      value={editToTime}
                                      onChange={(e) => {
                                        setEditToTime(e.target.value);
                                        setEditRangeError(null);
                                      }}
                                      className={`rounded-md border bg-white px-2.5 py-1 text-xs ${
                                        !editRangeValidation.valid
                                          ? 'border-rose-400'
                                          : 'border-slate-200'
                                      }`}
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    disabled={busy || !editRangeValidation.valid}
                                    onClick={() =>
                                      handleAddTeacherRange(
                                        w.teacher.id,
                                        w.teacher.unavailableTimes,
                                        w.teacher.unavailableRanges
                                      )
                                    }
                                    className="rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
                                  >
                                    + Add Unavailability Interval
                                  </button>

                                  {(!editRangeValidation.valid ||
                                    editRangeError) && (
                                    <span
                                      role="alert"
                                      className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600"
                                    >
                                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                      {editRangeError ??
                                        (!editRangeValidation.valid
                                          ? editRangeValidation.error
                                          : '')}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Teacher Schedule Matrix (Time Slot vs Teacher) */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 p-4">
          <h2 className="text-base font-semibold text-slate-900">
            Teacher Schedule Matrix (Time Slot × Faculty)
          </h2>
          <p className="text-xs text-slate-500">
            Prevents double-booking and automatically blocks any slot inside a teacher&apos;s unavailable From–To intervals or single blocked slots.
          </p>
        </div>

        {activeTimeSlots.length === 0 || workloads.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Create divisions and add teachers to inspect the schedule matrix.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="sticky left-0 z-20 min-w-[160px] border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700">
                    Time Slot (IST)
                  </th>
                  {workloads.map((w) => (
                    <th
                      key={w.teacher.id}
                      className="min-w-[185px] border-r border-slate-200 px-3 py-2.5 font-semibold text-slate-800"
                    >
                      <div>{w.teacher.name}</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        {w.totalDivisions} div · {w.totalStudents} students
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {activeTimeSlots.map((slot) => {
                  const zone = getZoneFromTime(slot);
                  const openDivs = unassignedDivisionsBySlot.get(slot) ?? [];

                  return (
                    <tr key={slot} className="hover:bg-slate-50/50">
                      <td className="sticky left-0 z-10 border-r border-slate-200 bg-white px-3 py-2.5">
                        <div className="font-semibold text-slate-900">
                          {formatTime12h(slot)}
                        </div>
                        <div className="mt-1">
                          <ZoneBadge zone={zone} />
                        </div>
                      </td>

                      {workloads.map((w) => {
                        const assignedDiv = w.divisions.find(
                          (d) => d.timeSlot === slot
                        );
                        const unavailableMatch = getTeacherUnavailabilityMatch(
                          w.teacher,
                          slot
                        );

                        return (
                          <td
                            key={w.teacher.id}
                            className="border-r border-slate-100 p-2 align-middle"
                          >
                            {assignedDiv ? (
                              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5">
                                <div>
                                  <div className="font-bold text-emerald-900">
                                    L{assignedDiv.level} · {assignedDiv.code}
                                  </div>
                                  <div className="text-[10px] text-emerald-700">
                                    {assignedDiv.studentCount}/
                                    {assignedDiv.maxCapacity} students
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    onAssignTeacher(assignedDiv.id, null)
                                  }
                                  title="Unassign teacher"
                                  className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-white hover:text-rose-600"
                                >
                                  Clear
                                </button>
                              </div>
                            ) : unavailableMatch ? (
                              <div className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/80 px-2.5 py-1.5">
                                <div className="min-w-0">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700">
                                    <Ban className="h-3 w-3 shrink-0" />
                                    Unavailable
                                  </span>
                                  {unavailableMatch.kind === 'range' && (
                                    <div className="truncate text-[10px] text-rose-600">
                                      {formatTimeRange12h(unavailableMatch.range)}
                                    </div>
                                  )}
                                </div>
                                {unavailableMatch.kind === 'slot' ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      handleToggleTeacherSlotConstraint(
                                        w.teacher.id,
                                        w.teacher.unavailableTimes,
                                        w.teacher.unavailableRanges,
                                        slot,
                                        false
                                      )
                                    }
                                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-white"
                                  >
                                    Unblock
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setEditRangeError(null);
                                      setEditingTeacherId(w.teacher.id);
                                    }}
                                    title="Review or delete this unavailability interval in the table above"
                                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-white"
                                  >
                                    Edit
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                {openDivs.length > 0 ? (
                                  <select
                                    disabled={busy}
                                    value=""
                                    onChange={(e) => {
                                      if (e.target.value) {
                                        onAssignTeacher(
                                          e.target.value,
                                          w.teacher.id
                                        );
                                      }
                                    }}
                                    className="w-full rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-2 py-1.5 text-[11px] text-slate-600 hover:border-emerald-400"
                                  >
                                    <option value="">+ Assign div...</option>
                                    {openDivs.map((od) => (
                                      <option key={od.id} value={od.id}>
                                        L{od.level} · {od.code} ({od.studentCount}
                                        /10)
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="flex-1 text-center text-[11px] text-slate-400">
                                    Available
                                  </span>
                                )}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    handleToggleTeacherSlotConstraint(
                                      w.teacher.id,
                                      w.teacher.unavailableTimes,
                                      w.teacher.unavailableRanges,
                                      slot,
                                      true
                                    )
                                  }
                                  title="Mark teacher unavailable at this time"
                                  className="shrink-0 rounded border border-slate-200 px-1.5 py-1 text-[10px] font-medium text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  Block
                                </button>
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
