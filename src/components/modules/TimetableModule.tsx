'use client';

import React, { useState, useMemo } from 'react';
import {
  Plus,
  Printer,
  FileSpreadsheet,
  FileDown,
  Trash2,
  GripVertical,
  ArrowRightLeft,
  Pencil,
  Info,
  User,
  MapPin,
  Coffee,
  Clock,
  GraduationCap,
  AlertTriangle,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Dialog } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ApiError, getElectronAPI, unwrap } from '@/lib/api';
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

// Traditional Thai day colors for instant visual scanning
const DAY_STYLE_MAP: Record<
  number,
  { accent: string; bg: string; text: string; pillBg: string }
> = {
  1: { accent: '#eab308', bg: 'bg-yellow-50/70', text: 'text-yellow-900', pillBg: 'bg-yellow-100 text-yellow-800' }, // จันทร์
  2: { accent: '#ec4899', bg: 'bg-pink-50/70', text: 'text-pink-900', pillBg: 'bg-pink-100 text-pink-800' }, // อังคาร
  3: { accent: '#10b981', bg: 'bg-emerald-50/70', text: 'text-emerald-900', pillBg: 'bg-emerald-100 text-emerald-800' }, // พุธ
  4: { accent: '#f97316', bg: 'bg-orange-50/70', text: 'text-orange-900', pillBg: 'bg-orange-100 text-orange-800' }, // พฤหัสบดี
  5: { accent: '#0ea5e9', bg: 'bg-sky-50/70', text: 'text-sky-900', pillBg: 'bg-sky-100 text-sky-800' }, // ศุกร์
  6: { accent: '#8b5cf6', bg: 'bg-violet-50/70', text: 'text-violet-900', pillBg: 'bg-violet-100 text-violet-800' }, // เสาร์
  7: { accent: '#ef4444', bg: 'bg-red-50/70', text: 'text-red-900', pillBg: 'bg-red-100 text-red-800' }, // อาทิตย์
};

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
}: TimetableModuleProps) {
  const [viewMode, setViewMode] = useState<'classroom' | 'teacher' | 'all'>('classroom');
  const [selectedClassroomId, setSelectedClassroomId] = useState<string>(
    classrooms[0]?.id ? String(classrooms[0].id) : ''
  );
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(
    teachers[0]?.id ? String(teachers[0].id) : ''
  );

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

  // Drag & Drop state
  const [draggingEntryId, setDraggingEntryId] = useState<number | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);

  const effectiveClassroomId =
    selectedClassroomId || (classrooms[0]?.id ? String(classrooms[0].id) : '');
  const effectiveTeacherId = selectedTeacherId || (teachers[0]?.id ? String(teachers[0].id) : '');

  const workingDays = useMemo(() => {
    const ids = settings.workingDays?.length ? settings.workingDays : [1, 2, 3, 4, 5];
    return THAI_DAYS.filter((d) => ids.includes(d.id));
  }, [settings.workingDays]);

  const filteredEntries = useMemo(() => {
    if (viewMode === 'classroom' && effectiveClassroomId) {
      return entries.filter((e) => e.classroomId === Number(effectiveClassroomId));
    }
    if (viewMode === 'teacher' && effectiveTeacherId) {
      return entries.filter((e) => e.teacherId === Number(effectiveTeacherId));
    }
    return entries;
  }, [entries, viewMode, effectiveClassroomId, effectiveTeacherId]);

  // Subject summary legend for the active view
  const subjectSummary = useMemo(() => {
    const map = new Map<number, { name: string; code: string; color: string; count: number }>();
    for (const e of filteredEntries) {
      const existing = map.get(e.subjectId);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(e.subjectId, {
          name: e.subjectName || '',
          code: e.subjectCode || '',
          color: e.subjectColor || '#2563eb',
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [filteredEntries]);

  const currentTitle = useMemo(() => {
    if (viewMode === 'classroom') {
      const cls = classrooms.find((c) => c.id === Number(effectiveClassroomId));
      return cls ? `ตารางเรียน ห้อง ${cls.name} (ห้อง ${cls.roomNumber})` : 'ตารางเรียน';
    }
    if (viewMode === 'teacher') {
      const t = teachers.find((x) => x.id === Number(effectiveTeacherId));
      return t ? `ตารางสอน ${t.prefix}${t.firstName} ${t.lastName}` : 'ตารางสอนครู';
    }
    return 'ตารางสอนรวมทุกห้องเรียน';
  }, [viewMode, classrooms, teachers, effectiveClassroomId, effectiveTeacherId]);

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

  async function handleScanWholeSchool() {
    setScanningSchool(true);
    try {
      const report = await unwrap(
        getElectronAPI().scanAllConflicts({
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
    try {
      const api = getElectronAPI();
      const payload = {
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
        await unwrap(api.createTimetableEntry(payload));
        onNotify('เพิ่มคาบสอนเรียบร้อยแล้ว', 'success');
      }
      clearConflictHighlights();
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.conflicts && err.conflicts.length > 0) {
        highlightConflicts(err.conflicts, Number(formDay), Number(formSlotId));
      } else {
        onNotify(err instanceof Error ? err.message : 'ไม่สามารถบันทึกคาบสอนได้', 'error');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteEntry(id: number) {
    try {
      await unwrap(getElectronAPI().deleteTimetableEntry(id));
      setDialogOpen(false);
      onNotify('ลบคาบสอนเรียบร้อยแล้ว', 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถลบคาบสอนได้', 'error');
    }
  }

  async function handleDropOnCell(targetDay: number, targetSlotId: number) {
    setDragOverCell(null);
    if (!draggingEntryId) return;
    try {
      await unwrap(
        getElectronAPI().moveTimetableEntry({
          entryId: draggingEntryId,
          targetDayOfWeek: targetDay,
          targetTimeSlotId: targetSlotId,
          swapIfOccupied: true,
        })
      );
      clearConflictHighlights();
      onNotify('ย้าย/สลับคาบสอนเรียบร้อยแล้ว', 'success');
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.conflicts && err.conflicts.length > 0) {
        highlightConflicts(err.conflicts, targetDay, targetSlotId);
      } else {
        onNotify(err instanceof Error ? err.message : 'ไม่สามารถย้ายคาบสอนได้', 'error');
      }
    } finally {
      setDraggingEntryId(null);
    }
  }

  const nonBreakSlots = timeSlots.filter((s) => !s.isBreak);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <Card className="no-print border-slate-200/80 shadow-xs">
        <CardContent className="flex flex-wrap items-end justify-between gap-4 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">มุมมองตาราง</Label>
              <div className="inline-flex rounded-lg border bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('classroom')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                    viewMode === 'classroom'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ตามห้องเรียน
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('teacher')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                    viewMode === 'teacher'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ตามครูผู้สอน
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('all')}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                    viewMode === 'all'
                      ? 'bg-white text-blue-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ดูทั้งหมด
                </button>
              </div>
            </div>

            {viewMode === 'classroom' && (
              <div className="min-w-[190px]">
                <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">เลือกห้องเรียน</Label>
                <Select value={effectiveClassroomId} onChange={(e) => setSelectedClassroomId(e.target.value)}>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} (ห้อง {c.roomNumber})
                    </option>
                  ))}
                </Select>
              </div>
            )}

            {viewMode === 'teacher' && (
              <div className="min-w-[230px]">
                <Label className="mb-1.5 block text-xs font-medium text-muted-foreground">เลือกครูผู้สอน</Label>
                <Select value={effectiveTeacherId} onChange={(e) => setSelectedTeacherId(e.target.value)}>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.prefix}
                      {t.firstName} {t.lastName} ({t.department})
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => openAddDialog(workingDays[0]?.id || 1, nonBreakSlots[0]?.id || 0)}
            >
              <Plus className="h-4 w-4" />
              เพิ่มคาบสอน
            </Button>
            <Button
              variant={highlightedCellKeys.size > 0 ? 'destructive' : 'outline'}
              size="sm"
              onClick={handleScanWholeSchool}
              disabled={scanningSchool}
            >
              {highlightedCellKeys.size > 0 ? (
                <ShieldAlert className="h-4 w-4" />
              ) : (
                <ShieldCheck className="h-4 w-4 text-blue-600" />
              )}
              {scanningSchool ? 'กำลังตรวจสอบ...' : 'ตรวจสอบตารางสอนทั้งหมด'}
              {schoolReport && schoolReport.totalConflicts > 0 && (
                <span className="ml-1 rounded-full bg-white px-1.5 py-0.2 text-[10px] font-bold text-destructive">
                  {schoolReport.totalConflicts}
                </span>
              )}
            </Button>
            {highlightedCellKeys.size > 0 && (
              <Button variant="ghost" size="sm" onClick={clearConflictHighlights} className="text-xs text-rose-600">
                ล้างไฮไลต์สีแดง
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                onExportExcel({
                  classroomId: viewMode === 'classroom' ? Number(effectiveClassroomId) : undefined,
                  teacherId: viewMode === 'teacher' ? Number(effectiveTeacherId) : undefined,
                  title: currentTitle,
                })
              }
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              ส่งออก Excel
            </Button>
            <Button variant="outline" size="sm" onClick={onExportPdf}>
              <FileDown className="h-4 w-4 text-rose-600" />
              บันทึก PDF
            </Button>
            <Button variant="outline" size="sm" onClick={onPrint}>
              <Printer className="h-4 w-4 text-blue-600" />
              พิมพ์
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Hint bar */}
      <div className="no-print flex items-center justify-between gap-2 rounded-lg border border-blue-200/80 bg-blue-50/70 px-3.5 py-2 text-xs text-blue-800">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 shrink-0 text-blue-600" />
          <span>
            คลิกช่องว่างเพื่อเพิ่มรายวิชา • คลิกการ์ดเพื่อแก้ไข/ลบ • ลากวาง (Drag &amp; Drop) เพื่อย้ายหรือสลับคาบเรียน
          </span>
        </div>
        <Badge variant="secondary" className="shrink-0 bg-white text-blue-700">
          รวม {filteredEntries.length} คาบ/สัปดาห์
        </Badge>
      </div>

      {/* Timetable Grid Card (Printable) */}
      <Card className="print-full-width overflow-hidden border-slate-200 shadow-sm">
        <CardHeader className="border-b bg-gradient-to-r from-slate-50 via-white to-slate-50 py-4 text-center">
          <CardTitle className="text-xl font-bold tracking-tight text-slate-900">{currentTitle}</CardTitle>
          <p className="text-xs font-medium text-slate-500">
            {settings.schoolName} • {activeSemester?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา {activeYear?.year || '-'}
          </p>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                {/* Row 1: วัน | คาบ 1 | คาบ 2 | ... */}
                <tr className="bg-slate-800 text-white">
                  <th className="w-28 border-r border-slate-700 px-3 py-3 text-center text-xs font-bold uppercase tracking-wider">
                    วัน / คาบ
                  </th>
                  {timeSlots.map((slot) => (
                    <th
                      key={slot.id}
                      className={`border-r border-slate-700 px-2.5 py-3 text-center font-bold last:border-r-0 ${
                        slot.isBreak
                          ? 'w-20 min-w-[76px] bg-amber-600/95 text-amber-50'
                          : 'min-w-[148px] text-sm'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        {slot.isBreak && <Coffee className="h-3.5 w-3.5" />}
                        <span>{slot.name}</span>
                      </div>
                    </th>
                  ))}
                </tr>

                {/* Row 2: เวลา | 08:30-09:30 | ... */}
                <tr className="border-b-2 border-slate-200 bg-slate-100/90 text-slate-700">
                  <th className="border-r border-slate-200 px-3 py-2 text-center text-xs font-semibold text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      เวลา
                    </span>
                  </th>
                  {timeSlots.map((slot) => (
                    <th
                      key={`time-${slot.id}`}
                      className={`border-r border-slate-200 px-2 py-2 text-center font-mono text-xs font-semibold tabular-nums last:border-r-0 ${
                        slot.isBreak ? 'bg-amber-50 text-amber-800' : 'text-slate-600'
                      }`}
                    >
                      {slot.startTime} - {slot.endTime}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {workingDays.map((day, dayIndex) => {
                  const dayStyle = DAY_STYLE_MAP[day.id] || DAY_STYLE_MAP[1];
                  const dayCount = filteredEntries.filter((e) => e.dayOfWeek === day.id).length;

                  return (
                    <tr key={day.id} className="group/row">
                      {/* Leftmost Day Column with Thai Day Color */}
                      <td
                        className={`border-r border-slate-200 px-3 py-4 text-center align-middle ${dayStyle.bg}`}
                        style={{ borderLeft: `5px solid ${dayStyle.accent}` }}
                      >
                        <div className={`text-sm font-bold ${dayStyle.text}`}>{day.name}</div>
                        <div className="mt-1">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${dayStyle.pillBg}`}>
                            {dayCount} คาบ
                          </span>
                        </div>
                      </td>

                      {/* Period Cells */}
                      {timeSlots.map((slot) => {
                        if (slot.isBreak) {
                          return (
                            <td
                              key={`${day.id}-${slot.id}`}
                              className="border-r border-slate-200 bg-amber-50/50 px-1.5 py-3 text-center align-middle last:border-r-0"
                            >
                              {dayIndex === Math.floor(workingDays.length / 2) ? (
                                <div className="flex flex-col items-center justify-center gap-1 text-amber-700/80">
                                  <Coffee className="h-4 w-4" />
                                  <span className="text-[11px] font-semibold leading-tight">{slot.name}</span>
                                </div>
                              ) : (
                                <div className="mx-auto h-1.5 w-1.5 rounded-full bg-amber-300/70" />
                              )}
                            </td>
                          );
                        }

                        const cellKey = `${day.id}-${slot.id}`;
                        const cellEntries = filteredEntries.filter(
                          (e) => e.dayOfWeek === day.id && e.timeSlotId === slot.id
                        );
                        const isOver = dragOverCell === cellKey;
                        const isConflictCell = highlightedCellKeys.has(cellKey);

                        return (
                          <td
                            key={cellKey}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (dragOverCell !== cellKey) setDragOverCell(cellKey);
                            }}
                            onDragLeave={() => {
                              if (dragOverCell === cellKey) setDragOverCell(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              handleDropOnCell(day.id, slot.id);
                            }}
                            className={`h-[104px] border-r border-slate-200 p-2 align-top transition-colors last:border-r-0 ${
                              isConflictCell
                                ? 'bg-red-50/90 ring-2 ring-inset ring-red-500'
                                : isOver
                                  ? 'bg-blue-100/80 ring-2 ring-inset ring-blue-500'
                                  : cellEntries.length > 0
                                    ? 'bg-slate-50/40'
                                    : 'bg-white'
                            }`}
                          >
                            <div className="flex h-full flex-col gap-2">
                              {cellEntries.map((entry) => {
                                const isConflictEntry = highlightedEntryIds.has(entry.id);
                                const accentColor = isConflictEntry ? '#dc2626' : entry.subjectColor || '#2563eb';
                                const roomLabel = entry.roomOverride || entry.roomNumber;

                                return (
                                  <div
                                    key={entry.id}
                                    draggable
                                    onDragStart={() => setDraggingEntryId(entry.id)}
                                    onDragEnd={() => {
                                      setDraggingEntryId(null);
                                      setDragOverCell(null);
                                    }}
                                    onClick={() => openEditDialog(entry)}
                                    title="คลิกเพื่อแก้ไข หรือลากไปวางเพื่อย้ายคาบ"
                                    className={`group/card relative flex h-full min-h-[86px] cursor-grab flex-col justify-between overflow-hidden rounded-xl border p-2.5 text-left shadow-xs transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md active:cursor-grabbing ${
                                      isConflictEntry
                                        ? 'border-red-400 bg-red-50/60 ring-1 ring-red-400'
                                        : 'border-slate-200/90 bg-white hover:border-slate-300'
                                    }`}
                                    style={{
                                      borderTopWidth: '4px',
                                      borderTopColor: accentColor,
                                    }}
                                  >
                                    {/* Tier 1: Subject Name + Subject Code */}
                                    <div>
                                      <div className="flex items-start justify-between gap-1">
                                        <span className="line-clamp-1 text-[13px] font-bold leading-snug text-slate-900">
                                          {entry.subjectName}
                                        </span>
                                        {isConflictEntry ? (
                                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-600" />
                                        ) : (
                                          <GripVertical className="no-print h-3.5 w-3.5 shrink-0 text-slate-300 opacity-0 transition group-hover/card:opacity-100" />
                                        )}
                                      </div>

                                      {entry.subjectCode && (
                                        <span
                                          className="mt-0.5 inline-block rounded px-1.5 py-0.2 font-mono text-[10px] font-semibold"
                                          style={{
                                            backgroundColor: `${accentColor}16`,
                                            color: accentColor,
                                          }}
                                        >
                                          {entry.subjectCode}
                                        </span>
                                      )}
                                    </div>

                                    {/* Tier 2 & 3: Context-aware Teacher / Classroom / Room */}
                                    <div className="mt-2 space-y-1 border-t border-slate-100 pt-1.5 text-[11px]">
                                      {viewMode === 'classroom' && (
                                        <div className="flex items-center justify-between gap-1.5 text-slate-700">
                                          <span className="flex min-w-0 items-center gap-1 font-medium">
                                            <User className="h-3 w-3 shrink-0 text-slate-400" />
                                            <span className="truncate">{entry.teacherName}</span>
                                          </span>
                                          {roomLabel && (
                                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                              {roomLabel}
                                            </span>
                                          )}
                                        </div>
                                      )}

                                      {viewMode === 'teacher' && (
                                        <div className="flex items-center justify-between gap-1.5">
                                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-blue-700">
                                            <GraduationCap className="h-3 w-3 shrink-0" />
                                            {entry.classroomName}
                                          </span>
                                          {roomLabel && (
                                            <span className="flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                                              <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                                              ห้อง {roomLabel}
                                            </span>
                                          )}
                                        </div>
                                      )}

                                      {viewMode === 'all' && (
                                        <div className="space-y-0.5">
                                          <div className="flex items-center justify-between gap-1">
                                            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                                              {entry.classroomName}
                                            </span>
                                            {roomLabel && (
                                              <span className="text-[10px] text-slate-500">ห้อง {roomLabel}</span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1 text-slate-700">
                                            <User className="h-3 w-3 shrink-0 text-slate-400" />
                                            <span className="truncate font-medium">{entry.teacherName}</span>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}

                              {cellEntries.length === 0 && (
                                <button
                                  type="button"
                                  onClick={() => openAddDialog(day.id, slot.id)}
                                  className="no-print group/add flex h-full min-h-[86px] w-full flex-col items-center justify-center rounded-xl border border-dashed border-transparent text-slate-300 transition-all hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-600"
                                >
                                  <Plus className="h-4 w-4 opacity-40 transition group-hover/add:scale-110 group-hover/add:opacity-100" />
                                  <span className="mt-0.5 text-[11px] font-medium opacity-0 transition group-hover/add:opacity-100">
                                    เพิ่มคาบ
                                  </span>
                                </button>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Subject Color Legend Footer */}
          {subjectSummary.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t bg-slate-50/70 px-4 py-3 text-xs">
              <span className="font-semibold text-slate-500">สรุปรายวิชา:</span>
              {subjectSummary.map((s) => (
                <div
                  key={s.code || s.name}
                  className="inline-flex items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 shadow-2xs"
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="font-semibold text-slate-800">{s.name}</span>
                  <span className="text-slate-400">({s.count} คาบ)</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Timetable Entry Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editingEntry ? 'แก้ไข / ย้ายคาบสอน' : 'เพิ่มคาบสอนใหม่'}
        description="ระบบจะตรวจสอบการชนกันของครูผู้สอนและห้องเรียนโดยอัตโนมัติ"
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
                  {s.code} - {s.name}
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
                    {c.name} (ห้อง {c.roomNumber})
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
                onClick={() => handleDeleteEntry(editingEntry.id)}
              >
                <Trash2 className="h-4 w-4" />
                ลบคาบนี้
              </Button>
            ) : (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ArrowRightLeft className="h-3.5 w-3.5" />
                ย้ายคาบได้ด้วยการลากวาง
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
        title="ไม่สามารถบันทึกได้: พบตารางสอนซ้ำซ้อน (Conflict)"
        description="ระบบไม่อนุญาตให้บันทึกข้อมูลที่มีเวลาทับซ้อนกัน กรุณากลับไปแก้ไขเวลา ครูผู้สอน ห้องเรียน หรือกลุ่มนักเรียน"
        className="max-w-2xl border-red-300"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div>
              <p className="font-bold">ตรวจพบความซ้ำซ้อนทั้งหมด {activeConflicts.length} รายการ</p>
              <p className="mt-0.5 text-red-700">
                ช่องตารางที่เกิดปัญหาถูกไฮไลต์ด้วยสีแดงแล้ว และข้อมูลเดิมในฐานข้อมูลไม่ได้รับผลกระทบ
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
            {/* Summary counters */}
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
                  <div key={`${pair.type}-${pair.entryA.id}-${pair.entryB.id}-${idx}`} className="rounded-xl border border-red-200 bg-white p-3">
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
    </div>
  );
}
