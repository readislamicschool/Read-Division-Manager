'use client';

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, Filter } from 'lucide-react';
import { DivisionWithMeta, TimeZoneCode } from '@/types/academic';
import {
  formatTime12h,
  getZoneFromTime,
  LEVELS,
  timeToMinutes,
} from '@/lib/time-utils';
import { ZoneBadge } from './ZoneBadge';

interface MasterTimetableViewProps {
  divisions: DivisionWithMeta[];
  onSelectDivisionTab?: () => void;
}

export function MasterTimetableView({ divisions }: MasterTimetableViewProps) {
  const [zoneFilter, setZoneFilter] = useState<'all' | TimeZoneCode>('all');
  const [hideEmptyLevels, setHideEmptyLevels] = useState(false);

  const filteredDivisions = useMemo(() => {
    if (zoneFilter === 'all') return divisions;
    return divisions.filter((d) => d.zone === zoneFilter);
  }, [divisions, zoneFilter]);

  const activeTimeSlots = useMemo(() => {
    const unique = Array.from(new Set(filteredDivisions.map((d) => d.timeSlot)));
    return unique.sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
  }, [filteredDivisions]);

  const visibleLevels = useMemo(() => {
    if (!hideEmptyLevels) return LEVELS;
    const used = new Set(filteredDivisions.map((d) => d.level));
    return LEVELS.filter((l) => used.has(l));
  }, [filteredDivisions, hideEmptyLevels]);

  const cellMap = useMemo(() => {
    const map = new Map<string, DivisionWithMeta[]>();
    for (const div of filteredDivisions) {
      const key = `${div.timeSlot}__${div.level}`;
      const list = map.get(key) ?? [];
      list.push(div);
      map.set(key, list);
    }
    return map;
  }, [filteredDivisions]);

  const slotTotals = useMemo(() => {
    const map = new Map<string, { classes: number; students: number }>();
    for (const slot of activeTimeSlots) {
      const slotDivs = filteredDivisions.filter((d) => d.timeSlot === slot);
      map.set(slot, {
        classes: slotDivs.length,
        students: slotDivs.reduce((acc, d) => acc + d.studentCount, 0),
      });
    }
    return map;
  }, [activeTimeSlots, filteredDivisions]);

  const levelTotals = useMemo(() => {
    const map = new Map<number, { classes: number; students: number }>();
    for (const lvl of LEVELS) {
      const lvlDivs = filteredDivisions.filter((d) => d.level === lvl);
      map.set(lvl, {
        classes: lvlDivs.length,
        students: lvlDivs.reduce((acc, d) => acc + d.studentCount, 0),
      });
    }
    return map;
  }, [filteredDivisions]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <CalendarClock className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Master Timetable Overview (IST Time × Levels 1–14)
            </h2>
            <p className="text-xs text-slate-500">
              Shows total active classes per time slot across all 14 academic levels
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <Filter className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
            {(['all', 'A', 'B', 'C'] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoneFilter(z)}
                className={`rounded-md px-2.5 py-1 font-medium transition ${
                  zoneFilter === z
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {z === 'all' ? 'All Zones' : `Zone ${z}`}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 hover:bg-slate-50">
            <input
              type="checkbox"
              checked={hideEmptyLevels}
              onChange={(e) => setHideEmptyLevels(e.target.checked)}
              className="accent-emerald-700"
            />
            <span className="font-medium text-slate-700">
              Active Levels Only
            </span>
          </label>
        </div>
      </div>

      {activeTimeSlots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No scheduled divisions found for the selected time zone.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="sticky left-0 z-20 min-w-[165px] border-r border-slate-200 bg-slate-50 px-3 py-2.5 font-semibold text-slate-700">
                  Time Slot (IST)
                </th>
                <th className="min-w-[125px] border-r border-slate-200 bg-emerald-50/70 px-3 py-2.5 font-semibold text-emerald-900">
                  Active Classes
                </th>
                {visibleLevels.map((lvl) => (
                  <th
                    key={lvl}
                    className="min-w-[115px] border-r border-slate-200 px-2.5 py-2.5 text-center font-semibold text-slate-700"
                  >
                    Level {lvl}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {activeTimeSlots.map((slot) => {
                const zone = getZoneFromTime(slot);
                const totals = slotTotals.get(slot) ?? { classes: 0, students: 0 };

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
                    <td className="border-r border-slate-200 bg-emerald-50/30 px-3 py-2.5">
                      <div className="font-bold text-emerald-800">
                        {totals.classes} {totals.classes === 1 ? 'class' : 'classes'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {totals.students} students
                      </div>
                    </td>
                    {visibleLevels.map((lvl) => {
                      const items = cellMap.get(`${slot}__${lvl}`) ?? [];
                      return (
                        <td
                          key={lvl}
                          className="border-r border-slate-100 p-1.5 align-top"
                        >
                          {items.length === 0 ? (
                            <div className="py-2 text-center text-slate-300">—</div>
                          ) : (
                            <div className="space-y-1.5">
                              {items.map((div) => (
                                <div
                                  key={div.id}
                                  className={`rounded-lg border px-2 py-1.5 ${
                                    div.isSingleStudent
                                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                                      : !div.teacher
                                      ? 'border-rose-200 bg-rose-50/70 text-slate-800'
                                      : 'border-emerald-200 bg-emerald-50/60 text-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-bold text-slate-900">
                                      {div.code}
                                    </span>
                                    <span className="text-[11px] font-semibold">
                                      {div.studentCount}/{div.maxCapacity}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 truncate text-[10px] text-slate-600">
                                    {div.teacher ? div.teacher.name : 'No teacher'}
                                  </div>
                                  {div.isSingleStudent && (
                                    <div className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-800">
                                      <AlertTriangle className="h-2.5 w-2.5" />
                                      1 student
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-800">
                <td className="sticky left-0 z-10 border-r border-slate-200 bg-slate-100 px-3 py-2.5">
                  Level Totals
                </td>
                <td className="border-r border-slate-200 bg-emerald-100/70 px-3 py-2.5 text-emerald-900">
                  {filteredDivisions.length} total classes
                </td>
                {visibleLevels.map((lvl) => {
                  const t = levelTotals.get(lvl) ?? { classes: 0, students: 0 };
                  return (
                    <td
                      key={lvl}
                      className="border-r border-slate-200 px-2.5 py-2.5 text-center"
                    >
                      {t.classes > 0 ? (
                        <div>
                          <div className="text-slate-900">{t.classes} div</div>
                          <div className="text-[10px] font-normal text-slate-600">
                            {t.students} std
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
