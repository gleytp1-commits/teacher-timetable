'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Wand2,
  Sparkles,
  RotateCcw,
  Square,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Plus,
  Trash2,
  Download,
  Sliders,
  Table2,
  ClipboardList,
  ShieldCheck,
  Award,
  Cpu,
  ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Dialog } from '@/components/ui/dialog';
import { getElectronAPI, unwrap } from '@/lib/api';
import {
  THAI_DAYS,
  type AcademicYear,
  type AppSettings,
  type Classroom,
  type GenerateTimetableResult,
  type GeneratedEntryPreview,
  type Semester,
  type SoftWeights,
  type SolverProgressEvent,
  type Subject,
  type Teacher,
  type TeachingAssignment,
  type TimeSlot,
  type TimetableEntry,
} from '@/types/timetable';

interface AutoGeneratorModuleProps {
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  timeSlots: TimeSlot[];
  entries: TimetableEntry[];
  assignments: TeachingAssignment[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onNavigateTimetable: () => void;
}

const DEFAULT_WEIGHTS: SoftWeights = {
  spreadAcrossWeek: 10,
  avoidConsecutiveSameSubject: 8,
  balanceHeavyLight: 7,
  minimizeTeacherGaps: 9,
  balanceTeacherWorkload: 8,
  avoidLongConsecutiveTeaching: 7,
  avoidRepeatSubjectSameDay: 10,
  contiguousTeacherFreeTime: 6,
};

const WEIGHT_LABELS: { key: keyof SoftWeights; label: string; desc: string }[] = [
  { key: 'spreadAcrossWeek', label: 'กระจายรายวิชาตลอดสัปดาห์', desc: 'หลีกเลี่ยงการกระจุกวิชาเดียวกันในไม่กี่วัน' },
  { key: 'avoidRepeatSubjectSameDay', label: 'ไม่จัดวิชาซ้ำในวันเดียวกัน', desc: 'พยายามให้แต่ละวิชาเรียนวันละ 1 ครั้ง' },
  { key: 'avoidConsecutiveSameSubject', label: 'หลีกเลี่ยงวิชาเดียวกันหลายคาบติดกัน', desc: 'เว้นระยะหากไม่ได้กำหนดเป็นคาบคู่' },
  { key: 'balanceHeavyLight', label: 'สมดุลวิชาหนักและวิชาเบา', desc: 'จัดวิชาหนักกระจายตัวและเน้นช่วงเช้า' },
  { key: 'minimizeTeacherGaps', label: 'ลดช่วงว่างระหว่างคาบของครู', desc: 'ลดคาบว่างคั่นกลางระหว่างการสอน' },
  { key: 'balanceTeacherWorkload', label: 'กระจายภาระงานครูให้สมดุล', desc: 'ลดความต่างของจำนวนคาบสอนแต่ละวัน' },
  { key: 'avoidLongConsecutiveTeaching', label: 'เลี่ยงการสอนติดกันเกิน 3 คาบ', desc: 'ให้ครูได้พักระหว่างคาบสอน' },
  { key: 'contiguousTeacherFreeTime', label: 'ช่วงเวลาว่างต่อเนื่องของครู', desc: 'รวมเวลาว่างให้อยู่ติดกันแทนการกระจัดกระจาย' },
];

export function AutoGeneratorModule({
  settings,
  activeYear,
  activeSemester,
  teachers,
  subjects,
  classrooms,
  timeSlots,
  entries,
  assignments,
  onRefresh,
  onNotify,
  onNavigateTimetable,
}: AutoGeneratorModuleProps) {
  const [subTab, setSubTab] = useState<'preview' | 'assignments' | 'weights'>('preview');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<SolverProgressEvent>({
    percent: 0,
    stage: 'idle',
    message: 'พร้อมคำนวณตารางเรียนด้วย Google OR-Tools CP-SAT (Offline 100%)',
  });
  const [result, setResult] = useState<GenerateTimetableResult | null>(null);
  const [selectedSolutionIdx, setSelectedSolutionIdx] = useState(0);

  // Generator Options
  const [numSolutions, setNumSolutions] = useState(3);
  const [timeLimitSeconds, setTimeLimitSeconds] = useState(15);
  const [respectLockedEntries, setRespectLockedEntries] = useState(true);
  const [weights, setWeights] = useState<SoftWeights>(DEFAULT_WEIGHTS);

  // Preview view filters
  const [previewMode, setPreviewMode] = useState<'classroom' | 'teacher'>('classroom');
  const [previewClassroomId, setPreviewClassroomId] = useState<string>('');
  const [previewTeacherId, setPreviewTeacherId] = useState<string>('');

  // Assignment CRUD Dialog
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({
    teacherId: '',
    subjectId: '',
    classroomId: '',
    studentGroup: '',
    periodsPerWeek: 3,
    periodsPerSession: 1,
  });

  useEffect(() => {
    if (!previewClassroomId && classrooms.length > 0) {
      setPreviewClassroomId(String(classrooms[0].id));
    }
    if (!previewTeacherId && teachers.length > 0) {
      setPreviewTeacherId(String(teachers[0].id));
    }
  }, [classrooms, teachers, previewClassroomId, previewTeacherId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.electronAPI?.onSchedulerProgress) return;
    return window.electronAPI.onSchedulerProgress((ev) => {
      setProgress(ev);
    });
  }, []);

