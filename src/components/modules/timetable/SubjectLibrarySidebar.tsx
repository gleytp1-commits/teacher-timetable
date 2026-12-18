'use client';

import React, { useMemo, useState } from 'react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  Search,
  GripVertical,
  BookOpen,
  Layers,
  CheckCircle2,
  UserCheck,
  Filter,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import type { Subject, Teacher, TimetableEntry } from '@/types/timetable';

export interface LibraryDragData {
  source: 'library';
  subject: Subject;
  spanCount: number;
  assignedTeacherId: number | null;
}

interface DraggableLibraryCardProps {
  subject: Subject;
  activeGradeLevel?: string;
  scheduledCount: number;
  spanCount: number;
  assignedTeacherId: number | null;
  isFocused: boolean;
  onToggleFocus: (subjectId: number) => void;
}

function DraggableLibraryCard({
  subject,
  activeGradeLevel,
  scheduledCount,
  spanCount,
  assignedTeacherId,
  isFocused,
  onToggleFocus,
}: DraggableLibraryCardProps) {
  const required = Math.max(1, subject.periodsPerWeek);
  const remaining = Math.max(0, required - scheduledCount);
  const percent = Math.min(100, Math.round((scheduledCount / required) * 100));
  const isComplete = scheduledCount >= required;
  const isOver = scheduledCount > required;
  const effectiveSpan = Math.min(spanCount, Math.max(1, remaining));

  const dragData: LibraryDragData = {
    source: 'library',
    subject,
    spanCount: effectiveSpan,
    assignedTeacherId,
  };

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `library-subject-${subject.id}`,
    data: dragData,
    disabled: isComplete,
  });

  const style = transform
    ? { transform: CSS.Translate.toString(transform) }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(isComplete ? {} : listeners)}
      {...(isComplete ? {} : attributes)}
      onClick={() => onToggleFocus(subject.id)}
      title={
        isComplete
          ? `วิชา ${subject.name} จัดครบ ${required} คาบแล้ว ไม่สามารถลากวางเพิ่มได้`
          : `ลากเพื่อวาง ${effectiveSpan} คาบ (เหลือ ${remaining} คาบ)`
      }
      className={`group relative rounded-xl border p-2.5 transition-all select-none ${
        isComplete
          ? 'cursor-not-allowed border-emerald-200 bg-emerald-50/40 opacity-65'
          : isDragging
            ? 'cursor-grabbing opacity-40 shadow-none'
            : isFocused
              ? 'cursor-grab border-blue-500 bg-blue-50/50 shadow-xs ring-1 ring-blue-400 active:cursor-grabbing'
              : 'cursor-grab border-slate-200/80 bg-white hover:border-slate-300 hover:shadow-xs active:cursor-grabbing'
      }`}
    >
      <div className="flex items-start gap-2">
        <div
          className="mt-0.5 h-10 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: subject.color }}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1">
            <span className="line-clamp-1 text-xs font-bold text-slate-900">
              {subject.name}
            </span>
            <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-slate-500" />
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px]">
            <span className="truncate font-semibold" style={{ color: subject.color }}>
              {subject.gradeLevel || activeGradeLevel || 'ทุกระดับชั้น'}
            </span>
            <span className="truncate text-slate-400">{subject.department}</span>
          </div>

          {/* Hours summary + Progress Bar */}
          <div className="mt-2 space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-medium">
              <span className="text-slate-500">
                จัดแล้ว <strong className="text-slate-800">{scheduledCount}</strong> / {required} ชม.
              </span>
              {isComplete ? (
                <span
                  className={`inline-flex items-center gap-0.5 font-semibold ${
                    isOver ? 'text-amber-600' : 'text-emerald-600'
                  }`}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {isOver ? `เกิน ${scheduledCount - required}` : 'ครบแล้ว'}
                </span>
              ) : (
                <span className="font-semibold text-blue-600">เหลือ {remaining} ชม.</span>
              )}
            </div>
            <Progress
              value={percent}
              className="h-1.5 bg-slate-100"
              indicatorClassName={
                isOver ? 'bg-amber-500' : isComplete ? 'bg-emerald-500' : 'bg-blue-600'
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface SubjectLibrarySidebarProps {
  subjects: Subject[];
  teachers: Teacher[];
  entriesForActiveView: TimetableEntry[];
  viewMode: 'classroom' | 'teacher' | 'all';
  activeGradeLevel?: string;
  dragSpan: number;
  onDragSpanChange: (span: number) => void;
  selectedAssignTeacherId: string;
  onSelectAssignTeacherId: (id: string) => void;
  focusedSubjectId: number | null;
  onToggleFocusSubject: (id: number) => void;
}

export function SubjectLibrarySidebar({
  subjects,
  teachers,
  entriesForActiveView,
  viewMode,
  activeGradeLevel,
  dragSpan,
  onDragSpanChange,
  selectedAssignTeacherId,
  onSelectAssignTeacherId,
  focusedSubjectId,
  onToggleFocusSubject,
}: SubjectLibrarySidebarProps) {
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [hideCompleted, setHideCompleted] = useState(true);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const s of subjects) {
      if (s.department) set.add(s.department);
    }
    return Array.from(set).sort();
  }, [subjects]);

  const scheduledCountBySubject = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of entriesForActiveView) {
      map.set(e.subjectId, (map.get(e.subjectId) || 0) + 1);
    }
    return map;
  }, [entriesForActiveView]);

  const completedCount = useMemo(
    () => subjects.filter((s) => (scheduledCountBySubject.get(s.id) || 0) >= Math.max(1, s.periodsPerWeek)).length,
    [subjects, scheduledCountBySubject]
  );

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subjects.filter((s) => {
      if (departmentFilter !== 'ALL' && s.department !== departmentFilter) return false;
      const count = scheduledCountBySubject.get(s.id) || 0;
      const required = Math.max(1, s.periodsPerWeek);
      if (hideCompleted && count >= required) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.gradeLevel || '').toLowerCase().includes(q) ||
        s.shortName.toLowerCase().includes(q) ||
        s.code.toLowerCase().includes(q)
      );
    });
  }, [subjects, search, departmentFilter, hideCompleted, scheduledCountBySubject]);

  const totalRequired = subjects.reduce((acc, s) => acc + Math.max(1, s.periodsPerWeek), 0);
  const totalScheduled = subjects.reduce(
    (acc, s) => acc + Math.min(Math.max(1, s.periodsPerWeek), scheduledCountBySubject.get(s.id) || 0),
    0
  );

  return (
    <aside className="no-print flex w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      {/* Header */}
      <div className="border-b border-slate-100 bg-gradient-to-r from-blue-50/70 to-white px-4 py-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">คลังรายวิชา</h3>
          </div>
          <span className="rounded-full bg-blue-100/80 px-2 py-0.5 text-[10px] font-bold text-blue-700">
            {totalScheduled}/{totalRequired} ชม.
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-slate-500">
          ลากรายวิชาไปวางลงในช่องตารางได้ทันที
        </p>
      </div>

      {/* Controls: Search, Department Filter, Span & Teacher */}
      <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/50 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <Input
            placeholder="ค้นหาชื่อวิชา หรือระดับชั้น..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 rounded-lg bg-white pl-8 text-xs"
          />
        </div>

        <div className="flex items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          <Select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className="h-8 rounded-lg bg-white text-xs"
          >
            <option value="ALL">ทุกกลุ่มสาระการเรียนรู้</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        </div>

        {/* Multi-period drag span selector */}
        <div>
          <div className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
            <Layers className="h-3 w-3 text-blue-500" />
            <span>จำนวนคาบต่อเนื่องเมื่อวาง</span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/60 p-0.5">
            {[1, 2, 3].map((span) => (
              <button
                key={span}
                type="button"
                onClick={() => onDragSpanChange(span)}
                className={`rounded-md py-1 text-[11px] font-semibold transition ${
                  dragSpan === span
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {span} คาบ
              </button>
            ))}
          </div>
        </div>

        {/* Teacher selector when viewing by classroom */}
        {viewMode !== 'teacher' && (
          <div>
            <div className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
              <UserCheck className="h-3 w-3 text-emerald-600" />
              <span>ครูผู้สอนเมื่อลากวาง</span>
            </div>
            <Select
              value={selectedAssignTeacherId}
              onChange={(e) => onSelectAssignTeacherId(e.target.value)}
              className="h-8 rounded-lg bg-white text-xs"
            >
              <option value="AUTO">อัตโนมัติ (ตามกลุ่มสาระฯ)</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.prefix}
                  {t.firstName} {t.lastName}
                </option>
              ))}
            </Select>
          </div>
        )}
        {/* Hide completed subjects toggle */}
        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200/70 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600">
          <span className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={hideCompleted}
              onChange={(e) => setHideCompleted(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600"
            />
            ซ่อนวิชาที่จัดครบแล้ว
          </span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
            ครบ {completedCount}/{subjects.length}
          </span>
        </label>
      </div>

      {/* Scrollable Draggable Subject List */}
      <div className="flex-1 space-y-2 overflow-y-auto p-3" style={{ maxHeight: '560px' }}>
        {filteredSubjects.map((subject) => (
          <DraggableLibraryCard
            key={subject.id}
            subject={subject}
            activeGradeLevel={activeGradeLevel}
            scheduledCount={scheduledCountBySubject.get(subject.id) || 0}
            spanCount={dragSpan}
            assignedTeacherId={
              selectedAssignTeacherId !== 'AUTO' && selectedAssignTeacherId
                ? Number(selectedAssignTeacherId)
                : null
            }
            isFocused={focusedSubjectId === subject.id}
            onToggleFocus={onToggleFocusSubject}
          />
        ))}
        {filteredSubjects.length === 0 && (
          <p className="py-8 text-center text-xs text-slate-400">
            {hideCompleted && completedCount === subjects.length && subjects.length > 0
              ? 'จัดครบทุกรายวิชาแล้ว!'
              : 'ไม่พบรายวิชาที่ค้นหา'}
          </p>
        )}
      </div>
    </aside>
  );
}
