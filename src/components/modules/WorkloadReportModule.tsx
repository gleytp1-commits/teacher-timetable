'use client';

import React from 'react';
import { Printer, FileSpreadsheet, FileDown, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import type { AcademicYear, AppSettings, Semester, WorkloadItem } from '@/types/timetable';

interface WorkloadReportModuleProps {
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  workload: WorkloadItem[];
  onExportExcel: () => void;
  onExportPdf: () => void;
  onPrint: () => void;
}

export function WorkloadReportModule({
  settings,
  activeYear,
  activeSemester,
  workload,
  onExportExcel,
  onExportPdf,
  onPrint,
}: WorkloadReportModuleProps) {
  const [onlyOver, setOnlyOver] = React.useState(false);
  const totalScheduled = workload.reduce((acc, w) => acc + w.totalPeriods, 0);
  const avgPeriods = workload.length ? (totalScheduled / workload.length).toFixed(1) : '0.0';
  const overloadedCount = workload.filter((w) => w.isOverloaded).length;

  return (
    <div className="space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <label className="report-choice"><input type="checkbox" checked={onlyOver} onChange={e=>setOnlyOver(e.target.checked)}/> แสดงเฉพาะครูที่เกินเกณฑ์ ({overloadedCount})</label>
          <p className="text-xs text-muted-foreground">
            {activeSemester?.name} ปีการศึกษา {activeYear?.year} • รวม {totalScheduled} คาบสอน (เฉลี่ย {avgPeriods} คาบ/คน)
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onExportExcel}>
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            ส่งออก Excel
          </Button>
          <Button variant="outline" size="sm" onClick={onExportPdf}>
            <FileDown className="h-4 w-4 text-rose-600" />
            บันทึก PDF
          </Button>
          <Button variant="outline" size="sm" onClick={onPrint}>
            <Printer className="h-4 w-4 text-blue-600" />
            พิมพ์รายงาน
          </Button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="report-stats grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">จำนวนคาบสอนรวมทั้งโรงเรียน</p>
            <p className="mt-1 text-2xl font-bold text-blue-700">{totalScheduled} คาบ/สัปดาห์</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">ค่าเฉลี่ยภาระงานสอน</p>
            <p className="mt-1 text-2xl font-bold">{avgPeriods} คาบ/ครู 1 ท่าน</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">ครูที่มีภาระงานเกินเกณฑ์</p>
            <p className={`mt-1 text-2xl font-bold ${overloadedCount > 0 ? 'text-destructive' : 'text-emerald-600'}`}>
              {overloadedCount} ท่าน
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Printable Table */}
      <Card className="print-full-width">
        <CardHeader className="border-b">
          <CardTitle>ตารางสรุปภาระงานสอนรายบุคคล — {settings.schoolName}</CardTitle>
          <CardDescription>
            {activeSemester?.name} ปีการศึกษา {activeYear?.year}
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-3 py-2.5">รหัส</th>
                  <th className="px-3 py-2.5">ชื่อ-นามสกุล</th>
                  <th className="px-3 py-2.5">กลุ่มสาระฯ</th>
                  <th className="px-3 py-2.5 text-center">จ.</th>
                  <th className="px-3 py-2.5 text-center">อ.</th>
                  <th className="px-3 py-2.5 text-center">พ.</th>
                  <th className="px-3 py-2.5 text-center">พฤ.</th>
                  <th className="px-3 py-2.5 text-center">ศ.</th>
                  <th className="px-3 py-2.5 text-center">รวม / เกณฑ์</th>
                  <th className="px-3 py-2.5">รายวิชาที่สอน</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {onlyOver && !overloadedCount && <tr className="no-print"><td colSpan={10} className="p-6 text-center">ไม่มีครูเกินเกณฑ์</td></tr>}
                {workload.map((w) => (
                  <tr data-skip={onlyOver && !w.isOverloaded} key={w.teacherId} className="hover:bg-slate-50/70">
                    <td className="px-3 py-3 font-mono text-xs font-semibold">{w.teacherCode}</td>
                    <td className="px-3 py-3 font-medium">{w.teacherName}</td>
                    <td className="px-3 py-3 text-xs text-slate-600">{w.department}</td>
                    {[1, 2, 3, 4, 5].map((dayId) => (
                      <td key={dayId} className="px-2 py-3 text-center text-xs">
                        {w.dailyCounts[dayId] || '-'}
                      </td>
                    ))}
                    <td className="min-w-[140px] px-3 py-3">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span>
                          {w.totalPeriods} / {w.maxPeriodsPerWeek}
                        </span>
                        {w.isOverloaded ? (
                          <Badge variant="destructive" className="gap-1">
                            <AlertTriangle className="h-3 w-3" />
                            เกิน
                          </Badge>
                        ) : (
                          <Badge variant="success" className="gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            {w.utilizationPercent}%
                          </Badge>
                        )}
                      </div>
                      <Progress
                        className="mt-1.5 h-1.5"
                        value={Math.min(100, w.utilizationPercent)}
                        indicatorClassName={w.isOverloaded ? 'bg-destructive' : 'bg-blue-600'}
                      />
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {w.subjectBreakdown.length === 0
                        ? '-'
                        : w.subjectBreakdown
                            .map(
                              (s) =>
                                `${s.subjectName} (${s.periods} คาบ${
                                  s.classroomNames.length ? ` • ${s.classroomNames.join(', ')}` : ''
                                })`
                            )
                            .join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
