'use client';

import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog } from '@/components/ui/dialog';
import { getDesktopAPI, unwrap } from '@/lib/api';
import type { Subject } from '@/types/timetable';

interface SubjectsModuleProps {
  subjects: Subject[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const GRADE_LEVEL_PRESETS = [
  { short: 'ป.1', label: 'ประถมศึกษาปีที่ 1' },
  { short: 'ป.2', label: 'ประถมศึกษาปีที่ 2' },
  { short: 'ป.3', label: 'ประถมศึกษาปีที่ 3' },
  { short: 'ป.4', label: 'ประถมศึกษาปีที่ 4' },
  { short: 'ป.5', label: 'ประถมศึกษาปีที่ 5' },
  { short: 'ป.6', label: 'ประถมศึกษาปีที่ 6' },
  { short: 'ม.1', label: 'มัธยมศึกษาปีที่ 1' },
  { short: 'ม.2', label: 'มัธยมศึกษาปีที่ 2' },
  { short: 'ม.3', label: 'มัธยมศึกษาปีที่ 3' },
  { short: 'ม.4', label: 'มัธยมศึกษาปีที่ 4' },
  { short: 'ม.5', label: 'มัธยมศึกษาปีที่ 5' },
  { short: 'ม.6', label: 'มัธยมศึกษาปีที่ 6' },
];

const emptyForm = {
  code: '',
  name: '',
  gradeLevel: '',
  shortName: '',
  department: 'ทั่วไป',
  credits: 1.5,
  periodsPerWeek: 3,
  periodsPerSession: 1,
  isHeavy: false,
  color: '#4f46e5',
};

export function SubjectsModule({ subjects, onRefresh, onNotify }: SubjectsModuleProps) {
  const [category, setCategory] = useState('');
  const categories = Array.from(new Set(subjects.map(row => row.department).filter(Boolean))).sort((a,b) => a.localeCompare(b, 'th'));
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const filtered = subjects.filter((s) => {
    if (category && s.department !== category) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      (s.gradeLevel || '').toLowerCase().includes(q) ||
      s.name.toLowerCase().includes(q) ||
      s.department.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q)
    );
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setDialogOpen(true);
  }

  function openEdit(s: Subject) {
    setEditing(s);
    setForm({
      code: s.code,
      name: s.name,
      gradeLevel: s.gradeLevel || '',
      shortName: s.shortName,
      department: s.department,
      credits: s.credits,
      periodsPerWeek: s.periodsPerWeek,
      periodsPerSession: s.periodsPerSession || 1,
      isHeavy: Boolean(s.isHeavy),
      color: s.color,
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const api = getDesktopAPI();
      if (editing) {
        await unwrap(api.updateSubject(editing.id, form));
        onNotify('แก้ไขรายวิชาเรียบร้อยแล้ว', 'success');
      } else {
        await unwrap(api.createSubject(form));
        onNotify('เพิ่มรายวิชาเรียบร้อยแล้ว', 'success');
      }
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(s: Subject) {
    if (!window.confirm(`ยืนยันการลบรายวิชา ${s.name}${s.gradeLevel ? ` (${s.gradeLevel})` : ''}?`)) return;
    try {
      await unwrap(getDesktopAPI().deleteSubject(s.id));
      onNotify('ลบรายวิชาเรียบร้อยแล้ว', 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>ทะเบียนวิชา</CardTitle>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="ค้นหาชื่อวิชา หรือระดับชั้น..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8"
              />
            </div>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              เพิ่มรายวิชา
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="directory-filters">
            <select aria-label="กรองตามกลุ่มสาระ" value={category} onChange={e=>setCategory(e.target.value)}>
              <option value="">ทุกกลุ่มสาระ</option>
              {categories.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <span aria-live="polite">แสดง {filtered.length} จาก {subjects.length} รายการ</span>
            {(search || category) && <button onClick={() => {setCategory('');setSearch('');}}>ล้างตัวกรอง</button>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-3 py-2.5">ชื่อรายวิชา</th>
                  <th className="px-3 py-2.5">ระดับชั้น</th>
                  <th className="px-3 py-2.5">ชื่อย่อ</th>
                  <th className="px-3 py-2.5">กลุ่มสาระฯ</th>
                  <th className="px-3 py-2.5 text-center">หน่วยกิต</th>
                  <th className="px-3 py-2.5 text-center">คาบ/สัปดาห์</th>
                  <th className="px-3 py-2.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: s.color }} />
                        <span className="font-medium">{s.name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs font-medium text-slate-600">
                      {s.gradeLevel || 'ทุกระดับชั้น'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{s.shortName}</td>
                    <td className="px-3 py-2.5 text-slate-600">{s.department}</td>
                    <td className="px-3 py-2.5 text-center">{s.credits.toFixed(1)}</td>
                    <td className="px-3 py-2.5 text-center font-semibold">{s.periodsPerWeek}</td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openEdit(s)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDelete(s)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-muted-foreground">
                      ไม่พบข้อมูลรายวิชา
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'แก้ไขรายวิชา' : 'เพิ่มรายวิชาใหม่'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label className="mb-1 block">ชื่อรายวิชา</Label>
              <Input
                placeholder="เช่น คณิตศาสตร์"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">สีแสดงผลในตาราง</Label>
              <Input
                type="color"
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
                className="h-9 p-1"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Label className="mb-1 block">ระดับชั้น</Label>
              <Input
                placeholder="เช่น ประถมศึกษาปีที่ 5"
                value={form.gradeLevel}
                onChange={(e) => setForm({ ...form, gradeLevel: e.target.value })}
              />
            </div>
            <div>
              <Label className="mb-1 block">ชื่อย่อ</Label>
              <Input
                placeholder="เช่น คณิต"
                value={form.shortName}
                onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1">
            {GRADE_LEVEL_PRESETS.map((preset) => (
              <button
                key={preset.short}
                type="button"
                onClick={() => setForm({ ...form, gradeLevel: preset.label })}
                className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                  form.gradeLevel === preset.label
                    ? 'border-blue-500 bg-blue-500/15 text-blue-600'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                }`}
              >
                {preset.short}
              </button>
            ))}
          </div>

          <div>
            <Label className="mb-1 block">กลุ่มสาระการเรียนรู้</Label>
            <Input
              value={form.department}
              onChange={(e) => setForm({ ...form, department: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="mb-1 block">หน่วยกิต</Label>
              <Input
                type="number"
                step="0.5"
                min={0}
                max={20}
                value={form.credits}
                onChange={(e) => setForm({ ...form, credits: Number(e.target.value) })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">คาบ/สัปดาห์</Label>
              <Input
                type="number"
                min={1}
                max={30}
                value={form.periodsPerWeek}
                onChange={(e) => setForm({ ...form, periodsPerWeek: Number(e.target.value) })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">คาบต่อครั้ง</Label>
              <Input
                type="number"
                min={1}
                max={6}
                value={form.periodsPerSession}
                onChange={(e) => setForm({ ...form, periodsPerSession: Number(e.target.value) })}
                required
              />
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-sm">
            <input
              type="checkbox"
              checked={form.isHeavy}
              onChange={(e) => setForm({ ...form, isHeavy: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300"
            />
            เป็นรายวิชาหนัก (ระบบจัดตารางจะกระจายวิชาหนักและเน้นช่วงเช้าให้เหมาะสม)
          </label>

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
