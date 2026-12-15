'use client';

import React, { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

const emptyForm = {
  name: '',
  gradeLevel: 'มัธยมศึกษาปีที่ 1',
  roomNumber: '',
  building: 'อาคาร 1',
  capacity: 40,
  homeroomTeacherId: '' as string,
};

export function ClassroomsModule({ classrooms, teachers, onRefresh, onNotify }: ClassroomsModuleProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Classroom | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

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
      roomNumber: c.roomNumber,
      building: c.building,
      capacity: c.capacity,
      homeroomTeacherId: c.homeroomTeacherId ? String(c.homeroomTeacherId) : '',
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        gradeLevel: form.gradeLevel,
        roomNumber: form.roomNumber,
        building: form.building,
        capacity: Number(form.capacity),
        homeroomTeacherId: form.homeroomTeacherId ? Number(form.homeroomTeacherId) : null,
      };
      const api = getElectronAPI();
      if (editing) {
        await unwrap(api.updateClassroom(editing.id, payload));
        onNotify('แก้ไขข้อมูลห้องเรียนเรียบร้อยแล้ว', 'success');
      } else {
        await unwrap(api.createClassroom(payload));
        onNotify('เพิ่มห้องเรียนเรียบร้อยแล้ว', 'success');
      }
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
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
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>จัดการห้องเรียน ({classrooms.length} ห้อง)</CardTitle>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            เพิ่มห้องเรียน
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-3 py-2.5">ชื่อห้องเรียน</th>
                  <th className="px-3 py-2.5">ระดับชั้น</th>
                  <th className="px-3 py-2.5">เลขห้อง / อาคาร</th>
                  <th className="px-3 py-2.5 text-center">ความจุ (คน)</th>
                  <th className="px-3 py-2.5">ครูประจำชั้น</th>
                  <th className="px-3 py-2.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {classrooms.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-semibold text-blue-700">{c.name}</td>
                    <td className="px-3 py-2.5">{c.gradeLevel}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      ห้อง {c.roomNumber} ({c.building})
                    </td>
                    <td className="px-3 py-2.5 text-center">{c.capacity}</td>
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
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'แก้ไขข้อมูลห้องเรียน' : 'เพิ่มห้องเรียนใหม่'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">ชื่อห้องเรียน</Label>
              <Input
                placeholder="เช่น ม.1/1"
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

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="mb-1 block">เลขห้อง</Label>
              <Input
                placeholder="101"
                value={form.roomNumber}
                onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">อาคาร</Label>
              <Input
                value={form.building}
                onChange={(e) => setForm({ ...form, building: e.target.value })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">ความจุ (คน)</Label>
              <Input
                type="number"
                min={1}
                max={200}
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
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
    </div>
  );
}
