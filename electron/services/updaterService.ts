import { app, BrowserWindow, net, Notification } from 'electron';
import { autoUpdater } from 'electron-updater';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import JSZip from 'jszip';
import { closeDatabase, createDatabaseBackup } from '../db/database';
import { getAppSettings } from './timetableService';
import {
  APP_BUILD_INFO,
  getConfigFilePath,
  readAppConfig,
  writeAppConfig,
} from './configService';
import {
  compareSemver,
  computeFileSha256,
  fetchUpdateServerBundle,
  ResumableFileDownloader,
  verifyFileDigitalSignature,
  writeWindowsDetachedUpdaterScript,
  type ChangelogEntry,
  type ServerVersionMetadata,
} from './inPlaceUpdaterCore';

export interface UpdaterStatusPayload {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'paused'
    | 'verifying'
    | 'downloaded'
    | 'error'
    | 'offline';
  source: 'github' | 'custom-server';
  currentVersion: string;
  availableVersion?: string;
  availableBuild?: number;
  releaseNotes?: string;
  releaseDate?: string;
  mandatory?: boolean;
  fileSizeBytes?: number;
  sha256?: string;
  canPauseResume?: boolean;
  progressPercent?: number;
  bytesPerSecond?: number;
  transferred?: number;
  total?: number;
  message?: string;
}

export interface AboutProgramInfo {
  appName: string;
  currentVersion: string;
  latestVersion: string;
  buildNumber: number;
  releaseDate: string;
  lastUpdateAt: string;
  lastUpdateVersion: string;
  updateStatus: string;
  updateServerUrl: string;
  pendingUpdateSuccessVersion: string;
  lastRollbackMessage: string;
}

