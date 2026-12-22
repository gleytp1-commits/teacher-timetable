'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { flushSync } from 'react-dom';
import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  ChevronDown,
  Minus,
  X,
  Sun,
  Moon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { RightInspectorPanel } from '@/components/layout/RightInspectorPanel';
import { getDesktopAPI, unwrap } from '@/lib/api';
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
  color: string;
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: string;

}[] = [
  { id: 'dashboard', label: 'ภาพรวม', icon: LayoutDashboard, color: '#007aff', group: 'หลัก' },
  { id: 'timetable', label: 'ตารางสอน', icon: CalendarDays, color: '#ff375f', group: 'หลัก' },
  { id: 'autogenerate', label: 'จัดตารางอัตโนมัติ', icon: Wand2, color: '#9651df', group: 'งานสอน' },
  { id: 'substitutes', label: 'จัดครูสอนแทน', icon: UserCheck, color: '#18ad60', group: 'งานสอน' },
  { id: 'bulkexport', label: 'ส่งออก PDF / PNG รวม', icon: FileDown, color: '#008cbe', group: 'จัดการไฟล์' },
  { id: 'workload', label: 'รายงานภาระงานสอน', icon: BarChart3, color: '#ff8800', group: 'งานสอน' },
  { id: 'excelimport', label: 'นำเข้าจาก Excel', icon: Upload, color: '#13a567', group: 'จัดการไฟล์' },
  { id: 'teachers', label: 'จัดการครู', icon: Users, color: '#007aff', group: 'ข้อมูลพื้นฐาน' },
  { id: 'subjects', label: 'จัดการรายวิชา', icon: BookOpen, color: '#ff9500', group: 'ข้อมูลพื้นฐาน' },
  { id: 'classrooms', label: 'จัดการห้องเรียน', icon: School, color: '#5856d6', group: 'ข้อมูลพื้นฐาน' },
  { id: 'timeslots', label: 'จัดการเวลาเรียน', icon: Clock, color: '#00a7b7', group: 'ข้อมูลพื้นฐาน' },
  { id: 'years', label: 'จัดการปีการศึกษา', icon: CalendarRange, color: '#ff375f', group: 'ข้อมูลพื้นฐาน' },
  { id: 'backup', label: 'สำรองและกู้คืนข้อมูล', icon: DatabaseBackup, color: '#3478f6', group: 'จัดการไฟล์' },
  { id: 'settings', label: 'ตั้งค่าโปรแกรม', icon: Settings, color: '#737480', group: 'ระบบ' },
  { id: 'updates', label: 'อัปเดตโปรแกรม', icon: RefreshCw, color: '#5856d6', group: 'ระบบ' },
];

const sectionHints: Partial<Record<NavTab,string>> = {
  teachers:'ค้นหาครู กำหนดวิชาที่สอนได้ และระบุช่วงเวลาที่ไม่ว่าง',
  subjects:'จัดกลุ่มรายวิชาและกำหนดจำนวนคาบต่อสัปดาห์',
  classrooms:'ดูระดับชั้นและครูประจำชั้นของแต่ละห้อง',
  timeslots:'จัดลำดับคาบเรียนและช่วงพักตลอดวัน',
  years:'เลือกภาคเรียนที่ใช้งาน หรือคัดลอกข้อมูลไปยังเทอมใหม่',
  substitutes:'เลือกครูที่ลาและวันที่ เพื่อหาครูว่างในแต่ละคาบ',
  autogenerate:'ตรวจงานที่มอบหมาย กำหนดเงื่อนไข แล้วดูตัวอย่างก่อนบันทึก',
  workload:'เปรียบเทียบจำนวนคาบของครูแต่ละคนกับเกณฑ์ที่กำหนด',
  bulkexport:'เลือกชุดตารางและรูปแบบไฟล์ แล้วตรวจตัวอย่างก่อนส่งออก',
  excelimport:'ดาวน์โหลดไฟล์ตัวอย่าง กรอกข้อมูล แล้วเลือกไฟล์เพื่อตรวจสอบ',
  backup:'เก็บสำเนาฐานข้อมูลและเลือกจุดที่ต้องการกู้คืน',
  settings:'จัดการข้อมูลโรงเรียน วันเรียน และการตั้งค่าระบบ',
  updates:'ดูเวอร์ชันที่ติดตั้งและติดตามการเปลี่ยนแปลงล่าสุด',
};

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

