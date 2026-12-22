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
  GraduationCap,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import type { Classroom, Subject, Teacher, TimetableEntry } from '@/types/timetable';

export interface LibraryDragData {
  source: 'library';
  subject: Subject;
  spanCount: number;
  assignedTeacherId: number | null;
  targetClassroomId?: number | null;
  targetClassroomName?: string;
}

interface LibraryCardItem {
  key: string;
  subject: Subject;
  classroom?: Classroom;
  displayTitle: string;
  displaySubtitle: string;
  scheduledCount: number;
}

function normalizeGradeToken(raw: string | undefined): string {
  if (!raw) return '';
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  const mPrimary = s.match(/(?:ประถมศึกษาปีที่|ป\.?)(\d+)/);
  if (mPrimary) return `ป.${mPrimary[1]}`;
  const mSecondary = s.match(/(?:มัธยมศึกษาปีที่|ม\.?)(\d+)/);
  if (mSecondary) return `ม.${mSecondary[1]}`;
  const mKindergarten = s.match(/(?:อนุบาลปีที่|อนุบาล|อ\.?)(\d+)/);
  if (mKindergarten) return `อ.${mKindergarten[1]}`;
  return s;
}

function classroomMatchesSubjectGrade(classroom: Classroom, subject: Subject): boolean {
  const subGrade = normalizeGradeToken(subject.gradeLevel);
  if (!subGrade) return true;
  const clsGrade = normalizeGradeToken(classroom.gradeLevel);
  const clsNameGrade = normalizeGradeToken(classroom.name);
  return clsGrade === subGrade || clsNameGrade === subGrade;
}

interface DraggableLibraryCardProps {
  item: LibraryCardItem;
  spanCount: number;
  assignedTeacherId: number | null;
  isFocused: boolean;
  onToggleFocus: (subjectId: number) => void;
}

