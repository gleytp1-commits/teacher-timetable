'use client';

import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  Plus,
  Printer,
  FileSpreadsheet,
  FileDown,
  Image as ImageIcon,
  Trash2,
  ArrowRightLeft,
  Pencil,
  User,
  Coffee,
  Clock,
  GraduationCap,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Users,
  CalendarDays,
  X,
  Undo2,
  Redo2,
  Copy,
  CheckCircle2,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronLeft, ChevronRight, Share, Rows3,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ApiError, getDesktopAPI, unwrap } from '@/lib/api';
import {
  renderClassroomTimetableCanvas,
  renderTeacherTimetableCanvas,
} from '@/lib/timetableCanvasRenderer';
import {
  THAI_DAYS,
  type AcademicYear,
  type AppSettings,
  type Classroom,
  type ConflictDetail,
  type SchoolConflictReport,
  type Semester,
  type Subject,
  type Teacher,
  type TimeSlot,
  type TimetableEntry,
} from '@/types/timetable';
import {
  SubjectLibrarySidebar,
  type LibraryDragData,
} from './timetable/SubjectLibrarySidebar';
import {
  DraggableEntryCard,
  DroppableGridCell,
  TrashDropZone,
  type EntryDragData,
} from './timetable/DndTimetablePrimitives';

const DAY_STYLE_MAP: Record<
  number,
  { dot: string; badgeBg: string; badgeText: string; rowHover: string }
> = {
  1: { dot: '#eab308', badgeBg: 'bg-amber-50', badgeText: 'text-amber-800', rowHover: 'hover:bg-amber-50/20' },
  2: { dot: '#ec4899', badgeBg: 'bg-pink-50', badgeText: 'text-pink-800', rowHover: 'hover:bg-pink-50/20' },
  3: { dot: '#10b981', badgeBg: 'bg-emerald-50', badgeText: 'text-emerald-800', rowHover: 'hover:bg-emerald-50/20' },
  4: { dot: '#f97316', badgeBg: 'bg-orange-50', badgeText: 'text-orange-800', rowHover: 'hover:bg-orange-50/20' },
  5: { dot: '#0ea5e9', badgeBg: 'bg-sky-50', badgeText: 'text-sky-800', rowHover: 'hover:bg-sky-50/20' },
  6: { dot: '#8b5cf6', badgeBg: 'bg-violet-50', badgeText: 'text-violet-800', rowHover: 'hover:bg-violet-50/20' },
  7: { dot: '#ef4444', badgeBg: 'bg-rose-50', badgeText: 'text-rose-800', rowHover: 'hover:bg-rose-50/20' },
};

type EntryPayload = {
  academicYearId: number;
  semesterId: number;
  dayOfWeek: number;
  timeSlotId: number;
  teacherId: number;
  subjectId: number;
  classroomId: number;
  studentGroup: string;
  roomOverride: string;
  notes: string;
};

type HistoryAction =
  | { kind: 'add'; createdIds: number[]; payloads: EntryPayload[]; label: string }
  | {
      kind: 'move';
      entryId: number;
      fromDay: number;
      fromSlotId: number;
      toDay: number;
      toSlotId: number;
      label: string;
    }
  | { kind: 'delete'; deletedEntryId: number; payload: EntryPayload; label: string };

function parseTimeToMins(t: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
}

function overlaps(sA: string, eA: string, sB: string, eB: string): boolean {
  const a1 = parseTimeToMins(sA);
  const a2 = parseTimeToMins(eA);
  const b1 = parseTimeToMins(sB);
  const b2 = parseTimeToMins(eB);
  if (a1 < 0 || a2 < 0 || b1 < 0 || b2 < 0) return false;
  return a1 < b2 && a2 > b1;
}

interface TimetableModuleProps {
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  timeSlots: TimeSlot[];
  entries: TimetableEntry[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onExportExcel: (filters: { teacherId?: number; classroomId?: number; title?: string }) => void;
  onExportPdf: () => void;
  onPrint: () => void;
  onOpenAutoGenerator?: () => void;
}

export function TimetableModule({
  settings,
  activeYear,
  activeSemester,
  teachers,
  subjects,
  classrooms,
  timeSlots,
  entries,
  onRefresh,
  onNotify,
  onExportExcel,
  onExportPdf,
  onPrint,
  onOpenAutoGenerator,
}: TimetableModuleProps) {
  const [viewMode, setViewMode] = useState<'classroom' | 'teacher' | 'all'>('teacher');
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>(
    classrooms[0]?.id ? String(classrooms[0].id) : ''
  );
  const [quickAddClassOpen, setQuickAddClassOpen] = useState(false);
  const [quickClassName, setQuickClassName] = useState('');
  const [quickClassGrade, setQuickClassGrade] = useState('มัธยมศึกษาปีที่ 1');
  const [quickClassTeacherId, setQuickClassTeacherId] = useState('');
  const [creatingClass, setCreatingClass] = useState(false);
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    teachers[0]?.id ? String(teachers[0].id) : ''
  );
  const [focusedSubjectId, setFocusedSubjectId] = useState<number | null>(null);
  const [compact, setCompact] = useState(false);
  const [showLibrary, setShowLibrary] = useState(true);

  // Subject Library Drag Options
  const [dragSpan, setDragSpan] = useState<number>(1);
  const [selectedAssignTeacherId, setSelectedAssignTeacherId] = useState<string>('AUTO');
  const [copyMode, setCopyMode] = useState(false);

  // Active drag state for DragOverlay & Real-time availability highlights
  const [activeDrag, setActiveDrag] = useState<LibraryDragData | EntryDragData | null>(null);
  const dropTarget = useRef<string | number | null>(null);
  const ctrlPressedRef = useRef(false);
  const mutatingRef = useRef(false);

  // Auto-Save indicator
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<string>('');

