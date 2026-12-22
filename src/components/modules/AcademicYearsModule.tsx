'use client';

import React, { useState, useMemo } from 'react';
import { Plus, CheckCircle2, Trash2, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { getDesktopAPI, unwrap } from '@/lib/api';
import type { AcademicYear, Semester } from '@/types/timetable';

interface AcademicYearsModuleProps {
  academicYears: AcademicYear[];
  semesters: Semester[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function AcademicYearsModule({
  academicYears,
  semesters,
  onRefresh,
  onNotify,
}: AcademicYearsModuleProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newYear, setNewYear] = useState('2570');
  const [setAsActive, setSetAsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Clone Term state
  const termOptions = useMemo(() => {
    const yearMap = new Map(academicYears.map((y) => [y.id, y.year]));
    return semesters.map((s) => ({
      key: `${s.academicYearId}:${s.id}`,
      academicYearId: s.academicYearId,
      semesterId: s.id,
      label: `ปีการศึกษา ${yearMap.get(s.academicYearId) || s.academicYearId} • ${s.name}`,
    }));
  }, [academicYears, semesters]);

  const [sourceTermKey, setSourceTermKey] = useState<string>('');
  const [targetTermKey, setTargetTermKey] = useState<string>('');
  const [cloneAssignments, setCloneAssignments] = useState(true);
  const [cloneTimetable, setCloneTimetable] = useState(true);
  const [overwriteTarget, setOverwriteTarget] = useState(true);
  const [cloning, setCloning] = useState(false);

  const effectiveSource = sourceTermKey || termOptions[0]?.key || '';
  const effectiveTarget = targetTermKey || termOptions[1]?.key || termOptions[0]?.key || '';

  async function handleCloneTerm() {
    if (!effectiveSource || !effectiveTarget) return;
    if (effectiveSource === effectiveTarget) {
      onNotify('กรุณาเลือกภาคเรียนต้นทางและภาคเรียนปลายทางที่แตกต่างกัน', 'error');
      return;
    }
    if (!cloneAssignments && !cloneTimetable) {
      onNotify('กรุณาเลือกอย่างน้อย 1 รายการที่จะคัดลอก', 'error');
      return;
    }
    const srcLabel = termOptions.find((t) => t.key === effectiveSource)?.label || '';
    const dstLabel = termOptions.find((t) => t.key === effectiveTarget)?.label || '';
    if (
      !window.confirm(
        `ยืนยันการคัดลอกข้อมูลจาก:\n${srcLabel}\nไปยัง:\n${dstLabel}${
          overwriteTarget ? '\n\n(ข้อมูลเดิมในภาคเรียนปลายทางจะถูกแทนที่)' : ''
        }`
      )
    ) {
      return;
    }

    const [srcYearId, srcSemId] = effectiveSource.split(':').map(Number);
    const [dstYearId, dstSemId] = effectiveTarget.split(':').map(Number);
    setCloning(true);
    try {
      const res = await unwrap(
        getDesktopAPI().cloneTermData({
          sourceAcademicYearId: srcYearId,
          sourceSemesterId: srcSemId,
          targetAcademicYearId: dstYearId,
          targetSemesterId: dstSemId,
          includeAssignments: cloneAssignments,
          includeTimetable: cloneTimetable,
          overwriteTarget,
        })
      );
      await onRefresh();
      onNotify(
        `คัดลอกข้อมูลข้ามภาคเรียนสำเร็จ (มอบหมายการสอน ${res.copiedAssignments} รายการ, ตารางสอน ${res.copiedTimetable} คาบ)`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'คัดลอกข้อมูลไม่สำเร็จ', 'error');
    } finally {
      setCloning(false);
    }
  }

  async function handleCreateYear(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await unwrap(getDesktopAPI().createAcademicYear({ year: newYear, isActive: setAsActive }));
      onNotify(`เพิ่มปีการศึกษา ${newYear} พร้อมภาคเรียนที่ 1 และ 2 เรียบร้อยแล้ว`, 'success');
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เพิ่มปีการศึกษาไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleActivateSemester(sem: Semester) {
    try {
      await unwrap(getDesktopAPI().setActiveSemester(sem.id));
      onNotify(`เปลี่ยนภาคเรียนที่ใช้งานเป็น ${sem.name} เรียบร้อยแล้ว`, 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เปลี่ยนภาคเรียนไม่สำเร็จ', 'error');
    }
  }

  async function handleDeleteYear(year: AcademicYear) {
    if (academicYears.length <= 1) {
      onNotify('ต้องมีปีการศึกษาอย่างน้อย 1 ปีในระบบ', 'error');
      return;
    }
    if (!window.confirm(`ยืนยันการลบปีการศึกษา ${year.year} และตารางสอนทั้งหมดในปีนี้?`)) return;
    try {
      await unwrap(getDesktopAPI().deleteAcademicYear(year.id));
      onNotify(`ลบปีการศึกษา ${year.year} เรียบร้อยแล้ว`, 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>ภาคเรียนของแต่ละปี</CardTitle>
            <CardDescription>เลือกปีการศึกษาและภาคเรียนปัจจุบันเพื่อจัดตารางสอนแยกตามเทอม</CardDescription>
          </div>
          <Button size="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" />
            เพิ่มปีการศึกษา
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {academicYears.map((y) => {
            const yearSems = semesters.filter((s) => s.academicYearId === y.id);
            return (
              <div
                key={y.id} data-year={y.isActive}
                className={`rounded-xl border p-4 ${
                  y.isActive ? 'border-blue-300 bg-blue-50/40' : 'bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold">ปีการศึกษา {y.year}</h3>
                    {y.isActive && <Badge variant="default">ปีการศึกษาปัจจุบัน</Badge>}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => handleDeleteYear(y)}
                  >
                    <Trash2 className="h-4 w-4" />
                    ลบปีการศึกษา
                  </Button>
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {yearSems.map((sem) => (
                    <div
                      key={sem.id}
                      className={`flex items-center justify-between rounded-lg border p-3 ${
                        sem.isActive ? 'border-emerald-300 bg-emerald-50/60' : 'bg-white'
                      }`}
                    >
                      <div>
                        <p className="font-semibold text-sm">{sem.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {sem.startDate && sem.endDate
                            ? `${sem.startDate} ถึง ${sem.endDate}`
                            : 'ภาคเรียนปกติ'}
                        </p>
                      </div>
                      {sem.isActive ? (
                        <Badge variant="success" className="gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          กำลังใช้งาน
                        </Badge>
                      ) : (
                        <Button size="sm" variant="outline" onClick={() => handleActivateSemester(sem)}>
                          เลือกใช้งาน
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Clone Term Card */}
      {termOptions.length >= 2 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Copy className="h-4 w-4 text-blue-600" />
              คัดลอกข้อมูลข้ามภาคเรียน / ปีการศึกษา (Clone Term)
            </CardTitle>
            <CardDescription>
              คัดลอกรายการมอบหมายการสอนหรือตารางสอนจากภาคเรียนเดิมไปยังภาคเรียนใหม่ในคลิกเดียว
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <Label className="mb-1 block text-xs">ภาคเรียนต้นทาง (Copy From)</Label>
                <Select value={effectiveSource} onChange={(e) => setSourceTermKey(e.target.value)}>
                  {termOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label className="mb-1 block text-xs">ภาคเรียนปลายทาง (Copy To)</Label>
                <Select value={effectiveTarget} onChange={(e) => setTargetTermKey(e.target.value)}>
                  {termOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={cloneAssignments}
                  onChange={(e) => setCloneAssignments(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
                คัดลอกรายการมอบหมายการสอน (Teaching Assignments)
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={cloneTimetable}
                  onChange={(e) => setCloneTimetable(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
                คัดลอกตารางสอนทั้งหมด (Timetable Entries)
              </label>
              <label className="flex items-center gap-2 text-amber-800">
                <input
                  type="checkbox"
                  checked={overwriteTarget}
                  onChange={(e) => setOverwriteTarget(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-amber-600"
                />
                แทนที่ข้อมูลเดิมในภาคเรียนปลายทาง
              </label>
            </div>

            <div className="flex justify-end">
              <Button onClick={handleCloneTerm} disabled={cloning} className="bg-blue-600 hover:bg-blue-700">
                <Copy className="h-4 w-4" />
                {cloning ? 'กำลังคัดลอก...' : 'คัดลอกข้อมูลข้ามภาคเรียน'}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen} title="เพิ่มปีการศึกษาใหม่">
        <form onSubmit={handleCreateYear} className="space-y-4">
          <div>
            <Label className="mb-1 block">ปีการศึกษา (พ.ศ.)</Label>
            <Input
              placeholder="เช่น 2570"
              value={newYear}
              onChange={(e) => setNewYear(e.target.value)}
              required
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={setAsActive}
              onChange={(e) => setSetAsActive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            ตั้งเป็นปีการศึกษาปัจจุบันทันที (สร้างภาคเรียนที่ 1 และ 2 อัตโนมัติ)
          </label>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'กำลังบันทึก...' : 'เพิ่มปีการศึกษา'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