const LOCAL_CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.2.8',
    build: 128,
    release_date: '2026-12-19',
    changes: [
      'ปรับหน้าต่างและชุดควบคุมสไตล์ macOS พร้อมธีมสว่างและมืด',
      'จัดกลุ่มเมนูด้านข้าง ค้นหาได้ทั้งชื่อเมนูและหมวดหมู่',
      'เพิ่มแอนิเมชันบนแดชบอร์ดและตารางสอน รองรับการลดการเคลื่อนไหว',
      'ปรับหน้าอัปเดตให้ดูสถานะและประวัติเวอร์ชันได้ง่ายขึ้น',
    ],
  },
  {
    version: '1.2.7',
    build: 127,
    release_date: '2026-12-19',
    changes: [
      'แก้การโหลด CSS และ JavaScript บน Windows เพื่อให้หน้าจอ ปุ่ม และเลขเวอร์ชันแสดงผลถูกต้องเมื่อเปิดโปรแกรมแบบออฟไลน์',
    ],
  },
  {
    version: '1.2.6',
    build: 126,
    release_date: '2026-12-19',
    changes: [
      'ปรับสีและการจัดวางหน้าแดชบอร์ด แถบเมนู และแบบฟอร์ม',
      'เลือกวันจากกราฟเพื่อดูคาบสอนทั้งหมดของวันนั้น และกลับมาดูตารางวันนี้ได้ทันที',
      'ค้นหาเมนูแล้วกด Enter เพื่อเปิดเมื่อเหลือผลลัพธ์เดียว หรือกด Escape เพื่อล้างคำค้น',
    ],
  },
  {
    version: '1.2.5',
    build: 125,
    release_date: '2026-12-18',
    changes: [
      'แสดงข้อความ "อัปเดต" พร้อมจุดแจ้งเตือนบนปุ่มอัปเดตในแถบเมนูด้านซ้ายทั้งโหมดย่อและโหมดขยายเมื่อมีเวอร์ชันใหม่',
      'เพิ่มการ์ดแจ้งเตือนลอยสไตล์ iOS (พร้อมปุ่มอัปเดตเลย/ไว้ทีหลัง) และการแจ้งเตือนระดับ Windows (Native OS Notification) เมื่อตรวจพบอัปเดต',
      'ปรับปรุงความปลอดภัยและเสถียรภาพใน Electron Main Process (ตั้งค่า Windows AppUserModelId, ป้องกัน destroyed window, ตรวจพาธลบไฟล์สำรอง/Static Protocol และใช้วันที่ท้องถิ่นในชื่อไฟล์ส่งออก)',
    ],
  },
  {
    version: '1.2.4',
    build: 124,
    release_date: '2026-12-18',
    changes: [
      'รองรับการจัดตารางเรียนในหน้าครูผู้สอนเป็นหลัก พร้อมคลังรายวิชาแยกตามห้องเรียน (เช่น คณิตศาสตร์ ม.1, ภาษาไทย ป.5) ตัวกรองห้องเรียน และตรวจการชนทั้งครูและห้องแบบเรียลไทม์',
      'ออกแบบการ์ดคาบสอนและช่องตารางสอนใหม่สไตล์ Apple Calendar / iOS 18 อ่านง่าย สวยงาม รองรับทั้ง Dark Mode และ Light Mode',
      'แก้ไขบัคสำคัญ 9 จุด (Active ปีการศึกษา/ภาคเรียน, แจ้งเตือนข้อมูลซ้ำภาษาไทย, ตรวจช่วงเวลาคาบเรียน, นำเข้า Excel รองรับระดับชั้นและเว้นรหัสวิชาได้, วันที่ท้องถิ่นในหน้าจัดครูสอนแทน, ยกเลิกทั้งหมดใน Bulk Export, รีเซ็ต Ctrl และ ID ห้อง/ครูหลังลบ)',
    ],
  },
  {
    version: '1.2.3',
    build: 123,
    release_date: '2026-12-18',
    changes: [
      'ออกแบบหน้า Dashboard ใหม่สไตล์ Apple iOS 18 Bento Grid รองรับทั้ง Dark Mode และ Light Mode',
      'เพิ่มวงแหวนความคืบหน้าตารางสอน (Completion Ring), กราฟแท่งการกระจายคาบสอนรายวัน, รายการตารางสอนวันนี้ และเมนูด่วนสไตล์ Control Center',
      'ปรับโฉมสรุปภาระงานสอนครูพร้อมปุ่มกรองครูที่สอนเกินเกณฑ์และอวาตาร์ประจำตัว',
    ],
  },
  {
    version: '1.2.2',
    build: 122,
    release_date: '2026-12-18',
    changes: [
      'เปลี่ยนการแสดงรหัสวิชาในการ์ดคลังรายวิชา หน้าจัดการรายวิชา และฟอร์มเพิ่ม/แก้ไขคาบสอน เป็นการแสดงระดับชั้นแทน (เช่น คณิตศาสตร์ • ประถมศึกษาปีที่ 5)',
      'เพิ่มคอลัมน์ระดับชั้น (grade_level) ในฐานข้อมูลรายวิชาพร้อมปุ่มกดลัดเลือก ป.1–ป.6 และ ม.1–ม.6 โดยไม่บังคับกรอกรหัสวิชา',
    ],
  },
  {
    version: '1.2.1',
    build: 121,
    release_date: '2026-12-18',
    changes: [
      'ออกแบบ UX/UI และ UI Components ทั้งหมดเป็นธีม Apple iOS 18 (Frosted Glass, Grouped Inset Cards, iOS Sheet Modals, Toggle Switch, Dynamic Island Toast)',
      'เพิ่มระบบสลับ iOS Dark Mode / iOS Light Mode ได้ทันทีจากแถบด้านบนพร้อมจำค่าอัตโนมัติ',
    ],
  },
  {
    version: '1.2.0',
    build: 120,
    release_date: '2026-12-18',
    changes: [
      'ปรับโฉมหน้าตาโปรแกรมเป็น Premium Dark Developer Dashboard (#0D0F12 / #141619 / #171A1F / #1D2128) สไตล์ macOS / VS Code / Linear',
      'เพิ่ม Frameless Window + Custom Title Bar (Minimize / Maximize / Close) และ Layout 3 คอลัมน์แบบลากปรับขนาดได้พร้อม Right Inspector Tree View',
      'ใช้ฟอนต์ SF Pro Display / SF Pro Text คู่กับ Sarabun / IBM Plex Sans Thai',
      'เพิ่มระบบเพิ่มห้องเรียนแบบหลายห้องพร้อมกัน (Batch Add) และปุ่ม + เพิ่มห้อง บนหน้าตารางสอนหลัก',
    ],
  },
  {
    version: '1.1.0',
    build: 110,
    release_date: '2026-12-18',
    changes: [
      'ปรับโฉมดีไซน์ UX/UI ทั้งโปรแกรมเป็นธีม Apple iOS (Frosted Glass Sidebar & Top Bar, iOS Colored App Icons, Inset Cards, Dynamic Island Toast)',
    ],
  },
  {
    version: '1.0.9',
    build: 109,
    release_date: '2026-12-17',
    changes: [
      'ดีไซน์การ์ดรายวิชาในตารางสอนใหม่ให้สะอาดตา อ่านง่าย และนำรหัสวิชาออกทั้งบนหน้าจอ, PDF และ PNG',
      'นำส่วนตั้งค่าอัปเดตออกและล็อกระบบให้อัปเดตจาก GitHub Releases หลักโดยตรงเท่านั้น',
    ],
  },
  {
    version: '1.0.8',
    build: 108,
    release_date: '2026-12-17',
    changes: [
      'เพิ่มระบบจัดครูสอนแทน (Substitute Teacher) ค้นหาครูว่างอัตโนมัติพร้อมส่งออกใบแจ้งสอนแทน PDF',
      'เพิ่มระบบนำเข้าข้อมูลทั้งโรงเรียนจากไฟล์ Excel (.xlsx) พร้อมไฟล์ Template 4 ชีต',
      'เพิ่มโหมดส่งออกตารางเรียนรวมทุกห้องเรียน (Bulk Export Classrooms PDF / PNG / ZIP)',
      'เพิ่มระบบคัดลอกข้อมูลข้ามภาคเรียน / ปีการศึกษา (Clone Term)',
      'เพิ่มปุ่มเคลียร์ตารางเรียน และซ่อน/ล็อกรายวิชาที่จัดครบชั่วโมงแล้วไม่ให้ลากวางเกิน',
    ],
  },
  {
    version: '1.0.7',
    build: 107,
    release_date: '2026-12-17',
    changes: [
      'รองรับการส่งออกภาพ PNG ทั้งแบบ 1 รูป (เดี่ยวหรือรวมทุกคน) และแบบหลายรูปแยกไฟล์/ZIP',
      'เพิ่มปุ่มบันทึกตารางสอนเป็นภาพ PNG 1 คลิกบนหน้าตารางสอนหลัก',
    ],
  },
  {
    version: '1.0.6',
    build: 106,
    release_date: '2026-12-17',
    changes: [
      'เพิ่มระบบ Auto Update แบบ In-place (HTTPS, ตรวจสอบ SHA-256 & Digital Signature, Pause/Resume, Rollback อัตโนมัติ)',
      'เพิ่มระบบ Factory Reset 3 รูปแบบ (Reset Settings, Reset Application, Full Reset) พร้อมสำรองข้อมูลก่อนรีเซ็ต',
      'เพิ่มหน้า About Program & View Changelog และแยกไฟล์ตั้งค่าออกจากฐานข้อมูล',
    ],
  },
  {
    version: '1.0.5',
    build: 105,
    release_date: '2026-12-15',
    changes: [
      'เพิ่มระบบจัดตารางเรียนอัตโนมัติ (Google OR-Tools CP-SAT Offline 100%) พร้อมล็อกคาบและสร้าง 3 รูปแบบ',
      'เพิ่มระบบส่งออกตารางสอนครูหลายคนพร้อมกัน (Bulk Export PDF, PNG และ ZIP)',
      'เพิ่มระบบอัปโหลดโลโก้โรงเรียน และปรับตารางสอนให้พอดีหน้าจอโดยไม่มีแถบเลื่อน',
    ],
  },
  {
    version: '1.0.4',
    build: 104,
    release_date: '2026-12-14',
    changes: [
      'เพิ่มแถบเมนูด้านซ้ายแบบย่อ-ขยายได้เพื่อเพิ่มพื้นที่ตารางสอน',
      'ปรับปรุงการแสดงผลหน้าจอตารางสอนและรายการครู',
    ],
  },
  {
    version: '1.0.3',
    build: 103,
    release_date: '2026-12-12',
    changes: [
      'เพิ่มระบบลากวางตารางสอน (Drag & Drop), คลังรายวิชา, Undo/Redo และบันทึกอัตโนมัติ',
    ],
  },
];

