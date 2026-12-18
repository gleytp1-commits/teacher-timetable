'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  BookOpen,
  School,
  Clock,
  CalendarRange,
  BarChart3,
  Printer,
  FileSpreadsheet,
  DatabaseBackup,
  Settings,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  Download,
  RotateCw,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightOpen,
  Wand2,
  FileDown,
  UserCheck,
  Upload,
  Search,
  Plus,
  Minus,
  Square,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { RightInspectorPanel } from '@/components/layout/RightInspectorPanel';
import { getElectronAPI, unwrap } from '@/lib/api';
import type {
  AcademicYear,
  AppSettings,
  Classroom,
  Semester,
  Subject,
  Teacher,
  TeachingAssignment,
  TimeSlot,
  TimetableEntry,
  UpdateStatus,
  WorkloadItem,
} from '@/types/timetable';

import { DashboardModule } from '@/components/modules/DashboardModule';
import { TimetableModule } from '@/components/modules/TimetableModule';
import { AutoGeneratorModule } from '@/components/modules/AutoGeneratorModule';
import { BulkExportModule } from '@/components/modules/BulkExportModule';
import { SubstituteModule } from '@/components/modules/SubstituteModule';
import { ExcelImportModule } from '@/components/modules/ExcelImportModule';
import { TeachersModule } from '@/components/modules/TeachersModule';
import { SubjectsModule } from '@/components/modules/SubjectsModule';
import { ClassroomsModule } from '@/components/modules/ClassroomsModule';
import { TimeSlotsModule } from '@/components/modules/TimeSlotsModule';
import { AcademicYearsModule } from '@/components/modules/AcademicYearsModule';
import { WorkloadReportModule } from '@/components/modules/WorkloadReportModule';
import { BackupRestoreModule } from '@/components/modules/BackupRestoreModule';
import { SettingsModule } from '@/components/modules/SettingsModule';
import { UpdateModule } from '@/components/modules/UpdateModule';

type NavTab =
  | 'dashboard'
  | 'timetable'
  | 'autogenerate'
  | 'substitutes'
  | 'bulkexport'
  | 'excelimport'
  | 'teachers'
  | 'subjects'
  | 'classrooms'
  | 'timeslots'
  | 'years'
  | 'workload'
  | 'backup'
  | 'settings'
  | 'updates';

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;
  iosColor: string;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, group: 'หลัก', iosColor: '#007AFF' },
  { id: 'timetable', label: 'ตารางสอน', icon: CalendarDays, group: 'หลัก', iosColor: '#FF3B30' },
  { id: 'autogenerate', label: 'จัดตารางอัตโนมัติ', icon: Wand2, group: 'หลัก', iosColor: '#AF52DE' },
  { id: 'substitutes', label: 'จัดครูสอนแทน', icon: UserCheck, group: 'หลัก', iosColor: '#34C759' },
  { id: 'bulkexport', label: 'ส่งออก PDF / PNG รวม', icon: FileDown, group: 'หลัก', iosColor: '#5856D6' },
  { id: 'workload', label: 'รายงานภาระงานสอน', icon: BarChart3, group: 'หลัก', iosColor: '#FF9500' },
  { id: 'excelimport', label: 'นำเข้าจาก Excel', icon: Upload, group: 'ข้อมูลพื้นฐาน', iosColor: '#30B0C7' },
  { id: 'teachers', label: 'จัดการครู', icon: Users, group: 'ข้อมูลพื้นฐาน', iosColor: '#007AFF' },
  { id: 'subjects', label: 'จัดการรายวิชา', icon: BookOpen, group: 'ข้อมูลพื้นฐาน', iosColor: '#FF2D55' },
  { id: 'classrooms', label: 'จัดการห้องเรียน', icon: School, group: 'ข้อมูลพื้นฐาน', iosColor: '#5856D6' },
  { id: 'timeslots', label: 'จัดการเวลาเรียน', icon: Clock, group: 'ข้อมูลพื้นฐาน', iosColor: '#FF9500' },
  { id: 'years', label: 'จัดการปีการศึกษา', icon: CalendarRange, group: 'ข้อมูลพื้นฐาน', iosColor: '#34C759' },
  { id: 'backup', label: 'สำรองและกู้คืนข้อมูล', icon: DatabaseBackup, group: 'ระบบ', iosColor: '#32ADE6' },
  { id: 'settings', label: 'ตั้งค่าโปรแกรม', icon: Settings, group: 'ระบบ', iosColor: '#8E8E93' },
  { id: 'updates', label: 'ตรวจสอบเวอร์ชัน', icon: RefreshCw, group: 'ระบบ', iosColor: '#007AFF' },
];

