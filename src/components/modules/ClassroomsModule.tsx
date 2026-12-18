'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Dialog } from '@/components/ui/dialog';
import { getElectronAPI, unwrap } from '@/lib/api';
import type { Classroom, Teacher } from '@/types/timetable';

interface ClassroomsModuleProps {
  classrooms: Classroom[];
  teachers: Teacher[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const GRADE_PRESETS = [
  { prefix: 'ป.1', label: 'ประถมศึกษาปีที่ 1' },
  { prefix: 'ป.2', label: 'ประถมศึกษาปีที่ 2' },
  { prefix: 'ป.3', label: 'ประถมศึกษาปีที่ 3' },
  { prefix: 'ป.4', label: 'ประถมศึกษาปีที่ 4' },
  { prefix: 'ป.5', label: 'ประถมศึกษาปีที่ 5' },
  { prefix: 'ป.6', label: 'ประถมศึกษาปีที่ 6' },
  { prefix: 'ม.1', label: 'มัธยมศึกษาปีที่ 1' },
  { prefix: 'ม.2', label: 'มัธยมศึกษาปีที่ 2' },
  { prefix: 'ม.3', label: 'มัธยมศึกษาปีที่ 3' },
  { prefix: 'ม.4', label: 'มัธยมศึกษาปีที่ 4' },
  { prefix: 'ม.5', label: 'มัธยมศึกษาปีที่ 5' },
  { prefix: 'ม.6', label: 'มัธยมศึกษาปีที่ 6' },
];

const emptyForm = {
  name: '',
  gradeLevel: 'มัธยมศึกษาปีที่ 1',
  homeroomTeacherId: '' as string,
};

export function ClassroomsModule({ classrooms, teachers, onRefresh, onNotify }: ClassroomsModuleProps) {
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Classroom | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  // Batch add state
  const [batchPrefix, setBatchPrefix] = useState('ม.1');
  const [batchGradeLevel, setBatchGradeLevel] = useState('มัธยมศึกษาปีที่ 1');
  const [batchStart, setBatchStart] = useState(1);
  const [batchEnd, setBatchEnd] = useState(4);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classrooms;
    return classrooms.filter(
      (c) => c.name.toLowerCase().includes(q) || c.gradeLevel.toLowerCase().includes(q)
    );
  }, [classrooms, search]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(c: Classroom) {
    setEditing(c);
    setForm({
      name: c.name,
      gradeLevel: c.gradeLevel,
      homeroomTeacherId: c.homeroomTeacherId ? String(c.homeroomTeacherId) : '',
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      onNotify('กรุณาระบุชื่อห้องเรียน', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: cleanName,
        gradeLevel: form.gradeLevel.trim() || 'มัธยมศึกษาปีที่ 1',
        homeroomTeacherId: form.homeroomTeacherId ? Number(form.homeroomTeacherId) : null,
      };
      const api = getElectronAPI();
      if (editing) {
        await unwrap(api.updateClassroom(editing.id, payload));
        onNotify('แก้ไขข้อมูลห้องเรียนเรียบร้อยแล้ว', 'success');
      } else {
        await unwrap(api.createClassroom(payload));
        onNotify(`เพิ่มห้องเรียน ${cleanName} เรียบร้อยแล้ว`, 'success');
      }
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleBatchCreate(e: React.FormEvent) {
    e.preventDefault();
    const start = Math.max(1, Number(batchStart) || 1);
    const end = Math.max(start, Math.min(start + 29, Number(batchEnd) || start));
    const existingNames = new Set(classrooms.map((c) => c.name.trim().toLowerCase()));

    setSaving(true);
    try {
      const api = getElectronAPI();
      let created = 0;
      let skipped = 0;
      for (let num = start; num <= end; num++) {
        const roomName = `${batchPrefix.trim()}/${num}`;
        if (existingNames.has(roomName.toLowerCase())) {
          skipped += 1;
          continue;
        }
        await unwrap(
          api.createClassroom({
            name: roomName,
            gradeLevel: batchGradeLevel.trim() || batchPrefix.trim(),
            homeroomTeacherId: null,
          })
        );
        created += 1;
      }
      setBatchDialogOpen(false);
      await onRefresh();
      onNotify(
        `เพิ่มห้องเรียนสำเร็จ ${created} ห้อง${skipped > 0 ? ` (ข้ามห้องที่มีอยู่แล้ว ${skipped} ห้อง)` : ''}`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'เพิ่มหลายห้องไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(c: Classroom) {
    if (!window.confirm(`ยืนยันการลบห้องเรียน ${c.name}?`)) return;
    try {
      await unwrap(getElectronAPI().deleteClassroom(c.id));
      onNotify('ลบห้องเรียนเรียบร้อยแล้ว', 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  }

  function getTeacherName(id: number | null) {
    if (!id) return '-';
    const t = teachers.find((x) => x.id === id);
    return t ? `${t.prefix}${t.firstName} ${t.lastName}` : '-';
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>จัดการห้องเรียน ({classrooms.length} ห้อง)</CardTitle>
            <CardDescription>เพิ่ม แก้ไข หรือสร้างห้องเรียนหลายห้องพร้อมกันสำหรับจัดตารางสอน</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-52">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="ค้นหาชื่อห้อง หรือระดับชั้น..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 text-xs"
              />
            </div>
            <Button variant="outline" size="sm" onClick={() => setBatchDialogOpen(true)}>
              <Layers className="h-4 w-4 text-[#007AFF]" />
              เพิ่มหลายห้องพร้อมกัน
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              เพิ่มห้องเรียน
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-[#F2F2F7]/70 text-left text-xs font-semibold text-[#6E6E73]">
                  <th className="px-3 py-2.5">ชื่อห้องเรียน</th>
                  <th className="px-3 py-2.5">ระดับชั้น</th>
                  <th className="px-3 py-2.5">ครูประจำชั้น</th>
                  <th className="px-3 py-2.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F2F2F7]/50">
                    <td className="px-3 py-2.5 font-semibold text-[#007AFF]">{c.name}</td>
                    <td className="px-3 py-2.5">{c.gradeLevel}</td>
                    <td className="px-3 py-2.5">{getTeacherName(c.homeroomTeacherId)}</td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openEdit(c)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDelete(c)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-muted-foreground">
                      ไม่พบข้อมูลห้องเรียน
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Single Add / Edit Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'แก้ไขข้อมูลห้องเรียน' : 'เพิ่มห้องเรียนใหม่'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <Label className="mb-1.5 block text-xs">เลือกระดับชั้นด่วน (คลิกเพื่อเติมอัตโนมัติ)</Label>
            <div className="flex flex-wrap gap-1.5">
              {GRADE_PRESETS.map((g) => (
                <button
                  key={g.prefix}
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      gradeLevel: g.label,
                      name: prev.name ? prev.name : `${g.prefix}/`,
                    }))
                  }
                  className="rounded-lg border border-black/[0.08] bg-[#F2F2F7] px-2 py-1 text-[11px] font-semibold text-[#1C1C1E] transition hover:bg-[#007AFF] hover:text-white"
                >
                  {g.prefix}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">ชื่อห้องเรียน</Label>
              <Input
                placeholder="เช่น ม.1/1 หรือ ป.4/2"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">ระดับชั้น</Label>
              <Input
                placeholder="เช่น มัธยมศึกษาปีที่ 1"
                value={form.gradeLevel}
                onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })}
                required
              />
            </div>
          </div>

          <div>
            <Label className="mb-1 block">ครูประจำชั้น</Label>
            <Select
              value={form.homeroomTeacherId}
              onChange={(e) => setForm({ ...form, homeroomTeacherId: e.target.value })}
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
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'กำลังบันทึก...' : 'บันทึก'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Batch Add Multiple Classrooms Dialog */}
      <Dialog
        open={batchDialogOpen}
        onOpenChange={setBatchDialogOpen}
        title="เพิ่มหลายห้องเรียนพร้อมกัน"
        description="สร้างห้องเรียนต่อเนื่องหลายห้องในคลิกเดียว เช่น ม.1/1 ถึง ม.1/6"
      >
        <form onSubmit={handleBatchCreate} className="space-y-3">
          <div>
            <Label className="mb-1.5 block text-xs">เลือกระดับชั้น</Label>
            <div className="flex flex-wrap gap-1.5">
              {GRADE_PRESETS.map((g) => (
                <button
                  key={g.prefix}
                  type="button"
                  onClick={() => {
                    setBatchPrefix(g.prefix);
                    setBatchGradeLevel(g.label);
                  }}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                    batchPrefix === g.prefix
                      ? 'border-[#007AFF] bg-[#007AFF] text-white'
                      : 'border-black/[0.08] bg-[#F2F2F7] text-[#1C1C1E] hover:bg-[#E5E5EA]'
                  }`}
                >
                  {g.prefix}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">คำนำหน้าห้อง (เช่น ม.1)</Label>
              <Input value={batchPrefix} onChange={(e) => setBatchPrefix(e.target.value)} required />
            </div>
            <div>
              <Label className="mb-1 block text-xs">ชื่อระดับชั้น</Label>
              <Input value={batchGradeLevel} onChange={(e) => setBatchGradeLevel(e.target.value)} required />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block text-xs">ตั้งแต่ห้องที่</Label>
              <Input
                type="number"
                min={1}
                max={30}
                value={batchStart}
                onChange={(e) => setBatchStart(Number(e.target.value))}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">ถึงห้องที่</Label>
              <Input
                type="number"
                min={batchStart}
                max={30}
                value={batchEnd}
                onChange={(e) => setBatchEnd(Number(e.target.value))}
                required
              />
            </div>
          </div>

          <div className="rounded-xl bg-[#F2F2F7] p-3 text-xs text-[#6E6E73]">
            ตัวอย่างห้องที่จะสร้าง:{' '}
            <strong className="text-[#1C1C1E]">
              {batchPrefix}/{batchStart} ถึง {batchPrefix}/{Math.max(batchStart, batchEnd)}
            </strong>{' '}
            ({Math.max(1, Math.max(batchStart, batchEnd) - batchStart + 1)} ห้อง)
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => setBatchDialogOpen(false)}>
              ยกเลิก
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'กำลังสร้าง...' : 'สร้างห้องเรียนทั้งหมด'}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
