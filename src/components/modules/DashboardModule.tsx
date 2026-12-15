'use client';

import React from 'react';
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
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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

export function DashboardModule({
  settings,
  activeYear,
  activeSemester,
  teachers,
  subjects,
  classrooms,
  entries,
  workload,
  onNavigate,
  onExportExcel,
  onExportPdf,
}: DashboardModuleProps) {
  const jsDay = new Date().getDay(); // 0=Sun..6=Sat
  const todayId = jsDay === 0 ? 7 : jsDay;
  const todayInfo = THAI_DAYS.find((d) => d.id === todayId);
  const todayEntries = entries.filter((e) => e.dayOfWeek === todayId);
  const overloadedTeachers = workload.filter((w) => w.isOverloaded);

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="rounded-xl bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-600 p-6 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-blue-100">
              ระบบจัดตารางเรียนและตารางสอนออฟไลน์
            </p>
            <h1 className="mt-1 text-2xl font-bold">{settings.schoolName}</h1>
            <p className="mt-1 text-sm text-blue-100">
              {activeSemester?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา {activeYear?.year || '-'} • ข้อมูลทั้งหมดจัดเก็บอย่างปลอดภัยในเครื่องของคุณ
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              className="bg-white text-blue-700 hover:bg-blue-50"
              onClick={() => onNavigate('timetable')}
            >
              <CalendarDays className="h-4 w-4" />
              เปิดตารางสอน
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
              onClick={onExportPdf}
            >
              <Printer className="h-4 w-4" />
              พิมพ์ PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="border-white/30 bg-white/10 text-white hover:bg-white/20"
              onClick={onExportExcel}
            >
              <FileSpreadsheet className="h-4 w-4" />
              ส่งออก Excel
            </Button>
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="cursor-pointer transition hover:border-blue-300" onClick={() => onNavigate('teachers')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">ครูผู้สอนทั้งหมด</CardTitle>
            <Users className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{teachers.length}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              ปฏิบัติการสอน {teachers.filter((t) => t.isActive).length} ท่าน
            </p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition hover:border-emerald-300" onClick={() => onNavigate('subjects')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">รายวิชา</CardTitle>
            <BookOpen className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{subjects.length}</div>
            <p className="mt-1 text-xs text-muted-foreground">รายวิชาในหลักสูตร</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition hover:border-violet-300" onClick={() => onNavigate('classrooms')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">ห้องเรียน</CardTitle>
            <School className="h-4 w-4 text-violet-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{classrooms.length}</div>
            <p className="mt-1 text-xs text-muted-foreground">ห้องเรียนที่เปิดสอน</p>
          </CardContent>
        </Card>

        <Card className="cursor-pointer transition hover:border-amber-300" onClick={() => onNavigate('timetable')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">คาบสอนที่จัดแล้ว</CardTitle>
            <CalendarDays className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{entries.length}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              {todayInfo ? `วัน${todayInfo.name} มี ${todayEntries.length} คาบ` : 'ภาคเรียนปัจจุบัน'}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Workload Overview & Quick Actions */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>สรุปภาระงานสอนครู</CardTitle>
              <CardDescription>จำนวนคาบสอนต่อสัปดาห์เทียบกับเกณฑ์สูงสุด</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => onNavigate('workload')}>
              ดูรายงานทั้งหมด
              <ArrowRight className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {workload.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">ยังไม่มีข้อมูลครูผู้สอน</p>
            ) : (
              workload.slice(0, 6).map((w) => (
                <div key={w.teacherId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{w.teacherName}</span>
                      <span className="text-xs text-muted-foreground">({w.department})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">
                        {w.totalPeriods} / {w.maxPeriodsPerWeek} คาบ
                      </span>
                      {w.isOverloaded ? (
                        <Badge variant="destructive">เกินเกณฑ์</Badge>
                      ) : (
                        <Badge variant="success">{w.utilizationPercent}%</Badge>
                      )}
                    </div>
                  </div>
                  <Progress
                    value={Math.min(100, w.utilizationPercent)}
                    indicatorClassName={w.isOverloaded ? 'bg-destructive' : 'bg-blue-600'}
                  />
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>สถานะระบบและเมนูลัด</CardTitle>
            <CardDescription>ตรวจสอบความพร้อมของตารางสอน</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-start gap-3 rounded-lg border bg-emerald-50/60 p-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
              <div className="text-sm">
                <p className="font-medium text-emerald-900">ฐานข้อมูล SQLite พร้อมใช้งาน</p>
                <p className="text-xs text-emerald-700">บันทึกข้อมูลอัตโนมัติในเครื่องแบบออฟไลน์ 100%</p>
              </div>
            </div>

            {overloadedTeachers.length > 0 && (
              <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
                <div className="text-sm">
                  <p className="font-medium text-amber-900">
                    ครู {overloadedTeachers.length} ท่านมีภาระงานสอนเกินเกณฑ์
                  </p>
                  <p className="text-xs text-amber-700">คลิกดูรายละเอียดในหน้ารายงานภาระงานสอน</p>
                </div>
              </div>
            )}

            <div className="space-y-2 pt-2">
              <Button variant="outline" className="w-full justify-start" onClick={() => onNavigate('timetable')}>
                <CalendarDays className="h-4 w-4 text-blue-600" />
                จัดตารางสอนและย้ายคาบเรียน
              </Button>
              <Button variant="outline" className="w-full justify-start" onClick={() => onNavigate('backup')}>
                <DatabaseBackup className="h-4 w-4 text-emerald-600" />
                สำรองและกู้คืนฐานข้อมูล
              </Button>
              <Button variant="outline" className="w-full justify-start" onClick={() => onNavigate('timeslots')}>
                <School className="h-4 w-4 text-violet-600" />
                ตั้งค่าคาบเรียนและเวลาเรียน
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