function DraggableLibraryCard({
  item,
  spanCount,
  assignedTeacherId,
  isFocused,
  onToggleFocus,
}: DraggableLibraryCardProps) {
  const { subject, classroom, displayTitle, displaySubtitle, scheduledCount } = item;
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
    targetClassroomId: classroom ? classroom.id : null,
    targetClassroomName: classroom?.name,
  };

  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: item.key,
    data: dragData,
    disabled: isComplete,
  });

  const style = transform ? { transform: CSS.Translate.toString(transform) } : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(isComplete ? {} : listeners)}
      {...(isComplete ? {} : attributes)}
      onClick={() => onToggleFocus(subject.id)}
      title={
        isComplete
          ? `${displayTitle} จัดครบ ${required} คาบแล้ว ไม่สามารถลากวางเพิ่มได้`
          : `ลากเพื่อวาง ${displayTitle} (${effectiveSpan} คาบ • เหลือ ${remaining} คาบ)`
      }
      className={`library-card group relative rounded-xl border p-2.5 transition-colors select-none ${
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
              {displayTitle}
            </span>
            <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-300 group-hover:text-slate-500" />
          </div>

          <div className="mt-0.5 flex items-center justify-between gap-2 text-[10.5px]">
            <span className="truncate font-semibold" style={{ color: subject.color }}>
              {displaySubtitle}
            </span>
            <span className="truncate text-slate-400">{subject.department}</span>
          </div>

          {/* Hours summary + Progress Bar */}
          <div className="mt-2 space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-medium">
              <span className="text-slate-500">
                จัดแล้ว <strong className="text-slate-800">{scheduledCount}</strong> / {required} คาบ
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
                <span className="font-semibold text-blue-600">เหลือ {remaining} คาบ</span>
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
  classrooms: Classroom[];
  allEntries: TimetableEntry[];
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
  classrooms,
  allEntries,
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
  const [classroomFilter, setClassroomFilter] = useState('ALL');
  const [hideCompleted, setHideCompleted] = useState(true);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const s of subjects) {
      if (s.department) set.add(s.department);
    }
    return Array.from(set).sort();
  }, [subjects]);

  // Scheduled count per (subjectId) in classroom/all views
  const scheduledCountBySubject = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of entriesForActiveView) {
      map.set(e.subjectId, (map.get(e.subjectId) || 0) + 1);
    }
    return map;
  }, [entriesForActiveView]);

  // Scheduled count per (subjectId, classroomId) across the whole school for Teacher View
  const scheduledCountBySubjectClass = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of allEntries) {
      const k = `${e.subjectId}:${e.classroomId}`;
      map.set(k, (map.get(k) || 0) + 1);
    }
    return map;
  }, [allEntries]);

  // Build library items:
  // - In 'teacher' view: split each subject by classroom (e.g., "คณิตศาสตร์ ม.1", "คณิตศาสตร์ ม.2")
  // - In 'classroom'/'all' view: 1 card per subject
  const allItems = useMemo<LibraryCardItem[]>(() => {
    if (viewMode === 'teacher' && classrooms.length > 0) {
      const list: LibraryCardItem[] = [];
      for (const subject of subjects) {
        const matched = classrooms.filter((c) => classroomMatchesSubjectGrade(c, subject));
        const targetClasses = matched.length > 0 ? matched : classrooms;
        for (const cls of targetClasses) {
          const count = scheduledCountBySubjectClass.get(`${subject.id}:${cls.id}`) || 0;
          list.push({
            key: `library-subject-${subject.id}-class-${cls.id}`,
            subject,
            classroom: cls,
            displayTitle: `${subject.name} ${cls.name}`,
            displaySubtitle: cls.gradeLevel || subject.gradeLevel || cls.name,
            scheduledCount: count,
          });
        }
      }
      return list;
    }

    return subjects.map((subject) => ({
      key: `library-subject-${subject.id}`,
      subject,
      displayTitle: subject.name,
      displaySubtitle: subject.gradeLevel || activeGradeLevel || 'ทุกระดับชั้น',
      scheduledCount: scheduledCountBySubject.get(subject.id) || 0,
    }));
  }, [
    viewMode,
    classrooms,
    subjects,
    scheduledCountBySubjectClass,
    scheduledCountBySubject,
    activeGradeLevel,
  ]);

  const completedCount = useMemo(
    () => allItems.filter((item) => item.scheduledCount >= Math.max(1, item.subject.periodsPerWeek)).length,
    [allItems]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allItems.filter((item) => {
      if (departmentFilter !== 'ALL' && item.subject.department !== departmentFilter) return false;
      if (
        viewMode === 'teacher' &&
        classroomFilter !== 'ALL' &&
        String(item.classroom?.id || '') !== classroomFilter
      ) {
        return false;
      }
      const required = Math.max(1, item.subject.periodsPerWeek);
      if (hideCompleted && item.scheduledCount >= required) return false;
      if (!q) return true;
      const haystack = [
        item.displayTitle,
        item.displaySubtitle,
        item.subject.name,
        item.subject.shortName,
        item.subject.gradeLevel || '',
        item.subject.code,
        item.classroom?.name || '',
        item.classroom?.gradeLevel || '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allItems, search, departmentFilter, classroomFilter, viewMode, hideCompleted]);

  const totalRequired = allItems.reduce((acc, item) => acc + Math.max(1, item.subject.periodsPerWeek), 0);
  const totalScheduled = allItems.reduce(
    (acc, item) => acc + Math.min(Math.max(1, item.subject.periodsPerWeek), item.scheduledCount),
    0
  );

  return (
    <aside className="planner-library no-print flex w-72 shrink-0 flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      {/* Header */}
      <div className="library-heading px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">
              คลังรายวิชา
            </h3>
          </div>
          <span className="rounded-full bg-blue-100/80 px-2 py-0.5 text-[10px] font-bold text-blue-700">
            {totalScheduled}/{totalRequired} คาบ
          </span>
        </div>
        <Progress className="mt-3 h-1.5" value={totalRequired ? 100 * totalScheduled / totalRequired : 0} />
        <p className="mt-2 text-xs text-[var(--ios-label-2)]">ลากวิชาไปวางในช่องว่าง</p>
      </div>

      {/* Controls: Search, Classroom Filter (Teacher View), Department Filter, Span & Teacher */}
      <div className="space-y-2.5 border-b border-slate-100 bg-slate-50/50 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <Input
            type="search" aria-label="ค้นหารายวิชา"
            placeholder={
              viewMode === 'teacher'
                ? 'ค้นหา เช่น คณิตศาสตร์ ม.1...'
                : 'ค้นหาชื่อวิชา หรือระดับชั้น...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 rounded-lg bg-white pl-8 text-xs"
          />
        </div>

        <details className="library-filters">
          <summary className="cursor-pointer text-xs font-semibold text-[var(--ios-blue)]">
            ตัวกรองวิชา {departmentFilter !== 'ALL' || (viewMode === 'teacher' && classroomFilter !== 'ALL') ? '• ใช้งานอยู่' : ''}
          </summary>
        {/* Classroom filter when scheduling in Teacher view */}
        {viewMode === 'teacher' && classrooms.length > 0 && (
          <div className="flex items-center gap-1.5">
            <GraduationCap className="h-3.5 w-3.5 shrink-0 text-blue-500" />
            <Select
              value={classroomFilter}
              onChange={(e) => setClassroomFilter(e.target.value)}
              className="h-8 rounded-lg bg-white text-xs"
            >
              <option value="ALL">ทุกห้องเรียน ({classrooms.length} ห้อง)</option>
              {classrooms.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  ห้อง {c.name} ({c.gradeLevel})
                </option>
              ))}
            </Select>
          </div>
        )}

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

        </details>
        {/* Multi-period drag span selector */}
        <div>
          <div className="mb-1 flex items-center gap-1 text-[10.5px] font-semibold text-slate-500">
            <Layers className="h-3 w-3 text-blue-500" />
            <span>คาบต่อเนื่อง</span>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/60 p-0.5">
            {[1, 2, 3].map((span) => (
              <button
                key={span} aria-pressed={span === dragSpan}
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
            ครบ {completedCount}/{allItems.length}
          </span>
        </label>
      </div>

      {/* Scrollable Draggable Subject List */}
      <div className="library-items flex-1 space-y-2 overflow-y-auto p-3">
        {filteredItems.map((item) => (
          <DraggableLibraryCard
            key={item.key}
            item={item}
            spanCount={dragSpan}
            assignedTeacherId={
              selectedAssignTeacherId !== 'AUTO' && selectedAssignTeacherId
                ? Number(selectedAssignTeacherId)
                : null
            }
            isFocused={focusedSubjectId === item.subject.id}
            onToggleFocus={onToggleFocusSubject}
          />
        ))}
        {filteredItems.length === 0 && (
          <p className="py-8 text-center text-xs text-slate-400">
            {hideCompleted && completedCount === allItems.length && allItems.length > 0
              ? 'จัดครบทุกรายวิชาแล้ว!'
              : 'ไม่พบรายวิชาที่ค้นหา'}
          </p>
        )}
      </div>
    </aside>
  );
}
