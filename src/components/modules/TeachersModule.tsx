'use client';

import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { getElectronAPI, unwrap } from '@/lib/api';
import type { Teacher } from '@/types/timetable';

interface TeachersModuleProps {
  teachers: Teacher[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const emptyForm = {
  code: '',
  prefix: 'ครู',
  firstName: '',
  lastName: '',
  department: 'ภาษาไทย',
  email: '',
  phone: '',
  maxPeriodsPerWeek: 20,
  color: '#2563eb',
  isActive: true,
};

export function TeachersModule({ teachers, onRefresh, onNotify }: TeachersModuleProps) {
  const [search, setSearch] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Teacher | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const filtered = teachers.filter((t) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      t.code.toLowerCase().includes(q) ||
      `${t.prefix}${t.firstName} ${t.lastName}`.toLowerCase().includes(q) ||
      t.department.toLowerCase().includes(q)
    );
  });

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, code: `T${String(teachers.length + 1).padStart(3, '0')}` });
    setDialogOpen(true);
  }

  function openEdit(t: Teacher) {
    setEditing(t);
    setForm({
      code: t.code,
      prefix: t.prefix,
      firstName: t.firstName,
      lastName: t.lastName,
      department: t.department,
      email: t.email,
      phone: t.phone,
      maxPeriodsPerWeek: t.maxPeriodsPerWeek,
      color: t.color,
      isActive: t.isActive,
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const api = getElectronAPI();
      if (editing) {
        await unwrap(api.updateTeacher(editing.id, form));
        onNotify('แก้ไขข้อมูลครูเรียบร้อยแล้ว', 'success');
      } else {
        await unwrap(api.createTeacher(form));
        onNotify('เพิ่มข้อมูลครูเรียบร้อยแล้ว', 'success');
      }
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(t: Teacher) {
    if (!window.confirm(`ยืนยันการลบข้อมูล ${t.prefix}${t.firstName} ${t.lastName}?\n(คาบสอนของครูท่านนี้จะถูกลบด้วย)`)) {
      return;
    }
    try {
      await unwrap(getElectronAPI().deleteTeacher(t.id));
      onNotify('ลบข้อมูลครูเรียบร้อยแล้ว', 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>จัดการข้อมูลครูผู้สอน ({teachers.length} ท่าน)</CardTitle>
          <div className="flex items-center gap-2">
            <div className="relative w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="ค้นหารหัส ชื่อ หรือกลุ่มสาระฯ..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8"
              />
            </div>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              เพิ่มครู
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-3 py-2.5">รหัส</th>
                  <th className="px-3 py-2.5">ชื่อ-นามสกุล</th>
                  <th className="px-3 py-2.5">กลุ่มสาระฯ</th>
                  <th className="px-3 py-2.5">ติดต่อ</th>
                  <th className="px-3 py-2.5 text-center">คาบสูงสุด/สัปดาห์</th>
                  <th className="px-3 py-2.5 text-center">สถานะ</th>
                  <th className="px-3 py-2.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono text-xs font-semibold">{t.code}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="h-3 w-3 rounded-full" style={{ backgroundColor: t.color }} />
                        <span className="font-medium">
                          {t.prefix}
                          {t.firstName} {t.lastName}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{t.department}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">
                      <div>{t.phone || '-'}</div>
                      <div>{t.email || ''}</div>
                    </td>
                    <td className="px-3 py-2.5 text-center font-semibold">{t.maxPeriodsPerWeek}</td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge variant={t.isActive ? 'success' : 'secondary'}>
                        {t.isActive ? 'ปฏิบัติการสอน' : 'พักการสอน'}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex gap-1">
                        <Button variant="ghost" size="icon" onClick={() => openEdit(t)} title="แก้ไข">
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDelete(t)}
                          title="ลบ"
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
                      ไม่พบข้อมูลครูผู้สอน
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
        title={editing ? 'แก้ไขข้อมูลครูผู้สอน' : 'เพิ่มครูผู้สอนใหม่'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label className="mb-1 block">รหัสครู</Label>
              <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            </div>
            <div>
              <Label className="mb-1 block">คำนำหน้า</Label>
              <Input value={form.prefix} onChange={(e) => setForm({ ...form, prefix: e.target.value })} required />
            </div>
            <div>
              <Label className="mb-1 block">สีประจำตัว</Label>
              <Input
                type="color"
                value={form.color}
                onChange={(e) => setForm({ ...form, color: e.target.value })}
                className="h-9 p-1"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">ชื่อ</Label>
              <Input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} required />
            </div>
            <div>
              <Label className="mb-1 block">นามสกุล</Label>
              <Input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} required />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">กลุ่มสาระการเรียนรู้</Label>
              <Input
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">คาบสอนสูงสุด/สัปดาห์</Label>
              <Input
                type="number"
                min={1}
                max={60}
                value={form.maxPeriodsPerWeek}
                onChange={(e) => setForm({ ...form, maxPeriodsPerWeek: Number(e.target.value) })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">เบอร์โทรศัพท์</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <Label className="mb-1 block">อีเมล</Label>
              <Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>

          <label className="flex items-center gap-2 pt-1 text-sm">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300"
            />
            กำลังปฏิบัติการสอนอยู่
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
