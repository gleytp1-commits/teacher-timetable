'use client';

import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  UserCheck,
  Search,
  FileDown,
  Trash2,
  CheckCircle2,
  Calendar,
  Sparkles,
  UserX,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { getElectronAPI, unwrap } from '@/lib/api';
import {
  THAI_DAYS,
  type AbsentPeriodSlot,
  type AcademicYear,
  type Semester,
  type SubstitutionRecord,
  type Teacher,
} from '@/types/timetable';

interface SubstituteModuleProps {
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  teachers: Teacher[];
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SubstituteModule({ activeYear, activeSemester, teachers, onNotify }: SubstituteModuleProps) {
  const [absentTeacherId, setAbsentTeacherId] = useState<string>(teachers[0] ? String(teachers[0].id) : '');
  const [dateIso, setDateIso] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });
  const [reason, setReason] = useState<string>('ลาป่วย / ไปราชการ');
  const [loading, setLoading] = useState(false);
  const [dayOfWeek, setDayOfWeek] = useState<number>(1);
  const [periods, setPeriods] = useState<AbsentPeriodSlot[]>([]);
  const [records, setRecords] = useState<SubstitutionRecord[]>([]);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!absentTeacherId && teachers.length > 0) {
      setAbsentTeacherId(String(teachers[0].id));
    }
  }, [teachers, absentTeacherId]);

  const loadRecords = useCallback(async () => {
    if (!activeYear || !activeSemester) return;
    try {
      const list = await unwrap(
        getElectronAPI().listSubstitutions({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
        })
      );
      setRecords(list);
    } catch {
      // ignore
    }
  }, [activeYear, activeSemester]);

  const searchCandidates = useCallback(async () => {
    if (!activeYear || !activeSemester || !absentTeacherId || !dateIso) return;
    setLoading(true);
    try {
      const res = await unwrap(
        getElectronAPI().findSubstituteCandidates({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
          absentTeacherId: Number(absentTeacherId),
          dateIso,
        })
      );
      setDayOfWeek(res.dayOfWeek);
      setPeriods(res.periods);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถค้นหาครูสอนแทนได้', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeYear, activeSemester, absentTeacherId, dateIso, onNotify]);

  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    if (absentTeacherId && dateIso) {
      searchCandidates();
    }
  }, [absentTeacherId, dateIso, searchCandidates]);

  async function handleAssign(period: AbsentPeriodSlot, substituteTeacherId: number) {
    if (!activeYear || !activeSemester || !absentTeacherId) return;
    try {
      await unwrap(
        getElectronAPI().saveSubstitution({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
          dateIso,
          dayOfWeek: period.dayOfWeek,
          timeSlotId: period.timeSlotId,
          absentTeacherId: Number(absentTeacherId),
          substituteTeacherId,
          subjectId: period.subjectId,
          classroomId: period.classroomId,
          reason,
        })
      );
      onNotify(`มอบหมายครูสอนแทนคาบ ${period.slotName} ห้อง ${period.classroomName} เรียบร้อยแล้ว`, 'success');
      await Promise.all([searchCandidates(), loadRecords()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกครูสอนแทนไม่สำเร็จ', 'error');
    }
  }

  async function handleDeleteRecord(id: number) {
    try {
      await unwrap(getElectronAPI().deleteSubstitution(id));
      onNotify('ลบรายการสอนแทนแล้ว', 'success');
      await Promise.all([searchCandidates(), loadRecords()]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบรายการไม่สำเร็จ', 'error');
    }
  }

  async function handleExportNoticePdf() {
    if (!activeYear || !activeSemester) return;
    setExporting(true);
    try {
      const res = await unwrap(
        getElectronAPI().exportSubstitutionNoticePdf({
          academicYearId: activeYear.id,
          semesterId: activeSemester.id,
          dateIso,
        })
      );
      onNotify(`ส่งออกใบแจ้งสอนแทน (PDF) สำเร็จ (${res.count} คาบ): ${res.filePath}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ส่งออกใบแจ้งสอนแทนไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) onNotify(msg, 'error');
    } finally {
      setExporting(false);
    }
  }

  const dayLabel = useMemo(() => THAI_DAYS.find((d) => d.id === dayOfWeek)?.name || `วัน ${dayOfWeek}`, [dayOfWeek]);
  const todayRecordsCount = useMemo(() => records.filter((r) => r.dateIso === dateIso).length, [records, dateIso]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-blue-600" />
              ระบบจัดครูสอนแทน (Substitute Teacher)
            </CardTitle>
            <CardDescription>
              เลือกครูที่ลาและวันที่ → ระบบค้นหาครูที่ว่างในแต่ละคาบ พร้อมเรียงลำดับตามวิชาที่สอนได้ กลุ่มสาระเดียวกัน และภาระสอนน้อย
            </CardDescription>
          </div>
          <Button
            onClick={handleExportNoticePdf}
            disabled={exporting || todayRecordsCount === 0}
            className="bg-emerald-600 hover:bg-emerald-700"
          >
            <FileDown className="h-4 w-4" />
            ส่งออกใบแจ้งสอนแทน PDF ({todayRecordsCount} คาบ)
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div>
              <Label className="mb-1 block text-xs">ครูที่ลา / ไปราชการ</Label>
              <Select value={absentTeacherId} onChange={(e) => setAbsentTeacherId(e.target.value)}>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.prefix}
                    {t.firstName} {t.lastName} ({t.department})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label className="mb-1 block text-xs">วันที่ลา (ตรงกับวัน{dayLabel})</Label>
              <Input type="date" value={dateIso} onChange={(e) => setDateIso(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1 block text-xs">เหตุผล</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ลาป่วย / ไปราชการ" />
            </div>
            <div className="flex items-end">
              <Button onClick={searchCandidates} disabled={loading} className="w-full">
                <Search className="h-4 w-4" />
                {loading ? 'กำลังค้นหา...' : 'ค้นหาครูว่างสอนแทน'}
              </Button>
            </div>
          </div>

          {/* Absent Teacher's Periods for that Day */}
          {periods.length === 0 ? (
            <div className="rounded-xl border bg-slate-50 py-10 text-center text-sm text-muted-foreground">
              <Calendar className="mx-auto mb-2 h-8 w-8 text-slate-300" />
              ครูที่เลือกไม่มีคาบสอนในวัน{dayLabel} ({dateIso})
            </div>
          ) : (
            <div className="space-y-3">
              {periods.map((p) => (
                <div key={p.entryId} className="rounded-xl border bg-white p-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default">{p.slotName}</Badge>
                      <span className="font-mono text-xs text-slate-500">
                        {p.startTime}–{p.endTime}
                      </span>
                      <span className="font-bold text-slate-900">
                        {p.subjectCode} {p.subjectName}
                      </span>
                      <Badge variant="secondary">ห้อง {p.classroomName}</Badge>
                    </div>
                    {p.assignedSubstituteName ? (
                      <Badge variant="success" className="gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        มอบหมายแล้ว: {p.assignedSubstituteName}
                      </Badge>
                    ) : (
                      <Badge variant="warning" className="gap-1">
                        <UserX className="h-3.5 w-3.5" />
                        ยังไม่ได้จัดครูสอนแทน
                      </Badge>
                    )}
                  </div>

                  {/* Recommended Candidates */}
                  <div className="mt-3">
                    <p className="mb-2 flex items-center gap-1 text-xs font-semibold text-slate-600">
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                      ครูที่ว่างในคาบนี้ ({p.candidates.length} ท่าน — เรียงตามความเหมาะสม):
                    </p>
                    {p.candidates.length === 0 ? (
                      <p className="text-xs text-rose-600">ไม่พบครูที่ว่างในคาบนี้</p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {p.candidates.slice(0, 6).map((c) => {
                          const isSelected = p.assignedSubstituteId === c.teacherId;
                          return (
                            <div
                              key={c.teacherId}
                              className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-xs ${
                                isSelected ? 'border-emerald-500 bg-emerald-50/70' : 'bg-slate-50/60'
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="truncate font-bold text-slate-900">{c.teacherName}</p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {c.department} • วันนี้ {c.dayPeriods} คาบ / สัปดาห์ {c.weeklyPeriods}
                                </p>
                                <span className="mt-0.5 inline-block rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700">
                                  {c.reasonTag}
                                </span>
                              </div>
                              <Button
                                size="sm"
                                variant={isSelected ? 'secondary' : 'default'}
                                className="h-7 shrink-0 text-[11px]"
                                onClick={() => handleAssign(p, c.teacherId)}
                              >
                                {isSelected ? 'เลือกแล้ว' : 'เลือกสอนแทน'}
                              </Button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Substitution History Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">ประวัติการจัดครูสอนแทน ({records.length} รายการ)</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b bg-slate-50 text-left font-semibold text-slate-600">
                  <th className="px-3 py-2">วันที่</th>
                  <th className="px-3 py-2">คาบ</th>
                  <th className="px-3 py-2">ห้อง / วิชา</th>
                  <th className="px-3 py-2">ครูที่ลา</th>
                  <th className="px-3 py-2">ครูผู้สอนแทน</th>
                  <th className="px-3 py-2">เหตุผล</th>
                  <th className="px-3 py-2 text-right">ลบ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2 font-mono">{r.dateIso}</td>
                    <td className="px-3 py-2">
                      {r.slotName} ({r.startTime})
                    </td>
                    <td className="px-3 py-2">
                      <span className="font-semibold text-blue-700">{r.classroomName}</span> • {r.subjectName}
                    </td>
                    <td className="px-3 py-2 text-rose-700">{r.absentTeacherName}</td>
                    <td className="px-3 py-2 font-semibold text-emerald-700">{r.substituteTeacherName}</td>
                    <td className="px-3 py-2 text-slate-500">{r.reason || '-'}</td>
                    <td className="px-3 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive"
                        onClick={() => handleDeleteRecord(r.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {records.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      ยังไม่มีประวัติการจัดครูสอนแทน
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
