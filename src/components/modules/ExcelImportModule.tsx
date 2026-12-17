'use client';

import React, { useState } from 'react';
import { FileSpreadsheet, Download, Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { getElectronAPI, unwrap } from '@/lib/api';
import type { AcademicYear, ExcelImportSummary, Semester } from '@/types/timetable';

interface ExcelImportModuleProps {
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function ExcelImportModule({ activeYear, activeSemester, onRefresh, onNotify }: ExcelImportModuleProps) {
  const [busy, setBusy] = useState(false);
  const [summary, setSummary] = useState<ExcelImportSummary | null>(null);

  async function handleDownloadTemplate() {
    setBusy(true);
    try {
      const res = await unwrap(getElectronAPI().downloadExcelImportTemplate());
      onNotify(`ดาวน์โหลดไฟล์ตัวอย่าง Excel สำเร็จ: ${res.filePath}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ดาวน์โหลดไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) onNotify(msg, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleImportExcel() {
    if (!activeYear || !activeSemester) {
      onNotify('กรุณากำหนดปีการศึกษาและภาคเรียนที่ใช้งานก่อนนำเข้าข้อมูล', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await unwrap(
        getElectronAPI().importSchoolExcel({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
        })
      );
      setSummary(res);
      await onRefresh();
      onNotify('นำเข้าข้อมูลจากไฟล์ Excel ลงฐานข้อมูล SQLite เรียบร้อยแล้ว', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'นำเข้าข้อมูลไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) onNotify(msg, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            นำเข้าข้อมูลจาก Excel ทีเดียวทั้งโรงเรียน (Bulk Import Excel)
          </CardTitle>
          <CardDescription>
            รองรับการนำเข้าข้อมูล ครูผู้สอน, รายวิชา, ห้องเรียน และรายการมอบหมายการสอน จากไฟล์ .xlsx แบบ Offline 100%
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Step 1: Download Template */}
            <div className="rounded-xl border bg-slate-50/70 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Badge variant="default">ขั้นตอนที่ 1</Badge>
                <h3 className="font-bold text-slate-900">ดาวน์โหลดไฟล์ตัวอย่าง (Template)</h3>
              </div>
              <p className="text-xs text-muted-foreground">
                ไฟล์ Excel ประกอบด้วย 4 ชีตพร้อมหัวคอลัมน์และตัวอย่างข้อมูล:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
                <li><strong>ครูผู้สอน</strong> — รหัสครู, คำนำหน้า, ชื่อ, นามสกุล, กลุ่มสาระ, คาบสูงสุด/สัปดาห์</li>
                <li><strong>รายวิชา</strong> — รหัสวิชา, ชื่อวิชา, ชื่อย่อ, กลุ่มสาระ, หน่วยกิต, คาบ/สัปดาห์, คาบต่อครั้ง, วิชาหนัก</li>
                <li><strong>ห้องเรียน</strong> — ชื่อห้องเรียน, ระดับชั้น, รหัสครูประจำชั้น</li>
                <li><strong>มอบหมายการสอน</strong> — รหัสครู, รหัสวิชา, ชื่อห้องเรียน, กลุ่มนักเรียน, คาบ/สัปดาห์, คาบต่อครั้ง</li>
              </ul>
              <Button variant="outline" onClick={handleDownloadTemplate} disabled={busy} className="w-full">
                <Download className="h-4 w-4 text-blue-600" />
                ดาวน์โหลด Excel Template (.xlsx)
              </Button>
            </div>

            {/* Step 2: Import File */}
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Badge variant="success">ขั้นตอนที่ 2</Badge>
                <h3 className="font-bold text-emerald-950">เลือกไฟล์ Excel เพื่อนำเข้าข้อมูล</h3>
              </div>
              <p className="text-xs text-emerald-900/80">
                ระบบจะอัปเดตข้อมูลที่มีรหัสซ้ำและเพิ่มรายการใหม่อัตโนมัติภายใน Transaction เดียว
                (รายการมอบหมายการสอนจะถูกนำเข้าสู่{' '}
                <strong>
                  {activeSemester?.name || 'ภาคเรียนที่ 1'} / {activeYear?.year || '-'}
                </strong>
                )
              </p>
              <div className="pt-4">
                <Button
                  onClick={handleImportExcel}
                  disabled={busy}
                  className="w-full bg-emerald-600 hover:bg-emerald-700"
                >
                  <Upload className="h-4 w-4" />
                  {busy ? 'กำลังนำเข้าข้อมูล...' : 'เลือกไฟล์ Excel (.xlsx) และนำเข้าทันที'}
                </Button>
              </div>
            </div>
          </div>

          {/* Import Result Summary */}
          {summary && (
            <div className="space-y-3 rounded-xl border border-emerald-200 bg-white p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                สรุปผลการนำเข้าข้อมูลจาก Excel
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border bg-slate-50 p-3 text-center">
                  <p className="text-xs text-muted-foreground">ครูผู้สอน</p>
                  <p className="mt-1 text-lg font-bold text-blue-700">
                    +{summary.teachersAdded}{' '}
                    <span className="text-xs font-normal text-slate-500">(อัปเดต {summary.teachersUpdated})</span>
                  </p>
                </div>
                <div className="rounded-lg border bg-slate-50 p-3 text-center">
                  <p className="text-xs text-muted-foreground">รายวิชา</p>
                  <p className="mt-1 text-lg font-bold text-indigo-700">
                    +{summary.subjectsAdded}{' '}
                    <span className="text-xs font-normal text-slate-500">(อัปเดต {summary.subjectsUpdated})</span>
                  </p>
                </div>
                <div className="rounded-lg border bg-slate-50 p-3 text-center">
                  <p className="text-xs text-muted-foreground">ห้องเรียน</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    +{summary.classroomsAdded}{' '}
                    <span className="text-xs font-normal text-slate-500">(อัปเดต {summary.classroomsUpdated})</span>
                  </p>
                </div>
                <div className="rounded-lg border bg-slate-50 p-3 text-center">
                  <p className="text-xs text-muted-foreground">มอบหมายการสอน</p>
                  <p className="mt-1 text-lg font-bold text-amber-700">+{summary.assignmentsAdded}</p>
                </div>
              </div>

              {summary.warnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="mb-1 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    คำเตือน ({summary.warnings.length} รายการ):
                  </p>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {summary.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
