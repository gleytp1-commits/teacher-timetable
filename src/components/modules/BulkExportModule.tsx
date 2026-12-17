'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileDown,
  FileText,
  Image as ImageIcon,
  FolderArchive,
  FolderOpen,
  Search,
  CheckSquare,
  Square,
  CheckCircle2,
  Eye,
  ChevronLeft,
  ChevronRight,
  Upload,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { getElectronAPI, unwrap } from '@/lib/api';
import {
  renderCombinedTeachersTimetableCanvas,
  renderTeacherTimetableCanvas,
} from '@/lib/timetableCanvasRenderer';
import type {
  AcademicYear,
  AppSettings,
  BulkExportProgress,
  Semester,
  Teacher,
  TimeSlot,
  TimetableEntry,
} from '@/types/timetable';

interface BulkExportModuleProps {
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  teachers: Teacher[];
  timeSlots: TimeSlot[];
  entries: TimetableEntry[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type ResolutionPreset = '1920x1080' | '2560x1440' | '3840x2160' | 'a4-landscape' | 'custom';

const RESOLUTION_PRESETS: { id: ResolutionPreset; label: string; w: number; h: number }[] = [
  { id: '1920x1080', label: '1920 × 1080 (Full HD)', w: 1920, h: 1080 },
  { id: '2560x1440', label: '2560 × 1440 (2K QHD)', w: 2560, h: 1440 },
  { id: '3840x2160', label: '3840 × 2160 (4K UHD)', w: 3840, h: 2160 },
  { id: 'a4-landscape', label: 'A4 Landscape (3508 × 2480 • 300 DPI)', w: 3508, h: 2480 },
  { id: 'custom', label: 'กำหนดเอง (Custom Resolution)', w: 2400, h: 1600 },
];

export function BulkExportModule({
  settings,
  activeYear,
  activeSemester,
  teachers,
  timeSlots,
  entries,
  onRefresh,
  onNotify,
}: BulkExportModuleProps) {
  // Teacher selection state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set(teachers.map((t) => t.id)));
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');

  // Export configuration state
  const [exportFormat, setExportFormat] = useState<'pdf' | 'png'>('pdf');
  const [paperSize, setPaperSize] = useState<'A4' | 'A3'>('A4');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [sortBy, setSortBy] = useState<'name' | 'code' | 'department'>('name');
  const [fontFamily, setFontFamily] = useState<'Sarabun' | 'Kanit'>('Sarabun');

  // PNG specific options
  const [resolutionPreset, setResolutionPreset] = useState<ResolutionPreset>('1920x1080');
  const [customWidth, setCustomWidth] = useState(2400);
  const [customHeight, setCustomHeight] = useState(1600);
  const [pngPackageMode, setPngPackageMode] = useState<'single' | 'folder' | 'zip'>('folder');

  // Preview & Progress state
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<BulkExportProgress>({
    current: 0,
    total: 0,
    percent: 0,
    message: 'เลือกครูและรูปแบบที่ต้องการ แล้วกดปุ่มส่งออก',
  });
  const [lastExport, setLastExport] = useState<{
    path: string;
    summary: string;
  } | null>(null);

  const logoInputRef = useRef<HTMLInputElement | null>(null);

  // Sync new teachers if list was initially empty
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0 && teachers.length > 0) {
        return new Set(teachers.map((t) => t.id));
      }
      return prev;
    });
  }, [teachers]);

  // Listen for backend PDF progress events
  useEffect(() => {
    if (typeof window === 'undefined' || !window.electronAPI?.onBulkExportProgress) return;
    return window.electronAPI.onBulkExportProgress((ev) => {
      setProgress(ev);
    });
  }, []);

  const departments = useMemo(() => {
    const set = new Set(teachers.map((t) => t.department).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [teachers]);

  const periodCountByTeacher = useMemo(() => {
    const map = new Map<number, number>();
    for (const e of entries) {
      map.set(e.teacherId, (map.get(e.teacherId) || 0) + 1);
    }
    return map;
  }, [entries]);

  const filteredTeachers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teachers.filter((t) => {
      if (departmentFilter !== 'ALL' && t.department !== departmentFilter) return false;
      if (!q) return true;
      const full = `${t.code} ${t.prefix}${t.firstName} ${t.lastName} ${t.department}`.toLowerCase();
      return full.includes(q);
    });
  }, [teachers, search, departmentFilter]);

  const selectedTeachersSorted = useMemo(() => {
    const list = teachers.filter((t) => selectedIds.has(t.id));
    list.sort((a, b) => {
      const nameA = `${a.firstName} ${a.lastName}`;
      const nameB = `${b.firstName} ${b.lastName}`;
      if (sortBy === 'code') return a.code.localeCompare(b.code, 'th');
      if (sortBy === 'department') {
        const cmp = a.department.localeCompare(b.department, 'th');
        return cmp !== 0 ? cmp : nameA.localeCompare(nameB, 'th');
      }
      return nameA.localeCompare(nameB, 'th');
    });
    return list;
  }, [teachers, selectedIds, sortBy]);

  const targetDims = useMemo(() => {
    if (exportFormat === 'pdf') {
      const base = paperSize === 'A3' ? { w: 1684, h: 2381 } : { w: 1240, h: 1754 };
      return orientation === 'landscape' ? { w: base.h, h: base.w } : { w: base.w, h: base.h };
    }
    if (resolutionPreset === 'custom') {
      return {
        w: Math.max(800, Math.min(6000, Number(customWidth) || 1920)),
        h: Math.max(600, Math.min(6000, Number(customHeight) || 1080)),
      };
    }
    const found = RESOLUTION_PRESETS.find((p) => p.id === resolutionPreset);
    return found ? { w: found.w, h: found.h } : { w: 1920, h: 1080 };
  }, [exportFormat, paperSize, orientation, resolutionPreset, customWidth, customHeight]);

  // Keep preview index in bounds
  const safePreviewIdx = selectedTeachersSorted.length > 0 ? Math.min(previewIdx, selectedTeachersSorted.length - 1) : 0;
  const previewTeacher = selectedTeachersSorted[safePreviewIdx] || null;

  // Render live preview using the exact same shared Canvas renderer
  useEffect(() => {
    let cancelled = false;
    if (!previewTeacher) {
      setPreviewUrl('');
      return;
    }

    const previewScale = Math.min(1, 1280 / Math.max(targetDims.w, targetDims.h));
    const pw = Math.max(640, Math.round(targetDims.w * previewScale));
    const ph = Math.max(400, Math.round(targetDims.h * previewScale));

    renderTeacherTimetableCanvas({
      teacher: previewTeacher,
      entries,
      timeSlots,
      settings,
      activeYear,
      activeSemester,
      width: pw,
      height: ph,
      fontFamily,
    })
      .then((canvas) => {
        if (!cancelled) {
          setPreviewUrl(canvas.toDataURL('image/png'));
        }
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [previewTeacher, entries, timeSlots, settings, activeYear, activeSemester, targetDims, fontFamily]);

  function toggleTeacher(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const t of filteredTeachers) next.add(t.id);
      return next;
    });
  }

  function deselectAllFiltered() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const t of filteredTeachers) next.delete(t.id);
      return next;
    });
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('ไฟล์โลโก้ควรมีขนาดไม่เกิน 2 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await unwrap(getElectronAPI().updateSettings({ schoolLogo: String(reader.result || '') }));
        await onRefresh();
        onNotify('อัปโหลดโลโก้โรงเรียนแล้ว', 'success');
      } catch (err) {
        onNotify(err instanceof Error ? err.message : 'อัปโหลดโลโก้ไม่สำเร็จ', 'error');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  }

  async function handleClearLogo() {
    try {
      await unwrap(getElectronAPI().updateSettings({ schoolLogo: '' }));
      await onRefresh();
      onNotify('ลบโลโก้โรงเรียนแล้ว', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถลบโลโก้ได้', 'error');
    }
  }

  async function handleExport() {
    if (selectedTeachersSorted.length === 0) {
      onNotify('กรุณาเลือกครูอย่างน้อย 1 ท่านก่อนส่งออก', 'error');
      return;
    }

    setExporting(true);
    setLastExport(null);

    try {
      const api = getElectronAPI();

      if (exportFormat === 'pdf') {
        setProgress({
          current: 0,
          total: selectedTeachersSorted.length,
          percent: 5,
          message: 'กำลังเตรียมสร้างไฟล์ PDF ภาษาไทย...',
        });
        const res = await unwrap(
          api.bulkExportPdf({
            academicYearId: activeYear?.id,
            semesterId: activeSemester?.id,
            teacherIds: selectedTeachersSorted.map((t) => t.id),
            paperSize,
            orientation,
            fontFamily,
            sortBy,
          })
        );
        setLastExport({
          path: res.filePath,
          summary: `สร้างไฟล์ PDF สำเร็จ (${res.pageCount} หน้า / ${res.teacherCount} ท่าน)`,
        });
        onNotify(`ส่งออก PDF สำเร็จ (${res.pageCount} หน้า)`, 'success');
      } else {
        // PNG Export: 1 Image (Single PNG) OR Multiple Images (Folder / ZIP)
        const total = selectedTeachersSorted.length;

        if (pngPackageMode === 'single') {
          setProgress({
            current: 0,
            total,
            percent: 10,
            message:
              total === 1
                ? 'กำลังสร้างไฟล์ภาพ PNG 1 รูป...'
                : `กำลังรวมตารางสอน ${total} ท่าน เป็นภาพ PNG เดียว...`,
          });

          const combinedCanvas = await renderCombinedTeachersTimetableCanvas({
            teachers: selectedTeachersSorted,
            entries,
            timeSlots,
            settings,
            activeYear,
            activeSemester,
            width: targetDims.w,
            height: targetDims.h,
            fontFamily,
            onPageProgress: (cur, tot, tName) => {
              setProgress({
                current: cur,
                total: tot,
                percent: Math.round((cur / tot) * 85),
                message: `กำลังวาดตาราง (${cur}/${tot}): ${tName}`,
              });
            },
          });

          const base64Data = combinedCanvas.toDataURL('image/png');
          combinedCanvas.width = 1;
          combinedCanvas.height = 1;

          const defaultFileName =
            total === 1
              ? `${selectedTeachersSorted[0].prefix}${selectedTeachersSorted[0].firstName} ${selectedTeachersSorted[0].lastName}`
              : `ตารางสอนครูรวม_${total}_ท่าน`;

          setProgress({
            current: total,
            total,
            percent: 95,
            message: 'กำลังเลือกตำแหน่งบันทึกไฟล์ PNG...',
          });

          const saved = await unwrap(api.bulkSaveSinglePngDialog({ defaultFileName, base64Data }));
          setProgress({
            current: total,
            total,
            percent: 100,
            message: 'บันทึกไฟล์ภาพ PNG 1 รูปสำเร็จ!',
          });
          setLastExport({
            path: saved.filePath,
            summary:
              total === 1
                ? `บันทึกไฟล์ภาพ PNG สำเร็จ (1 รูป)`
                : `รวมตารางสอน ${total} ท่านเป็นไฟล์ภาพ PNG เดียวสำเร็จ (1 รูป)`,
          });
          onNotify('บันทึกไฟล์ภาพ PNG สำเร็จแล้ว', 'success');
          return;
        }

        let dirPath = '';
        let zipPath = '';

        if (pngPackageMode === 'folder') {
          const picked = await unwrap(api.bulkChooseDirectory());
          dirPath = picked.dirPath;
        } else {
          const picked = await unwrap(api.bulkChooseZipPath());
          zipPath = picked.filePath;
          await unwrap(api.bulkStartZip(zipPath));
        }

        const reusableCanvas = document.createElement('canvas');

        try {
          for (let i = 0; i < total; i++) {
            const teacher = selectedTeachersSorted[i];
            const teacherName = `${teacher.prefix}${teacher.firstName} ${teacher.lastName}`;
            const fileName = `${teacherName}.png`;

            setProgress({
              current: i + 1,
              total,
              percent: Math.round(((i + 0.5) / total) * 95),
              message: `กำลังสร้างภาพ PNG (${i + 1}/${total}): ${teacherName} (${targetDims.w}×${targetDims.h})`,
            });

            // Yield to UI thread so progress updates smoothly even for 100+ teachers
            await new Promise((r) => requestAnimationFrame(() => r(null)));

            await renderTeacherTimetableCanvas({
              teacher,
              entries,
              timeSlots,
              settings,
              activeYear,
              activeSemester,
              width: targetDims.w,
              height: targetDims.h,
              fontFamily,
              canvas: reusableCanvas,
            });

            const base64Data = reusableCanvas.toDataURL('image/png');

            if (pngPackageMode === 'folder') {
              await unwrap(api.bulkSavePngFile({ dirPath, fileName, base64Data }));
            } else {
              await unwrap(api.bulkAddPngToZip({ fileName, base64Data }));
            }
          }

          // Clear canvas memory
          reusableCanvas.width = 1;
          reusableCanvas.height = 1;

          if (pngPackageMode === 'zip') {
            setProgress({
              current: total,
              total,
              percent: 98,
              message: 'กำลังบีบอัดและบันทึกไฟล์ ZIP...',
            });
            const zipRes = await unwrap(api.bulkFinishZip());
            setProgress({
              current: total,
              total,
              percent: 100,
              message: `สร้างไฟล์ ZIP สำเร็จ (${zipRes.fileCount} ไฟล์ PNG)`,
            });
            setLastExport({
              path: zipRes.filePath,
              summary: `สร้างไฟล์ ZIP สำเร็จ (${zipRes.fileCount} ภาพ PNG • ${(zipRes.sizeBytes / 1024 / 1024).toFixed(2)} MB)`,
            });
            onNotify(`ส่งออก PNG ZIP สำเร็จ (${zipRes.fileCount} ไฟล์)`, 'success');
          } else {
            setProgress({
              current: total,
              total,
              percent: 100,
              message: `บันทึกไฟล์ PNG สำเร็จ (${total} ไฟล์)`,
            });
            setLastExport({
              path: dirPath,
              summary: `บันทึกไฟล์ PNG แยกครูสำเร็จทั้งหมด ${total} ไฟล์`,
            });
            onNotify(`บันทึกไฟล์ PNG สำเร็จ ${total} ไฟล์`, 'success');
          }
        } catch (innerErr) {
          if (pngPackageMode === 'zip') {
            await api.bulkCancelZip().catch(() => {});
          }
          throw innerErr;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ส่งออกไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) {
        onNotify(msg, 'error');
      }
    } finally {
      setExporting(false);
    }
  }

  async function handleOpenSavedLocation() {
    if (!lastExport?.path) return;
    try {
      await unwrap(getElectronAPI().bulkOpenLocation(lastExport.path));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ไม่สามารถเปิดโฟลเดอร์ได้', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* LEFT COLUMN: TEACHER SELECTION */}
        <Card className="xl:col-span-5">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">เลือกครูผู้สอน</CardTitle>
                <CardDescription>เลือกครูที่ต้องการส่งออกตารางสอนพร้อมกัน</CardDescription>
              </div>
              <Badge variant="default" className="text-xs">
                เลือกแล้ว {selectedIds.size} / {teachers.length} ท่าน
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {/* Search & Department Filter */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="ค้นหาชื่อครู หรือรหัส..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 text-xs"
                />
              </div>
              <Select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="text-xs"
              >
                <option value="ALL">ทุกกลุ่มสาระ ({teachers.length})</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </div>

            {/* Select All / Deselect All */}
            <div className="flex items-center justify-between gap-2 border-b pb-2.5">
              <div className="flex gap-1.5">
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={selectAllFiltered}>
                  <CheckSquare className="h-3.5 w-3.5 text-blue-600" />
                  Select All
                </Button>
                <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={deselectAllFiltered}>
                  <Square className="h-3.5 w-3.5 text-slate-400" />
                  Deselect All
                </Button>
              </div>
              <span className="text-[11px] text-muted-foreground">แสดง {filteredTeachers.length} ท่าน</span>
            </div>

            {/* Teacher Checkbox List */}
            <div className="max-h-[430px] divide-y overflow-y-auto rounded-lg border">
              {filteredTeachers.map((t) => {
                const checked = selectedIds.has(t.id);
                const count = periodCountByTeacher.get(t.id) || 0;
                return (
                  <label
                    key={t.id}
                    className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition ${
                      checked ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTeacher(t.id)}
                        className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                      />
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: t.color }} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">
                          {t.prefix}
                          {t.firstName} {t.lastName}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {t.code} • {t.department}
                        </p>
                      </div>
                    </div>
                    <Badge variant="secondary" className="shrink-0 text-[10px]">
                      {count} คาบ
                    </Badge>
                  </label>
                );
              })}
              {filteredTeachers.length === 0 && (
                <div className="py-10 text-center text-xs text-muted-foreground">ไม่พบรายชื่อครูที่ค้นหา</div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* RIGHT COLUMN: EXPORT SETTINGS & LIVE PREVIEW */}
        <div className="space-y-4 xl:col-span-7">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">ตั้งค่าการส่งออก (Bulk Export)</CardTitle>
                  <CardDescription>ทำงาน Offline 100% ด้วยข้อมูลจริงจาก SQLite และฟอนต์ไทยฝังในตัว</CardDescription>
                </div>
                {/* School Logo Quick Upload */}
                <div className="flex items-center gap-1.5">
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg"
                    className="hidden"
                    onChange={handleLogoUpload}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {settings.schoolLogo ? 'เปลี่ยนโลโก้โรงเรียน' : 'อัปโหลดโลโก้โรงเรียน'}
                  </Button>
                  {settings.schoolLogo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      title="ลบโลโก้"
                      onClick={handleClearLogo}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Format Toggle */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setExportFormat('pdf')}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                    exportFormat === 'pdf'
                      ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-600">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">ส่งออก PDF รวมไฟล์เดียว</p>
                    <p className="text-[11px] text-muted-foreground">1 ครูต่อ 1 หน้า • ฝังฟอนต์ไทย (pdf-lib)</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setExportFormat('png')}
                  className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                    exportFormat === 'png'
                      ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/15'
                      : 'bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-600">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">ส่งออก PNG ความละเอียดสูง</p>
                    <p className="text-[11px] text-muted-foreground">แยกไฟล์ตามชื่อครู หรือรวมเป็น ZIP</p>
                  </div>
                </button>
              </div>

              {/* Format-Specific Settings */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {exportFormat === 'pdf' ? (
                  <>
                    <div>
                      <Label className="mb-1 block text-xs">ขนาดกระดาษ</Label>
                      <Select value={paperSize} onChange={(e) => setPaperSize(e.target.value as 'A4' | 'A3')}>
                        <option value="A4">A4</option>
                        <option value="A3">A3</option>
                      </Select>
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">แนวกระดาษ</Label>
                      <Select
                        value={orientation}
                        onChange={(e) => setOrientation(e.target.value as 'landscape' | 'portrait')}
                      >
                        <option value="landscape">แนวนอน (Landscape)</option>
                        <option value="portrait">แนวตั้ง (Portrait)</option>
                      </Select>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="col-span-2">
                      <Label className="mb-1 block text-xs">ความละเอียดภาพ (Resolution)</Label>
                      <Select
                        value={resolutionPreset}
                        onChange={(e) => setResolutionPreset(e.target.value as ResolutionPreset)}
                      >
                        {RESOLUTION_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </>
                )}

                <div>
                  <Label className="mb-1 block text-xs">ฟอนต์ภาษาไทย</Label>
                  <Select value={fontFamily} onChange={(e) => setFontFamily(e.target.value as 'Sarabun' | 'Kanit')}>
                    <option value="Sarabun">Sarabun (สารบรรณ)</option>
                    <option value="Kanit">Kanit (คณิต)</option>
                  </Select>
                </div>

                <div>
                  <Label className="mb-1 block text-xs">การจัดเรียงลำดับครู</Label>
                  <Select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as 'name' | 'code' | 'department')}
                  >
                    <option value="name">เรียงตามชื่อครู (ก-ฮ)</option>
                    <option value="code">เรียงตามรหัสครู</option>
                    <option value="department">เรียงตามกลุ่มสาระฯ</option>
                  </Select>
                </div>

                {exportFormat === 'png' && (
                  <div className="col-span-2">
                    <Label className="mb-1 block text-xs">รูปแบบการส่งออก PNG (1 รูป หรือ หลายรูป)</Label>
                    <Select
                      value={pngPackageMode}
                      onChange={(e) => setPngPackageMode(e.target.value as 'single' | 'folder' | 'zip')}
                    >
                      <option value="single">ส่งออกเป็น 1 รูป (ไฟล์ PNG เดียว — 1 ครู หรือรวมทุกคน)</option>
                      <option value="folder">ส่งออกหลายรูป แยกไฟล์ในโฟลเดอร์ (1 ครูต่อ 1 ไฟล์ PNG)</option>
                      <option value="zip">ส่งออกหลายรูป รวมเป็น ZIP ไฟล์เดียว (.zip)</option>
                    </Select>
                  </div>
                )}
              </div>

              {/* Custom Resolution Inputs */}
              {exportFormat === 'png' && resolutionPreset === 'custom' && (
                <div className="grid grid-cols-2 gap-3 rounded-lg border bg-slate-50 p-3">
                  <div>
                    <Label className="mb-1 block text-xs">ความกว้าง (px)</Label>
                    <Input
                      type="number"
                      min={800}
                      max={6000}
                      value={customWidth}
                      onChange={(e) => setCustomWidth(Number(e.target.value))}
                    />
                  </div>
                  <div>
                    <Label className="mb-1 block text-xs">ความสูง (px)</Label>
                    <Input
                      type="number"
                      min={600}
                      max={6000}
                      value={customHeight}
                      onChange={(e) => setCustomHeight(Number(e.target.value))}
                    />
                  </div>
                </div>
              )}

              {/* Progress & Export Action */}
              <div className="space-y-3 rounded-xl border bg-slate-50/80 p-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700">{progress.message}</span>
                  <span className="font-mono font-semibold text-blue-700">{progress.percent}%</span>
                </div>
                <Progress value={progress.percent} className="h-2" />

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="text-xs text-muted-foreground">
                    {exportFormat === 'pdf'
                      ? `จะสร้าง PDF รวม ${selectedTeachersSorted.length} หน้า (${paperSize} ${orientation === 'landscape' ? 'แนวนอน' : 'แนวตั้ง'})`
                      : pngPackageMode === 'single'
                        ? `จะสร้างไฟล์ภาพ PNG 1 รูป (${selectedTeachersSorted.length} ท่าน • ${targetDims.w}×${targetDims.h} px)`
                        : `จะสร้างภาพ PNG ${selectedTeachersSorted.length} ไฟล์ ขนาด ${targetDims.w}×${targetDims.h} px`}
                  </div>
                  <Button
                    onClick={handleExport}
                    disabled={exporting || selectedTeachersSorted.length === 0}
                    className="bg-blue-600 hover:bg-blue-700"
                  >
                    {exportFormat === 'pdf' ? (
                      <FileDown className="h-4 w-4" />
                    ) : pngPackageMode === 'zip' ? (
                      <FolderArchive className="h-4 w-4" />
                    ) : (
                      <ImageIcon className="h-4 w-4" />
                    )}
                    {exporting
                      ? 'กำลังส่งออก...'
                      : exportFormat === 'pdf'
                        ? `Export PDF (${selectedTeachersSorted.length} ท่าน)`
                        : pngPackageMode === 'single'
                          ? `Export PNG 1 รูป (${selectedTeachersSorted.length} ท่าน)`
                          : pngPackageMode === 'zip'
                            ? `Export PNG ZIP (${selectedTeachersSorted.length} ไฟล์)`
                            : `Export PNG หลายรูป (${selectedTeachersSorted.length} ไฟล์)`}
                  </Button>
                </div>
              </div>

              {/* Completed Banner with Open Folder Button */}
              {lastExport && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-sm text-emerald-900">
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
                    <div className="min-w-0">
                      <p className="font-semibold">{lastExport.summary}</p>
                      <p className="truncate text-xs text-emerald-800">{lastExport.path}</p>
                    </div>
                  </div>
                  <Button size="sm" variant="outline" className="bg-white" onClick={handleOpenSavedLocation}>
                    <FolderOpen className="h-4 w-4 text-emerald-600" />
                    เปิดโฟลเดอร์ที่บันทึกไฟล์
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* LIVE PREVIEW CARD */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-blue-600" />
                <CardTitle className="text-sm">ตัวอย่างก่อนบันทึก (Preview)</CardTitle>
              </div>
              {selectedTeachersSorted.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    disabled={safePreviewIdx <= 0}
                    onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <span className="min-w-[140px] truncate text-center text-xs font-semibold text-slate-700">
                    {safePreviewIdx + 1}/{selectedTeachersSorted.length}:{' '}
                    {previewTeacher
                      ? `${previewTeacher.prefix}${previewTeacher.firstName} ${previewTeacher.lastName}`
                      : '-'}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="h-7 w-7"
                    disabled={safePreviewIdx >= selectedTeachersSorted.length - 1}
                    onClick={() => setPreviewIdx((i) => Math.min(selectedTeachersSorted.length - 1, i + 1))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {previewUrl ? (
                <div className="overflow-hidden rounded-lg border bg-slate-100 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewUrl}
                    alt="Timetable Export Preview"
                    className="mx-auto max-h-[380px] w-auto rounded border bg-white shadow-xs"
                  />
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  เลือกครูอย่างน้อย 1 ท่านเพื่อแสดงตัวอย่างตารางสอน
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