export default function DesktopRoot() {
  const [state, setState] = useState('loading');
  useEffect(() => {
    import('@/desktop').then(m => m.startDesktop()).then(() => setState('ready')).catch(error => setState(String(error)));
  }, []);
  if (state === 'ready') return <TeacherTimetableApp />;
  return <main className="p-8" data-tauri-drag-region>Teacher Timetable · {state === 'loading' ? 'Loading…' : state}
    {state !== 'loading' && <button className="m-4" onClick={() => location.reload()}>Retry</button>}
  </main>;
}

function TeacherTimetableApp() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.code !== 'KeyK' || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      flushSync(() => setSidebarCollapsed(false));
      searchRef.current?.focus();
      searchRef.current?.select();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
  const [navSearch, setNavSearch] = useState('');
  const [tip, setTip] = useState<{ label: string; y: number } | null>(null);
  const hideTip = () => setTip(null);
  function sidebarLabel(label: string) {
    const show = (button: HTMLButtonElement) => {
      const rect = button.getBoundingClientRect();
      setTip({ label, y: Math.max(24, Math.min(innerHeight - 24, rect.top + rect.height / 2)) });
    };
    return {
      'aria-label': label,
      onMouseEnter: (e: React.MouseEvent<HTMLButtonElement>) => show(e.currentTarget),
      onMouseLeave: hideTip,
      onFocus: (e: React.FocusEvent<HTMLButtonElement>) => {
        if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget);
      },
      onBlur: hideTip,
    };
  }
  useEffect(() => {
    setTip(null);
    const clear = () => setTip(null);
    window.addEventListener('resize', clear);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('resize', clear);
      window.removeEventListener('blur', clear);
    };
  }, [sidebarCollapsed, activeTab, navSearch]);
  const reduced = useReducedMotion();
  const [resizing, setResizing] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(240);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorWidth, setInspectorWidth] = useState(330);
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('light');
  const [loading, setLoading] = useState(true);
  const [appVersion, setAppVersion] = useState('');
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
  const [updateNotifyOpen, setUpdateNotifyOpen] = useState(false);
  const lastNotifiedUpdateKeyRef = useRef<string>('');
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
      const api = getDesktopAPI();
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
      const savedTheme = window.localStorage.getItem('teacher-timetable:theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setThemeMode(savedTheme);
      } else if (matchMedia('(prefers-color-scheme: dark)').matches) setThemeMode('dark');
    } catch {
      // ignore storage errors
    }
  }, []);

  React.useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.remove('ios-dark', 'ios-light', 'dev-dark', 'dev-light', 'dark');
    if (themeMode === 'dark') {
      root.classList.add('ios-dark', 'dark');
    } else {
      root.classList.add('ios-light');
    }
  }, [themeMode]);

  const toggleThemeMode = useCallback(() => {
    if (!reduced && document.startViewTransition) {
      document.startViewTransition(() => {
        flushSync(() => switchTheme());
      });
    } else switchTheme();
    function switchTheme() {
    setThemeMode((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        window.localStorage.setItem('teacher-timetable:theme', next);
      } catch {
        // ignore
      }
      return next;
    });
    }
  }, [reduced]);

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
    if (typeof window !== 'undefined' && window.desktopAPI) {
      const triggerUpdateNotify = (status: UpdateStatus) => {
        if (status.state === 'available' || status.state === 'downloaded') {
          const key = `${status.state}:${status.availableVersion || 'new'}`;
          if (lastNotifiedUpdateKeyRef.current !== key) {
            lastNotifiedUpdateKeyRef.current = key;
            setUpdateBannerDismissed(false);
            setUpdateNotifyOpen(true);
            notify(
              status.state === 'downloaded'
                ? `ดาวน์โหลดอัปเดต v${status.availableVersion} เสร็จแล้ว พร้อมติดตั้ง`
                : `มีการอัปเดตเวอร์ชันใหม่ v${status.availableVersion}`,
              'success'
            );
          }
        }
      };

      window.desktopAPI.getUpdateStatus().then((res) => {
        if (res.success && res.data) {
          setUpdateStatus(res.data);
          triggerUpdateNotify(res.data);
        }
      });
      window.desktopAPI.getAboutInfo().then((res) => {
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
      const unsub = window.desktopAPI.onUpdateStatus((status) => {
        setUpdateStatus(status);
        triggerUpdateNotify(status);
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
        getDesktopAPI().exportExcel({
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
      await unwrap(getDesktopAPI().exportPdf({ landscape: true }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'บันทึก PDF ไม่สำเร็จ';
      if (!msg.includes('ยกเลิก')) notify(msg, 'error');
    }
  }

  async function handlePrint() {
    try {
      await unwrap(getDesktopAPI().printCurrentView());
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ไม่สามารถพิมพ์ได้', 'error');
    }
  }

  const startResizeSidebar = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    setResizing(true);
    const startW = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(210, Math.min(340, startW + (ev.clientX - startX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      setResizing(false);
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

  const groups = [
    { name: 'หลัก', icon: LayoutDashboard, color: '#007aff' },
    { name: 'งานสอน', icon: Wand2, color: '#9355e5' },
    { name: 'ข้อมูลพื้นฐาน', icon: School, color: '#ff9200' },
    { name: 'จัดการไฟล์', icon: FileDown, color: '#14a678' },
    { name: 'ระบบ', icon: Settings, color: '#727687' },
  ];
  const [expanded, setExpanded] = useState('');
  useEffect(() => {
    setExpanded(NAV_ITEMS.find(item => item.id === activeTab)?.group || '');
  }, [activeTab]);
  const navQuery = sidebarCollapsed ? '' : navSearch.trim().toLowerCase();
  const matchingItems = NAV_ITEMS.filter(item => item.label.toLowerCase().includes(navQuery) || item.group.includes(navQuery));
  const openMenu = (id: NavTab) => {
    setActiveTab(id);
    if (id === 'updates') setUpdateNotifyOpen(false);
    setNavSearch('');
  };

  return (
    <div
      className={`${
        themeMode === 'dark' ? 'ios-dark' : 'ios-light'
      } app-shell flex h-screen flex-col overflow-hidden bg-[var(--ios-bg)] text-[var(--ios-label)]`}
    >

      <div className="flex min-h-0 flex-1 overflow-hidden">

      <motion.aside
        onScrollCapture={hideTip}
        onClickCapture={hideTip}
        onKeyDownCapture={e => { if (e.key === 'Escape') hideTip(); }}
        initial={false}
        animate={{ width: sidebarCollapsed ? 72 : sidebarWidth }}
        transition={reduced || resizing ? { duration: 0 } : { type: 'spring', stiffness: 390, damping: 35 }}
        data-folded={sidebarCollapsed} className="school-nav no-print overflow-hidden flex shrink-0 flex-col border-r border-[var(--ios-border)]"
      >
        <div className="mac-title titlebar-drag">
          <div className="traffic" role="group" aria-label="จัดการหน้าต่าง">
            <button aria-label="ปิดโปรแกรม" title="ปิดโปรแกรม" onClick={() => window.desktopAPI?.windowClose?.()}><X /></button>
            <button aria-label="ย่อหน้าต่าง" title="ย่อหน้าต่าง" onClick={() => window.desktopAPI?.windowMinimize?.()}><Minus /></button>
            <button aria-label="ขยายหรือคืนขนาดหน้าต่าง" title="ขยายหรือคืนขนาดหน้าต่าง" onClick={() => window.desktopAPI?.windowToggleMaximize?.()}><Plus /></button>
          </div>
        </div>
        <div className="brand titlebar-drag">
          <span className="brand-symbol"><GraduationCap size={24}/></span>
          {!sidebarCollapsed && <strong>Teacher Timetable</strong>}
        </div>

        {!sidebarCollapsed && (
          <div className="space-y-2 border-b border-[var(--ios-border)] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--ios-label-3)]" />
              <Input
                ref={searchRef}
                aria-keyshortcuts="Control+K Meta+K"
                placeholder="ค้นหาเมนู"
                type="search"
                aria-label="ค้นหาเมนู"
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Escape') setNavSearch('');
                  if (event.key === 'Enter' && matchingItems.length === 1) openMenu(matchingItems[0].id);
                }}
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                className="h-8 rounded-[10px] pl-8 text-xs"
              />
              {!navSearch && <kbd className="search-key">Ctrl K</kbd>}
            </div>
          </div>
        )}

        {!sidebarCollapsed && <p className="nav-section">{navQuery ? 'ผลการค้นหา' : 'เมนูหลัก'}</p>}
        <nav aria-label="เมนูหลัก" className={`flex-1 space-y-1 overflow-y-auto py-3 ${sidebarCollapsed ? 'px-2' : 'px-2.5'}`}>
          {navQuery && matchingItems.length === 0 && (
            <div role="status" className="rounded-xl bg-[var(--ios-surface-2)] p-4 text-center text-sm">
              ไม่พบเมนูที่ค้นหา
              <button className="mt-2 block w-full font-semibold text-[var(--ios-blue)]" onClick={() => setNavSearch('')}>
                แสดงทุกเมนู
              </button>
            </div>
          )}
          {groups.map(({name: groupName, icon: GroupIcon, color}, gIdx) => {
            const items = matchingItems.filter(item => item.group === groupName);
            if (items.length === 0) return null;
            const grouped = gIdx > 0 && !navQuery;
            const open = !grouped || expanded === groupName;
            const hasUpdate = groupName === 'ระบบ' && ['available','downloading','downloaded'].includes(updateStatus.state);
            return (
            <div key={groupName} className={gIdx === 1 && !navQuery ? 'border-t mt-3 pt-3' : ''}>
              {grouped && (
                <button type="button" aria-expanded={open} {...sidebarLabel(groupName)} data-group={groupName}
                  onClick={() => setExpanded(open ? '' : groupName)}
                  className={`relative flex w-full items-center gap-2.5 py-2 text-sm font-semibold ${sidebarCollapsed ? 'justify-center' : 'px-2.5'} ${!open && items.some(i => i.id === activeTab) ? 'bg-[hsl(var(--accent))]' : ''}`}>
                  <span className="nav-tile grid h-6 w-6 place-items-center rounded-[7px]" style={{'--tile':color} as React.CSSProperties}>
                    <GroupIcon className="h-4 w-4" />
                  </span>
                  {!sidebarCollapsed && <><span>{groupName}</span><ChevronDown className={`ml-auto h-4 w-4 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} /></>}
                  {hasUpdate && !open && <span aria-label="มีอัปเดต" className="absolute top-1 left-7 h-2.5 w-2.5 rounded-full bg-red-500" />}
                </button>
              )}
              {open && <div className={grouped ? 'menu-children my-1 space-y-0.5 rounded-xl bg-[var(--ios-surface-2)] p-1' : 'space-y-1'}>
                {items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const showUpdateBadge =
                    item.id === 'updates' &&
                    (updateStatus.state === 'available' ||
                      updateStatus.state === 'downloading' ||
                      updateStatus.state === 'downloaded');
                  return (
                    <button
                      key={item.id}
                      data-menu={item.id}
                      aria-current={active ? 'page' : undefined}
                      type="button"
                      onClick={() => openMenu(item.id)}
                      {...sidebarLabel(
                        showUpdateBadge
                          ? `${item.label} · มีอัปเดตใหม่ v${updateStatus.availableVersion || ''}`
                          : item.label
                      )}
                      className={`relative flex w-full items-center rounded-[12px] text-[13px] font-medium transition-all duration-150 active:scale-[0.97] ${
                        sidebarCollapsed
                          ? showUpdateBadge
                            ? 'flex-col justify-center gap-0.5 px-0.5 py-1.5'
                            : 'justify-center px-0 py-2'
                          : 'justify-between px-2.5 py-2'
                      } ${
                        active
                          ? 'bg-[var(--ios-blue)] font-semibold text-white'
                          : 'text-[var(--ios-label)]/85 hover:bg-[var(--ios-surface-3)]/55'
                      }`}
                    >
                      <span
                        className={`flex items-center ${
                          sidebarCollapsed && showUpdateBadge ? 'flex-col gap-0.5' : 'gap-2.5'
                        }`}
                      >
                        <span
                          style={{ '--tile': item.color } as React.CSSProperties}
                          className="nav-tile relative flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] transition-colors"
                        >
                          <Icon
                            className={`h-4 w-4 ${
                              updateStatus.state === 'downloading' && item.id === 'updates'
                                ? 'animate-spin'
                                : ''
                            }`}
                          />
                          {showUpdateBadge && sidebarCollapsed && (
                            <span className="absolute -right-1 -top-1 flex h-2.5 w-2.5">
                              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF3B30] opacity-75" />
                              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#FF3B30] ring-1 ring-white" />
                            </span>
                          )}
                        </span>
                        {sidebarCollapsed && showUpdateBadge && (
                          <span
                            className={`text-[9.5px] font-bold leading-none ${
                              active ? 'text-white' : 'text-[var(--ios-blue)]'
                            }`}
                          >
                            อัปเดต
                          </span>
                        )}
                        {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                      </span>
                      {showUpdateBadge && !sidebarCollapsed && (
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            active
                              ? 'bg-white/25 text-white'
                              : 'bg-[#FF3B30] text-white shadow-xs'
                          }`}
                        >
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                          อัปเดต
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>}
            </div>
            );
          })}
        </nav>

        {/* Sidebar Footer: Quick Export */}
        <div className="nav-exports p-3">
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <Button
                variant="outline"
                size="icon"
                className="h-9 w-9"
                {...sidebarLabel('พิมพ์ PDF')}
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
                {...sidebarLabel('ส่งออก Excel')}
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
        <div
          className={`flex items-center border-t border-[var(--ios-border)] py-3 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3.5'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {settings.schoolLogo ? (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-[var(--ios-border)] bg-[var(--ios-surface)] p-1 shadow-xs">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={settings.schoolLogo} alt="โลโก้โรงเรียน" className="h-full w-full object-contain" />
              </div>
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] bg-[var(--action)] text-white">
                <GraduationCap className="h-5 w-5" />
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <h1 className="truncate text-[13.5px] font-bold tracking-tight text-[var(--ios-label)]">
                  {settings.schoolName}
                </h1>
                <p className="truncate text-[10.5px] font-medium text-[var(--ios-label-3)]">
                  {appVersion ? 'v' + appVersion : 'กำลังเปิดโปรแกรม…'}
                </p>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              {...sidebarLabel('ย่อแถบเมนูด้านซ้าย')}
              className="rounded-xl p-1.5 text-[var(--ios-label-3)] transition hover:bg-[var(--ios-surface-3)]/70 hover:text-[var(--ios-label)]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

      </motion.aside>
      {tip && (
        <div className="sidebar-tip no-print" aria-hidden="true"
          style={{ left: (sidebarCollapsed ? 72 : sidebarWidth) + 10, top: tip.y }} key={tip.label}>
          {tip.label}
        </div>
      )}

      {/* Left Sidebar Resize Handle */}
      {!sidebarCollapsed && (
        <div
          onMouseDown={startResizeSidebar}
          className="no-print w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-[#0EA5E9]/60"
          title="ลากเพื่อปรับความกว้าง Sidebar"
        />
      )}


      <div className="workspace-wrap flex min-w-0 flex-1 flex-col overflow-hidden bg-[var(--ios-bg)]">

        <header className="workspace-top titlebar-drag no-print ios-glass-bar flex h-14 shrink-0 items-center justify-between border-b border-[var(--ios-border)] px-5">
          <div className="page-path flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="titlebar-no-drag h-8 w-8 rounded-xl"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'ขยายแถบเมนูด้านซ้าย' : 'ย่อแถบเมนูด้านซ้าย'}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 text-[var(--ios-blue)]" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </Button>
            <span className="crumb">{NAV_ITEMS.find(item => item.id === activeTab)?.group}　/</span>
            <h2 className="truncate text-[22px] font-bold tracking-tight text-[var(--ios-label)]">
              {NAV_ITEMS.find((i) => i.id === activeTab)?.label || 'Dashboard'}
            </h2>
            {activeTab === 'timetable' && activeYear && activeSemester && (
              <Badge variant="secondary" className="text-[11px]">
                {activeSemester.name} / {activeYear.year}
              </Badge>
            )}
          </div>
          <div className="titlebar-no-drag flex items-center gap-2 text-xs text-[var(--ios-label-2)]">
            <div className="mac-tools">
              <button onClick={toggleThemeMode} title={themeMode === 'dark' ? 'โหมดสว่าง' : 'โหมดมืด'}>
                {themeMode === 'dark' ? <Sun /> : <Moon />}
              </button>
              <button onClick={() => setInspectorOpen(v => !v)} aria-pressed={inspectorOpen}
                title={inspectorOpen ? 'ซ่อนรายละเอียด' : 'เปิดรายละเอียด'}>
                <PanelRightOpen />
              </button>
            </div>
            {(updateStatus.state === 'available' || updateStatus.state === 'downloaded') && (
              <Button size="sm" variant="default" className="h-7 rounded-full text-xs" onClick={() => setActiveTab('updates')}>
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
                window.desktopAPI?.acknowledgeUpdateBanner().catch(() => {});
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
                          await unwrap(getDesktopAPI().downloadUpdate());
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
                        await unwrap(getDesktopAPI().installUpdateAndRestart());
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
        <main className="workspace flex-1 overflow-y-auto p-5" key={activeTab} data-module={activeTab}>
          {loading ? (
            <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">
              กำลังโหลดฐานข้อมูลตารางสอน...
            </div>
          ) : (
            <>
              {activeTab !== 'dashboard' && activeTab !== 'timetable' && (
                <div className="section-intro no-print">
                  <div>
                    <h1>{NAV_ITEMS.find(item => item.id === activeTab)?.label}</h1>
                    <p>{sectionHints[activeTab]}</p>
                  </div>
                  <span><CalendarDays size={16}/> {activeSemester?.name || 'ยังไม่เลือกภาคเรียน'} · {activeYear?.year || '—'}</span>
                </div>
              )}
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

      {/* iOS Floating Update Notification Popup */}
      {updateNotifyOpen &&
        (updateStatus.state === 'available' || updateStatus.state === 'downloaded') && (
          <div
            className="update-popover no-print fixed right-5 top-14 z-50 w-80 overflow-hidden rounded-[20px] border p-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.28)] backdrop-blur-2xl"
            style={{
              background: 'var(--ios-glass)',
              borderColor: 'var(--ios-border)',
            }}
          >
            <div className="flex items-start gap-3">
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#007AFF] text-white shadow-sm">
                <RefreshCw className="h-5 w-5" />
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-[#FF3B30] ring-2 ring-white" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold" style={{ color: 'var(--ios-label)' }}>
                    มีการอัปเดตเวอร์ชันใหม่
                  </p>
                  <button
                    type="button"
                    onClick={() => setUpdateNotifyOpen(false)}
                    className="rounded-full p-0.5 opacity-60 transition hover:opacity-100"
                    style={{ color: 'var(--ios-label-2)' }}
                    title="ปิดการแจ้งเตือน"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: 'var(--ios-label-2)' }}>
                  {updateStatus.state === 'downloaded'
                    ? `ดาวน์โหลดเวอร์ชัน v${updateStatus.availableVersion} เสร็จแล้ว พร้อมติดตั้งทันที`
                    : `เวอร์ชัน v${updateStatus.availableVersion} พร้อมให้ดาวน์โหลดและอัปเดตแล้ว`}
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <Button
                    size="sm"
                    className="h-7 rounded-full bg-[#007AFF] px-3 text-[11px] font-semibold text-white hover:bg-[#0066D6]"
                    onClick={() => {
                      setUpdateNotifyOpen(false);
                      setActiveTab('updates');
                    }}
                  >
                    อัปเดตเลย
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 rounded-full px-2.5 text-[11px]"
                    onClick={() => setUpdateNotifyOpen(false)}
                  >
                    ไว้ทีหลัง
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

      {/* iOS Dynamic Island Floating Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.message} role={toast.type === 'error' ? 'alert' : 'status'}
            initial={reduced ? false : { opacity: 0, y: -28, scale: .84 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduced ? 0 : -18 }}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 410, damping: 29 }}
            className="no-print pointer-events-none fixed inset-x-0 top-2 z-[70] mx-auto flex w-fit max-w-[70vw] items-center gap-2.5 rounded-3xl bg-black/95 px-5 py-3 text-sm font-medium text-white shadow-xl">
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-[#ff6961]" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34C759]" />
          )}
            <span>{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