const LOCKED_GITHUB_OWNER = 'gleytp1-commits';
const LOCKED_GITHUB_REPO = 'teacher-timetable';

let currentStatus: UpdaterStatusPayload = {
  state: 'idle',
  source: 'github',
  currentVersion: app.getVersion(),
  message: 'พร้อมตรวจสอบอัปเดต',
};

let mainWindowRef: BrowserWindow | null = null;
let initialized = false;
let latestServerMeta: ServerVersionMetadata | null = null;
let cachedChangelog: ChangelogEntry[] = [...LOCAL_CHANGELOG];
let activeDownloader: ResumableFileDownloader | null = null;
let downloadedZipPath = '';
let lastOsNotifiedKey = '';

function notifyOsUpdateAvailable(status: UpdaterStatusPayload) {
  if (status.state !== 'available' && status.state !== 'downloaded') return;
  const key = `${status.state}:${status.availableVersion || 'new'}`;
  if (lastOsNotifiedKey === key) return;
  lastOsNotifiedKey = key;

  try {
    if (!Notification.isSupported()) return;
    const notif = new Notification({
      title: 'Teacher Timetable — มีการอัปเดตใหม่',
      body:
        status.state === 'downloaded'
          ? `ดาวน์โหลดเวอร์ชัน v${status.availableVersion} เสร็จแล้ว คลิกเพื่อติดตั้ง`
          : `พบเวอร์ชันใหม่ v${status.availableVersion} พร้อมให้ดาวน์โหลดแล้ว`,
    });
    notif.on('click', () => {
      if (mainWindowRef && !mainWindowRef.isDestroyed()) {
        if (mainWindowRef.isMinimized()) mainWindowRef.restore();
        mainWindowRef.focus();
      }
    });
    notif.show();
  } catch {
    // Ignore OS notification errors in headless/test environments
  }
}

