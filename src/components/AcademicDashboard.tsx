'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Database,
  GitMerge,
  GraduationCap,
  Layers,
  RefreshCw,
  RotateCcw,
  Users,
  XCircle,
} from 'lucide-react';
import {
  addStudentsBatch,
  addTeacher,
  assignStudentToDivision,
  assignTeacherToDivision,
  autoAllocateUnassigned,
  createDivision,
  deleteDivision,
  deleteStudent,
  deleteTeacher,
  loadAcademicSnapshot,
  mergeDivisions,
  resetDemoData,
  updateTeacherAvailability,
} from '@/lib/academic-store';
import {
  computeTeacherWorkloads,
  detectSmartMergeSuggestions,
  enrichDivisions,
} from '@/lib/division-engine';
import {
  AppViewTab,
  Division,
  ParsedCsvStudentRow,
  Student,
  Teacher,
} from '@/types/academic';
import { DivisionBuilderView } from './DivisionBuilderView';
import { MasterTimetableView } from './MasterTimetableView';
import { StudentPoolView } from './StudentPoolView';
import { SupabaseSetupModal } from './SupabaseSetupModal';
import { TeacherMatrixView } from './TeacherMatrixView';

export function AcademicDashboard() {
  const [activeTab, setActiveTab] = useState<AppViewTab>('divisions');
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [storageMode, setStorageMode] = useState<'supabase' | 'local-demo'>(
    'local-demo'
  );
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);

  const showToast = useCallback(
    (type: 'success' | 'error', message: string) => {
      setToast({ type, message });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const applySnapshot = useCallback(
    (snap: {
      teachers: Teacher[];
      divisions: Division[];
      students: Student[];
      storageMode: 'supabase' | 'local-demo';
    }) => {
      setTeachers(snap.teachers);
      setDivisions(snap.divisions);
      setStudents(snap.students);
      setStorageMode(snap.storageMode);
    },
    []
  );

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await loadAcademicSnapshot();
      applySnapshot(snap);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to load data.'
      );
    } finally {
      setLoading(false);
    }
  }, [applySnapshot, showToast]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const runAction = useCallback(
    async (
      fn: () => Promise<{
        teachers: Teacher[];
        divisions: Division[];
        students: Student[];
        storageMode: 'supabase' | 'local-demo';
      }>,
      successMsg?: string
    ) => {
      setBusy(true);
      try {
        const snap = await fn();
        applySnapshot(snap);
        if (successMsg) showToast('success', successMsg);
      } catch (err) {
        showToast(
          'error',
          err instanceof Error ? err.message : 'Operation failed.'
        );
      } finally {
        setBusy(false);
      }
    },
    [applySnapshot, showToast]
  );

  const enrichedDivisions = useMemo(
    () => enrichDivisions(divisions, students, teachers),
    [divisions, students, teachers]
  );

  const mergeSuggestions = useMemo(
    () => detectSmartMergeSuggestions(enrichedDivisions),
    [enrichedDivisions]
  );

  const teacherWorkloads = useMemo(
    () => computeTeacherWorkloads(teachers, enrichedDivisions),
    [teachers, enrichedDivisions]
  );

  const unassignedCount = useMemo(
    () => students.filter((s) => !s.divisionId).length,
    [students]
  );

  const singleStudentCount = useMemo(
    () => enrichedDivisions.filter((d) => d.isSingleStudent).length,
    [enrichedDivisions]
  );

  const handleAutoAllocate = async (levelFilter?: number) => {
    setBusy(true);
    try {
      const res = await autoAllocateUnassigned(levelFilter);
      applySnapshot(res.snapshot);
      showToast(
        'success',
        `Allocated ${res.allocatedCount} student(s) and created ${res.createdDivisionsCount} new division(s).`
      );
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Auto-allocation failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const tabs: {
    id: AppViewTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number | string;
    badgeTone?: 'amber' | 'violet' | 'slate';
  }[] = [
    {
      id: 'students',
      label: 'CSV Import & Student Pool',
      icon: Users,
      badge: unassignedCount > 0 ? `${unassignedCount} pool` : undefined,
      badgeTone: 'amber',
    },
    {
      id: 'divisions',
      label: 'Division Builder & Smart Merge',
      icon: Layers,
      badge:
        mergeSuggestions.length > 0
          ? `${mergeSuggestions.length} merge`
          : undefined,
      badgeTone: 'violet',
    },
    {
      id: 'timetable',
      label: 'Master Timetable',
      icon: CalendarClock,
      badge: enrichedDivisions.length,
      badgeTone: 'slate',
    },
    {
      id: 'teachers',
      label: 'Teacher Workload & Matrix',
      icon: GraduationCap,
      badge: teachers.length,
      badgeTone: 'slate',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
              <BookOpen className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">
                READ Online Islamic School
              </h1>
              <p className="text-xs text-slate-500">
                Academic Division, Smart Clubbing & Timetable Management (IST · Levels 1–14)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                storageMode === 'supabase'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <Database className="h-3.5 w-3.5" />
              {storageMode === 'supabase'
                ? 'Supabase Connected'
                : 'Demo Mode (Local)'}
            </button>

            {storageMode === 'local-demo' && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(resetDemoData, 'Demo dataset reset to defaults.')
                }
                title="Reset local demo dataset"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Demo
              </button>
            )}

            <button
              type="button"
              disabled={loading || busy}
              onClick={refreshData}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {/* KPI Bar */}
        <div className="border-t border-slate-100 bg-slate-50/70">
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-3 px-4 py-3 sm:grid-cols-5 sm:px-6">
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                Total Students
              </div>
              <div className="mt-0.5 text-lg font-bold text-slate-900">
                {students.length}{' '}
                <span className="text-xs font-medium text-amber-700">
                  ({unassignedCount} unassigned)
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
              <div className="text-[11px] font-medium text-slate-500">
                Active Divisions
              </div>
              <div className="mt-0.5 text-lg font-bold text-slate-900">
                {enrichedDivisions.length}{' '}
                <span className="text-xs font-normal text-slate-500">
                  (Max 10/div)
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('divisions')}
              className={`rounded-lg border px-3 py-2 text-left transition ${
                singleStudentCount > 0
                  ? 'border-amber-300 bg-amber-50 hover:bg-amber-100/70'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Single-Student Alerts
              </div>
              <div className="mt-0.5 text-lg font-bold text-amber-800">
                {singleStudentCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('divisions')}
              className={`rounded-lg border px-3 py-2 text-left transition ${
                mergeSuggestions.length > 0
                  ? 'border-violet-300 bg-violet-50 hover:bg-violet-100/70'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-medium text-slate-600">
                <GitMerge className="h-3.5 w-3.5 text-violet-600" />
                Merge Suggestions
              </div>
              <div className="mt-0.5 text-lg font-bold text-violet-800">
                {mergeSuggestions.length}
              </div>
            </button>

            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 col-span-2 sm:col-span-1">
              <div className="text-[11px] font-medium text-slate-500">
                IST Time Zones
              </div>
              <div className="mt-1 flex items-center gap-1 text-[11px] font-semibold">
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                  A: 6–9am
                </span>
                <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-800">
                  B: 10–5pm
                </span>
                <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-indigo-800">
                  C: &gt;5pm
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav className="-mb-px flex gap-1 overflow-x-auto">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-xs font-semibold transition ${
                    isActive
                      ? 'border-emerald-700 text-emerald-800'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        tab.badgeTone === 'amber'
                          ? 'bg-amber-100 text-amber-800'
                          : tab.badgeTone === 'violet'
                          ? 'bg-violet-100 text-violet-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Toast Banner */}
      {toast && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-xs ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <XCircle className="h-4 w-4 text-rose-600" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-500 hover:text-slate-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
            Loading READ Online Islamic School academic data...
          </div>
        ) : (
          <>
            {activeTab === 'students' && (
              <StudentPoolView
                students={students}
                divisions={enrichedDivisions}
                busy={busy}
                onImportStudents={(rows: ParsedCsvStudentRow[]) =>
                  runAction(
                    () => addStudentsBatch(rows),
                    `Added ${rows.length} student(s) to Unassigned Pool.`
                  )
                }
                onAssignStudent={(studentId, divisionId) =>
                  runAction(
                    () => assignStudentToDivision(studentId, divisionId),
                    divisionId
                      ? 'Student assigned to division.'
                      : 'Student moved to Unassigned Pool.'
                  )
                }
                onDeleteStudent={(studentId) =>
                  runAction(
                    () => deleteStudent(studentId),
                    'Student removed.'
                  )
                }
                onAutoAllocate={handleAutoAllocate}
              />
            )}

            {activeTab === 'divisions' && (
              <DivisionBuilderView
                divisions={enrichedDivisions}
                rawDivisions={divisions}
                teachers={teachers}
                mergeSuggestions={mergeSuggestions}
                busy={busy}
                onCreateDivision={(input) =>
                  runAction(
                    () => createDivision(input),
                    'Division created and codes recalculated.'
                  )
                }
                onDeleteDivision={(divisionId) =>
                  runAction(
                    () => deleteDivision(divisionId),
                    'Division deleted; enrolled students returned to Unassigned Pool.'
                  )
                }
                onAssignTeacher={(divisionId, teacherId) =>
                  runAction(
                    () => assignTeacherToDivision(divisionId, teacherId),
                    teacherId
                      ? 'Teacher assigned without conflicts.'
                      : 'Teacher unassigned.'
                  )
                }
                onUnassignStudent={(studentId) =>
                  runAction(
                    () => assignStudentToDivision(studentId, null),
                    'Student returned to Unassigned Pool.'
                  )
                }
                onMergeDivisions={(targetId, sourceId) =>
                  runAction(
                    () => mergeDivisions(targetId, sourceId),
                    'Divisions merged and division codes recalculated!'
                  )
                }
              />
            )}

            {activeTab === 'timetable' && (
              <MasterTimetableView divisions={enrichedDivisions} />
            )}

            {activeTab === 'teachers' && (
              <TeacherMatrixView
                workloads={teacherWorkloads}
                divisions={enrichedDivisions}
                busy={busy}
                onAddTeacher={(input) =>
                  runAction(() => addTeacher(input), 'Teacher added.')
                }
                onUpdateTeacherAvailability={(
                  teacherId,
                  unavailableTimes,
                  unavailableRanges
                ) =>
                  runAction(
                    () =>
                      updateTeacherAvailability(teacherId, {
                        unavailableTimes,
                        unavailableRanges,
                      }),
                    'Teacher availability constraints updated.'
                  )
                }
                onDeleteTeacher={(teacherId) =>
                  runAction(() => deleteTeacher(teacherId), 'Teacher removed.')
                }
                onAssignTeacher={(divisionId, teacherId) =>
                  runAction(
                    () => assignTeacherToDivision(divisionId, teacherId),
                    teacherId
                      ? 'Teacher assigned to division.'
                      : 'Teacher cleared from division.'
                  )
                }
              />
            )}
          </>
        )}
      </main>

      <SupabaseSetupModal
        open={setupOpen}
        storageMode={storageMode}
        onClose={() => setSetupOpen(false)}
      />
    </div>
  );
}
