'use client';

import React, { useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog } from '@/components/ui/dialog';
import { getDesktopAPI, unwrap } from '@/lib/api';
import type { TimeSlot } from '@/types/timetable';

interface TimeSlotsModuleProps {
  timeSlots: TimeSlot[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const emptyForm = {
  periodNumber: 1,
  name: 'คาบ 1',
  startTime: '08:30',
  endTime: '09:30',
  isBreak: false,
  isActivity: false,
  sortOrder: 1,
};

export function TimeSlotsModule({ timeSlots, onRefresh, onNotify }: TimeSlotsModuleProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<TimeSlot | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  function openCreate() {
    const nextOrder = timeSlots.length + 1;
    const nextPeriod = timeSlots.filter((s) => !s.isBreak).length + 1;
    setEditing(null);
    setForm({
      periodNumber: nextPeriod,
      name: `คาบ ${nextPeriod}`,
      startTime: '15:30',
      endTime: '16:30',
      isBreak: false,
      isActivity: false,
      sortOrder: nextOrder,
    });
    setDialogOpen(true);
  }

  function openEdit(s: TimeSlot) {
    setEditing(s);
    setForm({
      periodNumber: s.periodNumber,
      name: s.name,
      startTime: s.startTime,
      endTime: s.endTime,
      isBreak: s.isBreak,
      isActivity: Boolean(s.isActivity),
      sortOrder: s.sortOrder,
    });
    setDialogOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const api = getDesktopAPI();
      if (editing) {
        await unwrap(api.updateTimeSlot(editing.id, form));
        onNotify('แก้ไขเวลาเรียนเรียบร้อยแล้ว', 'success');
      } else {
        await unwrap(api.createTimeSlot(form));
        onNotify('เพิ่มคาบเรียนเรียบร้อยแล้ว', 'success');
      }
      setDialogOpen(false);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(s: TimeSlot) {
    if (!window.confirm(`ยืนยันการลบ ${s.name} (${s.startTime}-${s.endTime})?`)) return;
    try {
      await unwrap(getDesktopAPI().deleteTimeSlot(s.id));
      onNotify('ลบคาบเรียนเรียบร้อยแล้ว', 'success');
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
            <CardTitle>ลำดับคาบประจำวัน</CardTitle>
            <CardDescription>กำหนดช่วงเวลาในแต่ละคาบและเวลาพักกลางวันสำหรับแสดงบนหัวตารางสอน</CardDescription>
          </div>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            เพิ่มคาบเรียน
          </Button>
        </CardHeader>
        <CardContent>
          <div className="period-strip">
            {timeSlots.map(s => <div key={s.id} data-break={s.isBreak}>
              <strong>{s.name}</strong><span>{s.startTime} – {s.endTime}</span>
            </div>)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-3 py-2.5 text-center">ลำดับ</th>
                  <th className="px-3 py-2.5">ชื่อคาบ</th>
                  <th className="px-3 py-2.5">เวลาเริ่ม - สิ้นสุด</th>
                  <th className="px-3 py-2.5 text-center">ประเภท</th>
                  <th className="px-3 py-2.5 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {timeSlots.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 text-center font-mono text-xs">{s.sortOrder}</td>
                    <td className="px-3 py-2.5 font-semibold">{s.name}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {s.startTime} - {s.endTime}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge variant={s.isBreak ? 'warning' : s.isActivity ? 'secondary' : 'default'}>
                        {s.isBreak ? 'เวลาพัก' : s.isActivity ? 'คาบกิจกรรม' : `คาบสอนที่ ${s.periodNumber}`}
                      </Badge>
                    </td>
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
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'แก้ไขคาบเรียน' : 'เพิ่มคาบเรียนใหม่'}
      >
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">ชื่อคาบ</Label>
              <Input
                placeholder="เช่น คาบ 1 หรือ พักกลางวัน"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">ลำดับการแสดงผล</Label>
              <Input
                type="number"
                min={1}
                max={50}
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="mb-1 block">เวลาเริ่ม (HH:MM)</Label>
              <Input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                required
              />
            </div>
            <div>
              <Label className="mb-1 block">เวลาสิ้นสุด (HH:MM)</Label>
              <Input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 items-center gap-3">
            <div>
              <Label className="mb-1 block">หมายเลขคาบ (0 = พัก)</Label>
              <Input
                type="number"
                min={0}
                max={20}
                value={form.periodNumber}
                onChange={(e) => setForm({ ...form, periodNumber: Number(e.target.value) })}
                required
              />
            </div>
            <div className="mt-4 space-y-1.5">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isBreak}
                  onChange={(e) => setForm({ ...form, isBreak: e.target.checked, isActivity: e.target.checked ? false : form.isActivity })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                เป็นช่วงเวลาพัก (ไม่จัดสอน)
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isActivity}
                  onChange={(e) => setForm({ ...form, isActivity: e.target.checked, isBreak: e.target.checked ? false : form.isBreak })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                เป็นคาบกิจกรรม (ไม่จัดสอนอัตโนมัติ)
              </label>
            </div>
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