function broadcastStatus(next: Partial<UpdaterStatusPayload>): UpdaterStatusPayload {
  currentStatus = {
    ...currentStatus,
    ...next,
    currentVersion: app.getVersion(),
  };
  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send('updater:status', currentStatus);
  }
  notifyOsUpdateAvailable(currentStatus);
  return currentStatus;
}

export function getUpdateStatus(): UpdaterStatusPayload {
  return currentStatus;
}

export function getAboutProgramInfo(): AboutProgramInfo {
  const cfg = readAppConfig();
  return {
    appName: APP_BUILD_INFO.appName,
    currentVersion: app.getVersion(),
    latestVersion: currentStatus.availableVersion || app.getVersion(),
    buildNumber: APP_BUILD_INFO.buildNumber,
    releaseDate: APP_BUILD_INFO.releaseDate,
    lastUpdateAt: cfg.lastUpdateAt || '',
    lastUpdateVersion: cfg.lastUpdateVersion || app.getVersion(),
    updateStatus: currentStatus.message || 'พร้อมตรวจสอบอัปเดต',
    updateServerUrl: cfg.updateServerUrl || '',
    pendingUpdateSuccessVersion: cfg.pendingUpdateSuccessVersion || '',
    lastRollbackMessage: cfg.lastRollbackMessage || '',
  };
}

export function acknowledgeUpdateBanner(): void {
  writeAppConfig({
    pendingUpdateSuccessVersion: '',
    lastRollbackMessage: '',
  });
}

export function getChangelogHistory(): ChangelogEntry[] {
  return cachedChangelog;
}

