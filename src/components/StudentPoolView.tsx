'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  DivisionWithMeta,
  ParsedCsvStudentRow,
  Student,
  TimeZoneCode,
} from '@/types/academic';
import { parseStudentsCsv, SAMPLE_STUDENTS_CSV } from '@/lib/csv-parser';
import {
  formatTime12h,
  getZoneFromTime,
  LEVELS,
  normalizeTimeToHHMM,
} from '@/lib/time-utils';
import { ZoneBadge } from './ZoneBadge';

interface StudentPoolViewProps {
  students: Student[];
  divisions: DivisionWithMeta[];
  busy: boolean;
  onImportStudents: (rows: ParsedCsvStudentRow[]) => Promise<void>;
  onAssignStudent: (studentId: string, divisionId: string | null) => Promise<void>;
  onDeleteStudent: (studentId: string) => Promise<void>;
  onAutoAllocate: (levelFilter?: number) => Promise<void>;
}

export function StudentPoolView({
  students,
  divisions,
  busy,
  onImportStudents,
  onAssignStudent,
  onDeleteStudent,
  onAutoAllocate,
}: StudentPoolViewProps) {
  const [csvText, setCsvText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [poolMode, setPoolMode] = useState<'unassigned' | 'all'>('unassigned');

  // Single student quick add
  const [singleName, setSingleName] = useState('');
  const [singleAdm, setSingleAdm] = useState('');
  const [singleLevel, setSingleLevel] = useState<number>(1);
  const [singleTime, setSingleTime] = useState('19:00');
  const [singleContact, setSingleContact] = useState('');

  const parsedCsv = useMemo(() => {
    if (!csvText.trim()) return null;
    return parseStudentsCsv(csvText);
  }, [csvText]);

  const unassignedCount = useMemo(
    () => students.filter((s) => !s.divisionId).length,
    [students]
  );

  const divisionLookup = useMemo(
    () => new Map(divisions.map((d) => [d.id, d])),
    [divisions]
  );

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (poolMode === 'unassigned' && s.divisionId) return false;
      if (levelFilter !== 'all' && s.level !== Number(levelFilter)) return false;
      if (zoneFilter !== 'all' && s.preferredZone !== (zoneFilter as TimeZoneCode)) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = s.fullName.toLowerCase().includes(q);
        const matchAdm = (s.admissionNo ?? '').toLowerCase().includes(q);
        if (!matchName && !matchAdm) return false;
      }
      return true;
    });
  }, [students, poolMode, levelFilter, zoneFilter, searchQuery]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCsvText(String(ev.target?.result ?? ''));
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_STUDENTS_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'read-school-students-sample.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmImport = async () => {
    if (!parsedCsv || parsedCsv.validRows.length === 0) return;
    await onImportStudents(parsedCsv.validRows);
    setCsvText('');
  };

  const handleSingleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const normTime = normalizeTimeToHHMM(singleTime);
    if (!singleName.trim() || !normTime) return;
    await onImportStudents([
      {
        rowNumber: 1,
        admissionNo: singleAdm.trim() || null,
        fullName: singleName.trim(),
        level: singleLevel,
        preferredTime: normTime,
        guardianContact: singleContact.trim() || null,
        notes: null,
      },
    ]);
    setSingleName('');
    setSingleAdm('');
    setSingleContact('');
  };

  return (
    <div className="space-y-6">
      {/* Top Import & Quick Add Row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* CSV Importer */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Student CSV Import
                </h2>
                <p className="text-xs text-slate-500">
                  Columns: full_name, level (1–14), preferred_time (IST e.g. 07:30 PM or 19:30)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCsvText(SAMPLE_STUDENTS_CSV)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Load Sample CSV
              </button>
              <button
                type="button"
                onClick={handleDownloadSample}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Template
              </button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                Upload CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={5}
            placeholder="Paste CSV rows here or upload a .csv file..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50/50 p-3 font-mono text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
          />

          {parsedCsv && (
            <div className="mt-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {parsedCsv.validRows.length} valid student(s) ready
                  </span>
                  {parsedCsv.errors.length > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-rose-600">
                      <AlertCircle className="h-4 w-4" />
                      {parsedCsv.errors.length} row error(s)
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCsvText('')}
                    className="rounded-md px-2.5 py-1 text-slate-600 hover:bg-slate-200/70"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={busy || parsedCsv.validRows.length === 0}
                    onClick={handleConfirmImport}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import {parsedCsv.validRows.length} to Unassigned Pool
                  </button>
                </div>
              </div>

              {parsedCsv.errors.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800">
                  {parsedCsv.errors.map((err) => (
                    <div key={err.rowNumber}>
                      <strong>Row {err.rowNumber}:</strong> {err.message}
                    </div>
                  ))}
                </div>
              )}

              {parsedCsv.validRows.length > 0 && (
                <div className="max-h-36 overflow-y-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-1.5 font-medium">Name</th>
                        <th className="px-3 py-1.5 font-medium">Level</th>
                        <th className="px-3 py-1.5 font-medium">Time (IST)</th>
                        <th className="px-3 py-1.5 font-medium">Auto Zone</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedCsv.validRows.slice(0, 8).map((row) => (
                        <tr key={row.rowNumber}>
                          <td className="px-3 py-1.5 font-medium text-slate-800">
                            {row.fullName}
                          </td>
                          <td className="px-3 py-1.5">Level {row.level}</td>
                          <td className="px-3 py-1.5">
                            {formatTime12h(row.preferredTime)}
                          </td>
                          <td className="px-3 py-1.5">
                            <ZoneBadge zone={getZoneFromTime(row.preferredTime)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parsedCsv.validRows.length > 8 && (
                    <div className="bg-slate-50 px-3 py-1 text-[11px] text-slate-500">
                      + {parsedCsv.validRows.length - 8} more rows...
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quick Single Student Form */}
        <form
          onSubmit={handleSingleAdd}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center gap-2.5 mb-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                <UserPlus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Add Single Student
                </h2>
                <p className="text-xs text-slate-500">
                  Enters the Unassigned Pool immediately
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={singleName}
                  onChange={(e) => setSingleName(e.target.value)}
                  placeholder="e.g. Abdullah Al-Amin"
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Level (1–14) *
                  </label>
                  <select
                    value={singleLevel}
                    onChange={(e) => setSingleLevel(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                  >
                    {LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        Level {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preferred IST Time *
                  </label>
                  <input
                    type="time"
                    required
                    value={singleTime}
                    onChange={(e) => setSingleTime(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Admission No
                  </label>
                  <input
                    type="text"
                    value={singleAdm}
                    onChange={(e) => setSingleAdm(e.target.value)}
                    placeholder="READ-205"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Guardian Phone
                  </label>
                  <input
                    type="text"
                    value={singleContact}
                    onChange={(e) => setSingleContact(e.target.value)}
                    placeholder="+91-98..."
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between pt-3 border-t border-slate-100">
            <div className="text-xs text-slate-500">
              Detected: <ZoneBadge zone={getZoneFromTime(singleTime)} />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Add Student
            </button>
          </div>
        </form>
      </div>

      {/* Unassigned Students Pool & Directory */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {poolMode === 'unassigned'
                  ? `Unassigned Students Pool (${unassignedCount})`
                  : `All Students Directory (${students.length})`}
              </h2>
              <p className="text-xs text-slate-500">
                Auto-group by Level & Time Slot (max 10/division) or assign manually
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setPoolMode('unassigned')}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  poolMode === 'unassigned'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Unassigned ({unassignedCount})
              </button>
              <button
                type="button"
                onClick={() => setPoolMode('all')}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  poolMode === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Students ({students.length})
              </button>
            </div>

            <button
              type="button"
              disabled={busy || unassignedCount === 0}
              onClick={() =>
                onAutoAllocate(
                  levelFilter !== 'all' ? Number(levelFilter) : undefined
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-800 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Group{' '}
              {levelFilter !== 'all' ? `Level ${levelFilter}` : 'All Unassigned'}{' '}
              (Max 10)
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search student name or admission no..."
              className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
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
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="all">All Time Zones</option>
            <option value="A">Zone A (06:00–09:00 AM)</option>
            <option value="B">Zone B (10:00 AM–05:00 PM)</option>
            <option value="C">Zone C (After 05:00 PM)</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Student</th>
                <th className="px-4 py-2.5 font-semibold">Level</th>
                <th className="px-4 py-2.5 font-semibold">Preferred Time (IST)</th>
                <th className="px-4 py-2.5 font-semibold">Zone</th>
                <th className="px-4 py-2.5 font-semibold">Assigned Division</th>
                <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-slate-500"
                  >
                    {poolMode === 'unassigned'
                      ? 'No unassigned students match your filters. All caught up!'
                      : 'No students match your filters.'}
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student) => {
                  const compatibleDivs = divisions.filter(
                    (d) =>
                      d.level === student.level &&
                      (d.id === student.divisionId || d.remainingSeats > 0)
                  );
                  const currentDiv = student.divisionId
                    ? divisionLookup.get(student.divisionId)
                    : null;

                  return (
                    <tr key={student.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900">
                          {student.fullName}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {student.admissionNo ?? 'No ID'}
                          {student.guardianContact ? ` · ${student.guardianContact}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                          Level {student.level}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-700">
                        {formatTime12h(student.preferredTime)}
                      </td>
                      <td className="px-4 py-2.5">
                        <ZoneBadge zone={student.preferredZone} />
                      </td>
                      <td className="px-4 py-2.5">
                        <select
                          disabled={busy}
                          value={student.divisionId ?? ''}
                          onChange={(e) =>
                            onAssignStudent(
                              student.id,
                              e.target.value ? e.target.value : null
                            )
                          }
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                            currentDiv
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                          }`}
                        >
                          <option value="">— Unassigned Pool —</option>
                          {compatibleDivs.map((div) => (
                            <option key={div.id} value={div.id}>
                              {div.code} · {formatTime12h(div.timeSlot)} (
                              {div.studentCount}/{div.maxCapacity})
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onDeleteStudent(student.id)}
                          title="Remove student"
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
