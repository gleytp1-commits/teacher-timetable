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
  Wand2,
  FileDown,
  UserCheck,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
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

  const groups = ['หลัก', 'ข้อมูลพื้นฐาน', 'ระบบ'];

  return (
    <div className="flex min-h-screen bg-[#F2F2F7] text-[#1C1C1E]">
      {/* Apple iOS / iPadOS Translucent Sidebar */}
      <aside
        className={`no-print ios-glass flex shrink-0 flex-col border-r border-black/[0.06] transition-all duration-200 ${
          sidebarCollapsed ? 'w-[74px]' : 'w-[264px]'
        }`}
      >
        <div
          className={`flex items-center border-b border-black/[0.06] py-4 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-4'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            {settings.schoolLogo ? (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[13px] border border-black/[0.06] bg-white p-1 shadow-[0_2px_8px_rgba(0,0,0,0.06)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={settings.schoolLogo} alt="โลโก้โรงเรียน" className="h-full w-full object-contain" />
              </div>
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[13px] bg-gradient-to-br from-[#0A84FF] to-[#007AFF] text-white shadow-[0_4px_12px_rgba(0,122,255,0.3)]">
                <GraduationCap className="h-6 w-6" />
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <h1 className="truncate text-[14px] font-bold tracking-tight text-[#1C1C1E]">Teacher Timetable</h1>
                <p className="truncate text-[11px] font-medium text-[#8E8E93]">v{appVersion} • iOS Theme</p>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              title="ย่อแถบเมนูด้านซ้าย"
              className="rounded-xl p-1.5 text-[#8E8E93] transition hover:bg-black/[0.05] hover:text-[#1C1C1E]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className={`flex-1 space-y-4 overflow-y-auto py-4 ${sidebarCollapsed ? 'px-2' : 'px-3'}`}>
          {groups.map((groupName, gIdx) => (
            <div key={groupName}>
              {sidebarCollapsed ? (
                gIdx > 0 && <div className="mx-2 mb-3 border-t border-black/[0.06]" />
              ) : (
                <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-[#8E8E93]">
                  {groupName}
                </p>
              )}
              <div className="space-y-1">
                {NAV_ITEMS.filter((i) => i.group === groupName).map((item) => {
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
                      className={`relative flex w-full items-center rounded-xl text-[13.5px] font-medium transition-all duration-150 active:scale-[0.98] ${
                        sidebarCollapsed
                          ? 'justify-center px-0 py-2'
                          : 'justify-between px-2.5 py-2'
                      } ${
                        active
                          ? 'bg-[#007AFF] font-semibold text-white shadow-[0_3px_10px_rgba(0,122,255,0.28)]'
                          : 'text-[#1C1C1E]/80 hover:bg-black/[0.045] hover:text-[#1C1C1E]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <span
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] transition-colors"
                          style={{
                            backgroundColor: active ? 'rgba(255,255,255,0.22)' : item.iosColor,
                            color: '#ffffff',
                          }}
                        >
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {showUpdateDot && (
                        <span
                          className={`h-2.5 w-2.5 rounded-full bg-[#34C759] ring-2 ring-white ${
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
          ))}
        </nav>

        {/* Quick Export Actions in Sidebar Footer */}
        <div className="border-t border-black/[0.06] bg-white/50 p-2.5">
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

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* iOS Sticky Frosted Navigation Bar */}
        <header className="no-print ios-glass-bar sticky top-0 z-20 flex items-center justify-between border-b border-black/[0.06] px-6 py-3">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'ขยายแถบเมนูด้านซ้าย' : 'ย่อแถบเมนูด้านซ้าย'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-blue-600" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
            <h2 className="text-base font-bold text-slate-900">
              {NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Dashboard'}
            </h2>
            {activeYear && activeSemester && (
              <Badge variant="secondary" className="text-xs">
                {activeSemester.name} / {activeYear.year}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="hidden sm:inline">{settings.schoolName}</span>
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
        <main className="flex-1 p-6">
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

      {/* iOS Dynamic Island Floating Toast */}
      {toast && (
        <div
          className={`no-print fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-full px-4 py-2.5 text-sm font-medium text-white shadow-[0_12px_36px_rgba(0,0,0,0.28)] backdrop-blur-2xl ${
            toast.type === 'error' ? 'bg-[#FF3B30]/95' : 'bg-[#1C1C1E]/92'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-white" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34C759]" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