function formatUpdaterError(rawMsg: string): { state: 'offline' | 'error'; message: string } {
  const isNetworkErr =
    !net.isOnline() ||
    /ENOTFOUND|ERR_INTERNET_DISCONNECTED|ETIMEDOUT|ECONNREFUSED|net::ERR/i.test(rawMsg);

  if (isNetworkErr) {
    return {
      state: 'offline',
      message:
        'ไม่สามารถตรวจสอบอัปเดตได้ (ไม่มีการเชื่อมต่ออินเทอร์เน็ต) โปรแกรมยังคงใช้งานออฟไลน์ได้ตามปกติ',
    };
  }

  if (/\b404\b|releases\.atom|No published versions/i.test(rawMsg)) {
    return {
      state: 'error',
      message:
        'ไม่พบคลังอัปเดตหรือยังไม่มีเวอร์ชันที่เผยแพร่ (404) — ตรวจสอบ URL ของ Update Server หรือ GitHub Repository ในหน้าตั้งค่า',
    };
  }

  const firstLine = rawMsg.split('\n')[0].slice(0, 220);
  return {
    state: 'error',
    message: `ไม่สามารถตรวจสอบอัปเดตได้: ${firstLine}`,
  };
}

function normalizeReleaseNotes(notes: unknown): string {
  if (!notes) return 'ปรับปรุงประสิทธิภาพและแก้ไขข้อผิดพลาดทั่วไป';
  if (typeof notes === 'string') return notes;
  if (Array.isArray(notes)) {
    return notes
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'note' in item) {
          return String((item as { note?: string }).note || '');
        }
        return '';
      })
      .filter(Boolean)
      .join('\n\n');
  }
  return String(notes);
}

