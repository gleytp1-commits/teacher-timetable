'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Save, Upload, Trash2, ImageIcon, RotateCcw, AlertTriangle, ShieldAlert, Sliders } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog } from '@/components/ui/dialog';
import { getElectronAPI, unwrap } from '@/lib/api';
import { THAI_DAYS, type AppSettings, type FactoryResetMode } from '@/types/timetable';

interface SettingsModuleProps {
  settings: AppSettings;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsModule({ settings, onRefresh, onNotify }: SettingsModuleProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [resetDialogMode, setResetDialogMode] = useState<FactoryResetMode | null>(null);
  const [backupBeforeReset, setBackupBeforeReset] = useState(true);
  const [resetting, setResetting] = useState(false);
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

  async function handleConfirmReset() {
    if (!resetDialogMode) return;
    setResetting(true);
    try {
      const res = await unwrap(
        getElectronAPI().performFactoryReset({
          mode: resetDialogMode,
          backupBeforeReset,
        })
      );
      setResetDialogMode(null);
      await onRefresh();
      onNotify(
        res.backupCreated
          ? `${res.message} (สำรองไว้ที่ ${res.backupCreated.fileName})`
          : res.message,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'รีเซ็ตโปรแกรมไม่สำเร็จ', 'error');
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-4">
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
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Label className="mb-1.5 block">Custom Update Server URL (HTTPS — ไม่บังคับ)</Label>
              <Input
                value={form.updateServerUrl || ''}
                onChange={(e) => setForm({ ...form, updateServerUrl: e.target.value })}
                placeholder="https://update.school.th/teacher-timetable (เว้นว่างเพื่อใช้ GitHub Releases)"
              />
            </div>
            <div>
              <Label className="mb-1.5 block">จำนวนไฟล์สำรองสูงสุดที่เก็บไว้</Label>
              <Input
                type="number"
                min={1}
                max={100}
                value={form.maxBackups ?? 10}
                onChange={(e) => setForm({ ...form, maxBackups: Number(e.target.value) })}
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

    {/* FACTORY RESET SECTION (3 MODES) */}
    <Card className="border-rose-200/80">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-rose-900">
          <RotateCcw className="h-5 w-5 text-rose-600" />
          รีเซ็ตโปรแกรม (Factory Reset)
        </CardTitle>
        <CardDescription>
          คืนค่าโปรแกรมเมื่อการตั้งค่าหรือไฟล์แคชมีปัญหา โดยไม่ถอนการติดตั้งและไม่ลบระบบ Auto Update
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
          <input
            type="checkbox"
            checked={backupBeforeReset}
            onChange={(e) => setBackupBeforeReset(e.target.checked)}
            className="h-4 w-4 rounded border-emerald-400 accent-emerald-600"
          />
          สำรองฐานข้อมูลและไฟล์ตั้งค่าอัตโนมัติก่อนรีเซ็ต (Backup Before Reset — แนะนำ)
        </label>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* Mode 1: Reset Settings */}
          <div className="flex flex-col justify-between rounded-xl border bg-white p-4">
            <div>
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Sliders className="h-4 w-4 text-blue-600" />
                1. Reset Settings
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                คืนค่าการตั้งค่าทั้งหมดเป็นค่าเริ่มต้น ไม่ลบข้อมูลครู รายวิชา ห้องเรียน หรือตารางสอน
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 w-full"
              onClick={() => setResetDialogMode('reset-settings')}
            >
              Reset Settings
            </Button>
          </div>

          {/* Mode 2: Reset Application */}
          <div className="flex flex-col justify-between rounded-xl border border-amber-200 bg-amber-50/30 p-4">
            <div>
              <div className="flex items-center gap-2 font-bold text-amber-950">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                2. Reset Application
              </div>
              <p className="mt-1.5 text-xs text-amber-900/80">
                ล้าง Cache และไฟล์ชั่วคราว สร้างไฟล์ตั้งค่าใหม่ คงไฟล์โปรแกรม ฐานข้อมูล และระบบ Auto Update ไว้
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 w-full border-amber-300 text-amber-900 hover:bg-amber-100"
              onClick={() => setResetDialogMode('reset-app')}
            >
              Reset Application
            </Button>
          </div>

          {/* Mode 3: Full Reset */}
          <div className="flex flex-col justify-between rounded-xl border border-rose-200 bg-rose-50/40 p-4">
            <div>
              <div className="flex items-center gap-2 font-bold text-rose-950">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                3. Full Reset
              </div>
              <p className="mt-1.5 text-xs text-rose-900/80">
                รีเซ็ตข้อมูลและฐานข้อมูลภายในโปรแกรมทั้งหมดเป็นค่าเริ่มต้น ไม่ถอนการติดตั้งและไม่ลบระบบ Auto Update
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="mt-4 w-full"
              onClick={() => setResetDialogMode('full-reset')}
            >
              Full Reset
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>

    {/* Confirmation Dialog before Reset */}
    <Dialog
      open={resetDialogMode !== null}
      onOpenChange={(open) => {
        if (!open && !resetting) setResetDialogMode(null);
      }}
      title={
        resetDialogMode === 'reset-settings'
          ? 'ยืนยัน Reset Settings'
          : resetDialogMode === 'reset-app'
            ? 'ยืนยัน Reset Application'
            : 'ยืนยัน Full Reset (ล้างข้อมูลทั้งหมด)'
      }
    >
      <div className="space-y-4 text-sm">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
          <p className="font-semibold">สิ่งที่ระบบจะดำเนินการ:</p>
          {resetDialogMode === 'reset-settings' && (
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>คืนค่าชื่อโรงเรียน วันเรียน และการตั้งค่าโปรแกรมเป็นค่าเริ่มต้น</li>
              <li><strong>ข้อมูลครู รายวิชา ห้องเรียน ตารางสอน และประวัติไฟล์สำรองจะไม่ถูกลบ</strong></li>
            </ul>
          )}
          {resetDialogMode === 'reset-app' && (
            <ul className="mt-1 list-disc space-y-1 pl-5">
              <li>ล้าง Cache, ไฟล์อัปเดตชั่วคราว และสร้างไฟล์ Configuration ใหม่</li>
              <li>คืนค่าการตั้งค่าที่ผิดพลาดเป็นค่าเริ่มต้น</li>
              <li><strong>ไฟล์โปรแกรม ระบบ Auto Update และข้อมูลตารางสอนยังคงอยู่</strong></li>
            </ul>
          )}
          {resetDialogMode === 'full-reset' && (
            <ul className="mt-1 list-disc space-y-1 pl-5 text-rose-800">
              <li><strong>ลบข้อมูลครู รายวิชา ห้องเรียน ตารางสอน และการตั้งค่าทั้งหมดในฐานข้อมูลปัจจุบัน</strong></li>
              <li>สร้างฐานข้อมูลเริ่มต้นใหม่ (ไม่ถอนการติดตั้งโปรแกรมและไม่ลบระบบ Auto Update)</li>
              <li>หากเลือก &ldquo;Backup Before Reset&rdquo; จะสามารถกู้คืนข้อมูลเดิมได้จากหน้า สำรองและกู้คืนข้อมูล</li>
            </ul>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs font-medium">
          <input
            type="checkbox"
            checked={backupBeforeReset}
            onChange={(e) => setBackupBeforeReset(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
          />
          สำรองข้อมูลอัตโนมัติก่อนรีเซ็ต (Backup Before Reset)
        </label>

        <div className="flex justify-end gap-2 border-t pt-3">
          <Button type="button" variant="outline" disabled={resetting} onClick={() => setResetDialogMode(null)}>
            ยกเลิก
          </Button>
          <Button
            type="button"
            variant={resetDialogMode === 'full-reset' ? 'destructive' : 'default'}
            disabled={resetting}
            onClick={handleConfirmReset}
          >
            {resetting ? 'กำลังรีเซ็ต...' : 'Confirm Reset'}
          </Button>
        </div>
      </div>
    </Dialog>
    </div>
  );
}
