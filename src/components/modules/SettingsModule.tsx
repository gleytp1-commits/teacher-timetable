'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Save, Upload, Trash2, ImageIcon } from 'lucide-react';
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
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  function handleLogoFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
      onNotify('กรุณาเลือกไฟล์รูปภาพ PNG หรือ JPG เท่านั้น', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      onNotify('ไฟล์โลโก้ต้องมีขนาดไม่เกิน 2 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({ ...prev, schoolLogo: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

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
          {/* School Logo Section */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-slate-50/70 p-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white shadow-2xs">
              {form.schoolLogo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={form.schoolLogo} alt="โลโก้โรงเรียน" className="h-full w-full object-contain p-1" />
              ) : (
                <ImageIcon className="h-8 w-8 text-slate-300" />
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label className="block text-sm font-semibold">โลโก้โรงเรียน</Label>
              <p className="text-xs text-muted-foreground">
                รองรับไฟล์ PNG หรือ JPG ขนาดไม่เกิน 2 MB — จะนำไปแสดงบนแถบเมนู หัวตารางสอน ไฟล์ PDF และภาพ PNG
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={handleLogoFileChange}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => logoInputRef.current?.click()}
                >
                  <Upload className="h-3.5 w-3.5" />
                  {form.schoolLogo ? 'เปลี่ยนโลโก้โรงเรียน' : 'อัปโหลดโลโก้โรงเรียน'}
                </Button>
                {form.schoolLogo && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    onClick={() => setForm((prev) => ({ ...prev, schoolLogo: '' }))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    ลบโลโก้
                  </Button>
                )}
              </div>
            </div>
          </div>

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
