'use client';

import { animate, useReducedMotion } from 'motion/react';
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
  Wand2,
  UserCheck,
  FileDown,
  Upload,
  Clock,
  ChevronRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Campus } from './Campus';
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

function Count({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(0);
  const last = React.useRef(0);
  React.useEffect(() => {
    if (reduced) { last.current = value; return; }
    const playback = animate(last.current, value, {
      duration: .64, ease: 'easeOut',
      onUpdate(n) { last.current = Math.round(n); setShown(last.current); },
    });
    return () => playback.stop();
  }, [value, reduced]);
  return <span>{(reduced ? value : shown).toLocaleString()}</span>;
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
    },
    {
      id: 'subjects',
      label: 'รายวิชาทั้งหมด',
      value: subjects.length,
      sub: `${departmentsCount} กลุ่มสาระการเรียนรู้`,
      icon: BookOpen,
    },
    {
      id: 'classrooms',
      label: 'ห้องเรียน',
      value: classrooms.length,
      sub: `จัดตารางแล้ว ${scheduledClassroomsCount} / ${classrooms.length} ห้อง`,
      icon: School,
    },
    {
      id: 'timetable',
      label: 'คาบสอนที่จัดแล้ว',
      value: entries.length,
      sub: todayInfo ? `วัน${todayInfo.name} มี ${entries.filter(e => e.dayOfWeek === todayId).length} คาบ` : 'ภาคเรียนปัจจุบัน',
      icon: CalendarDays,
    },
  ];

  const quickShortcuts = [
    { id: 'autogenerate', label: 'จัดตารางอัตโนมัติ', desc: 'สร้างตารางสอน', icon: Wand2 },
    { id: 'substitutes', label: 'จัดครูสอนแทน', desc: 'หาครูว่างทันที', icon: UserCheck },
    { id: 'bulkexport', label: 'ส่งออก PDF/PNG', desc: 'รวมทุกครู/ห้อง', icon: FileDown },
    { id: 'excelimport', label: 'นำเข้า Excel', desc: 'เพิ่มทั้งโรงเรียน', icon: Upload },
    { id: 'timeslots', label: 'เวลาเรียน', desc: `${teachingSlots.length} คาบสอน/วัน`, icon: Clock },
    { id: 'backup', label: 'สำรองข้อมูล', desc: 'เก็บสำเนาฐานข้อมูล', icon: DatabaseBackup },
  ];

  return (
    <div className="overview studio-home">
      <section className="campus">
        <Campus />
        <div>
          <p>{activeSemester?.name || 'ภาคเรียน'} · ปีการศึกษา {activeYear?.year || '—'}</p>
          <h1>{settings.schoolName}</h1>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => onNavigate('timetable')}><CalendarDays size={17}/>เปิดตารางสอน</Button>
            <Button variant="outline" onClick={() => onNavigate('autogenerate')}><Wand2 size={16}/>จัดตารางอัตโนมัติ</Button>
          </div>
        </div>
      </section>
      <div className="school-totals">
        {kpiCards.map(({id,icon: Icon,label,value,sub}) => (
          <button key={id} onClick={() => onNavigate(id)} title={sub}>
            <Icon size={21}/><span>{label}</span><strong><Count value={value}/></strong>
          </button>
        ))}
      </div>
      <div className="home-columns">
        <section className="agenda">
          <div className="home-title">
            <h2>ตารางประจำสัปดาห์</h2>
            <button onClick={() => selectDay(null)}>วันนี้ · {new Date().toLocaleDateString('th-TH',{day:'numeric',month:'short'})}</button>
          </div>
          <div className="week-picker">
            {dailyDistribution.map(d => (
              <button key={d.id} aria-pressed={dayId === d.id} onClick={() => selectDay(d.id)}>
                <span>{d.name}</span><b>{d.count} คาบ</b>
                <i><i className="week-fill" style={{width: (d.count ? d.heightPercent : 0) + '%'}}/></i>
              </button>
            ))}
          </div>
          <div className="home-title">
            <h3 aria-live="polite">วัน{dayName} · {dayEntries.length} คาบ</h3>
            <button onClick={() => onNavigate('timetable')}>ดูตารางทั้งหมด <ArrowRight size={14}/></button>
          </div>
          <div className="lesson-list" key={dayId}>
            {dayEntries.map(entry => (
              <button key={entry.id} onClick={() => onNavigate('timetable')}>
                <time>{slotMap.get(entry.timeSlotId)?.startTime || '—'}</time>
                <span style={{borderColor:entry.subjectColor || 'var(--ios-blue)'}}><strong>{entry.subjectName}</strong><small>{entry.teacherName}</small></span>
                <b>{entry.classroomName}</b><ChevronRight size={16}/>
              </button>
            ))}
            {!dayEntries.length && <div className="agenda-empty">
              <CalendarDays size={30}/><p>{workingDayIds.includes(dayId) ? 'ยังไม่มีคาบสอนในวัน' + dayName : 'วัน' + dayName + ' อยู่นอกวันเรียน'}</p>
              <button onClick={() => onNavigate('timetable')}>เปิดตารางสอน <ArrowRight size={14}/></button>
            </div>}
          </div>
        </section>
        <section className="shortcuts">
          <div className="home-title"><h2>การจัดตาราง</h2><b><Count value={completionPercent}/> %</b></div>
          <Progress value={completionPercent}/>
          <p>จัดแล้ว {entries.length} คาบ จาก {totalWeeklyCapacity} ช่อง</p>
          <div className="shortcut-list">
            {quickShortcuts.map(({id,label,icon:Icon,desc}) => (
              <button key={id} title={desc} onClick={() => onNavigate(id)}><Icon size={18}/>{label}<ChevronRight size={15}/></button>
            ))}
          </div>
        </section>
        <section className="home-load">
          <div className="home-title">
            <h2>ภาระงานสอน</h2>
            <button onClick={() => onNavigate('workload')}>ดูรายงาน <ArrowRight size={14}/></button>
          </div>
          <div className="ios-segments text-xs">
            <button className="px-3 py-1.5" aria-pressed={workloadFilter === 'all'} onClick={() => setWorkloadFilter('all')}>ทั้งหมด ({workload.length})</button>
            <button className="px-3 py-1.5" aria-pressed={workloadFilter === 'overloaded'} onClick={() => setWorkloadFilter('overloaded')}>เกินเกณฑ์ ({overloadedTeachers.length})</button>
          </div>
          {displayedWorkload.map(w => <div className="load-line" key={w.teacherId}>
            <span>{w.teacherName}</span><Progress value={w.utilizationPercent} indicatorClassName={w.isOverloaded ? 'bg-rose-500' : ''}/>
            <b>{w.totalPeriods} / {w.maxPeriodsPerWeek} คาบ</b>
          </div>)}
          {!displayedWorkload.length && <p className="py-5">{workloadFilter === 'all' ? 'ยังไม่มีข้อมูลครู' : 'ไม่มีครูที่มีภาระงานเกินเกณฑ์'}</p>}
        </section>
        <section className="home-files">
          <h2>ส่งออกตารางสอน</h2>
          <p>บันทึกหรือพิมพ์ตารางของภาคเรียนนี้</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={onExportPdf}><Printer size={16}/>พิมพ์ PDF</Button>
            <Button variant="outline" onClick={onExportExcel}><FileSpreadsheet size={16}/>Excel</Button>
          </div>
        </section>
      </div>
    </div>
  );
}
