'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  GitMerge,
  Layers,
  Plus,
  Trash2,
  UserMinus,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Division,
  DivisionWithMeta,
  SmartMergeSuggestion,
  Teacher,
  TimeZoneCode,
} from '@/types/academic';
import { getTeacherAssignmentBlockReason } from '@/lib/division-engine';
import {
  formatTime12h,
  getZoneFromTime,
  LEVELS,
  normalizeTimeToHHMM,
} from '@/lib/time-utils';
import { ZoneBadge } from './ZoneBadge';

interface DivisionBuilderViewProps {
  divisions: DivisionWithMeta[];
  rawDivisions: Division[];
  teachers: Teacher[];
  mergeSuggestions: SmartMergeSuggestion[];
  busy: boolean;
  onCreateDivision: (input: {
    level: number;
    timeSlot: string;
    teacherId: string | null;
    notes?: string | null;
  }) => Promise<void>;
  onDeleteDivision: (divisionId: string) => Promise<void>;
  onAssignTeacher: (divisionId: string, teacherId: string | null) => Promise<void>;
  onUnassignStudent: (studentId: string) => Promise<void>;
  onMergeDivisions: (targetDivisionId: string, sourceDivisionId: string) => Promise<void>;
}

export function DivisionBuilderView({
  divisions,
  rawDivisions,
  teachers,
  mergeSuggestions,
  busy,
  onCreateDivision,
  onDeleteDivision,
  onAssignTeacher,
  onUnassignStudent,
  onMergeDivisions,
}: DivisionBuilderViewProps) {
  const [newLevel, setNewLevel] = useState<number>(1);
  const [newTime, setNewTime] = useState<string>('19:00');
  const [newTeacherId, setNewTeacherId] = useState<string>('');
  const [newNotes, setNewNotes] = useState<string>('');

  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [onlySingleAlerts, setOnlySingleAlerts] = useState(false);
  const [onlyNoTeacher, setOnlyNoTeacher] = useState(false);

  // Track user's preferred target division per merge suggestion id
  const [mergeTargets, setMergeTargets] = useState<Record<string, 'A' | 'B'>>({});

  const normalizedNewTime = normalizeTimeToHHMM(newTime) ?? '19:00';
  const newZone = getZoneFromTime(normalizedNewTime);

  const singleStudentCount = useMemo(
    () => divisions.filter((d) => d.isSingleStudent).length,
    [divisions]
  );

  const filteredDivisions = useMemo(() => {
    return divisions.filter((d) => {
      if (levelFilter !== 'all' && d.level !== Number(levelFilter)) return false;
      if (zoneFilter !== 'all' && d.zone !== (zoneFilter as TimeZoneCode)) return false;
      if (onlySingleAlerts && !d.isSingleStudent) return false;
      if (onlyNoTeacher && d.teacherId !== null) return false;
      return true;
    });
  }, [divisions, levelFilter, zoneFilter, onlySingleAlerts, onlyNoTeacher]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateDivision({
      level: newLevel,
      timeSlot: normalizedNewTime,
      teacherId: newTeacherId || null,
      notes: newNotes.trim() || null,
    });
    setNewTeacherId('');
    setNewNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Smart Merge Suggestions Panel */}
      <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50/80 via-white to-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-100 text-violet-700">
              <GitMerge className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Smart Clubbing & Merge Suggestions ({mergeSuggestions.length})
              </h2>
              <p className="text-xs text-slate-600">
                Same-level divisions within 30–60 minutes with &lt;10 combined students
              </p>
            </div>
          </div>

          {singleStudentCount > 0 && (
            <button
              type="button"
              onClick={() => setOnlySingleAlerts((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                onlySingleAlerts
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              {singleStudentCount} Single-Student Alert
              {singleStudentCount > 1 ? 's' : ''}
            </button>
          )}
        </div>

        {mergeSuggestions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-violet-200 bg-white/70 px-4 py-5 text-center text-xs text-slate-500">
            No mergeable nearby divisions right now. All same-level divisions within 60 minutes have 10+ combined students or optimal grouping.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {mergeSuggestions.map((sug) => {
              const keepChoice = mergeTargets[sug.id] ?? 'A';
              const targetDiv = keepChoice === 'A' ? sug.divisionA : sug.divisionB;
              const sourceDiv = keepChoice === 'A' ? sug.divisionB : sug.divisionA;

              return (
                <div
                  key={sug.id}
                  className="flex flex-col justify-between rounded-xl border border-violet-200 bg-white p-4 shadow-2xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                          Level {sug.level}
                        </span>
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">
                          {sug.gapMinutes} min gap
                        </span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          {sug.combinedStudents}/10 combined
                        </span>
                      </div>
                      {(sug.divisionA.isSingleStudent ||
                        sug.divisionB.isSingleStudent) && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          <AlertTriangle className="h-3 w-3" />
                          Single-Student
                        </span>
                      )}
                    </div>

                    <div className="my-2.5 flex items-center gap-2 text-xs">
                      <div
                        className={`flex-1 rounded-lg border p-2 ${
                          keepChoice === 'A'
                            ? 'border-violet-400 bg-violet-50/70'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="font-bold text-slate-900">
                          {sug.divisionA.code} ({sug.divisionA.studentCount}/10)
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {formatTime12h(sug.divisionA.timeSlot)}
                        </div>
                      </div>

                      <ArrowRight className="h-4 w-4 shrink-0 text-violet-500" />

                      <div
                        className={`flex-1 rounded-lg border p-2 ${
                          keepChoice === 'B'
                            ? 'border-violet-400 bg-violet-50/70'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="font-bold text-slate-900">
                          {sug.divisionB.code} ({sug.divisionB.studentCount}/10)
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {formatTime12h(sug.divisionB.timeSlot)}
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500">{sug.reason}</p>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500">Keep slot:</span>
                      <button
                        type="button"
                        onClick={() =>
                          setMergeTargets((prev) => ({ ...prev, [sug.id]: 'A' }))
                        }
                        className={`rounded-md px-2 py-1 font-semibold ${
                          keepChoice === 'A'
                            ? 'bg-violet-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {sug.divisionA.code} ({formatTime12h(sug.divisionA.timeSlot)})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setMergeTargets((prev) => ({ ...prev, [sug.id]: 'B' }))
                        }
                        className={`rounded-md px-2 py-1 font-semibold ${
                          keepChoice === 'B'
                            ? 'bg-violet-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {sug.divisionB.code} ({formatTime12h(sug.divisionB.timeSlot)})
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onMergeDivisions(targetDiv.id, sourceDiv.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-violet-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
                    >
                      <GitMerge className="h-3.5 w-3.5" />
                      Merge into {targetDiv.code}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create New Division Form */}
      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Plus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Create Division Manually
              </h2>
              <p className="text-xs text-slate-500">
                Zone & letter code ([Zone][A/B/C...][2]) are assigned chronologically within Level & Zone
              </p>
            </div>
          </div>
          <ZoneBadge zone={newZone} showRange />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Level (1–14)
            </label>
            <select
              value={newLevel}
              onChange={(e) => setNewLevel(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium"
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  Level {l}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Time Slot (IST)
            </label>
            <input
              type="time"
              required
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Assign Teacher (No Double-Booking)
            </label>
            <select
              value={newTeacherId}
              onChange={(e) => setNewTeacherId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium"
            >
              <option value="">— Unassigned —</option>
              {teachers.map((t) => {
                const block = getTeacherAssignmentBlockReason(
                  t,
                  normalizedNewTime,
                  rawDivisions
                );
                return (
                  <option key={t.id} value={t.id} disabled={Boolean(block)}>
                    {t.name}
                    {block ? ` (${block.message})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="e.g. Beginner batch"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Create Division
            </button>
          </div>
        </div>
      </form>

      {/* Divisions Directory */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-emerald-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Active Divisions ({filteredDivisions.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
            >
              <option value="all">All 14 Levels</option>
              {LEVELS.map((l) => (
                <option key={l} value={String(l)}>
                  Level {l}
                </option>
              ))}
            </select>

            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5"
            >
              <option value="all">All Zones</option>
              <option value="A">Zone A</option>
              <option value="B">Zone B</option>
              <option value="C">Zone C</option>
            </select>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={onlySingleAlerts}
                onChange={(e) => setOnlySingleAlerts(e.target.checked)}
                className="accent-amber-600"
              />
              <span className="font-medium text-slate-700">
                Single-Student Alert
              </span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={onlyNoTeacher}
                onChange={(e) => setOnlyNoTeacher(e.target.checked)}
                className="accent-emerald-700"
              />
              <span className="font-medium text-slate-700">
                Needs Teacher
              </span>
            </label>
          </div>
        </div>

        {filteredDivisions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No divisions match your current filters.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredDivisions.map((div) => {
              const capacityPct = Math.min(
                100,
                Math.round((div.studentCount / div.maxCapacity) * 100)
              );

              return (
                <div
                  key={div.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-4 shadow-xs transition ${
                    div.isSingleStudent
                      ? 'border-amber-400 ring-2 ring-amber-100'
                      : 'border-slate-200'
                  }`}
                >
                  <div>
                    {/* Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-9 min-w-[2.75rem] items-center justify-center rounded-lg bg-slate-900 px-2 text-sm font-bold text-white">
                          {div.code}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-slate-900">
                              Level {div.level}
                            </span>
                            <ZoneBadge zone={div.zone} />
                          </div>
                          <div className="text-xs font-medium text-slate-500">
                            {formatTime12h(div.timeSlot)} IST
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeleteDivision(div.id)}
                        title="Delete division (returns students to Unassigned Pool)"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Single Student Alert Banner */}
                    {div.isSingleStudent && (
                      <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        Single-Student Alert: Consider clubbing or merging.
                      </div>
                    )}

                    {/* Capacity Bar */}
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                          <Users className="h-3.5 w-3.5" />
                          Enrollment
                        </span>
                        <span
                          className={`font-bold ${
                            div.studentCount >= div.maxCapacity
                              ? 'text-emerald-700'
                              : div.isSingleStudent
                              ? 'text-amber-700'
                              : 'text-slate-800'
                          }`}
                        >
                          {div.studentCount} / {div.maxCapacity}
                          {div.studentCount >= div.maxCapacity ? ' (FULL)' : ''}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${
                            div.isSingleStudent
                              ? 'bg-amber-500'
                              : div.studentCount >= div.maxCapacity
                              ? 'bg-emerald-600'
                              : 'bg-sky-500'
                          }`}
                          style={{ width: `${capacityPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Teacher Assignment */}
                    <div className="mt-3">
                      <label className="flex items-center gap-1 text-[11px] font-medium text-slate-500 mb-1">
                        <UserCheck className="h-3 w-3" />
                        Assigned Teacher
                      </label>
                      <select
                        disabled={busy}
                        value={div.teacherId ?? ''}
                        onChange={(e) =>
                          onAssignTeacher(
                            div.id,
                            e.target.value ? e.target.value : null
                          )
                        }
                        className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                          div.teacherId
                            ? 'border-slate-200 bg-slate-50 text-slate-800'
                            : 'border-rose-200 bg-rose-50/70 text-rose-700'
                        }`}
                      >
                        <option value="">— No Teacher Assigned —</option>
                        {teachers.map((t) => {
                          const block = getTeacherAssignmentBlockReason(
                            t,
                            div.timeSlot,
                            rawDivisions,
                            div.id
                          );
                          return (
                            <option
                              key={t.id}
                              value={t.id}
                              disabled={Boolean(block)}
                            >
                              {t.name}
                              {block ? ` (${block.message})` : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {/* Students List */}
                    <div className="mt-3 border-t border-slate-100 pt-2.5">
                      <div className="text-[11px] font-medium text-slate-500 mb-1.5">
                        Roster ({div.studentCount})
                      </div>
                      {div.students.length === 0 ? (
                        <div className="text-xs italic text-slate-400">
                          Empty division — assign students from Pool
                        </div>
                      ) : (
                        <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                          {div.students.map((st) => (
                            <div
                              key={st.id}
                              className="flex items-center justify-between rounded-md bg-slate-50 px-2 py-1 text-xs"
                            >
                              <span className="truncate font-medium text-slate-700">
                                {st.fullName}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onUnassignStudent(st.id)}
                                title="Return to Unassigned Pool"
                                className="ml-2 shrink-0 rounded p-0.5 text-slate-400 hover:bg-amber-100 hover:text-amber-700"
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
