'use client';

import React, { useMemo, useState } from 'react';
import {
  Users,
  BookOpen,
  School,
  CalendarDays,
  FileSpreadsheet,
  Printer,
  DatabaseBackup,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  Wand2,
  UserCheck,
  FileDown,
  Upload,
  Clock,
  Sparkles,
  TrendingUp,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import type {
  AcademicYear,
  AppSettings,
  Classroom,
  Semester,
  Subject,
  Teacher,
  TimeSlot,
  TimetableEntry,
  WorkloadItem,
} from '@/types/timetable';
import { THAI_DAYS } from '@/types/timetable';

interface DashboardModuleProps {
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  teachers: Teacher[];
  subjects: Subject[];
  classrooms: Classroom[];
  timeSlots: TimeSlot[];
  entries: TimetableEntry[];
  workload: WorkloadItem[];
  onNavigate: (tab: string) => void;
  onExportExcel: () => void;
  onExportPdf: () => void;
}

function CompletionRing({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 84 84">
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="7"
        />
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke="#ffffff"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-lg font-bold leading-none tabular-nums">{clamped}%</span>
        <span className="mt-0.5 text-[10px] font-medium text-white/80">ความครบ</span>
      </div>
    </div>
  );
}

export function DashboardModule({
  settings,
  activeYear,
  activeSemester,
  teachers,
  subjects,
  classrooms,
  timeSlots,
  entries,
  workload,
  onNavigate,
  onExportExcel,
  onExportPdf,
}: DashboardModuleProps) {
  const [workloadFilter, setWorkloadFilter] = useState<'all' | 'overloaded'>('all');

  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  const todayId = jsDay === 0 ? 7 : jsDay;
  const todayInfo = THAI_DAYS.find((d) => d.id === todayId);

  const workingDayIds = useMemo(
    () => (settings.workingDays && settings.workingDays.length > 0 ? settings.workingDays : [1, 2, 3, 4, 5]),
    [settings.workingDays]
  );

  const teachingSlots = useMemo(
    () => timeSlots.filter((s) => !s.isBreak).sort((a, b) => a.sortOrder - b.sortOrder),
    [timeSlots]
  );

  const slotMap = useMemo(() => {
    const map = new Map<number, TimeSlot>();
    timeSlots.forEach((s) => map.set(s.id, s));
    return map;
  }, [timeSlots]);

  const [selection, selectDay] = useState<number | null>(null);
  const dayId = selection && workingDayIds.includes(selection) ? selection : todayId;
  const dayName = THAI_DAYS.find(d => d.id === dayId)?.name;
  const dayEntries = useMemo(() => {
    return entries
      .filter((e) => e.dayOfWeek === dayId)
      .sort((a, b) => (slotMap.get(a.timeSlotId)?.sortOrder ?? 0) - (slotMap.get(b.timeSlotId)?.sortOrder ?? 0));
  }, [entries, dayId, slotMap]);

  const overloadedTeachers = useMemo(() => workload.filter((w) => w.isOverloaded), [workload]);
  const activeTeachersCount = useMemo(() => teachers.filter((t) => t.isActive).length, [teachers]);

  const departmentsCount = useMemo(() => {
    const set = new Set(subjects.map((s) => s.department).filter(Boolean));
    return set.size;
  }, [subjects]);

  const scheduledClassroomsCount = useMemo(() => {
    const set = new Set(entries.map((e) => e.classroomId));
    return set.size;
  }, [entries]);

  const totalWeeklyCapacity = classrooms.length * workingDayIds.length * teachingSlots.length;
  const completionPercent =
    totalWeeklyCapacity > 0 ? Math.min(100, Math.round((entries.length / totalWeeklyCapacity) * 100)) : 0;

  const avgTeacherPeriods = useMemo(() => {
    if (workload.length === 0) return 0;
    const sum = workload.reduce((acc, w) => acc + w.totalPeriods, 0);
    return Number((sum / workload.length).toFixed(1));
  }, [workload]);

  // Daily distribution chart data
  const dailyDistribution = useMemo(() => {
    const days = workingDayIds
      .map((id) => THAI_DAYS.find((d) => d.id === id))
      .filter((d): d is (typeof THAI_DAYS)[number] => Boolean(d));
    const counts = days.map((d) => ({
      ...d,
      count: entries.filter((e) => e.dayOfWeek === d.id).length,
    }));
    const maxCount = Math.max(1, ...counts.map((c) => c.count));
    return counts.map((c) => ({
      ...c,
      heightPercent: Math.max(8, Math.round((c.count / maxCount) * 100)),
      isToday: c.id === todayId,
    }));
  }, [workingDayIds, entries, todayId]);

  const displayedWorkload = useMemo(() => {
    const list = workloadFilter === 'overloaded' ? overloadedTeachers : workload;
    return [...list].sort((a, b) => b.utilizationPercent - a.utilizationPercent).slice(0, 6);
  }, [workload, overloadedTeachers, workloadFilter]);

  const kpiCards = [
    {
      id: 'teachers',
      label: 'ครูผู้สอน',
      value: teachers.length,
      sub: `ปฏิบัติการสอน ${activeTeachersCount} ท่าน • เฉลี่ย ${avgTeacherPeriods} คาบ/สัปดาห์`,
      icon: Users,
      accent: '#007AFF',
      accentBg: 'rgba(0, 122, 255, 0.14)',
    },
    {
      id: 'subjects',
      label: 'รายวิชาทั้งหมด',
      value: subjects.length,
      sub: `${departmentsCount} กลุ่มสาระการเรียนรู้`,
      icon: BookOpen,
      accent: '#34C759',
      accentBg: 'rgba(52, 199, 89, 0.14)',
    },
    {
      id: 'classrooms',
      label: 'ห้องเรียน',
      value: classrooms.length,
      sub: `จัดตารางแล้ว ${scheduledClassroomsCount} / ${classrooms.length} ห้อง`,
      icon: School,
      accent: '#AF52DE',
      accentBg: 'rgba(175, 82, 222, 0.14)',
    },
    {
      id: 'timetable',
      label: 'คาบสอนที่จัดแล้ว',
      value: entries.length,
      sub: todayInfo ? `วัน${todayInfo.name} มี ${entries.filter(e => e.dayOfWeek === todayId).length} คาบ` : 'ภาคเรียนปัจจุบัน',
      icon: CalendarDays,
      accent: '#FF9500',
      accentBg: 'rgba(255, 149, 0, 0.14)',
    },
  ];

  const quickShortcuts = [
    { id: 'autogenerate', label: 'จัดตารางอัตโนมัติ', desc: 'OR-Tools AI', icon: Wand2, color: '#AF52DE' },
    { id: 'substitutes', label: 'จัดครูสอนแทน', desc: 'หาครูว่างทันที', icon: UserCheck, color: '#34C759' },
    { id: 'bulkexport', label: 'ส่งออก PDF/PNG', desc: 'รวมทุกครู/ห้อง', icon: FileDown, color: '#5856D6' },
    { id: 'excelimport', label: 'นำเข้า Excel', desc: 'เพิ่มทั้งโรงเรียน', icon: Upload, color: '#30B0C7' },
    { id: 'timeslots', label: 'เวลาเรียน', desc: `${teachingSlots.length} คาบสอน/วัน`, icon: Clock, color: '#FF9500' },
    { id: 'backup', label: 'สำรองข้อมูล', desc: 'SQLite Backup', icon: DatabaseBackup, color: '#007AFF' },
  ];

  return (
    <div className="overview space-y-4">
      <section className="school-summary relative overflow-hidden rounded-2xl p-6 text-white">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div className="flex min-w-0 items-center gap-4">
            {settings.schoolLogo ? (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/30 bg-white/95 p-1.5 shadow-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={settings.schoolLogo}
                  alt="โลโก้โรงเรียน"
                  className="h-full w-full object-contain"
                />
              </div>
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15 backdrop-blur-md">
                <School className="h-8 w-8 text-white" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur-sm">
                  <Sparkles className="h-3 w-3" />
                  {activeSemester?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา {activeYear?.year || '-'}
                </span>
                {todayInfo && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/15 px-2.5 py-0.5 text-[11px] font-medium text-white/90">
                    วัน{todayInfo.name}
                  </span>
                )}
              </div>

              <h1 className="mt-1.5 break-words text-2xl font-bold tracking-tight text-white">
                {settings.schoolName}
              </h1>
              <p className="mt-0.5 text-[13px] text-white/80">
                ตารางเรียนและภาระงานสอนประจำภาคเรียน
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  className="h-8 rounded-lg bg-[#d6f699] px-4 text-xs font-semibold text-[#153f36] shadow-sm hover:bg-white/90"
                  onClick={() => onNavigate('timetable')}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  เปิดตารางสอน
                </Button>
                <Button
                  size="sm"
                  className="h-8 rounded-lg border border-white/30 bg-white/15 px-3.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/25"
                  onClick={() => onNavigate('autogenerate')}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  จัดตารางอัตโนมัติ
                </Button>
                <Button
                  size="sm"
                  className="h-8 rounded-lg border border-white/25 bg-black/15 px-3 text-xs font-medium text-white/95 hover:bg-black/25"
                  onClick={onExportPdf}
                >
                  <Printer className="h-3.5 w-3.5" />
                  PDF
                </Button>
                <Button
                  size="sm"
                  className="h-8 rounded-lg border border-white/25 bg-black/15 px-3 text-xs font-medium text-white/95 hover:bg-black/25"
                  onClick={onExportExcel}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Excel
                </Button>
              </div>
            </div>
          </div>

          {/* Completion Ring Widget */}
          <div className="flex items-center gap-4 rounded-2xl border border-white/20 bg-[#0b342f]/60 px-4 py-3 backdrop-blur-md">
            <CompletionRing percent={completionPercent} />
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-white">ความคืบหน้าตาราง</p>
              <p className="text-white/80 tabular-nums">
                จัดแล้ว <strong className="text-white">{entries.length}</strong> คาบ
              </p>
              <p className="text-white/75 tabular-nums">
                จากทั้งหมด {totalWeeklyCapacity || 0} ช่อง
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. 4 KPI Bento Cards */}
      <div className="metrics grid gap-3">
        {kpiCards.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className="group relative flex items-center gap-3 rounded-xl border p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
              style={{
                background: 'var(--ios-surface)',
                borderColor: 'var(--ios-border)',
              }}
            >
              <div className="shrink-0">
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-[12px] transition-transform duration-200 group-hover:scale-105"
                  style={{ background: item.accentBg, color: item.accent }}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <ChevronRight
                  className="absolute top-3 right-2 h-4 w-4 opacity-40 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:opacity-90"
                  style={{ color: 'var(--ios-label-2)' }}
                />
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium" style={{ color: 'var(--ios-label-2)' }}>
                  {item.label}
                </p>
                <div
                  className="mt-0.5 text-3xl font-bold tracking-tight tabular-nums"
                  style={{ color: 'var(--ios-label)' }}
                >
                  {item.value.toLocaleString()}
                </div>
                <p className="mt-1 truncate text-[11.5px]" style={{ color: 'var(--ios-label-3)' }}>
                  {item.sub}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Middle Analytics Row: Weekly Distribution + Today's Classes */}
      <div className="overview-row grid gap-4">
        {/* Weekly Distribution Chart */}
        <div
          className="flex flex-col justify-between rounded-xl border p-5 lg:col-span-7"
          style={{
            background: 'var(--ios-surface)',
            borderColor: 'var(--ios-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4" style={{ color: 'var(--ios-blue)' }} />
                <h2 className="text-[15px] font-bold" style={{ color: 'var(--ios-label)' }}>
                  การกระจายคาบสอนรายวัน
                </h2>
              </div>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--ios-label-2)' }}>
                เลือกแท่งกราฟเพื่อดูตารางสอนของวันนั้น
              </p>
            </div>
            <span
              className="rounded-full px-2.5 py-1 text-[11px] font-semibold tabular-nums"
              style={{
                background: 'var(--ios-surface-2)',
                color: 'var(--ios-label-2)',
              }}
            >
              เฉลี่ย {workingDayIds.length > 0 ? Math.round(entries.length / workingDayIds.length) : 0} คาบ/วัน
            </span>
          </div>

          <div className="mt-6 flex h-44 items-end justify-between gap-1 px-1">
            {dailyDistribution.map((day) => (
              <button key={day.id} type="button"
                aria-label={`วัน${day.name} มี ${day.count} คาบ`}
                aria-pressed={day.id === dayId}
                onClick={() => selectDay(day.isToday ? null : day.id)}
                className="flex min-w-0 flex-1 flex-col items-center gap-2 rounded-xl py-1 hover:bg-[var(--ios-surface-2)] focus-visible:ring-2">
                <span
                  className="text-xs font-bold tabular-nums"
                  style={{
                    color: day.id === dayId ? 'var(--ios-blue)' : 'var(--ios-label-2)',
                  }}
                >
                  {day.count}
                </span>
                <div
                  className="relative flex h-28 w-full max-w-[52px] items-end overflow-hidden rounded-xl p-1"
                  style={{ background: 'var(--ios-surface-2)' }}
                >
                  <div
                    className="w-full rounded-lg transition-all duration-500"
                    style={{
                      height: `${day.count === 0 ? 0 : day.heightPercent}%`,
                      background: day.id === dayId
                        ? 'var(--ios-blue)'
                        : '#72b5a6',
                    }}
                  />
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    day.id === dayId ? 'text-white' : ''
                  }`}
                  style={
                    day.id === dayId
                      ? { background: 'var(--ios-blue)' }
                      : { color: 'var(--ios-label-2)' }
                  }
                >
                  {day.shortName}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Today's Schedule Snapshot */}
        <div
          className="flex flex-col rounded-xl border p-5 lg:col-span-5"
          style={{
            background: 'var(--ios-surface)',
            borderColor: 'var(--ios-border)',
          }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-bold" style={{ color: 'var(--ios-label)' }}>
                {dayId === todayId ? 'ตารางสอนวันนี้' : 'ตารางสอนวัน' + dayName}
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--ios-label-2)' }}>
                <span aria-live="polite">วัน{dayName} • {dayEntries.length} คาบเรียน</span>
                {dayId !== todayId && (
                  <button className="ml-2 font-semibold underline underline-offset-4" onClick={() => selectDay(null)}>กลับไปวันนี้</button>
                )}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 rounded-full px-2.5 text-xs"
              onClick={() => onNavigate('timetable')}
            >
              ดูทั้งหมด
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div key={dayId} className="mt-4 flex-1 space-y-2 overflow-y-auto" style={{ maxHeight: '196px' }}>
            {dayEntries.length === 0 ? (
              <div
                className="flex h-full min-h-[150px] flex-col items-center justify-center rounded-2xl border border-dashed p-4 text-center"
                style={{ borderColor: 'var(--ios-border)' }}
              >
                <CalendarDays className="h-7 w-7 opacity-40" style={{ color: 'var(--ios-label-2)' }} />
                <p className="mt-2 text-xs font-medium" style={{ color: 'var(--ios-label-2)' }}>
                  {workingDayIds.includes(dayId) ? 'ยังไม่มีคาบสอนในวัน' + dayName : 'วัน' + dayName + ' อยู่นอกวันเรียน'}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-7 text-xs"
                  style={{ color: 'var(--ios-blue)' }}
                  onClick={() => onNavigate('timetable')}
                >
                  ไปที่หน้าตารางสอน →
                </Button>
              </div>
            ) : (
              dayEntries.map((entry) => (
                <button
                  key={entry.id}
                  onClick={() => onNavigate('timetable')}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-inset"
                  style={{ background: 'var(--ios-surface-2)' }}
                >
                  <span
                    className="h-8 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: entry.subjectColor || '#007AFF' }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold" style={{ color: 'var(--ios-label)' }}>
                      {entry.subjectName}
                    </p>
                    <p className="truncate text-[11px]" style={{ color: 'var(--ios-label-2)' }}>
                      {entry.classroomName} • {entry.teacherName}
                    </p>
                  </div>
                  <span
                    className="shrink-0 rounded-lg px-2 py-0.5 text-[10.5px] font-semibold tabular-nums"
                    style={{
                      background: 'var(--ios-surface)',
                      color: 'var(--ios-label-2)',
                    }}
                  >
                    {slotMap.get(entry.timeSlotId)?.startTime || slotMap.get(entry.timeSlotId)?.name || ''}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 4. Bottom Row: Teacher Workload + Quick Launchpad & System Health */}
      <div className="overview-row grid gap-4">
        {/* Teacher Workload Leaderboard */}
        <div
          className="rounded-xl border p-5 lg:col-span-7"
          style={{
            background: 'var(--ios-surface)',
            borderColor: 'var(--ios-border)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-bold" style={{ color: 'var(--ios-label)' }}>
                สรุปภาระงานสอนครู
              </h2>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--ios-label-2)' }}>
                จำนวนคาบสอนต่อสัปดาห์เทียบกับเกณฑ์สูงสุด
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div
                className="inline-flex rounded-full p-0.5 text-[11px] font-semibold"
                style={{ background: 'var(--ios-surface-2)' }}
              >
                <button
                  type="button"
                  onClick={() => setWorkloadFilter('all')}
                  className="rounded-full px-2.5 py-1 transition"
                  style={
                    workloadFilter === 'all'
                      ? { background: 'var(--ios-surface)', color: 'var(--ios-label)' }
                      : { color: 'var(--ios-label-2)' }
                  }
                >
                  ทั้งหมด ({workload.length})
                </button>
                <button
                  type="button"
                  onClick={() => setWorkloadFilter('overloaded')}
                  className="rounded-full px-2.5 py-1 transition"
                  style={
                    workloadFilter === 'overloaded'
                      ? { background: 'var(--ios-red)', color: '#ffffff' }
                      : { color: overloadedTeachers.length > 0 ? 'var(--ios-red)' : 'var(--ios-label-2)' }
                  }
                >
                  เกินเกณฑ์ ({overloadedTeachers.length})
                </button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 rounded-full px-2.5 text-xs"
                onClick={() => onNavigate('workload')}
              >
                รายงาน
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {displayedWorkload.length === 0 ? (
              <p className="py-8 text-center text-xs" style={{ color: 'var(--ios-label-2)' }}>
                {workloadFilter === 'overloaded'
                  ? 'เยี่ยมมาก! ไม่มีครูท่านใดมีภาระงานสอนเกินเกณฑ์'
                  : 'ยังไม่มีข้อมูลครูผู้สอน'}
              </p>
            ) : (
              displayedWorkload.map((w) => {
                const initial = w.teacherName.replace(/^ครู|^นาย|^นางสาว|^นาง|^ดร\./, '').trim().charAt(0) || 'ค';
                return (
                  <div
                    key={w.teacherId}
                    className="rounded-2xl px-3.5 py-2.5"
                    style={{ background: 'var(--ios-surface-2)' }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{
                            background: w.isOverloaded
                              ? 'var(--ios-red)'
                              : w.utilizationPercent >= 80
                                ? 'var(--ios-orange)'
                                : 'var(--ios-blue)',
                          }}
                        >
                          {initial}
                        </div>
                        <div className="min-w-0">
                          <span className="truncate font-semibold" style={{ color: 'var(--ios-label)' }}>
                            {w.teacherName}
                          </span>
                          <span className="ml-1.5 text-[11px]" style={{ color: 'var(--ios-label-3)' }}>
                            {w.department}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-semibold tabular-nums" style={{ color: 'var(--ios-label)' }}>
                          {w.totalPeriods} / {w.maxPeriodsPerWeek} คาบ
                        </span>
                        {w.isOverloaded ? (
                          <Badge variant="destructive" className="text-[10px]">
                            เกินเกณฑ์
                          </Badge>
                        ) : (
                          <Badge variant="success" className="text-[10px] tabular-nums">
                            {w.utilizationPercent}%
                          </Badge>
                        )}
                      </div>
                    </div>
                    <Progress
                      value={Math.min(100, w.utilizationPercent)}
                      className="mt-2 h-1.5"
                      indicatorClassName={
                        w.isOverloaded
                          ? 'bg-[#FF3B30]'
                          : w.utilizationPercent >= 85
                            ? 'bg-[#FF9500]'
                            : 'bg-[var(--ios-blue)]'
                      }
                    />
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Quick Launchpad + System Health */}
        <div
          className="flex flex-col justify-between rounded-xl border p-5 lg:col-span-5"
          style={{
            background: 'var(--ios-surface)',
            borderColor: 'var(--ios-border)',
          }}
        >
          <div>
            <h2 className="text-[15px] font-bold" style={{ color: 'var(--ios-label)' }}>
              เมนูด่วน (Quick Actions)
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--ios-label-2)' }}>
              เข้าถึงเครื่องมือจัดการตารางสอนได้ในคลิกเดียว
            </p>

            {/* iOS Control-Center 2x3 Grid */}
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {quickShortcuts.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className="group flex items-center gap-2.5 rounded-2xl p-2.5 text-left transition-all duration-150 hover:scale-[1.02]"
                    style={{ background: 'var(--ios-surface-2)' }}
                  >
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs"
                      style={{ background: item.color }}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className="truncate text-xs font-semibold"
                        style={{ color: 'var(--ios-label)' }}
                      >
                        {item.label}
                      </p>
                      <p className="truncate text-[10.5px]" style={{ color: 'var(--ios-label-3)' }}>
                        {item.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* System Health Footer */}
          <div className="mt-4 space-y-2 border-t pt-3.5" style={{ borderColor: 'var(--ios-border)' }}>
            <div
              className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5"
              style={{ background: 'rgba(52, 199, 89, 0.12)' }}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: 'var(--ios-green)' }} />
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-semibold" style={{ color: 'var(--ios-green)' }}>
                  ฐานข้อมูล SQLite พร้อมใช้งาน (Offline 100%)
                </p>
              </div>
              <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--ios-green)' }} />
            </div>

            {overloadedTeachers.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('workload')}
                className="flex w-full items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left transition hover:opacity-90"
                style={{ background: 'rgba(255, 149, 0, 0.14)' }}
              >
                <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: 'var(--ios-orange)' }} />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold" style={{ color: 'var(--ios-orange)' }}>
                    ครู {overloadedTeachers.length} ท่านมีภาระงานสอนเกินเกณฑ์
                  </p>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0" style={{ color: 'var(--ios-orange)' }} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
