'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  ChevronDown,
  ChevronRight,
  School,
  Users,
  BookOpen,
  PanelRightClose,
  Database,
  Layers,
  Info,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import type {
  AcademicYear,
  Classroom,
  Semester,
  Subject,
  Teacher,
  TimetableEntry,
} from '@/types/timetable';

interface RightInspectorPanelProps {
  width: number;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  appVersion: string;
  classrooms: Classroom[];
  teachers: Teacher[];
  subjects: Subject[];
  entries: TimetableEntry[];
  onClose: () => void;
  onNavigateTab: (tab: string) => void;
}

type SelectedItem =
  | { kind: 'classroom'; item: Classroom }
  | { kind: 'teacher'; item: Teacher }
  | { kind: 'subject'; item: Subject }
  | null;

export function RightInspectorPanel({
  width,
  activeYear,
  activeSemester,
  appVersion,
  classrooms,
  teachers,
  subjects,
  entries,
  onClose,
  onNavigateTab,
}: RightInspectorPanelProps) {
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'classrooms' | 'teachers' | 'subjects'>('all');
  const [expanded, setExpanded] = useState({
    classrooms: true,
    teachers: true,
    subjects: false,
  });
  const [selected, setSelected] = useState<SelectedItem>(null);

  const q = query.trim().toLowerCase();

  const filteredClassrooms = useMemo(
    () =>
      classrooms.filter(
        (c) => !q || c.name.toLowerCase().includes(q) || c.gradeLevel.toLowerCase().includes(q)
      ),
    [classrooms, q]
  );

  const filteredTeachers = useMemo(
    () =>
      teachers.filter(
        (t) =>
          !q ||
          `${t.code} ${t.prefix}${t.firstName} ${t.lastName} ${t.department}`.toLowerCase().includes(q)
      ),
    [teachers, q]
  );

  const filteredSubjects = useMemo(
    () =>
      subjects.filter(
        (s) => !q || `${s.code} ${s.name} ${s.shortName} ${s.department}`.toLowerCase().includes(q)
      ),
    [subjects, q]
  );

  const countsByClass = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of entries) m.set(e.classroomId, (m.get(e.classroomId) || 0) + 1);
    return m;
  }, [entries]);

  const countsByTeacher = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of entries) m.set(e.teacherId, (m.get(e.teacherId) || 0) + 1);
    return m;
  }, [entries]);

  const toggleGroup = (key: 'classrooms' | 'teachers' | 'subjects') => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <aside
      style={{ width }}
      className="no-print ios-glass flex shrink-0 flex-col border-l border-[var(--ios-border)] text-[var(--ios-label)]"
    >
      {/* Inspector Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--ios-border)] px-3.5">
        <div className="flex items-center gap-2 text-xs font-bold tracking-wide text-[var(--ios-label-2)]">
          <Layers className="h-3.5 w-3.5 text-[var(--ios-blue)]" />
          <span>Inspector</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="ซ่อน Inspector"
          className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ios-surface-3)]/80 text-[var(--ios-label-2)] transition hover:opacity-80"
        >
          <PanelRightClose className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Search & Filter */}
      <div className="space-y-2 border-b border-[var(--ios-border)] p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--ios-label-3)]" />
          <Input
            placeholder="ค้นหาใน Inspector..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 pl-8 text-xs"
          />
        </div>
        <Select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value as 'all' | 'classrooms' | 'teachers' | 'subjects')}
          className="h-8 text-xs"
        >
          <option value="all">ทั้งหมด ({classrooms.length + teachers.length + subjects.length})</option>
          <option value="classrooms">ห้องเรียน ({classrooms.length})</option>
          <option value="teachers">ครูผู้สอน ({teachers.length})</option>
          <option value="subjects">รายวิชา ({subjects.length})</option>
        </Select>
      </div>

      {/* Tree View */}
      <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5 text-xs">
        {/* Classrooms Node */}
        {(filterType === 'all' || filterType === 'classrooms') && (
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('classrooms')}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ios-label-2)] hover:bg-[var(--ios-surface-3)] hover:text-[var(--ios-label)]"
            >
              <span className="flex items-center gap-1.5">
                {expanded.classrooms ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <School className="h-3.5 w-3.5 text-[#0EA5E9]" />
                ห้องเรียน
              </span>
              <span className="font-mono text-[10px] text-[var(--ios-label-3)]">{filteredClassrooms.length}</span>
            </button>
            {expanded.classrooms && (
              <div className="mt-0.5 space-y-0.5 pl-4">
                {filteredClassrooms.map((c) => {
                  const isSel = selected?.kind === 'classroom' && selected.item.id === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelected({ kind: 'classroom', item: c })}
                      onDoubleClick={() => onNavigateTab('timetable')}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition ${
                        isSel
                          ? 'bg-[hsl(var(--accent))] text-[var(--ios-blue)]'
                          : 'text-[var(--ios-label)] hover:bg-[var(--ios-surface-3)]'
                      }`}
                    >
                      <span className="truncate font-medium">ห้อง {c.name}</span>
                      <span className="font-mono text-[10px] text-[var(--ios-label-3)]">
                        {countsByClass.get(c.id) || 0} คาบ
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Teachers Node */}
        {(filterType === 'all' || filterType === 'teachers') && (
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('teachers')}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ios-label-2)] hover:bg-[var(--ios-surface-3)] hover:text-[var(--ios-label)]"
            >
              <span className="flex items-center gap-1.5">
                {expanded.teachers ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <Users className="h-3.5 w-3.5 text-[#8B5CF6]" />
                ครูผู้สอน
              </span>
              <span className="font-mono text-[10px] text-[var(--ios-label-3)]">{filteredTeachers.length}</span>
            </button>
            {expanded.teachers && (
              <div className="mt-0.5 space-y-0.5 pl-4">
                {filteredTeachers.map((t) => {
                  const isSel = selected?.kind === 'teacher' && selected.item.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelected({ kind: 'teacher', item: t })}
                      onDoubleClick={() => onNavigateTab('teachers')}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition ${
                        isSel
                          ? 'bg-[hsl(var(--accent))] text-[var(--ios-blue)]'
                          : 'text-[var(--ios-label)] hover:bg-[var(--ios-surface-3)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
                        <span className="truncate">
                          {t.prefix}
                          {t.firstName} {t.lastName}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--ios-label-3)]">
                        {countsByTeacher.get(t.id) || 0}/{t.maxPeriodsPerWeek}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Subjects Node */}
        {(filterType === 'all' || filterType === 'subjects') && (
          <div>
            <button
              type="button"
              onClick={() => toggleGroup('subjects')}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--ios-label-2)] hover:bg-[var(--ios-surface-3)] hover:text-[var(--ios-label)]"
            >
              <span className="flex items-center gap-1.5">
                {expanded.subjects ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                <BookOpen className="h-3.5 w-3.5 text-[#22C55E]" />
                รายวิชา
              </span>
              <span className="font-mono text-[10px] text-[var(--ios-label-3)]">{filteredSubjects.length}</span>
            </button>
            {expanded.subjects && (
              <div className="mt-0.5 space-y-0.5 pl-4">
                {filteredSubjects.map((s) => {
                  const isSel = selected?.kind === 'subject' && selected.item.id === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelected({ kind: 'subject', item: s })}
                      onDoubleClick={() => onNavigateTab('subjects')}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition ${
                        isSel
                          ? 'bg-[hsl(var(--accent))] text-[var(--ios-blue)]'
                          : 'text-[var(--ios-label)] hover:bg-[var(--ios-surface-3)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="h-2 w-2 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
                        <span className="truncate">{s.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[var(--ios-label-3)]">{s.periodsPerWeek} ชม.</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Properties Panel */}
      <div className="border-t border-[var(--ios-border)] bg-[var(--ios-surface-2)]/70 p-3 text-xs">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--ios-label-3)]">
          <Info className="h-3.5 w-3.5 text-[var(--ios-blue)]" />
          <span>Properties</span>
        </div>

        {selected?.kind === 'classroom' && (
          <div className="space-y-1.5 rounded-xl border border-[var(--ios-border)] bg-[var(--ios-surface)] p-3">
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">ห้องเรียน</span>
              <span className="font-bold text-[var(--ios-blue)]">{selected.item.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">ระดับชั้น</span>
              <span className="text-[var(--ios-label)]">{selected.item.gradeLevel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">คาบที่จัดแล้ว</span>
              <span className="font-mono font-semibold text-[var(--ios-green)]">
                {countsByClass.get(selected.item.id) || 0} คาบ
              </span>
            </div>
          </div>
        )}

        {selected?.kind === 'teacher' && (
          <div className="space-y-1.5 rounded-xl border border-[var(--ios-border)] bg-[var(--ios-surface)] p-3">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--ios-label-2)]">ครูผู้สอน</span>
              <span className="truncate font-semibold text-[var(--ios-label)]">
                {selected.item.prefix}
                {selected.item.firstName} {selected.item.lastName}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">กลุ่มสาระฯ</span>
              <span className="truncate text-[var(--ios-label)]">{selected.item.department}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">ภาระสอน</span>
              <span className="font-mono text-[var(--ios-blue)]">
                {countsByTeacher.get(selected.item.id) || 0} / {selected.item.maxPeriodsPerWeek} คาบ
              </span>
            </div>
          </div>
        )}

        {selected?.kind === 'subject' && (
          <div className="space-y-1.5 rounded-xl border border-[var(--ios-border)] bg-[var(--ios-surface)] p-3">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--ios-label-2)]">รายวิชา</span>
              <span className="truncate font-semibold text-[var(--ios-label)]">{selected.item.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">กลุ่มสาระฯ</span>
              <span className="truncate text-[var(--ios-label)]">{selected.item.department}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">จำนวนคาบ</span>
              <span className="font-mono text-[var(--ios-green)]">{selected.item.periodsPerWeek} คาบ/สัปดาห์</span>
            </div>
          </div>
        )}

        {!selected && (
          <div className="space-y-1.5 rounded-xl border border-[var(--ios-border)] bg-[var(--ios-surface)] p-3">
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">ภาคเรียน</span>
              <span className="font-medium text-[var(--ios-label)]">
                {activeSemester?.name || '-'} / {activeYear?.year || '-'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ios-label-2)]">คาบสอนรวม</span>
              <span className="font-mono font-semibold text-[var(--ios-blue)]">{entries.length} คาบ</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[var(--ios-label-2)]">
                <Database className="h-3 w-3 text-[var(--ios-green)]" />
                SQLite
              </span>
              <span className="font-mono text-[10px] text-[var(--ios-green)]">Offline Ready • v{appVersion}</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
