'use client';

import React, { useState, useEffect } from 'react';
import { Save } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getElectronAPI, unwrap } from '@/lib/api';
import { THAI_DAYS, type AppSettings } from '@/types/timetable';

interface SettingsModuleProps {
  settings: AppSettings;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsModule({ settings, onRefresh, onNotify }: SettingsModuleProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  function toggleWorkingDay(dayId: number) {
    const exists = form.workingDays.includes(dayId);
    const next = exists
      ? form.workingDays.filter((d) => d !== dayId)
      : [...form.workingDays, dayId].sort((a, b) => a - b);
    if (next.length === 0) return;
    setForm({ ...form, workingDays: next });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await unwrap(getElectronAPI().updateSettings(form));
      onNotify('บันทึกการตั้งค่าเรียบร้อยแล้ว', 'success');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>ข้อมูลสถานศึกษา</CardTitle>
          <CardDescription>ข้อมูลนี้จะถูกนำไปแสดงบนหัวตารางสอน ไฟล์ PDF และไฟล์ Excel</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label className="mb-1.5 block">ชื่อโรงเรียน / สถานศึกษา</Label>
            <Input
              value={form.schoolName}
              onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
              required
            />
          </div>
          <div>
            <Label className="mb-1.5 block">ที่อยู่สถานศึกษา</Label>
            <Input
              value={form.schoolAddress}
              onChange={(e) => setForm({ ...form, schoolAddress: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="mb-1.5 block">ชื่อผู้อำนวยการ</Label>
              <Input
                value={form.directorName}
                onChange={(e) => setForm({ ...form, directorName: e.target.value })}
              />
            </div>
            <div>
              <Label className="mb-1.5 block">ชื่อหัวหน้างานวิชาการ</Label>
              <Input
                value={form.academicHeadName}
                onChange={(e) => setForm({ ...form, academicHeadName: e.target.value })}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>วันเรียนในตารางสอน</CardTitle>
          <CardDescription>เลือกวันที่ต้องการแสดงในตารางสอน</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {THAI_DAYS.map((day) => {
              const checked = form.workingDays.includes(day.id);
              return (
                <button
                  key={day.id}
                  type="button"
                  onClick={() => toggleWorkingDay(day.id)}
                  className={`rounded-lg border px-4 py-2 text-sm font-medium transition ${
                    checked
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  วัน{day.name}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>การอัปเดตออนไลน์ (GitHub Releases)</CardTitle>
          <CardDescription>กำหนดค่า Repository สำหรับระบบตรวจสอบอัปเดตอัตโนมัติ (electron-updater)</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.autoCheckUpdate}
              onChange={(e) => setForm({ ...form, autoCheckUpdate: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300"
            />
            ตรวจสอบเวอร์ชันใหม่อัตโนมัติเมื่อเปิดโปรแกรม (เฉพาะเมื่อเชื่อมต่ออินเทอร์เน็ต)
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="mb-1.5 block">GitHub Owner / Organization</Label>
              <Input
                value={form.githubOwner}
                onChange={(e) => setForm({ ...form, githubOwner: e.target.value })}
                placeholder="gleytp1-commits"
              />
            </div>
            <div>
              <Label className="mb-1.5 block">GitHub Repository Name</Label>
              <Input
                value={form.githubRepo}
                onChange={(e) => setForm({ ...form, githubRepo: e.target.value })}
                placeholder="teacher-timetable"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่า'}
        </Button>
      </div>
    </form>
  );
}