const defaultSettings: AppSettings = {
  schoolName: 'โรงเรียนสาธิตพัฒนาการ',
  schoolAddress: '',
  directorName: '',
  academicHeadName: '',
  workingDays: [1, 2, 3, 4, 5],
  autoCheckUpdate: true,
  githubOwner: 'gleytp1-commits',
  githubRepo: 'teacher-timetable',
};

export default function TeacherTimetableApp() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(268);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(330);
  const [navSearch, setNavSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [dbPath, setDbPath] = useState('');

  // Data state
  const [settings, setSettings] = useState<AppSettings>(defaultSettings);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [timeSlots, setTimeSlots] = useState<TimeSlot[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [entries, setEntries] = useState<TimetableEntry[]>([]);
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]);
  const [workload, setWorkload] = useState<WorkloadItem[]>([]);

  // Updater status
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({
    state: 'idle',
    currentVersion: '1.0.5',
  });
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [postUpdateNotice, setPostUpdateNotice] = useState<{ type: 'success' | 'rollback'; text: string } | null>(null);

  // Toast notification
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      const api = getElectronAPI();
      const [info, cfg, tList, sList, cList, slotList, yList, semList] = await Promise.all([
        unwrap(api.getAppInfo()),
        unwrap(api.getSettings()),
        unwrap(api.getTeachers()),
        unwrap(api.getSubjects()),
        unwrap(api.getClassrooms()),
        unwrap(api.getTimeSlots()),
        unwrap(api.getAcademicYears()),
        unwrap(api.getSemesters()),
      ]);

      setAppVersion(info.version);
      setDbPath(info.dbPath);
      setSettings(cfg);
      setTeachers(tList);
      setSubjects(sList);
      setClassrooms(cList);
      setTimeSlots(slotList);
      setAcademicYears(yList);
      setSemesters(semList);

      const actYear = yList.find((y) => y.isActive) || yList[0];
      const actSem =
        semList.find((s) => s.isActive && (!actYear || s.academicYearId === actYear.id)) ||
        semList.find((s) => s.academicYearId === actYear?.id);

      const filters = {
        academicYearId: actYear?.id,
        semesterId: actSem?.id,
      };

      const [ttEntries, wlReport, assignList] = await Promise.all([
        unwrap(api.getTimetable(filters)),
        unwrap(api.getWorkloadReport(filters)),
        unwrap(api.getTeachingAssignments(filters)),
      ]);
      setEntries(ttEntries);
      setWorkload(wlReport);
      setAssignments(assignList);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลจากฐานข้อมูลได้', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('teacher-timetable:sidebar-collapsed');
      if (saved === 'true') setSidebarCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('teacher-timetable:sidebar-collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  useEffect(() => {
    loadAllData();
    if (typeof window !== 'undefined' && window.electronAPI) {
      window.electronAPI.getUpdateStatus().then((res) => {
        if (res.success && res.data) setUpdateStatus(res.data);
      });
      window.electronAPI.getAboutInfo().then((res) => {
        if (res.success && res.data) {
          if (res.data.lastRollbackMessage) {
            setPostUpdateNotice({ type: 'rollback', text: res.data.lastRollbackMessage });
          } else if (res.data.pendingUpdateSuccessVersion) {
            setPostUpdateNotice({
              type: 'success',
              text: `อัปเดตโปรแกรมเป็นเวอร์ชัน v${res.data.pendingUpdateSuccessVersion} เรียบร้อยแล้ว ข้อมูลเดิมทั้งหมดถูกเก็บรักษาไว้ครบถ้วน`,
            });
          }
        }
      });
      const unsub = window.electronAPI.onUpdateStatus((status) => {
        setUpdateStatus(status);
        if (status.state === 'available') {
          setUpdateBannerDismissed(false);
          notify(`พบอัปเดตเวอร์ชันใหม่ v${status.availableVersion}`, 'success');
        }
      });
      return unsub;
    }
  }, [loadAllData, notify]);

  const activeYear = academicYears.find((y) => y.isActive) || academicYears[0];
  const activeSemester =
    semesters.find((s) => s.isActive && (!activeYear || s.academicYearId === activeYear.id)) ||
    semesters.find((s) => s.academicYearId === activeYear?.id);

  async function handleExportExcel(extra?: { teacherId?: number; classroomId?: number; title?: string }) {
    try {
      const res = await unwrap(
        getElectronAPI().exportExcel({
          academicYearId: activeYear?.id,
          semesterId: activeSemester?.id,
          ...extra,
        })
      );
      notify(`ส่งออกไฟล์ Excel สำเร็จ: ${res.filePath}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ส่งออก Excel ไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) notify(msg, 'error');
    }
  }

  async function handleExportPdf() {
    try {
      const res = await unwrap(getElectronAPI().exportPdf({ landscape: true }));
      notify(`บันทึกไฟล์ PDF สำเร็จ: ${res.filePath}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึก PDF ไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) notify(msg, 'error');
    }
  }

  async function handlePrint() {
    try {
      await unwrap(getElectronAPI().printCurrentView());
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ไม่สามารถพิมพ์ได้', 'error');
    }
  }

  const startResizeSidebar = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(210, Math.min(340, startW + (ev.clientX - startX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [sidebarWidth]);

  const startResizeInspector = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = inspectorWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(260, Math.min(420, startW - (ev.clientX - startX)));
      setInspectorWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [inspectorWidth]);

  const groups = ['หลัก', 'ข้อมูลพื้นฐาน', 'ระบบ'];
  const navQuery = navSearch.trim().toLowerCase();

  return (
    <div className="dev-dark flex h-screen flex-col overflow-hidden bg-[#0D0F12] text-[#F8FAFC]">
      {/* Custom Frameless Window Title Bar (Windows 10/11 & macOS style) */}
      <div className="no-print titlebar-drag flex h-9 shrink-0 select-none items-center justify-between border-b border-[#292D35] bg-[#0D0F12] pl-3">
        <div className="flex items-center gap-2.5 text-xs">
          <div className="flex h-5 w-5 items-center justify-center rounded-md bg-[#0EA5E9]/15 text-[#0EA5E9]">
            <GraduationCap className="h-3.5 w-3.5" />
          </div>
          <span className="font-semibold tracking-tight text-[#F8FAFC]">Teacher Timetable</span>
          <span className="rounded border border-[#292D35] bg-[#141619] px-1.5 py-0.2 font-mono text-[10px] text-[#94A3B8]">
            v{appVersion}
          </span>
          {activeYear && activeSemester && (
            <span className="hidden rounded border border-[#292D35] bg-[#171A1F] px-2 py-0.2 text-[11px] text-[#94A3B8] sm:inline">
              {activeSemester.name} / {activeYear.year}
            </span>
          )}
        </div>

        <div className="hidden truncate text-[11px] font-medium text-[#64748B] md:block">
          {settings.schoolName} — {NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Dashboard'}
        </div>

        <div className="titlebar-no-drag flex h-full items-center">
          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            title={inspectorOpen ? 'ซ่อน Right Inspector' : 'เปิด Right Inspector'}
            className={`mr-1 flex h-6 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition ${
              inspectorOpen
                ? 'border-[#0EA5E9]/40 bg-[#0EA5E9]/15 text-[#38BDF8]'
                : 'border-[#292D35] bg-[#141619] text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <PanelRightOpen className="h-3 w-3" />
            <span className="hidden sm:inline">Inspector</span>
          </button>

          <button
            type="button"
            onClick={() => window.electronAPI?.windowMinimize?.()}
            className="flex h-full w-11 items-center justify-center text-[#94A3B8] transition hover:bg-[#1D2128] hover:text-[#F8FAFC]"
            title="ย่อหน้าต่าง"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => window.electronAPI?.windowToggleMaximize?.()}
            className="flex h-full w-11 items-center justify-center text-[#94A3B8] transition hover:bg-[#1D2128] hover:text-[#F8FAFC]"
            title="ขยายเต็มหน้าจอ"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => window.electronAPI?.windowClose?.()}
            className="flex h-full w-11 items-center justify-center text-[#94A3B8] transition hover:bg-[#EF4444] hover:text-white"
            title="ปิดโปรแกรม"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3-Column Developer Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
      {/* LEFT SIDEBAR (#141619) */}
      <aside
        style={{ width: sidebarCollapsed ? 68 : sidebarWidth }}
        className="no-print flex shrink-0 flex-col border-r border-[#292D35] bg-[#141619]"
      >
        <div
          className={`flex items-center border-b border-[#292D35] py-3 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3.5'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {settings.schoolLogo ? (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#292D35] bg-[#1D2128] p-0.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={settings.schoolLogo} alt="โลโก้โรงเรียน" className="h-full w-full object-contain" />
              </div>
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#0EA5E9]/30 bg-[#0EA5E9]/15 text-[#0EA5E9]">
                <GraduationCap className="h-4 w-4" />
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <h1 className="truncate text-[13px] font-semibold text-[#F8FAFC]">{settings.schoolName}</h1>
                <p className="truncate font-mono text-[10px] text-[#64748B]">Offline SQLite • v{appVersion}</p>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="ย่อแถบเมนูด้านซ้าย"
              className="rounded-md p-1 text-[#64748B] transition hover:bg-[#1D2128] hover:text-[#F8FAFC]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Quick Create Action + Search Bar */}
        {!sidebarCollapsed && (
          <div className="space-y-2 border-b border-[#292D35] p-3">
            <Button
              size="sm"
              className="h-8 w-full justify-center bg-[#0EA5E9] text-xs font-semibold text-white hover:bg-[#0284C7]"
              onClick={() => setActiveTab('autogenerate')}
            >
              <Plus className="h-3.5 w-3.5" />
              จัดตารางเรียนอัตโนมัติ
            </Button>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#64748B]" />
              <Input
                placeholder="ค้นหาเมนู..."
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                className="h-7.5 bg-[#0D0F12] pl-8 text-xs"
              />
            </div>
          </div>
        )}

        <nav className={`flex-1 space-y-4 overflow-y-auto py-3 ${sidebarCollapsed ? 'px-2' : 'px-2.5'}`}>
          {groups.map((groupName, gIdx) => {
            const items = NAV_ITEMS.filter(
              (i) => i.group === groupName && (!navQuery || i.label.toLowerCase().includes(navQuery))
            );
            if (items.length === 0) return null;
            return (
            <div key={groupName}>
              {sidebarCollapsed ? (
                gIdx > 0 && <div className="mx-2 mb-2.5 border-t border-[#292D35]" />
              ) : (
                <p className="mb-1 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  {groupName}
                </p>
              )}
              <div className="space-y-0.5">
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const showUpdateDot =
                    item.id === 'updates' &&
                    (updateStatus.state === 'available' || updateStatus.state === 'downloaded');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      title={item.label}
                      className={`relative flex w-full items-center rounded-lg text-[13px] font-medium transition-colors ${
                        sidebarCollapsed
                          ? 'justify-center px-0 py-2'
                          : 'justify-between px-2.5 py-1.5'
                      } ${
                        active
                          ? 'bg-[#1D2128] text-[#F8FAFC] ring-1 ring-[#292D35]'
                          : 'text-[#94A3B8] hover:bg-[#1D2128]/70 hover:text-[#F8FAFC]'
                      }`}
                    >
                      {active && !sidebarCollapsed && (
                        <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#0EA5E9]" />
                      )}
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${active ? 'text-[#0EA5E9]' : 'text-[#64748B]'}`}
                        />
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {showUpdateDot && (
                        <span
                          className={`h-2 w-2 rounded-full bg-[#22C55E] ${
                            sidebarCollapsed ? 'absolute right-2 top-1.5' : ''
                          }`}
                          title="มีเวอร์ชันใหม่"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })}

          {/* Quick Project / Classrooms List */}
          {!sidebarCollapsed && classrooms.length > 0 && !navQuery && (
            <div className="border-t border-[#292D35] pt-3">
              <div className="mb-1 flex items-center justify-between px-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  ห้องเรียน ({classrooms.length})
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('classrooms')}
                  className="text-[10px] text-[#0EA5E9] hover:underline"
                >
                  จัดการ
                </button>
              </div>
              <div className="space-y-0.5">
                {classrooms.slice(0, 6).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveTab('timetable')}
                    className="flex w-full items-center justify-between rounded-md px-2.5 py-1 text-xs text-[#94A3B8] transition hover:bg-[#1D2128] hover:text-[#F8FAFC]"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#8B5CF6]" />
                      ห้อง {c.name}
                    </span>
                    <span className="font-mono text-[10px] text-[#64748B]">
                      {entries.filter((e) => e.classroomId === c.id).length}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </nav>

        {/* Sidebar Footer: Quick Export */}
        <div className="border-t border-[#292D35] bg-[#0D0F12]/60 p-2.5">
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9"
                title="พิมพ์ PDF"
                onClick={() => {
                  setActiveTab('timetable');
                  setTimeout(handleExportPdf, 150);
                }}
              >
                <Printer className="h-4 w-4 text-rose-600" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9"
                title="ส่งออก Excel"
                onClick={() => handleExportExcel()}
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => {
                  setActiveTab('timetable');
                  setTimeout(handleExportPdf, 150);
                }}
              >
                <Printer className="h-3.5 w-3.5 text-rose-600" />
                พิมพ์ PDF
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-xs"
                onClick={() => handleExportExcel()}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Excel
              </Button>
            </div>
          )}
        </div>
      </aside>

      {/* Left Sidebar Resize Handle */}
      {!sidebarCollapsed && (
        <div
          onMouseDown={startResizeSidebar}
          className="no-print w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-[#0EA5E9]/60"
          title="ลากเพื่อปรับความกว้าง Sidebar"
        />
      )}

      {/* CENTER WORKSPACE (#171A1F) */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[#171A1F]">
        {/* Workspace Toolbar Header */}
        <header className="no-print flex h-11 shrink-0 items-center justify-between border-b border-[#292D35] bg-[#141619]/90 px-5">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-md text-[#94A3B8] hover:bg-[#232832] hover:text-[#F8FAFC]"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'ขยายแถบเมนูด้านซ้าย' : 'ย่อแถบเมนูด้านซ้าย'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-[#0EA5E9]" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
            <h2 className="text-sm font-semibold tracking-tight text-[#F8FAFC]">
              {NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Dashboard'}
            </h2>
            {activeYear && activeSemester && (
              <Badge variant="secondary" className="text-[11px]">
                {activeSemester.name} / {activeYear.year}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
            {(updateStatus.state === 'available' || updateStatus.state === 'downloaded') && (
              <Button size="sm" variant="default" className="h-7 text-xs" onClick={() => setActiveTab('updates')}>
                มีอัปเดต v{updateStatus.availableVersion}
              </Button>
            )}
          </div>
        </header>

        {/* Post-Update Success or Rollback Notice */}
        {postUpdateNotice && (
          <div
            className={`no-print flex items-center justify-between gap-3 border-b px-6 py-2.5 text-sm ${
              postUpdateNotice.type === 'rollback'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2 font-medium">
              {postUpdateNotice.type === 'rollback' ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              )}
              <span>{postUpdateNotice.text}</span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() => {
                setPostUpdateNotice(null);
                window.electronAPI?.acknowledgeUpdateBanner().catch(() => {});
              }}
            >
              รับทราบ
            </Button>
          </div>
        )}

        {/* Global Auto-Update Banner (visible on any page when update is available/downloading/downloaded) */}
        {!updateBannerDismissed &&
          (updateStatus.state === 'available' ||
            updateStatus.state === 'downloading' ||
            updateStatus.state === 'downloaded') && (
          <div className="no-print border-b border-blue-200 bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-2.5 text-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-sm">
                <Sparkles className="h-4 w-4 shrink-0 text-amber-300" />
                {updateStatus.state === 'available' && (
                  <span>
                    พบเวอร์ชันใหม่ <strong>v{updateStatus.availableVersion}</strong> พร้อมให้อัปเดต
                  </span>
                )}
                {updateStatus.state === 'downloading' && (
                  <div className="flex items-center gap-3">
                    <span>กำลังดาวน์โหลด v{updateStatus.availableVersion} ({updateStatus.progressPercent ?? 0}%)</span>
                    <Progress
                      value={updateStatus.progressPercent ?? 0}
                      className="h-2 w-36 bg-white/25"
                      indicatorClassName="bg-amber-300"
                    />
                  </div>
                )}
                {updateStatus.state === 'downloaded' && (
                  <span>
                    ดาวน์โหลด <strong>v{updateStatus.availableVersion}</strong> เสร็จแล้ว (ระบบจะสำรองฐานข้อมูลอัตโนมัติก่อนติดตั้ง)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {updateStatus.state === 'available' && (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs text-white hover:bg-white/15 hover:text-white"
                      onClick={() => setActiveTab('updates')}
                    >
                      ดูรายละเอียด
                    </Button>
                    <Button
                      size="sm"
                      className="h-7 bg-white text-xs font-semibold text-blue-700 hover:bg-blue-50"
                      onClick={async () => {
                        try {
                          await unwrap(getElectronAPI().downloadUpdate());
                        } catch (err) {
                          notify(err instanceof Error ? err.message : 'ดาวน์โหลดไม่สำเร็จ', 'error');
                        }
                      }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      ดาวน์โหลดอัปเดต
                    </Button>
                  </>
                )}
                {updateStatus.state === 'downloaded' && (
                  <Button
                    size="sm"
                    className="h-7 bg-emerald-400 text-xs font-bold text-emerald-950 hover:bg-emerald-300"
                    onClick={async () => {
                      try {
                        await unwrap(getElectronAPI().installUpdateAndRestart());
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'ติดตั้งไม่สำเร็จ', 'error');
                      }
                    }}
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    Install and Restart
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Workspace Content */}
        <main className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
              กำลังโหลดฐานข้อมูลตารางสอน...
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardModule
                  settings={settings}
                  activeYear={activeYear}
                  activeSemester={activeSemester}
                  teachers={teachers}
                  subjects={subjects}
                  classrooms={classrooms}
                  timeSlots={timeSlots}
                  entries={entries}
                  workload={workload}
                  onNavigate={(tab) => setActiveTab(tab as NavTab)}
                  onExportExcel={() => handleExportExcel()}
                  onExportPdf={() => {
                    setActiveTab('timetable');
                    setTimeout(handleExportPdf, 150);
                  }}
                />
              )}

              {activeTab === 'timetable' && (
                <TimetableModule
                  settings={settings}
                  activeYear={activeYear}
                  activeSemester={activeSemester}
                  teachers={teachers}
                  subjects={subjects}
                  classrooms={classrooms}
                  timeSlots={timeSlots}
                  entries={entries}
                  onRefresh={loadAllData}
                  onNotify={notify}
                  onExportExcel={(f) => handleExportExcel(f)}
                  onExportPdf={handleExportPdf}
                  onPrint={handlePrint}
                  onOpenAutoGenerator={() => setActiveTab('autogenerate')}
                />
              )}

              {activeTab === 'autogenerate' && (
                <AutoGeneratorModule
                  settings={settings}
                  activeYear={activeYear}
                  activeSemester={activeSemester}
                  teachers={teachers}
                  subjects={subjects}
                  classrooms={classrooms}
                  timeSlots={timeSlots}
                  entries={entries}
                  assignments={assignments}
                  onRefresh={loadAllData}
                  onNotify={notify}
                  onNavigateTimetable={() => setActiveTab('timetable')}
                />
              )}

              {activeTab === 'substitutes' && (
                <SubstituteModule
                  activeYear={activeYear}
                  activeSemester={activeSemester}
                  teachers={teachers}
                  onNotify={notify}
                />
              )}

              {activeTab === 'bulkexport' && (
                <BulkExportModule
                  settings={settings}
                  activeYear={activeYear}
                  activeSemester={activeSemester}
                  teachers={teachers}
                  classrooms={classrooms}
                  timeSlots={timeSlots}
                  entries={entries}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}

              {activeTab === 'excelimport' && (
                <ExcelImportModule
                  activeYear={activeYear}
                  activeSemester={activeSemester}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}

              {activeTab === 'teachers' && (
                <TeachersModule
                  teachers={teachers}
                  subjects={subjects}
                  timeSlots={timeSlots}
                  workingDays={settings.workingDays}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}

              {activeTab === 'subjects' && (
                <SubjectsModule subjects={subjects} onRefresh={loadAllData} onNotify={notify} />
              )}

              {activeTab === 'classrooms' && (
                <ClassroomsModule
                  classrooms={classrooms}
                  teachers={teachers}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}

              {activeTab === 'timeslots' && (
                <TimeSlotsModule timeSlots={timeSlots} onRefresh={loadAllData} onNotify={notify} />
              )}

              {activeTab === 'years' && (
                <AcademicYearsModule
                  academicYears={academicYears}
                  semesters={semesters}
                  onRefresh={loadAllData}
                  onNotify={notify}
                />
              )}

              {activeTab === 'workload' && (
                <WorkloadReportModule
                  settings={settings}
                  activeYear={activeYear}
                  activeSemester={activeSemester}
                  workload={workload}
                  onExportExcel={() => handleExportExcel()}
                  onExportPdf={handleExportPdf}
                  onPrint={handlePrint}
                />
              )}

              {activeTab === 'backup' && (
                <BackupRestoreModule dbPath={dbPath} onRefreshAll={loadAllData} onNotify={notify} />
              )}

              {activeTab === 'settings' && (
                <SettingsModule settings={settings} onRefresh={loadAllData} onNotify={notify} />
              )}

              {activeTab === 'updates' && (
                <UpdateModule
                  status={updateStatus}
                  appVersion={appVersion}
                  schoolLogo={settings.schoolLogo}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* RIGHT INSPECTOR RESIZE HANDLE & PANEL */}
      {inspectorOpen && (
        <>
          <div
            onMouseDown={startResizeInspector}
            className="no-print w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-[#0EA5E9]/60"
            title="ลากเพื่อปรับความกว้าง Inspector"
          />
          <RightInspectorPanel
            width={inspectorWidth}
            activeYear={activeYear}
            activeSemester={activeSemester}
            appVersion={appVersion}
            classrooms={classrooms}
            teachers={teachers}
            subjects={subjects}
            entries={entries}
            onClose={() => setInspectorOpen(false)}
            onNavigateTab={(tab) => setActiveTab(tab as NavTab)}
          />
        </>
      )}
      </div>

      {/* Developer Dark Toast Notification */}
      {toast && (
        <div
          className={`no-print fixed bottom-4 right-4 z-50 flex items-center gap-2.5 rounded-lg border px-4 py-2.5 text-xs font-medium text-[#F8FAFC] shadow-2xl ${
            toast.type === 'error'
              ? 'border-[#EF4444]/40 bg-[#1D2128]'
              : 'border-[#22C55E]/40 bg-[#1D2128]'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-[#EF4444]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