export function initAutoUpdater(win: BrowserWindow): void {
  mainWindowRef = win;
  if (initialized) return;
  initialized = true;

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowPrerelease = false;

  // Always lock update feed strictly to official GitHub repository
  try {
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: LOCKED_GITHUB_OWNER,
      repo: LOCKED_GITHUB_REPO,
    });
  } catch {
    // Fallback to build-time app-update.yml
  }

  autoUpdater.on('checking-for-update', () => {
    broadcastStatus({
      state: 'checking',
      source: 'github',
      message: 'กำลังตรวจสอบเวอร์ชันใหม่จาก GitHub Releases...',
    });
  });

  autoUpdater.on('update-available', (info) => {
    const sizeBytes = Array.isArray(info.files)
      ? info.files.reduce((acc, f) => acc + (f.size || 0), 0)
      : undefined;
    broadcastStatus({
      state: 'available',
      source: 'github',
      availableVersion: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseDate: info.releaseDate,
      fileSizeBytes: sizeBytes,
      canPauseResume: false,
      message: `พบเวอร์ชันใหม่ v${info.version} พร้อมให้ดาวน์โหลด`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    broadcastStatus({
      state: 'not-available',
      source: 'github',
      availableVersion: app.getVersion(),
      message: `คุณกำลังใช้งานเวอร์ชันล่าสุดแล้ว (v${app.getVersion()})`,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcastStatus({
      state: 'downloading',
      source: 'github',
      progressPercent: Math.round(progress.percent),
      bytesPerSecond: progress.bytesPerSecond,
      transferred: progress.transferred,
      total: progress.total,
      message: `กำลังดาวน์โหลดอัปเดต... ${Math.round(progress.percent)}%`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    broadcastStatus({
      state: 'downloaded',
      source: 'github',
      availableVersion: info.version,
      progressPercent: 100,
      message: `ดาวน์โหลดเวอร์ชัน v${info.version} เสร็จสมบูรณ์ พร้อมติดตั้งแบบ In-place`,
    });
  });

  autoUpdater.on('error', (err) => {
    const rawMsg = err?.message || 'เกิดข้อผิดพลาดในการตรวจสอบอัปเดต';
    broadcastStatus(formatUpdaterError(rawMsg));
  });
}

export async function checkForUpdatesSafe(): Promise<UpdaterStatusPayload> {
  if (!net.isOnline()) {
    return broadcastStatus({
      state: 'offline',
      message: 'ไม่พบการเชื่อมต่ออินเทอร์เน็ต ไม่สามารถตรวจสอบอัปเดตได้ (ใช้งานออฟไลน์ได้ตามปกติ)',
    });
  }

  // Strictly update via official GitHub Releases (gleytp1-commits/teacher-timetable) only
  if (!app.isPackaged) {
    return broadcastStatus({
      state: 'not-available',
      source: 'github',
      availableVersion: app.getVersion(),
      message: `โหมดพัฒนา (v${app.getVersion()}) — ระบบอัปเดตจาก GitHub (${LOCKED_GITHUB_OWNER}/${LOCKED_GITHUB_REPO}) จะทำงานเต็มรูปแบบเมื่อติดตั้งจาก Setup.exe`,
    });
  }

  try {
    autoUpdater.setFeedURL({
      provider: 'github',
      owner: LOCKED_GITHUB_OWNER,
      repo: LOCKED_GITHUB_REPO,
    });
    broadcastStatus({
      state: 'checking',
      source: 'github',
      message: `กำลังตรวจสอบเวอร์ชันใหม่จาก GitHub (${LOCKED_GITHUB_OWNER}/${LOCKED_GITHUB_REPO})...`,
    });
    await autoUpdater.checkForUpdates();
    return currentStatus;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบอัปเดตได้';
    return broadcastStatus(formatUpdaterError(message));
  }
}

export async function downloadUpdateSafe(): Promise<void> {
  if (!net.isOnline()) {
    broadcastStatus({
      state: 'offline',
      message: 'ไม่มีการเชื่อมต่ออินเทอร์เน็ต ไม่สามารถดาวน์โหลดอัปเดตได้',
    });
    throw new Error('ไม่มีการเชื่อมต่ออินเทอร์เน็ต');
  }

  if (currentStatus.source === 'custom-server' && latestServerMeta) {
    const updatesDir = path.join(app.getPath('userData'), 'updates');
    fs.mkdirSync(updatesDir, { recursive: true });
    const partPath = path.join(updatesDir, `update-${latestServerMeta.version}.zip.part`);
    const finalPath = path.join(updatesDir, `update-${latestServerMeta.version}.zip`);

    activeDownloader = new ResumableFileDownloader();
    broadcastStatus({
      state: 'downloading',
      source: 'custom-server',
      canPauseResume: true,
      message: `กำลังดาวน์โหลดเวอร์ชัน v${latestServerMeta.version}...`,
    });

    const dlRes = await activeDownloader.download(
      latestServerMeta.download_url,
      partPath,
      (p) => {
        broadcastStatus({
          state: 'downloading',
          source: 'custom-server',
          canPauseResume: true,
          progressPercent: p.percent,
          transferred: p.transferred,
          total: p.total,
          bytesPerSecond: p.bytesPerSecond,
          message: `กำลังดาวน์โหลดอัปเดต v${latestServerMeta?.version}... ${p.percent}%`,
        });
      },
      !app.isPackaged
    );
    activeDownloader = null;

    if (dlRes.status === 'paused') {
      broadcastStatus({
        state: 'paused',
        source: 'custom-server',
        canPauseResume: true,
        message: 'หยุดการดาวน์โหลดชั่วคราว สามารถกด Resume เพื่อดาวน์โหลดต่อได้',
      });
      return;
    }

    if (dlRes.status === 'cancelled') {
      broadcastStatus({
        state: 'available',
        source: 'custom-server',
        message: 'ยกเลิกการดาวน์โหลดแล้ว',
      });
      return;
    }

    // Verify integrity (SHA-256 + optional Digital Signature)
    broadcastStatus({
      state: 'verifying',
      source: 'custom-server',
      progressPercent: 100,
      message: 'กำลังตรวจสอบความสมบูรณ์ของไฟล์ (SHA-256 & Digital Signature)...',
    });

    if (latestServerMeta.sha256) {
      const actualSha = await computeFileSha256(partPath);
      if (actualSha !== latestServerMeta.sha256.trim().toLowerCase()) {
        try {
          fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
        const errMsg = 'ตรวจสอบ SHA-256 ไม่ผ่าน ไฟล์อัปเดตอาจเสียหายหรือไม่ถูกต้อง';
        broadcastStatus({ state: 'error', message: errMsg });
        throw new Error(errMsg);
      }
    }

    if (latestServerMeta.signature && latestServerMeta.public_key_pem) {
      const sigOk = verifyFileDigitalSignature(
        partPath,
        latestServerMeta.signature,
        latestServerMeta.public_key_pem
      );
      if (!sigOk) {
        try {
          fs.unlinkSync(partPath);
        } catch {
          // ignore
        }
        const errMsg = 'ตรวจสอบ Digital Signature ไม่ผ่าน ปฏิเสธไฟล์จากแหล่งที่ไม่น่าเชื่อถือ';
        broadcastStatus({ state: 'error', message: errMsg });
        throw new Error(errMsg);
      }
    }

    fs.renameSync(partPath, finalPath);
    downloadedZipPath = finalPath;

    broadcastStatus({
      state: 'downloaded',
      source: 'custom-server',
      progressPercent: 100,
      message: `ตรวจสอบความสมบูรณ์ผ่านแล้ว! พร้อมอัปเดตเป็น v${latestServerMeta.version} แบบ In-place`,
    });
    return;
  }

  // GitHub Releases download via electron-updater
  broadcastStatus({
    state: 'downloading',
    source: 'github',
    progressPercent: 0,
    canPauseResume: false,
    message: 'กำลังเริ่มดาวน์โหลดไฟล์อัปเดต...',
  });
  await autoUpdater.downloadUpdate();
}

export function pauseUpdateDownload(): { paused: boolean } {
  if (!activeDownloader) return { paused: false };
  activeDownloader.pause();
  broadcastStatus({
    state: 'paused',
    canPauseResume: true,
    message: 'หยุดการดาวน์โหลดชั่วคราว (กด Resume เพื่อทำต่อ)',
  });
  return { paused: true };
}

export async function resumeUpdateDownload(): Promise<void> {
  await downloadUpdateSafe();
}

export async function installUpdateAndRestartSafe(): Promise<void> {
  const settings = getAppSettings();
  // CRITICAL: Automatically backup SQLite database before applying update
  await createDatabaseBackup(undefined, 'pre-update', settings.maxBackups);

  if (currentStatus.source === 'custom-server' && downloadedZipPath && latestServerMeta) {
    const updatesDir = path.join(app.getPath('userData'), 'updates');
    const stagedDir = path.join(updatesDir, `staged-${latestServerMeta.version}`);
    const rollbackDir = path.join(updatesDir, `rollback-${app.getVersion()}-${Date.now()}`);
    const scriptPath = path.join(updatesDir, 'apply-update.ps1');

    // Stage extracted files before closing app
    fs.rmSync(stagedDir, { recursive: true, force: true });
    fs.mkdirSync(stagedDir, { recursive: true });
    const zip = await JSZip.loadAsync(fs.readFileSync(downloadedZipPath));
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue;
      const safeRel = path.normalize(entry.name).replace(/^(\.\.[/\\])+/, '');
      const dest = path.resolve(stagedDir, safeRel);
      if (!dest.startsWith(path.resolve(stagedDir))) continue;
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, await entry.async('nodebuffer'));
    }

    const targetAppDir = path.dirname(process.execPath);
    writeWindowsDetachedUpdaterScript({
      scriptPath,
      mainPid: process.pid,
      stagedDir,
      targetAppDir,
      rollbackDir,
      relaunchExe: process.execPath,
      configPath: getConfigFilePath(),
      newVersion: latestServerMeta.version,
    });

    // Close DB cleanly, launch detached PowerShell updater, and quit main app
    closeDatabase();
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', scriptPath],
      {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      }
    );
    child.unref();
    app.quit();
    return;
  }

  // GitHub Releases: Silent in-place update (isSilent=true, isForceRunAfter=true -> no setup wizard!)
  writeAppConfig({
    lastUpdateVersion: currentStatus.availableVersion || app.getVersion(),
    lastUpdateAt: new Date().toISOString(),
    pendingUpdateSuccessVersion: currentStatus.availableVersion || '',
  });
  autoUpdater.quitAndInstall(true, true);
}