  const lockedEntriesCount = useMemo(() => entries.filter((e) => Boolean(e.isLocked)).length, [entries]);
  const totalAssignedPeriods = useMemo(
    () => assignments.reduce((acc, a) => acc + a.periodsPerWeek, 0),
    [assignments]
  );
  const teachingSlotsCount = useMemo(
    () => timeSlots.filter((s) => !s.isBreak && !s.isActivity).length,
    [timeSlots]
  );

  const selectedSolution = useMemo(() => {
    if (!result || result.solutions.length === 0) return null;
    return result.solutions[selectedSolutionIdx] || result.solutions[0];
  }, [result, selectedSolutionIdx]);

  const workingDays = useMemo(
    () => THAI_DAYS.filter((d) => settings.workingDays.includes(d.id)),
    [settings.workingDays]
  );

  async function runGeneration(mode: 'generate' | 'optimize' | 'regenerate') {
    if (!activeYear || !activeSemester) {
      onNotify('กรุณากำหนดปีการศึกษาและภาคเรียนที่ใช้งานก่อน', 'error');
      return;
    }
    if (assignments.length === 0) {
      setSubTab('assignments');
      onNotify('ยังไม่มีรายการมอบหมายการสอน กรุณาเพิ่มหรือนำเข้าจากตารางปัจจุบันก่อน', 'error');
      return;
    }

    setGenerating(true);
    setSubTab('preview');
    setProgress({
      percent: 5,
      stage: 'starting',
      message:
        mode === 'optimize'
          ? 'กำลังเริ่มการปรับแต่งตารางเรียนขั้นสูงด้วย CP-SAT...'
          : 'กำลังส่งข้อมูลเข้าสู่ Google OR-Tools CP-SAT Solver...',
    });

    try {
      const res = await unwrap(
        getElectronAPI().generateTimetable({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
          mode,
          numSolutions,
          timeLimitSeconds: mode === 'optimize' ? Math.max(30, timeLimitSeconds * 2) : timeLimitSeconds,
          respectLockedEntries,
          weights,
        })
      );
      setResult(res);
      setSelectedSolutionIdx(0);
      if (res.status === 'ok') {
        onNotify(`จัดตารางเรียนสำเร็จ ${res.solutions.length} รูปแบบ กรุณาตรวจสอบก่อนยืนยันบันทึก`, 'success');
      } else if (res.status === 'stopped') {
        onNotify('หยุดการคำนวณตารางเรียนแล้ว', 'error');
      } else {
        onNotify(res.message || 'ไม่สามารถจัดตารางเรียนให้ครบตามเงื่อนไขบังคับได้', 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการจัดตารางอัตโนมัติ', 'error');
    } finally {
      setGenerating(false);
    }
  }

  async function handleStop() {
    try {
      await unwrap(getElectronAPI().stopTimetableGeneration());
    } catch {
      // ignore
    }
  }

  async function handleConfirmSave() {
    if (!activeYear || !activeSemester || !selectedSolution) return;
    const msg = respectLockedEntries
      ? `ยืนยันการบันทึก "${selectedSolution.label}" (${selectedSolution.entries.length} คาบ) ลงฐานข้อมูล SQLite?\n\nระบบจะคงคาบที่ล็อกไว้ (${lockedEntriesCount} คาบ) และแทนที่คาบที่ไม่ได้ล็อกทั้งหมด`
      : `ยืนยันการบันทึก "${selectedSolution.label}" (${selectedSolution.entries.length} คาบ) ลงฐานข้อมูล SQLite?\n\nระบบจะแทนที่ตารางสอนเดิมทั้งหมดในภาคเรียนนี้`;

    if (!window.confirm(msg)) return;

    setSaving(true);
    try {
      const saved = await unwrap(
        getElectronAPI().applyGeneratedTimetable({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
          entries: selectedSolution.entries.map((e) => ({
            dayOfWeek: e.dayOfWeek,
            timeSlotId: e.timeSlotId,
            teacherId: e.teacherId,
            subjectId: e.subjectId,
            classroomId: e.classroomId,
            studentGroup: e.studentGroup,
            roomOverride: e.roomOverride,
            notes: e.notes,
            isLocked: e.isLocked,
          })),
          keepLockedEntries: respectLockedEntries,
        })
      );
      await onRefresh();
      onNotify(
        `บันทึกตารางเรียนลง SQLite เรียบร้อยแล้ว (${saved.savedCount} คาบ, คงคาบล็อก ${saved.preservedLockedCount} คาบ)`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกตารางเรียนไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleImportAssignments() {
    if (!activeYear || !activeSemester) return;
    if (
      assignments.length > 0 &&
      !window.confirm('การนำเข้าจากตารางสอนปัจจุบันจะแทนที่รายการมอบหมายการสอนเดิมในภาคเรียนนี้ ยืนยันหรือไม่?')
    ) {
      return;
    }
    try {
      const res = await unwrap(
        getElectronAPI().importAssignmentsFromTimetable(activeYear.id, activeSemester.id)
      );
      await onRefresh();
      onNotify(`นำเข้าข้อมูลมอบหมายการสอนเรียบร้อยแล้ว (${res.imported} รายการ)`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'นำเข้าข้อมูลไม่สำเร็จ', 'error');
    }
  }

  function openAddAssignment() {
    const firstTeacher = teachers[0];
    const firstSubject = subjects[0];
    const firstClassroom = classrooms[0];
    setAssignForm({
      teacherId: firstTeacher ? String(firstTeacher.id) : '',
      subjectId: firstSubject ? String(firstSubject.id) : '',
      classroomId: firstClassroom ? String(firstClassroom.id) : '',
      studentGroup: '',
      periodsPerWeek: firstSubject?.periodsPerWeek || 3,
      periodsPerSession: firstSubject?.periodsPerSession || 1,
    });
    setAssignDialogOpen(true);
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!activeYear || !activeSemester) return;
    try {
      await unwrap(
        getElectronAPI().createTeachingAssignment({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
          teacherId: Number(assignForm.teacherId),
          subjectId: Number(assignForm.subjectId),
          classroomId: Number(assignForm.classroomId),
          studentGroup: assignForm.studentGroup,
          periodsPerWeek: Number(assignForm.periodsPerWeek),
          periodsPerSession: Number(assignForm.periodsPerSession),
        })
      );
      setAssignDialogOpen(false);
      await onRefresh();
      onNotify('เพิ่มรายการมอบหมายการสอนแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เพิ่มรายการไม่สำเร็จ', 'error');
    }
  }

  async function handleDeleteAssignment(id: number) {
    try {
      await unwrap(getElectronAPI().deleteTeachingAssignment(id));
      await onRefresh();
      onNotify('ลบรายการมอบหมายการสอนแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  }

  // Preview lookup helper
  const previewCellMap = useMemo(() => {
    const map = new Map<string, GeneratedEntryPreview[]>();
    if (!selectedSolution) return map;
    for (const e of selectedSolution.entries) {
      if (previewMode === 'classroom' && String(e.classroomId) !== previewClassroomId) continue;
      if (previewMode === 'teacher' && String(e.teacherId) !== previewTeacherId) continue;
      const key = `${e.dayOfWeek}:${e.timeSlotId}`;
      const list = map.get(key) || [];
      list.push(e);
      map.set(key, list);
    }
    return map;
  }, [selectedSolution, previewMode, previewClassroomId, previewTeacherId]);

  const scheduledStats = useMemo(() => {
    if (!selectedSolution) {
      return {
        classrooms: new Set(assignments.map((a) => a.classroomId)).size,
        teachers: new Set(assignments.map((a) => a.teacherId)).size,
        periods: 0,
      };
    }
    return {
      classrooms: new Set(selectedSolution.entries.map((e) => e.classroomId)).size,
      teachers: new Set(selectedSolution.entries.map((e) => e.teacherId)).size,
      periods: selectedSolution.entries.length,
    };
  }, [selectedSolution, assignments]);

  return (
    <div className="space-y-4">
      {/* Control Header */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Cpu className="h-5 w-5 text-blue-600" />
                ระบบจัดตารางเรียนอัตโนมัติ (OR-Tools CP-SAT)
              </CardTitle>
              <CardDescription className="mt-1">
                ทำงานแบบ Offline 100% บนเครื่องผู้ใช้ ไม่ใช้ AI API • ตรวจสอบ Hard Constraints ครบทั้ง 9 ข้อ และรองรับการล็อกคาบ
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => runGeneration('generate')} disabled={generating} className="bg-blue-600 hover:bg-blue-700">
                <Wand2 className="h-4 w-4" />
                Generate Timetable
              </Button>
              <Button
                variant="secondary"
                onClick={() => runGeneration('optimize')}
                disabled={generating}
                title="ใช้เวลาคำนวณมากขึ้นเพื่อให้คะแนน Soft Constraints ดีที่สุด"
              >
                <Sparkles className="h-4 w-4 text-amber-600" />
                Optimize Timetable
              </Button>
              <Button variant="outline" onClick={() => runGeneration('regenerate')} disabled={generating}>
                <RotateCcw className="h-4 w-4" />
                Regenerate
              </Button>
              {generating && (
                <Button variant="destructive" onClick={handleStop}>
                  <Square className="h-4 w-4" />
                  Stop Generation
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Progress Bar */}
          <div className="rounded-xl border bg-slate-50/80 p-3.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700">{progress.message}</span>
              <span className="font-mono font-semibold text-blue-700">{progress.percent}%</span>
            </div>
            <Progress value={progress.percent} className="h-2.5" />
          </div>

          {/* Summary KPI Row */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border bg-white p-3">
              <p className="text-xs text-muted-foreground">จำนวนห้องเรียนที่จัดแล้ว</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {selectedSolution ? scheduledStats.classrooms : 0}{' '}
                <span className="text-sm font-normal text-muted-foreground">/ {classrooms.length} ห้อง</span>
              </p>
            </div>
            <div className="rounded-xl border bg-white p-3">
              <p className="text-xs text-muted-foreground">จำนวนครูที่จัดแล้ว</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {selectedSolution ? scheduledStats.teachers : 0}{' '}
                <span className="text-sm font-normal text-muted-foreground">/ {teachers.length} ท่าน</span>
              </p>
            </div>
            <div className="rounded-xl border bg-white p-3">
              <p className="text-xs text-muted-foreground">จำนวนคาบที่จัดแล้ว</p>
              <p className="mt-1 text-2xl font-bold text-blue-700">
                {scheduledStats.periods}{' '}
                <span className="text-sm font-normal text-muted-foreground">/ {totalAssignedPeriods} คาบ</span>
              </p>
            </div>
            <div className="rounded-xl border bg-white p-3">
              <p className="text-xs text-muted-foreground">คาบที่ล็อกไว้ / คาบสอนต่อสัปดาห์</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {lockedEntriesCount}{' '}
                <span className="text-sm font-normal text-muted-foreground">
                  / {workingDays.length * teachingSlotsCount} ช่อง
                </span>
              </p>
            </div>
          </div>

          {/* Sub-navigation Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
            <div className="inline-flex rounded-lg border bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSubTab('preview')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  subTab === 'preview' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                ผลลัพธ์และตรวจสอบ
              </button>
              <button
                type="button"
                onClick={() => setSubTab('assignments')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  subTab === 'assignments' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ClipboardList className="h-3.5 w-3.5" />
                มอบหมายการสอน ({assignments.length})
              </button>
              <button
                type="button"
                onClick={() => setSubTab('weights')}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  subTab === 'weights' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sliders className="h-3.5 w-3.5" />
                น้ำหนัก Soft Constraints
              </button>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={respectLockedEntries}
                onChange={(e) => setRespectLockedEntries(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <Lock className="h-3.5 w-3.5 text-amber-600" />
              เคารพคาบที่ล็อกไว้ ({lockedEntriesCount} คาบ) — จัดใหม่เฉพาะส่วนที่ยังไม่ล็อก
            </label>
          </div>
        </CardContent>
      </Card>

      {/* TAB 1: PREVIEW, MULTIPLE SOLUTIONS & DIAGNOSTICS */}
      {subTab === 'preview' && (
        <div className="space-y-4">
          {/* Impossible Schedule / Error Report */}
          {result && (result.status === 'infeasible' || result.status === 'error') && (
            <Card className="border-rose-200 bg-rose-50/40">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-rose-800">
                  <AlertTriangle className="h-5 w-5 text-rose-600" />
                  ไม่สามารถจัดตารางเรียนให้ครบตามเงื่อนไขบังคับ (Hard Constraints) ได้
                </CardTitle>
                <CardDescription className="text-rose-700">
                  ระบบจะไม่สร้างตารางที่ละเมิดเงื่อนไขบังคับ กรุณาตรวจสอบสาเหตุและข้อเสนอแนะด้านล่าง
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {result.diagnostics?.reasons && result.diagnostics.reasons.length > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-white p-3">
                    <p className="mb-1.5 font-semibold text-rose-900">สาเหตุที่ไม่สามารถจัดได้:</p>
                    <ul className="list-disc space-y-1 pl-5 text-rose-800">
                      {result.diagnostics.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {result.diagnostics?.constrainedTeachers && result.diagnostics.constrainedTeachers.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-white p-3">
                    <p className="mb-2 font-semibold text-amber-900">ครูที่มีข้อจำกัดหรือภาระสอนเกิน:</p>
                    <div className="space-y-1.5">
                      {result.diagnostics.constrainedTeachers.map((t, i) => (
                        <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded bg-amber-50/70 px-3 py-1.5 text-xs">
                          <span className="font-semibold text-slate-900">{t.teacherName}</span>
                          <span className="text-amber-800">{t.reason}</span>
                          <Badge variant="warning">
                            ต้องการ {t.requiredPeriods} / ว่างได้ {t.availablePeriods} คาบ
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.diagnostics?.unschedulableSubjects && result.diagnostics.unschedulableSubjects.length > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-white p-3">
                    <p className="mb-2 font-semibold text-rose-900">
                      รายวิชาที่ไม่สามารถจัดลงตาราง (ขาดรวม {result.diagnostics.missingPeriodsTotal} คาบ):
                    </p>
                    <div className="space-y-1.5">
                      {result.diagnostics.unschedulableSubjects.map((s, i) => (
                        <div key={i} className="flex flex-wrap items-center justify-between gap-2 rounded bg-rose-50/70 px-3 py-1.5 text-xs">
                          <span className="font-semibold text-slate-900">
                            {s.subjectName} — ห้อง {s.classroomName} ({s.teacherName})
                          </span>
                          <span className="text-rose-700">{s.reason}</span>
                          <Badge variant="destructive">ขาด {s.missingPeriods} คาบ</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {result.diagnostics?.suggestions && result.diagnostics.suggestions.length > 0 && (
                  <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                    <p className="mb-1.5 font-semibold text-blue-900">ข้อเสนอแนะวิธีแก้ไข:</p>
                    <ul className="list-disc space-y-1 pl-5 text-blue-800">
                      {result.diagnostics.suggestions.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* Multiple Solutions Selector & Confirm Save Banner */}
          {result && result.status === 'ok' && selectedSolution && (
            <>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                {result.solutions.map((sol, idx) => {
                  const active = idx === selectedSolutionIdx;
                  return (
                    <button
                      key={sol.index}
                      type="button"
                      onClick={() => setSelectedSolutionIdx(idx)}
                      className={`rounded-xl border p-4 text-left transition ${
                        active
                          ? 'border-blue-600 bg-blue-50/60 ring-2 ring-blue-600/20'
                          : 'bg-white hover:border-slate-300 hover:bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                          <Award className={`h-4 w-4 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
                          ตารางแบบที่ {idx + 1}
                        </span>
                        <Badge variant={sol.fitnessScore >= 85 ? 'success' : 'secondary'}>
                          คะแนน {sol.fitnessScore}%
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{sol.label}</p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                          Hard: ผ่าน 100%
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                          คาบว่างครู: {sol.softMetrics.teacherGapPenalty}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                          วิชาซ้ำวัน: {sol.softMetrics.sameDayRepeatPenalty}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Explicit Review-Before-Save Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3">
                <div className="flex items-center gap-2.5 text-sm text-emerald-900">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-semibold">
                      ตรวจสอบ Hard Constraints ผ่านครบทุกข้อแล้ว ({selectedSolution.entries.length} คาบ • ใช้เวลา{' '}
                      {(result.elapsedMs / 1000).toFixed(2)} วินาที)
                    </p>
                    <p className="text-xs text-emerald-800">
                      ยังไม่ได้บันทึกลงฐานข้อมูล — กรุณาตรวจสอบตารางด้านล่างแล้วกดยืนยันเมื่อพอใจ
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={onNavigateTimetable}>
                    ไปหน้าตารางสอน
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    disabled={saving}
                    onClick={handleConfirmSave}
                    className="bg-emerald-600 hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {saving ? 'กำลังบันทึก...' : 'ยืนยันและบันทึกลง SQLite'}
                  </Button>
                </div>
              </div>

              {/* Preview Timetable Grid */}
              <Card>
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
                  <div>
                    <CardTitle className="text-base">
                      ตัวอย่างตารางเรียน — ตารางแบบที่ {selectedSolutionIdx + 1} (คะแนน {selectedSolution.fitnessScore}%)
                    </CardTitle>
                    <CardDescription>เลือกดูตัวอย่างตามห้องเรียนหรือตามครูผู้สอนก่อนกดยืนยันบันทึก</CardDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex rounded-lg border bg-slate-100 p-0.5 text-xs">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('classroom')}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          previewMode === 'classroom' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        ตามห้องเรียน
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('teacher')}
                        className={`rounded-md px-2.5 py-1 font-medium ${
                          previewMode === 'teacher' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        ตามครูผู้สอน
                      </button>
                    </div>

                    {previewMode === 'classroom' ? (
                      <Select
                        value={previewClassroomId}
                        onChange={(e) => setPreviewClassroomId(e.target.value)}
                        className="h-8 w-44 text-xs"
                      >
                        {classrooms.map((c) => (
                          <option key={c.id} value={c.id}>
                            ห้อง {c.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Select
                        value={previewTeacherId}
                        onChange={(e) => setPreviewTeacherId(e.target.value)}
                        className="h-8 w-52 text-xs"
                      >
                        {teachers.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.prefix}
                            {t.firstName} {t.lastName}
                          </option>
                        ))}
                      </Select>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="w-full overflow-hidden">
                    <table className="w-full table-fixed border-collapse text-[11px]">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600">
                          <th className="w-20 border px-1.5 py-1.5 text-left font-semibold">วัน / คาบ</th>
                          {timeSlots.map((slot) => (
                            <th
                              key={slot.id}
                              className={`border px-1 py-1.5 text-center font-semibold ${
                                slot.isBreak || slot.isActivity ? 'w-[54px]' : ''
                              }`}
                            >
                              <div className="truncate">{slot.name}</div>
                              <div className="whitespace-nowrap font-mono text-[9px] font-normal text-slate-400">
                                {slot.startTime}-{slot.endTime}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {workingDays.map((day) => (
                          <tr key={day.id}>
                            <td className="border bg-slate-50/70 px-1.5 py-1.5 font-semibold text-slate-700">
                              <span className="block truncate">{day.name}</span>
                            </td>
                            {timeSlots.map((slot) => {
                              if (slot.isBreak || slot.isActivity) {
                                return (
                                  <td
                                    key={slot.id}
                                    className="border bg-amber-50/50 px-1 py-1.5 text-center text-[10px] font-medium text-amber-700"
                                  >
                                    {slot.isBreak ? 'พัก' : 'กิจกรรม'}
                                  </td>
                                );
                              }
                              const items = previewCellMap.get(`${day.id}:${slot.id}`) || [];
                              return (
                                <td key={slot.id} className="border p-1 align-top">
                                  {items.length === 0 ? (
                                    <div className="py-2 text-center text-[10px] text-slate-300">-</div>
                                  ) : (
                                    <div className="space-y-1">
                                      {items.map((item, i) => (
                                        <div
                                          key={i}
                                          className="rounded border p-1 shadow-2xs"
                                          style={{
                                            borderLeftWidth: 3,
                                            borderLeftColor: item.subjectColor,
                                            backgroundColor: `${item.subjectColor}12`,
                                          }}
                                        >
                                          <div className="flex items-start justify-between gap-0.5">
                                            <span className="truncate font-bold text-slate-900">{item.subjectShortName}</span>
                                            {item.isLocked && (
                                              <Lock className="h-2.5 w-2.5 shrink-0 text-amber-600" />
                                            )}
                                          </div>
                                          <div className="mt-0.5 truncate text-[10px] text-slate-600">
                                            {previewMode === 'classroom' ? item.teacherName : `ห้อง ${item.classroomName}`}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {!result && !generating && (
            <Card>
              <CardContent className="py-12 text-center">
                <Wand2 className="mx-auto mb-3 h-10 w-10 text-blue-500/70" />
                <h3 className="text-base font-semibold text-slate-800">พร้อมจัดตารางเรียนทั้งโรงเรียนอัตโนมัติ</h3>
                <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
                  ขณะนี้มีรายการมอบหมายการสอน <strong>{assignments.length} รายการ</strong> (รวม{' '}
                  <strong>{totalAssignedPeriods} คาบ</strong>) กดปุ่ม <strong>Generate Timetable</strong> ด้านบนเพื่อให้
                  Google OR-Tools CP-SAT คำนวณตารางเรียน 3 รูปแบบให้คุณตรวจสอบก่อนบันทึก
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* TAB 2: TEACHING ASSIGNMENTS */}
      {subTab === 'assignments' && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>รายการมอบหมายการสอน (Teaching Assignments)</CardTitle>
              <CardDescription>
                กำหนดว่าครูท่านใดสอนวิชาใด ให้ห้องเรียนใด และกี่คาบต่อสัปดาห์ (ข้อมูลจริงจาก SQLite)
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleImportAssignments}>
                <Download className="h-4 w-4" />
                นำเข้าจากตารางสอนปัจจุบัน
              </Button>
              <Button size="sm" onClick={openAddAssignment}>
                <Plus className="h-4 w-4" />
                เพิ่มรายการมอบหมาย
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-600">
                    <th className="px-3 py-2.5">ห้องเรียน</th>
                    <th className="px-3 py-2.5">รายวิชา</th>
                    <th className="px-3 py-2.5">ครูผู้สอน</th>
                    <th className="px-3 py-2.5 text-center">คาบ/สัปดาห์</th>
                    <th className="px-3 py-2.5 text-center">คาบต่อครั้ง</th>
                    <th className="px-3 py-2.5 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {assignments.map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-semibold text-blue-700">
                        {a.classroomName}
                        {a.studentGroup ? ` (${a.studentGroup})` : ''}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-mono text-xs text-slate-500">{a.subjectCode}</span> {a.subjectName}
                      </td>
                      <td className="px-3 py-2.5">{a.teacherName}</td>
                      <td className="px-3 py-2.5 text-center font-semibold">{a.periodsPerWeek}</td>
                      <td className="px-3 py-2.5 text-center">{a.periodsPerSession}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteAssignment(a.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {assignments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-muted-foreground">
                        ยังไม่มีรายการมอบหมายการสอน กด &ldquo;เพิ่มรายการมอบหมาย&rdquo; หรือ &ldquo;นำเข้าจากตารางสอนปัจจุบัน&rdquo;
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* TAB 3: SOFT CONSTRAINT WEIGHTS */}
      {subTab === 'weights' && (
        <Card>
          <CardHeader>
            <CardTitle>ตั้งค่าน้ำหนัก Soft Constraints &amp; ตัวเลือกการคำนวณ</CardTitle>
            <CardDescription>
              ปรับลำดับความสำคัญของเงื่อนไขเสริม (Weighted Optimization) สำหรับ Google OR-Tools CP-SAT
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label className="mb-1 block">จำนวนรูปแบบตารางที่สร้าง (Multiple Solutions)</Label>
                <Select
                  value={String(numSolutions)}
                  onChange={(e) => setNumSolutions(Number(e.target.value))}
                >
                  <option value="1">1 รูปแบบ (เร็วที่สุด)</option>
                  <option value="2">2 รูปแบบ</option>
                  <option value="3">3 รูปแบบ (แนะนำ)</option>
                </Select>
              </div>
              <div>
                <Label className="mb-1 block">เวลาคำนวณสูงสุด (วินาที)</Label>
                <Input
                  type="number"
                  min={5}
                  max={120}
                  value={timeLimitSeconds}
                  onChange={(e) => setTimeLimitSeconds(Math.max(5, Number(e.target.value)))}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {WEIGHT_LABELS.map((item) => (
                <div key={item.key} className="rounded-lg border bg-slate-50/60 p-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-800">{item.label}</span>
                    <Badge variant="secondary">{weights[item.key]} / 20</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{item.desc}</p>
                  <input
                    type="range"
                    min={0}
                    max={20}
                    value={weights[item.key]}
                    onChange={(e) => setWeights({ ...weights, [item.key]: Number(e.target.value) })}
                    className="mt-2 w-full accent-blue-600"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => setWeights(DEFAULT_WEIGHTS)}>
                คืนค่าน้ำหนักเริ่มต้น
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Add Assignment Dialog */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen} title="เพิ่มรายการมอบหมายการสอน">
        <form onSubmit={handleCreateAssignment} className="space-y-3">
          <div>
            <Label className="mb-1 block">ห้องเรียน</Label>
            <Select
              value={assignForm.classroomId}
              onChange={(e) => setAssignForm({ ...assignForm, classroomId: e.target.value })}
              required
            >
              <option value="">-- เลือกห้องเรียน --</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.gradeLevel})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label className="mb-1 block">รายวิชา</Label>
            <Select
              value={assignForm.subjectId}
              onChange={(e) => {
                const sid = e.target.value;
                const sub = subjects.find((s) => String(s.id) === sid);
                setAssignForm({
                  ...assignForm,
                  subjectId: sid,
                  periodsPerWeek: sub?.periodsPerWeek || assignForm.periodsPerWeek,
                  periodsPerSession: sub?.periodsPerSession || 1,
                });
              }}
              required
            >
              <option value="">-- เลือกรายวิชา --</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} {s.name} ({s.periodsPerWeek} คาบ/สัปดาห์)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label className="mb-1 block">ครูผู้สอน</Label>
            <Select
              value={assignForm.teacherId}
              onChange={(e) => setAssignForm({ ...assignForm, teacherId: e.target.value })}
              required
            >
              <option value="">-- เลือกครูผู้สอน --</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.prefix}
                  {t.firstName} {t.lastName} ({t.department})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="mb-1 block">คาบ/สัปดาห์</Label>
              <Input
                type="number"
                min={1}
                max={30}
                value={assignForm.periodsPerWeek}
                onChange={(e) => setAssignForm({ ...assignForm, periodsPerWeek: Number(e.target.value) })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">คาบต่อครั้ง</Label>
              <Input
                type="number"
                min={1}
                max={4}
                value={assignForm.periodsPerSession}
                onChange={(e) => setAssignForm({ ...assignForm, periodsPerSession: Number(e.target.value) })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">กลุ่มนักเรียน (ถ้ามี)</Label>
              <Input
                placeholder="เว้นว่าง=ทั้งห้อง"
                value={assignForm.studentGroup}
                onChange={(e) => setAssignForm({ ...assignForm, studentGroup: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => setAssignDialogOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit">บันทึก</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