  // Undo / Redo Stacks
  const [undoStack, setUndoStack] = useState<HistoryAction[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryAction[]>([]);

  // Dialog state for Add / Edit entry
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimetableEntry | null>(null);
  const [formDay, setFormDay] = useState<number>(1);
  const [formSlotId, setFormSlotId] = useState<number>(0);
  const [formTeacherId, setFormTeacherId] = useState<string>('');
  const [formSubjectId, setFormSubjectId] = useState<string>('');
  const [formClassroomId, setFormClassroomId] = useState<string>('');
  const [formStudentGroup, setFormStudentGroup] = useState<string>('');
  const [formRoomOverride, setFormRoomOverride] = useState<string>('');
  const [formNotes, setFormNotes] = useState<string>('');
  const [saving, setSaving] = useState(false);

  // Conflict Detection & Highlighting state
  const [conflictAlertOpen, setConflictAlertOpen] = useState(false);
  const [activeConflicts, setActiveConflicts] = useState<ConflictDetail[]>([]);
  const [highlightedCellKeys, setHighlightedCellKeys] = useState<Set<string>>(new Set());
  const [highlightedEntryIds, setHighlightedEntryIds] = useState<Set<number>>(new Set());
  const [schoolReportOpen, setSchoolReportOpen] = useState(false);
  const [schoolReport, setSchoolReport] = useState<SchoolConflictReport | null>(null);
  const [scanningSchool, setScanningSchool] = useState(false);

  // Track Ctrl key for Copy-on-Drag (and reset cleanly on window blur)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Control') ctrlPressedRef.current = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control') ctrlPressedRef.current = false;
    };
    const onBlur = () => {
      ctrlPressedRef.current = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Mouse + Touch sensors with activation threshold so clicks still open Edit modal
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } })
  );

  const effectiveClassroomId =
    selectedClassroomId && classrooms.some((c) => String(c.id) === selectedClassroomId)
      ? selectedClassroomId
      : classrooms[0]?.id
        ? String(classrooms[0].id)
        : '';
  const effectiveTeacherId =
    selectedTeacherId && teachers.some((t) => String(t.id) === selectedTeacherId)
      ? selectedTeacherId
      : teachers[0]?.id
        ? String(teachers[0].id)
        : '';

  const targets = viewMode === 'teacher' ? teachers : classrooms;
  const targetId = viewMode === 'teacher' ? effectiveTeacherId : effectiveClassroomId;
  const targetIndex = targets.findIndex(t => String(t.id) === targetId);
  function stepTarget(offset: number) {
    const target = targets[targetIndex + offset];
    if (!target) return;
    if (viewMode === 'teacher') setSelectedTeacherId(String(target.id));
    else setSelectedClassroomId(String(target.id));
    setFocusedSubjectId(null);
  }

  const workingDays = useMemo(() => {
    const ids = settings.workingDays?.length ? settings.workingDays : [1, 2, 3, 4, 5];
    return THAI_DAYS.filter((d) => ids.includes(d.id));
  }, [settings.workingDays]);

  const nonBreakSlots = useMemo(() => timeSlots.filter((s) => !s.isBreak), [timeSlots]);
  const slotById = useMemo(() => new Map(timeSlots.map((s) => [s.id, s])), [timeSlots]);
  const classroomById = useMemo(() => new Map(classrooms.map((c) => [c.id, c])), [classrooms]);

  const filteredEntries = useMemo(() => {
    if (viewMode === 'classroom' && effectiveClassroomId) {
      return entries.filter((e) => e.classroomId === Number(effectiveClassroomId));
    }
    if (viewMode === 'teacher' && effectiveTeacherId) {
      return entries.filter((e) => e.teacherId === Number(effectiveTeacherId));
    }
    return entries;
  }, [entries, viewMode, effectiveClassroomId, effectiveTeacherId]);

  const week = useMemo(() => {
    const days = new Set(workingDays.map(d => d.id));
    const slots = new Set(nonBreakSlots.map(slot => slot.id));
    const occupied = new Set(filteredEntries
      .filter(e => days.has(e.dayOfWeek) && slots.has(e.timeSlotId))
      .map(e => e.dayOfWeek + '-' + e.timeSlotId)).size;
    return { occupied, total: days.size * slots.size };
  }, [workingDays, nonBreakSlots, filteredEntries]);

  const currentTitle = useMemo(() => {
    if (viewMode === 'classroom') {
      const cls = classrooms.find((c) => c.id === Number(effectiveClassroomId));
      return cls ? `ตารางเรียน ${cls.name}` : 'ตารางเรียน';
    }
    if (viewMode === 'teacher') {
      const t = teachers.find((x) => x.id === Number(effectiveTeacherId));
      return t ? `ตารางสอน ${t.prefix}${t.firstName} ${t.lastName}` : 'ตารางสอนครู';
    }
    return 'ตารางสอนรวมทั้งโรงเรียน';
  }, [viewMode, classrooms, teachers, effectiveClassroomId, effectiveTeacherId]);

  const currentSubtitle = useMemo(() => {
    if (viewMode === 'classroom') {
      const cls = classrooms.find((c) => c.id === Number(effectiveClassroomId));
      return cls ? cls.gradeLevel : '';
    }
    if (viewMode === 'teacher') {
      const t = teachers.find((x) => x.id === Number(effectiveTeacherId));
      return t ? `กลุ่มสาระฯ ${t.department} • เกณฑ์สูงสุด ${t.maxPeriodsPerWeek} คาบ/สัปดาห์` : '';
    }
    return `${classrooms.length} ห้องเรียน • ${teachers.length} ครูผู้สอน`;
  }, [viewMode, classrooms, teachers, effectiveClassroomId, effectiveTeacherId]);

  const markSaved = useCallback(() => {
    setSaveState('saved');
    setLastSavedAt(
      new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(
        new Date()
      )
    );
  }, []);

  const pushHistory = useCallback((action: HistoryAction) => {
    setUndoStack((prev) => [...prev.slice(-29), action]);
    setRedoStack([]);
  }, []);

  const resolveTeacherForSubject = useCallback(
    (subject: Subject, preferredTeacherId: number | null): number | null => {
      if (viewMode === 'teacher' && effectiveTeacherId) return Number(effectiveTeacherId);
      if (preferredTeacherId) return preferredTeacherId;
      const sameDept = teachers.find((t) => t.isActive && t.department === subject.department);
      if (sameDept) return sameDept.id;
      return teachers[0]?.id ?? null;
    },
    [viewMode, effectiveTeacherId, teachers]
  );

  // Compute consecutive non-break slots starting from slotId
  const getConsecutiveSlots = useCallback(
    (startSlotId: number, span: number): TimeSlot[] => {
      const idx = nonBreakSlots.findIndex((s) => s.id === startSlotId);
      if (idx < 0) return [];
      return nonBreakSlots.slice(idx, idx + span);
    },
    [nonBreakSlots]
  );

  // Real-time drop availability evaluation while dragging (green = valid, red = blocked)
  const evaluateDropCell = useCallback(
    (dayId: number, slotId: number): { status: 'idle' | 'valid' | 'blocked'; reason?: string } => {
      if (!activeDrag) return { status: 'idle' };

      const targetSlot = slotById.get(slotId);
      if (!targetSlot || targetSlot.isBreak) {
        return { status: 'blocked', reason: 'ช่วงเวลาพัก' };
      }

      if (activeDrag.source === 'library') {
        const slotsToFill = getConsecutiveSlots(slotId, activeDrag.spanCount);
        if (slotsToFill.length < activeDrag.spanCount) {
          return {
            status: 'blocked',
            reason: `เหลือคาบต่อเนื่องไม่พอ (${activeDrag.spanCount} คาบ)`,
          };
        }

        const teacherId = resolveTeacherForSubject(activeDrag.subject, activeDrag.assignedTeacherId);
        const classroomId = Number(activeDrag.targetClassroomId || effectiveClassroomId || classrooms[0]?.id || 0);
        const cls = classroomById.get(classroomId);
        if (!teacherId || !cls) return { status: 'blocked', reason: 'ข้อมูลครูหรือห้องเรียนไม่ครบ' };

        const targetRoom = (cls.roomNumber || cls.name).trim().toLowerCase();
        const targetGroup = cls.name.trim().toLowerCase();

        for (const s of slotsToFill) {
          for (const e of entries) {
            if (e.dayOfWeek !== dayId) continue;
            const eSlot = slotById.get(e.timeSlotId);
            if (!eSlot || !overlaps(s.startTime, s.endTime, eSlot.startTime, eSlot.endTime)) continue;

            const eRoom = (e.roomOverride || e.roomNumber || e.classroomName || '').trim().toLowerCase();
            const eGroup = (e.studentGroup || e.classroomName || '').trim().toLowerCase();

            if (e.teacherId === teacherId) {
              return { status: 'blocked', reason: `ครูติดสอนวิชา ${e.subjectName} (${eSlot.startTime}-${eSlot.endTime})` };
            }
            if (eRoom === targetRoom) {
              return { status: 'blocked', reason: `ห้อง ${eRoom} ถูกใช้งานแล้ว` };
            }
            if (eGroup === targetGroup) {
              return { status: 'blocked', reason: `กลุ่มนักเรียน ${e.classroomName} มีเรียนแล้ว` };
            }
          }
        }
        return { status: 'valid' };
      }

      // Dragging an existing timetable entry (Move or Copy)
      const src = activeDrag.entry;
      const isCopying = copyMode || ctrlPressedRef.current;
      if (!isCopying && src.dayOfWeek === dayId && src.timeSlotId === slotId) {
        return { status: 'idle' };
      }

      const srcRoom = (src.roomOverride || src.roomNumber || src.classroomName || '').trim().toLowerCase();
      const srcGroup = (src.studentGroup || src.classroomName || '').trim().toLowerCase();

      // Check if swapping with another entry in the same classroom (allowed in move mode if neither teacher clashes)
      const swapCandidate = !isCopying
        ? entries.find(
            (e) =>
              e.id !== src.id &&
              e.dayOfWeek === dayId &&
              e.timeSlotId === slotId &&
              e.classroomId === src.classroomId
          )
        : undefined;

      for (const e of entries) {
        if (e.id === src.id) continue;
        if (swapCandidate && e.id === swapCandidate.id) continue;
        if (e.dayOfWeek !== dayId) continue;
        const eSlot = slotById.get(e.timeSlotId);
        if (!eSlot || !overlaps(targetSlot.startTime, targetSlot.endTime, eSlot.startTime, eSlot.endTime)) {
          continue;
        }
        const eRoom = (e.roomOverride || e.roomNumber || e.classroomName || '').trim().toLowerCase();
        const eGroup = (e.studentGroup || e.classroomName || '').trim().toLowerCase();

        if (e.teacherId === src.teacherId) {
          return { status: 'blocked', reason: `ครูติดสอนห้อง ${e.classroomName} ในช่วงเวลานี้` };
        }
        if (eRoom === srcRoom) {
          return { status: 'blocked', reason: `ห้อง ${eRoom} ถูกจองแล้ว` };
        }
        if (eGroup === srcGroup) {
          return { status: 'blocked', reason: `กลุ่มนักเรียน ${src.classroomName} มีเรียนแล้ว` };
        }
      }

      return { status: 'valid' };
    },
    [
      activeDrag,
      slotById,
      getConsecutiveSlots,
      resolveTeacherForSubject,
      effectiveClassroomId,
      classrooms,
      classroomById,
      entries,
      copyMode,
    ]
  );

  function highlightConflicts(conflicts: ConflictDetail[], attemptedDay?: number, attemptedSlotId?: number) {
    const nextCells = new Set<string>();
    const nextEntryIds = new Set<number>();
    if (attemptedDay && attemptedSlotId) {
      nextCells.add(`${attemptedDay}-${attemptedSlotId}`);
    }
    for (const c of conflicts) {
      nextCells.add(`${c.dayOfWeek}-${c.conflictingTimeSlotId}`);
      nextEntryIds.add(c.conflictingEntryId);
    }
    setHighlightedCellKeys(nextCells);
    setHighlightedEntryIds(nextEntryIds);
    setActiveConflicts(conflicts);
    setConflictAlertOpen(true);
  }

  function clearConflictHighlights() {
    setHighlightedCellKeys(new Set());
    setHighlightedEntryIds(new Set());
  }

  function openAddDialog(dayOfWeek: number, timeSlotId: number) {
    setEditingEntry(null);
    setFormDay(dayOfWeek);
    setFormSlotId(timeSlotId);
    setFormTeacherId(
      viewMode === 'teacher' && effectiveTeacherId
        ? effectiveTeacherId
        : teachers[0]?.id
          ? String(teachers[0].id)
          : ''
    );
    setFormSubjectId(subjects[0]?.id ? String(subjects[0].id) : '');
    setFormClassroomId(
      viewMode === 'classroom' && effectiveClassroomId
        ? effectiveClassroomId
        : classrooms[0]?.id
          ? String(classrooms[0].id)
          : ''
    );
    setFormStudentGroup('');
    setFormRoomOverride('');
    setFormNotes('');
    setDialogOpen(true);
  }

  function openEditDialog(entry: TimetableEntry) {
    setEditingEntry(entry);
    setFormDay(entry.dayOfWeek);
    setFormSlotId(entry.timeSlotId);
    setFormTeacherId(String(entry.teacherId));
    setFormSubjectId(String(entry.subjectId));
    setFormClassroomId(String(entry.classroomId));
    setFormStudentGroup(entry.studentGroup || '');
    setFormRoomOverride(entry.roomOverride || '');
    setFormNotes(entry.notes || '');
    setDialogOpen(true);
  }

  async function handleQuickDelete(entry: TimetableEntry) {
    if (mutatingRef.current) return;
    mutatingRef.current = true;
    setSaveState('saving');
    try {
      await unwrap(getDesktopAPI().deleteTimetableEntry(entry.id));
      pushHistory({
        kind: 'delete',
        deletedEntryId: entry.id,
        payload: {
          academicYearId: entry.academicYearId,
          semesterId: entry.semesterId,
          dayOfWeek: entry.dayOfWeek,
          timeSlotId: entry.timeSlotId,
          teacherId: entry.teacherId,
          subjectId: entry.subjectId,
          classroomId: entry.classroomId,
          studentGroup: entry.studentGroup || '',
          roomOverride: entry.roomOverride || '',
          notes: entry.notes || '',
        },
        label: `ลบวิชา ${entry.subjectName}`,
      });
      await onRefresh();
      markSaved();
      onNotify(`ลบวิชา ${entry.subjectName} ออกจากตารางแล้ว (กด Undo เพื่อเรียกคืนได้)`, 'success');
    } catch (err) {
      setSaveState('idle');
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถลบคาบสอนได้', 'error');
    } finally {
      mutatingRef.current = false;
    }
  }

  // ==================== DND-KIT HANDLERS ====================
  function handleDragStart(event: DragStartEvent) {
    const data = event.active.data.current as LibraryDragData | EntryDragData | undefined;
    if (data) setActiveDrag(data);
  }

  async function handleDragEnd(event: DragEndEvent) {
    dropTarget.current = event.over?.id ?? null;
    const dragged = activeDrag;
    setActiveDrag(null);

    if (!dragged || !event.over || mutatingRef.current) return;
    const overData = event.over.data.current as
      | { dayId?: number; slotId?: number; isTrash?: boolean }
      | undefined;

    if (!overData) return;

    // 1. Dropped on Trash Zone -> Delete entry
    if (overData.isTrash && dragged.source === 'entry') {
      await handleQuickDelete(dragged.entry);
      return;
    }

    const targetDay = overData.dayId;
    const targetSlotId = overData.slotId;
    if (!targetDay || !targetSlotId) return;

    if (!activeYear || !activeSemester) {
      onNotify('กรุณาตั้งค่าปีการศึกษาและภาคเรียนก่อน', 'error');
      return;
    }

    mutatingRef.current = true;
    setSaveState('saving');

    try {
      const api = getDesktopAPI();

      // 2. Dropped from Subject Library -> Add 1..N consecutive periods atomically
      if (dragged.source === 'library') {
        const teacherId = resolveTeacherForSubject(dragged.subject, dragged.assignedTeacherId);
        const classroomId = Number(dragged.targetClassroomId || effectiveClassroomId || classrooms[0]?.id || 0);
        const targetClassLabel = dragged.targetClassroomName
          ? ` ${dragged.targetClassroomName}`
          : '';
        if (!teacherId || !classroomId) {
          throw new Error('กรุณาเพิ่มข้อมูลครูผู้สอนและห้องเรียนก่อนจัดตาราง');
        }

        // Prevent exceeding subject's required periods per week for this classroom
        const requiredPeriods = Math.max(1, dragged.subject.periodsPerWeek);
        const alreadyScheduled = entries.filter(
          (e) => e.classroomId === classroomId && e.subjectId === dragged.subject.id
        ).length;
        const remainingAllowed = Math.max(0, requiredPeriods - alreadyScheduled);
        if (remainingAllowed <= 0) {
          throw new Error(
            `วิชา ${dragged.subject.name}${targetClassLabel} จัดครบ ${requiredPeriods} คาบ/สัปดาห์แล้ว ไม่สามารถวางเกินได้`
          );
        }

        const effectiveSpan = Math.min(dragged.spanCount, remainingAllowed);
        const slotsToFill = getConsecutiveSlots(targetSlotId, effectiveSpan);
        if (slotsToFill.length < effectiveSpan) {
          throw new Error(`ไม่สามารถวาง ${effectiveSpan} คาบต่อเนื่องได้ เนื่องจากคาบที่เหลือในวันนี้ไม่เพียงพอ`);
        }

        const payloads: EntryPayload[] = slotsToFill.map((s) => ({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
          dayOfWeek: targetDay,
          timeSlotId: s.id,
          teacherId,
          subjectId: dragged.subject.id,
          classroomId,
          studentGroup: '',
          roomOverride: '',
          notes: '',
        }));

        const created = await unwrap(api.createTimetableEntriesBatch(payloads));
        pushHistory({
          kind: 'add',
          createdIds: created.map((c) => c.id),
          payloads,
          label: `เพิ่ม ${dragged.subject.name}${targetClassLabel} (${created.length} คาบ)`,
        });
        clearConflictHighlights();
        await onRefresh();
        markSaved();
        onNotify(`บันทึก ${dragged.subject.name}${targetClassLabel} (${created.length} คาบ) ลง SQLite แล้ว`, 'success');
        return;
      }

      // 3. Dropped an existing entry -> Copy OR Move/Swap
      const src = dragged.entry;
      const isCopying = copyMode || ctrlPressedRef.current;

      if (isCopying) {
        const srcSub = subjects.find((s) => s.id === src.subjectId);
        if (srcSub) {
          const req = Math.max(1, srcSub.periodsPerWeek);
          const already = entries.filter(
            (e) => e.classroomId === src.classroomId && e.subjectId === src.subjectId
          ).length;
          if (already >= req) {
            throw new Error(`วิชา ${srcSub.name} จัดครบ ${req} คาบ/สัปดาห์แล้ว ไม่สามารถคัดลอกเพิ่มได้`);
          }
        }
        const payload: EntryPayload = {
          academicYearId: src.academicYearId,
          semesterId: src.semesterId,
          dayOfWeek: targetDay,
          timeSlotId: targetSlotId,
          teacherId: src.teacherId,
          subjectId: src.subjectId,
          classroomId: src.classroomId,
          studentGroup: src.studentGroup || '',
          roomOverride: src.roomOverride || '',
          notes: src.notes || '',
        };
        const created = await unwrap(api.createTimetableEntry(payload));
        pushHistory({
          kind: 'add',
          createdIds: [created.id],
          payloads: [payload],
          label: `คัดลอก ${src.subjectName}`,
        });
        clearConflictHighlights();
        await onRefresh();
        markSaved();
        onNotify(`คัดลอกวิชา ${src.subjectName} เรียบร้อยแล้ว`, 'success');
      } else {
        if (src.dayOfWeek === targetDay && src.timeSlotId === targetSlotId) {
          setSaveState('idle');
          return;
        }
        await unwrap(
          api.moveTimetableEntry({
            entryId: src.id,
            targetDayOfWeek: targetDay,
            targetTimeSlotId: targetSlotId,
            swapIfOccupied: true,
          })
        );
        pushHistory({
          kind: 'move',
          entryId: src.id,
          fromDay: src.dayOfWeek,
          fromSlotId: src.timeSlotId,
          toDay: targetDay,
          toSlotId: targetSlotId,
          label: `ย้าย ${src.subjectName}`,
        });
        clearConflictHighlights();
        await onRefresh();
        markSaved();
        onNotify(`ย้าย/สลับวิชา ${src.subjectName} และบันทึกแล้ว`, 'success');
      }
    } catch (err) {
      setSaveState('idle');
      if (err instanceof ApiError && err.conflicts && err.conflicts.length > 0) {
        highlightConflicts(err.conflicts, targetDay, targetSlotId);
      } else {
        onNotify(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการเปลี่ยนแปลงได้', 'error');
      }
    } finally {
      mutatingRef.current = false;
    }
  }

  // ==================== UNDO / REDO ====================
  const handleUndo = useCallback(async () => {
    if (undoStack.length === 0 || mutatingRef.current) return;
    const last = undoStack[undoStack.length - 1];
    mutatingRef.current = true;
    setSaveState('saving');
    try {
      const api = getDesktopAPI();
      let redoAction: HistoryAction = last;

      if (last.kind === 'add') {
        await unwrap(api.deleteTimetableEntriesBatch(last.createdIds));
      } else if (last.kind === 'move') {
        await unwrap(
          api.moveTimetableEntry({
            entryId: last.entryId,
            targetDayOfWeek: last.fromDay,
            targetTimeSlotId: last.fromSlotId,
            swapIfOccupied: true,
          })
        );
      } else if (last.kind === 'delete') {
        const recreated = await unwrap(api.createTimetableEntry(last.payload));
        redoAction = { ...last, deletedEntryId: recreated.id };
      }

      setUndoStack((prev) => prev.slice(0, -1));
      setRedoStack((prev) => [...prev, redoAction]);
      await onRefresh();
      markSaved();
      onNotify(`ย้อนกลับ (Undo): ${last.label}`, 'success');
    } catch (err) {
      setSaveState('idle');
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถ Undo ได้', 'error');
    } finally {
      mutatingRef.current = false;
    }
  }, [undoStack, onRefresh, markSaved, onNotify]);

  const handleRedo = useCallback(async () => {
    if (redoStack.length === 0 || mutatingRef.current) return;
    const next = redoStack[redoStack.length - 1];
    mutatingRef.current = true;
    setSaveState('saving');
    try {
      const api = getDesktopAPI();
      let undoAction: HistoryAction = next;

      if (next.kind === 'add') {
        const created = await unwrap(api.createTimetableEntriesBatch(next.payloads));
        undoAction = { ...next, createdIds: created.map((c) => c.id) };
      } else if (next.kind === 'move') {
        await unwrap(
          api.moveTimetableEntry({
            entryId: next.entryId,
            targetDayOfWeek: next.toDay,
            targetTimeSlotId: next.toSlotId,
            swapIfOccupied: true,
          })
        );
      } else if (next.kind === 'delete') {
        await unwrap(api.deleteTimetableEntry(next.deletedEntryId));
      }

      setRedoStack((prev) => prev.slice(0, -1));
      setUndoStack((prev) => [...prev, undoAction]);
      await onRefresh();
      markSaved();
      onNotify(`ทำซ้ำ (Redo): ${next.label}`, 'success');
    } catch (err) {
      setSaveState('idle');
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถ Redo ได้', 'error');
    } finally {
      mutatingRef.current = false;
    }
  }, [redoStack, onRefresh, markSaved, onNotify]);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if (dialogOpen) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [dialogOpen, handleUndo, handleRedo]);

  async function handleScanWholeSchool() {
    setScanningSchool(true);
    try {
      const report = await unwrap(
        getDesktopAPI().scanAllConflicts({
          academicYearId: activeYear?.id,
          semesterId: activeSemester?.id,
        })
      );
      setSchoolReport(report);
      setSchoolReportOpen(true);
      if (report.totalConflicts > 0) {
        setHighlightedCellKeys(new Set(report.affectedCellKeys));
        setHighlightedEntryIds(new Set(report.affectedEntryIds));
      } else {
        clearConflictHighlights();
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบตารางทั้งโรงเรียนได้', 'error');
    } finally {
      setScanningSchool(false);
    }
  }

  async function handleExportCurrentPng() {
    try {
      let canvas: HTMLCanvasElement;
      let defaultFileName = currentTitle || 'timetable';

      if (viewMode === 'teacher') {
        const teacher = teachers.find((t) => String(t.id) === String(effectiveTeacherId));
        if (!teacher) {
          onNotify('กรุณาเลือกครูผู้สอนก่อนส่งออกภาพ PNG', 'error');
          return;
        }
        defaultFileName = `ตารางสอน_${teacher.prefix}${teacher.firstName}_${teacher.lastName}`;
        canvas = await renderTeacherTimetableCanvas({
          teacher,
          entries,
          timeSlots,
          settings,
          activeYear,
          activeSemester,
          width: 1920,
          height: 1080,
          fontFamily: 'Sarabun',
        });
      } else {
        const classroom = classrooms.find((c) => String(c.id) === String(effectiveClassroomId)) || classrooms[0];
        if (!classroom) {
          onNotify('กรุณาเลือกห้องเรียนก่อนส่งออกภาพ PNG', 'error');
          return;
        }
        defaultFileName = `ตารางเรียน_${classroom.name}`;
        canvas = await renderClassroomTimetableCanvas({
          classroom,
          entries,
          timeSlots,
          settings,
          activeYear,
          activeSemester,
          width: 1920,
          height: 1080,
          fontFamily: 'Sarabun',
        });
      }

      const base64Data = canvas.toDataURL('image/png');
      canvas.width = 1;
      canvas.height = 1;
      const res = await unwrap(
        getDesktopAPI().bulkSaveSinglePngDialog({ defaultFileName, base64Data })
      );
      onNotify(`บันทึกไฟล์ภาพ PNG สำเร็จ: ${res.filePath}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึกภาพ PNG ไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) onNotify(msg, 'error');
    }
  }

  async function handleClearCurrentTimetable() {
    if (filteredEntries.length === 0) {
      onNotify('ไม่มีคาบสอนในตารางปัจจุบันให้เคลียร์', 'error');
      return;
    }

    const unlocked = filteredEntries.filter((e) => !e.isLocked);
    const lockedCount = filteredEntries.length - unlocked.length;
    const targets = unlocked.length > 0 ? unlocked : filteredEntries;

    const scopeText =
      viewMode === 'classroom'
        ? currentTitle
        : viewMode === 'teacher'
          ? currentTitle
          : 'ตารางสอนทั้งโรงเรียนในภาคเรียนนี้';

    const msg =
      unlocked.length > 0 && lockedCount > 0
        ? `ยืนยันการเคลียร์ ${scopeText}?\n\nจะลบคาบที่ไม่ได้ล็อก ${unlocked.length} คาบ (และเก็บคาบที่ล็อกไว้ ${lockedCount} คาบ)`
        : `ยืนยันการเคลียร์ ${scopeText} ทั้งหมด ${targets.length} คาบ?\n(สามารถกดยกเลิกหรือจัดใหม่ได้)`;

    if (!window.confirm(msg)) return;

    setSaveState('saving');
    try {
      await unwrap(getDesktopAPI().deleteTimetableEntriesBatch(targets.map((e) => e.id)));
      clearConflictHighlights();
      await onRefresh();
      markSaved();
      onNotify(`ล้างตารางเรียนเรียบร้อยแล้ว (${targets.length} คาบ)`, 'success');
    } catch (err) {
      setSaveState('idle');
      onNotify(err instanceof Error ? err.message : 'เคลียร์ตารางเรียนไม่สำเร็จ', 'error');
    }
  }

  async function handleToggleLock(entry: TimetableEntry) {
    try {
      const nextLocked = !entry.isLocked;
      await unwrap(getDesktopAPI().toggleTimetableEntryLock(entry.id, nextLocked));
      await onRefresh();
      onNotify(
        nextLocked
          ? `ล็อกคาบ ${entry.subjectShortName || entry.subjectName} แล้ว (จะคงไว้เมื่อจัดตารางอัตโนมัติ)`
          : `ปลดล็อกคาบ ${entry.subjectShortName || entry.subjectName} แล้ว`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะล็อกได้', 'error');
    }
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!activeYear || !activeSemester) {
      onNotify('กรุณาตั้งค่าปีการศึกษาและภาคเรียนที่ใช้งานก่อน', 'error');
      return;
    }
    if (!formTeacherId || !formSubjectId || !formClassroomId || !formSlotId) {
      onNotify('กรุณาเลือกข้อมูลให้ครบถ้วน', 'error');
      return;
    }

    setSaving(true);
    setSaveState('saving');
    try {
      const api = getDesktopAPI();
      const payload: EntryPayload = {
        academicYearId: activeYear.id,
        semesterId: activeSemester.id,
        dayOfWeek: Number(formDay),
        timeSlotId: Number(formSlotId),
        teacherId: Number(formTeacherId),
        subjectId: Number(formSubjectId),
        classroomId: Number(formClassroomId),
        studentGroup: formStudentGroup,
        roomOverride: formRoomOverride,
        notes: formNotes,
      };

      if (editingEntry) {
        await unwrap(api.updateTimetableEntry(editingEntry.id, payload));
        onNotify('แก้ไขคาบสอนเรียบร้อยแล้ว', 'success');
      } else {
        const created = await unwrap(api.createTimetableEntry(payload));
        const subj = subjects.find((s) => s.id === payload.subjectId);
        pushHistory({
          kind: 'add',
          createdIds: [created.id],
          payloads: [payload],
          label: `เพิ่ม ${subj?.name || 'คาบสอน'}`,
        });
        onNotify('เพิ่มคาบสอนเรียบร้อยแล้ว', 'success');
      }
      clearConflictHighlights();
      setDialogOpen(false);
      await onRefresh();
      markSaved();
    } catch (err) {
      setSaveState('idle');
      if (err instanceof ApiError && err.conflicts && err.conflicts.length > 0) {
        highlightConflicts(err.conflicts, Number(formDay), Number(formSlotId));
      } else {
        onNotify(err instanceof Error ? err.message : 'ไม่สามารถบันทึกคาบสอนได้', 'error');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleQuickCreateClassroom(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = quickClassName.trim();
    if (!cleanName) return;
    setCreatingClass(true);
    try {
      const created = await unwrap(
        getDesktopAPI().createClassroom({
          name: cleanName,
          gradeLevel: quickClassGrade.trim() || 'มัธยมศึกษาปีที่ 1',
          homeroomTeacherId: quickClassTeacherId ? Number(quickClassTeacherId) : null,
        })
      );
      setQuickAddClassOpen(false);
      setQuickClassName('');
      setQuickClassTeacherId('');
      await onRefresh();
      setSelectedClassroomId(String(created.id));
      onNotify(`เพิ่มห้องเรียน ${created.name} เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เพิ่มห้องเรียนไม่สำเร็จ', 'error');
    } finally {
      setCreatingClass(false);
    }
  }

  async function handleDeleteFromDialog(entry: TimetableEntry) {
    setDialogOpen(false);
    await handleQuickDelete(entry);
  }

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd} onDragCancel={() => { dropTarget.current = null; setActiveDrag(null); }}>
      <div className="planner" data-compact={compact}>
        {/* View selection and editing tools */}
        <div className="no-print ios-card planner-tools">
          <div className="planner-toolbar">
            {/* Left: Sidebar toggle + View Switcher + Selector */}
            <div className="planner-select flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-9 rounded-xl px-2.5"
                aria-pressed={showLibrary}
                onClick={() => setShowLibrary((v) => !v)}
                title={showLibrary ? 'ซ่อนคลังรายวิชา' : 'แสดงคลังรายวิชา'}
              >
                {showLibrary ? (
                  <PanelLeftClose className="h-4 w-4 text-slate-600" />
                ) : (
                  <PanelLeftOpen className="h-4 w-4 text-blue-600" />
                )}
              </Button>

              <div className="ios-segments">
                {(
                  [
                    { id: 'teacher', label: 'ครูผู้สอน', icon: User },
                    { id: 'classroom', label: 'ห้องเรียน', icon: GraduationCap },
                    { id: 'all', label: 'ทั้งหมด', icon: CalendarDays },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = viewMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      aria-pressed={active}
                      type="button"
                      onClick={() => {
                        setViewMode(tab.id);
                        setFocusedSubjectId(null);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {viewMode === 'classroom' && (
                <div className="flex items-center gap-1.5">
                  <Select
                    aria-label="เลือกห้องเรียน" value={effectiveClassroomId}
                    onChange={(e) => {
                      setSelectedClassroomId(e.target.value);
                      setFocusedSubjectId(null);
                    }}
                    className="h-9 w-auto min-w-[165px] rounded-xl border-slate-200 bg-slate-50/70 font-medium"
                  >
                    {classrooms.map((c) => (
                      <option key={c.id} value={c.id}>
                        ห้อง {c.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 rounded-xl px-2.5 text-xs"
                    onClick={() => setQuickAddClassOpen(true)}
                    title="เพิ่มห้องเรียนใหม่"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#007AFF]" />
                    เพิ่มห้อง
                  </Button>
                </div>
              )}

              {viewMode === 'teacher' && (
                <Select
                  aria-label="เลือกครูผู้สอน" value={effectiveTeacherId}
                  onChange={(e) => {
                    setSelectedTeacherId(e.target.value);
                    setFocusedSubjectId(null);
                  }}
                  className="h-9 w-auto min-w-[215px] rounded-xl border-slate-200 bg-slate-50/70 font-medium"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.prefix}
                      {t.firstName} {t.lastName}
                    </option>
                  ))}
                </Select>
              )}
              {viewMode !== 'all' && (
                <div className="flex items-center rounded-xl border">
                  <Button variant="ghost" size="icon" title="ก่อนหน้า" disabled={targetIndex <= 0} onClick={() => stepTarget(-1)}><ChevronLeft size={16}/></Button>
                  <span className="text-xs tabular-nums">{targetIndex + 1}/{targets.length}</span>
                  <Button variant="ghost" size="icon" title="ถัดไป" disabled={targetIndex >= targets.length - 1} onClick={() => stepTarget(1)}><ChevronRight size={16}/></Button>
                </div>
              )}
              <div className="ml-auto flex items-center gap-2">
                <Button variant="ghost" size="sm" aria-pressed={compact} title="สลับความสูงของแถว" onClick={() => setCompact(v => !v)}>
                  <Rows3 size={16}/> {compact ? 'ขนาดปกติ' : 'กระชับ'}
                </Button>
                <Button variant="secondary" size="sm" className="planner-share" popoverTarget="planner-export">
                  <Share size={15}/> ส่งออก
                </Button>
                <div id="planner-export" popover="auto" onClick={e => e.currentTarget.hidePopover()}>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-lg px-2 text-xs hover:bg-white"
                    onClick={() =>
                      onExportExcel({
                        classroomId: viewMode === 'classroom' ? Number(effectiveClassroomId) : undefined,
                        teacherId: viewMode === 'teacher' ? Number(effectiveTeacherId) : undefined,
                        title: currentTitle,
                      })
                    }
                    title="ส่งออก Excel"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Excel
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-lg px-2 text-xs hover:bg-white"
                    onClick={handleExportCurrentPng}
                    title="บันทึกเป็นภาพ PNG (1 รูป)"
                  >
                    <ImageIcon className="h-3.5 w-3.5 text-indigo-600" /> รูปภาพ PNG
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-lg px-2 text-xs hover:bg-white"
                    onClick={onExportPdf}
                    title="บันทึก PDF"
                  >
                    <FileDown className="h-3.5 w-3.5 text-rose-600" /> PDF
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-lg px-2 text-xs hover:bg-white"
                    onClick={onPrint}
                    title="พิมพ์"
                  >
                    <Printer className="h-3.5 w-3.5 text-blue-600" /> พิมพ์
                  </Button>
                </div>
              </div>
            </div>

            <div className="planner-actions flex flex-wrap items-center gap-2">
              {/* Auto-Save Status Indicator */}
              {saveState === 'saving' && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  กำลังบันทึก...
                </span>
              )}
              {saveState === 'saved' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" />
                  บันทึกแล้ว {lastSavedAt}
                </span>
              )}

              {/* Undo / Redo Cluster */}
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50/70 p-0.5">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 rounded-lg px-2 text-xs hover:bg-white"
                  disabled={undoStack.length === 0}
                  onClick={handleUndo}
                  title="ย้อนกลับ (Ctrl+Z)"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">ย้อนกลับ</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 rounded-lg px-2 text-xs hover:bg-white"
                  disabled={redoStack.length === 0}
                  onClick={handleRedo}
                  title="ทำซ้ำ (Ctrl+Y)"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">ทำซ้ำ</span>
                </Button>
              </div>

              {/* Copy Mode Toggle */}
              <Button
                variant={copyMode ? 'default' : 'outline'}
                size="sm"
                className={`h-8 rounded-xl px-2.5 text-xs ${
                  copyMode ? 'bg-indigo-600 hover:bg-indigo-700' : ''
                }`}
                onClick={() => setCopyMode((v) => !v)}
                title="เปิดโหมดคัดลอก: ลากการ์ดในตารางเพื่อทำสำเนาไปยังช่องอื่น (หรือกด Ctrl ค้างขณะลาก)"
              >
                <Copy className="h-3.5 w-3.5" />
                {copyMode ? 'คัดลอก: เปิด' : 'คัดลอก'}
              </Button>

              <Button
                size="sm"
                className="h-8 rounded-xl bg-blue-600 px-3 text-xs hover:bg-blue-700"
                onClick={() => openAddDialog(workingDays[0]?.id || 1, nonBreakSlots[0]?.id || 0)}
              >
                <Plus className="h-3.5 w-3.5" />
                เพิ่มคาบ
              </Button>

              <Button
                variant={highlightedCellKeys.size > 0 ? 'destructive' : 'outline'}
                size="sm"
                className="h-8 rounded-xl px-2.5 text-xs"
                onClick={handleScanWholeSchool}
                disabled={scanningSchool}
              >
                {highlightedCellKeys.size > 0 ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                )}
                ตรวจคาบซ้อน
              </Button>

              {highlightedCellKeys.size > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearConflictHighlights}
                  className="h-8 rounded-xl px-2 text-xs text-rose-600 hover:bg-rose-50"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}

              <Button
                variant="outline"
                size="sm"
                className="ml-auto h-8 rounded-xl border-rose-200 px-2.5 text-xs font-medium text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                onClick={handleClearCurrentTimetable}
                disabled={filteredEntries.length === 0}
                title="ล้างคาบสอนในตารางที่กำลังแสดงอยู่"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">เคลียร์ตาราง</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Trash Drop Zone (appears smoothly when dragging an existing entry) */}
        <TrashDropZone visible={activeDrag?.source === 'entry'} />

        {/* Two-Panel Workspace: Left Subject Library + Right Timetable Grid */}
        <div className="planner-body">
          {showLibrary && (
            <SubjectLibrarySidebar
              subjects={subjects}
              teachers={teachers}
              classrooms={classrooms}
              allEntries={entries}
              entriesForActiveView={filteredEntries}
              viewMode={viewMode}
              activeGradeLevel={
                viewMode === 'classroom'
                  ? classrooms.find((c) => String(c.id) === String(effectiveClassroomId))?.gradeLevel
                  : undefined
              }
              dragSpan={dragSpan}
              onDragSpanChange={setDragSpan}
              selectedAssignTeacherId={selectedAssignTeacherId}
              onSelectAssignTeacherId={setSelectedAssignTeacherId}
              focusedSubjectId={focusedSubjectId}
              onToggleFocusSubject={(id) =>
                setFocusedSubjectId((prev) => (prev === id ? null : id))
              }
            />
          )}

          {/* Main Timetable Grid Canvas */}
          <div className="planner-board print-full-width min-w-0 flex-1 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            {/* Title Header */}
            <div className="planner-heading flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
              <div className="flex items-center gap-3">
                {settings.schoolLogo ? (
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white p-1 shadow-2xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={settings.schoolLogo} alt="โลโก้โรงเรียน" className="h-full w-full object-contain" />
                  </div>
                ) : (
                  <div className="no-print flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600">
                    <CalendarDays className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold tracking-tight text-slate-900">{currentTitle}</h2>
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
                      {filteredEntries.length} คาบ/สัปดาห์
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {settings.schoolName} • {activeSemester?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา {activeYear?.year || '-'}
                    {currentSubtitle ? ` • ${currentSubtitle}` : ''}
                  </p>
                </div>
              </div>

              {focusedSubjectId !== null && (
                <button
                  type="button"
                  onClick={() => setFocusedSubjectId(null)}
                  className="no-print inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                >
                  <X className="h-3.5 w-3.5" />
                  แสดงทุกวิชา
                </button>
              )}
            </div>

            {/* Timetable Table */}
            <div className="planner-scroll" tabIndex={0} aria-label="ตารางเรียนรายสัปดาห์">
              <table className="w-full table-fixed border-collapse text-xs" style={{'--grid-width': (82 + timeSlots.length * 96) + 'px'} as React.CSSProperties}>
                <caption className="sr-only">{currentTitle}</caption>
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/90">
                    <th scope="col" className="w-20 border-r border-slate-200/70 px-2 py-2 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      วัน / คาบ
                    </th>
                    {timeSlots.map((slot) => (
                      <th
                        key={slot.id}
                        className={`border-r border-slate-200/70 px-1 py-2 text-center last:border-r-0 ${
                          slot.isBreak ? 'w-[54px] bg-amber-50/60' : ''
                        }`}
                      >
                        <div
                          className={`inline-flex items-center justify-center gap-1 truncate text-xs font-bold ${
                            slot.isBreak ? 'text-amber-700' : 'text-slate-800'
                          }`}
                        >
                          {slot.isBreak && <Coffee className="h-3 w-3 shrink-0" />}
                          <span className="truncate">{slot.name}</span>
                        </div>
                      </th>
                    ))}
                  </tr>

                  <tr className="border-b border-slate-200 bg-white">
                    <th className="border-r border-slate-200/70 px-2 py-1.5 text-left text-[10px] font-medium text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        เวลา
                      </span>
                    </th>
                    {timeSlots.map((slot) => (
                      <th
                        key={`time-${slot.id}`}
                        className={`border-r border-slate-200/70 px-1 py-1.5 text-center last:border-r-0 ${
                          slot.isBreak ? 'bg-amber-50/40' : ''
                        }`}
                      >
                        <span
                          className={`inline-block whitespace-nowrap rounded px-1 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                            slot.isBreak
                              ? 'bg-amber-100/70 text-amber-800'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {slot.startTime}–{slot.endTime}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {workingDays.map((day, dayIndex) => {
                    const dayStyle = DAY_STYLE_MAP[day.id] || DAY_STYLE_MAP[1];
                    const dayCount = filteredEntries.filter((e) => e.dayOfWeek === day.id).length;

                    return (
                      <tr key={day.id} data-today={day.id === (new Date().getDay() || 7)} className={`transition-colors ${dayStyle.rowHover}`}>
                        {/* Leftmost Day Column */}
                        <td className="border-r border-slate-200/70 bg-slate-50/40 px-2 py-2 align-middle">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-7 w-1 shrink-0 rounded-full"
                              style={{ backgroundColor: dayStyle.dot }}
                            />
                            <div className="min-w-0">
                              <div className="day-name truncate text-xs font-bold text-slate-800">{day.name}</div>
                              <span
                                className={`mt-0.5 inline-block rounded-full px-1.5 py-0.2 text-[9px] font-semibold ${dayStyle.badgeBg} ${dayStyle.badgeText}`}
                              >
                                {dayCount} คาบ
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Period Cells */}
                        {timeSlots.map((slot) => {
                          if (slot.isBreak) {
                            return (
                              <td
                                key={`${day.id}-${slot.id}`}
                                className="border-r border-slate-200/70 bg-amber-50/35 px-1 py-2 text-center align-middle last:border-r-0"
                              >
                                {dayIndex === Math.floor(workingDays.length / 2) ? (
                                  <div className="flex flex-col items-center justify-center gap-1 text-amber-700/75">
                                    <Coffee className="h-4 w-4" />
                                    <span className="text-[10px] font-bold">{slot.name}</span>
                                  </div>
                                ) : (
                                  <div className="mx-auto h-1.5 w-1.5 rounded-full bg-amber-300/60" />
                                )}
                              </td>
                            );
                          }

                          const cellKey = `${day.id}-${slot.id}`;
                          const cellEntries = filteredEntries.filter(
                            (e) => e.dayOfWeek === day.id && e.timeSlotId === slot.id
                          );
                          const isConflictCell = highlightedCellKeys.has(cellKey);
                          const availability = evaluateDropCell(day.id, slot.id);

                          return (
                            <DroppableGridCell
                              key={cellKey}
                              dayId={day.id}
                              slotId={slot.id}
                              isDraggingAny={activeDrag !== null}
                              isConflictCell={isConflictCell}
                              dropAvailability={availability.status}
                              blockedReason={availability.reason}
                              hasEntries={cellEntries.length > 0}
                              onAddClick={() => openAddDialog(day.id, slot.id)}
                            >
                              {cellEntries.map((entry) => (
                                <DraggableEntryCard
                                  key={entry.id}
                                  entry={entry}
                                  viewMode={viewMode}
                                  isConflictEntry={highlightedEntryIds.has(entry.id)}
                                  isDimmed={
                                    focusedSubjectId !== null && focusedSubjectId !== entry.subjectId
                                  }
                                  isSpotlit={
                                    focusedSubjectId !== null && focusedSubjectId === entry.subjectId
                                  }
                                  copyMode={copyMode}
                                  onEdit={openEditDialog}
                                  onQuickDelete={handleQuickDelete}
                                  onToggleLock={handleToggleLock}
                                />
                              ))}
                            </DroppableGridCell>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="no-print planner-summary">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[var(--ios-blue)]"/>
                มีคาบสอน {week.occupied} ช่อง
                <span className="ml-2 h-2 w-2 rounded-full border border-current"/>
                ว่าง {week.total - week.occupied} ช่อง
              </div>
              <div className="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-[var(--ios-surface-3)]">
                <div className="h-full rounded-full bg-[var(--ios-blue)] transition-[width]"
                  style={{width: (week.total ? 100 * week.occupied / week.total : 0) + '%'}} />
              </div>
              <span>รวม {week.total} ช่องต่อสัปดาห์</span>
            </div>
          </div>
        </div>
      </div>

      {/* Floating DragOverlay for crisp visual feedback while dragging */}
      <DragOverlay dropAnimation={async ({ dragOverlay, droppableContainers }) => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const id = dropTarget.current;
        const target = id == null ? null : droppableContainers.get(id)?.node.current;
        const rect = target?.getBoundingClientRect();
        const { node } = dragOverlay;
        const from = node.getBoundingClientRect();
        const x = rect ? rect.left + (rect.width - from.width) / 2 - from.left : 0;
        const y = rect ? rect.top + (rect.height - from.height) / 2 - from.top : 0;
        await node.animate([
          { translate: '0px 0px', opacity: 1 },
          { translate: x + 'px ' + y + 'px', opacity: .8, offset: .72 },
          { translate: x + 'px ' + y + 'px', opacity: 0 }
        ], { duration: 190, easing: 'cubic-bezier(.2,.8,.3,1)' }).finished.catch(() => {});
      }}>
        {activeDrag?.source === 'library' && (
          <div
            className="flex w-52 items-center gap-2.5 rounded-xl border-2 border-blue-500 bg-white p-3 shadow-2xl"
            style={{ borderLeftWidth: '5px', borderLeftColor: activeDrag.subject.color }}
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-slate-900">
                {activeDrag.subject.name}
                {activeDrag.targetClassroomName ? ` ${activeDrag.targetClassroomName}` : ''}
              </p>
              <div className="mt-0.5 flex items-center justify-between text-[10.5px]">
                <span className="truncate font-semibold" style={{ color: activeDrag.subject.color }}>
                  {activeDrag.targetClassroomName
                    ? classrooms.find((c) => c.id === activeDrag.targetClassroomId)?.gradeLevel ||
                      activeDrag.subject.gradeLevel ||
                      activeDrag.targetClassroomName
                    : activeDrag.subject.gradeLevel ||
                      (viewMode === 'classroom'
                        ? classrooms.find((c) => String(c.id) === String(effectiveClassroomId))?.gradeLevel
                        : undefined) ||
                      'ทุกระดับชั้น'}
                </span>
                <span className="rounded bg-blue-50 px-1.5 py-0.2 font-bold text-blue-700">
                  {activeDrag.spanCount} คาบ
                </span>
              </div>
            </div>
          </div>
        )}

        {activeDrag?.source === 'entry' && (
          <div
            className="flex w-48 items-center gap-2 rounded-xl border-2 border-blue-500 bg-white p-2.5 shadow-2xl"
            style={{
              borderLeftWidth: '5px',
              borderLeftColor: activeDrag.entry.subjectColor || '#2563eb',
            }}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1">
                <p className="truncate text-xs font-bold text-slate-900">
                  {activeDrag.entry.subjectName}
                </p>
                {(copyMode || ctrlPressedRef.current) && (
                  <Badge variant="default" className="px-1 py-0 text-[9px]">
                    คัดลอก
                  </Badge>
                )}
              </div>
              <p className="mt-0.5 truncate text-[10.5px] text-slate-500">
                {activeDrag.entry.classroomName} • {activeDrag.entry.teacherName}
              </p>
            </div>
          </div>
        )}
      </DragOverlay>

      {/* Add / Edit Timetable Entry Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editingEntry ? 'แก้ไข / ย้ายคาบสอน' : 'เพิ่มคาบสอนใหม่'}
        description="ระบบจะตรวจสอบการชนกันของครูผู้สอน ห้องเรียน และกลุ่มนักเรียนโดยอัตโนมัติ"
      >
        <form onSubmit={handleSaveEntry} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1.5 block">วัน</Label>
              <Select value={formDay} onChange={(e) => setFormDay(Number(e.target.value))}>
                {workingDays.map((d) => (
                  <option key={d.id} value={d.id}>
                    วัน{d.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="mb-1.5 block">คาบเรียน</Label>
              <Select value={formSlotId} onChange={(e) => setFormSlotId(Number(e.target.value))}>
                {nonBreakSlots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.startTime}-{s.endTime})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div>
            <Label className="mb-1.5 block">รายวิชา</Label>
            <Select value={formSubjectId} onChange={(e) => setFormSubjectId(e.target.value)} required>
              <option value="">-- เลือกรายวิชา --</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.gradeLevel ? ` (${s.gradeLevel})` : ''}
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1.5 block">ครูผู้สอน</Label>
              <Select value={formTeacherId} onChange={(e) => setFormTeacherId(e.target.value)} required>
                <option value="">-- เลือกครูผู้สอน --</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.prefix}
                    {t.firstName} {t.lastName}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="mb-1.5 block">ห้องเรียน</Label>
              <Select value={formClassroomId} onChange={(e) => setFormClassroomId(e.target.value)} required>
                <option value="">-- เลือกห้องเรียน --</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1.5 block">กลุ่มนักเรียน (เว้นว่าง = ใช้ชื่อห้องเรียน)</Label>
              <Input
                placeholder="เช่น ม.1/1 หรือ ม.1/1 กลุ่ม A"
                value={formStudentGroup}
                onChange={(e) => setFormStudentGroup(e.target.value)}
              />
            </div>
            <div>
              <Label className="mb-1.5 block">ห้องสอนพิเศษ (ถ้ามี)</Label>
              <Input
                placeholder="เช่น ห้องปฏิบัติการคอมฯ 1"
                value={formRoomOverride}
                onChange={(e) => setFormRoomOverride(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label className="mb-1.5 block">หมายเหตุ</Label>
            <Input
              placeholder="หมายเหตุเพิ่มเติม"
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-between border-t pt-4">
            {editingEntry ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => handleDeleteFromDialog(editingEntry)}
              >
                <Trash2 className="h-4 w-4" />
                ลบคาบนี้
              </Button>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ArrowRightLeft className="h-3.5 w-3.5" />
                ลากจากคลังรายวิชาด้านซ้ายได้ทันที
              </div>
            )}

            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                ยกเลิก
              </Button>
              <Button type="submit" disabled={saving}>
                <Pencil className="h-4 w-4" />
                {saving ? 'กำลังบันทึก...' : editingEntry ? 'บันทึกการแก้ไข' : 'เพิ่มลงตาราง'}
              </Button>
            </div>
          </div>
        </form>
      </Dialog>

      {/* Non-Bypassable Conflict Alert Dialog */}
      <Dialog
        open={conflictAlertOpen}
        onOpenChange={setConflictAlertOpen}
        title="ไม่สามารถวางหรือบันทึกได้: พบตารางสอนซ้ำซ้อน (Conflict)"
        description="ระบบไม่อนุญาตให้บันทึกข้อมูลที่มีเวลาทับซ้อนกัน ข้อมูลเดิมในตารางถูกคงไว้เหมือนเดิม"
        className="max-w-2xl border-red-300"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-bold">ตรวจพบความซ้ำซ้อนทั้งหมด {activeConflicts.length} รายการ</p>
              <p className="mt-0.5 text-red-700">
                ช่องตารางที่เกิดปัญหาถูกไฮไลต์ด้วยสีแดงแล้ว และฐานข้อมูลเดิมไม่ได้รับผลกระทบ
              </p>
            </div>
          </div>

          <div className="max-h-80 space-y-2.5 overflow-y-auto pr-1">
            {activeConflicts.map((c, idx) => (
              <div
                key={`${c.type}-${c.conflictingEntryId}-${idx}`}
                className="rounded-xl border border-red-200 bg-white p-3.5 shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="destructive">{c.typeLabel}</Badge>
                  <span className="font-mono text-xs font-semibold text-red-700">
                    วัน{c.dayName} • เวลาใหม่ {c.proposedTime} ชนกับ {c.conflictingTime}
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium text-slate-900">{c.message}</p>
                <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                  <div>
                    <span className="font-semibold text-slate-800">รายวิชาเดิม:</span> {c.conflictingSubjectName}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">ครูผู้สอน:</span> {c.conflictingTeacherName}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">ห้องเรียน / ห้อง:</span> {c.conflictingClassroomName} (ห้อง {c.conflictingRoom})
                  </div>
                  <div>
                    <span className="font-semibold text-slate-800">กลุ่มนักเรียน:</span> {c.conflictingStudentGroup}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end border-t pt-4">
            <Button variant="destructive" onClick={() => setConflictAlertOpen(false)}>
              กลับไปแก้ไขข้อมูล
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Whole-School Conflict Scan Report Dialog */}
      <Dialog
        open={schoolReportOpen}
        onOpenChange={setSchoolReportOpen}
        title="รายงานตรวจสอบตารางสอนทั้งโรงเรียน"
        description={`ตรวจสอบคาบสอนทั้งหมด ${schoolReport?.checkedEntriesCount ?? 0} คาบ โดยเปรียบเทียบช่วงเวลาจริง (start_time - end_time)`}
        className="max-w-3xl"
      >
        {schoolReport && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div
                className={`rounded-xl border p-3 text-center ${
                  schoolReport.totalConflicts > 0 ? 'border-red-200 bg-red-50' : 'border-emerald-200 bg-emerald-50'
                }`}
              >
                <p className="text-xs font-medium text-slate-600">Conflict รวม</p>
                <p
                  className={`mt-1 text-2xl font-bold ${
                    schoolReport.totalConflicts > 0 ? 'text-red-600' : 'text-emerald-600'
                  }`}
                >
                  {schoolReport.totalConflicts}
                </p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3 text-center">
                <p className="text-xs font-medium text-slate-600">ครูตารางชน</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{schoolReport.teacherConflicts.length}</p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3 text-center">
                <p className="text-xs font-medium text-slate-600">ห้องเรียนจองซ้ำ</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{schoolReport.classroomConflicts.length}</p>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3 text-center">
                <p className="text-xs font-medium text-slate-600">กลุ่มนักเรียนชน</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{schoolReport.studentGroupConflicts.length}</p>
              </div>
            </div>

            {schoolReport.totalConflicts === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50/70 py-8 text-center">
                <ShieldCheck className="h-10 w-10 text-emerald-600" />
                <p className="mt-2 text-base font-bold text-emerald-900">
                  ไม่พบความซ้ำซ้อนในตารางสอนทั้งโรงเรียน
                </p>
                <p className="mt-1 text-xs text-emerald-700">
                  ครูผู้สอน ห้องเรียน และกลุ่มนักเรียนทุกคาบไม่มีช่วงเวลาทับซ้อนกัน
                </p>
              </div>
            ) : (
              <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
                {[
                  ...schoolReport.teacherConflicts,
                  ...schoolReport.classroomConflicts,
                  ...schoolReport.studentGroupConflicts,
                ].map((pair, idx) => (
                  <div
                    key={`${pair.type}-${pair.entryA.id}-${pair.entryB.id}-${idx}`}
                    className="rounded-xl border border-red-200 bg-white p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Badge variant="destructive">{pair.typeLabel}</Badge>
                        <span className="flex items-center gap-1 text-xs font-bold text-slate-800">
                          <Users className="h-3.5 w-3.5 text-red-500" />
                          {pair.resourceName}
                        </span>
                      </div>
                      <span className="text-xs font-semibold text-red-700">วัน{pair.dayName}</span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700">{pair.message}</p>
                    <div className="mt-2 grid gap-2 text-[11px] sm:grid-cols-2">
                      <div className="rounded-lg bg-red-50/60 p-2">
                        <p className="font-bold text-slate-900">
                          1) {pair.entryA.subjectName} ({pair.entryA.timeRange})
                        </p>
                        <p className="text-slate-600">
                          {pair.entryA.teacherName} • ห้อง {pair.entryA.room} • กลุ่ม {pair.entryA.studentGroup}
                        </p>
                      </div>
                      <div className="rounded-lg bg-red-50/60 p-2">
                        <p className="font-bold text-slate-900">
                          2) {pair.entryB.subjectName} ({pair.entryB.timeRange})
                        </p>
                        <p className="text-slate-600">
                          {pair.entryB.teacherName} • ห้อง {pair.entryB.room} • กลุ่ม {pair.entryB.studentGroup}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end border-t pt-4">
              <Button variant="outline" onClick={() => setSchoolReportOpen(false)}>
                ปิดรายงาน
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Quick Add Classroom Dialog */}
      <Dialog
        open={quickAddClassOpen}
        onOpenChange={setQuickAddClassOpen}
        title="เพิ่มห้องเรียนใหม่"
      >
        <form onSubmit={handleQuickCreateClassroom} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">ชื่อห้องเรียน</Label>
              <Input
                placeholder="เช่น ม.1/3 หรือ ป.5/1"
                value={quickClassName}
                onChange={(e) => setQuickClassName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">ระดับชั้น</Label>
              <Input
                placeholder="เช่น มัธยมศึกษาปีที่ 1"
                value={quickClassGrade}
                onChange={(e) => setQuickClassGrade(e.target.value)}
                required
              />
            </div>
          </div>
          <div>
            <Label className="mb-1 block">ครูประจำชั้น</Label>
            <Select
              value={quickClassTeacherId}
              onChange={(e) => setQuickClassTeacherId(e.target.value)}
            >
              <option value="">-- ไม่ระบุ --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.prefix}
                  {t.firstName} {t.lastName}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => setQuickAddClassOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={creatingClass}>
              {creatingClass ? 'กำลังเพิ่ม...' : 'เพิ่มห้องเรียน'}
            </Button>
          </div>
        </form>
      </Dialog>
    </DndContext>
  );
}
