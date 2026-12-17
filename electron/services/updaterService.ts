import { app, BrowserWindow, net } from 'electron';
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

function broadcastStatus(next: Partial<UpdaterStatusPayload>): UpdaterStatusPayload {
  currentStatus = {
    ...currentStatus,
    ...next,
    currentVersion: app.getVersion(),
  };
  if (mainWindowRef && !mainWindowRef.isDestroyed()) {
    mainWindowRef.webContents.send('updater:status', currentStatus);
  }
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

  try {
    const cfg = getAppSettings();
    if (cfg.githubOwner && cfg.githubRepo) {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner: cfg.githubOwner,
        repo: cfg.githubRepo,
      });
    }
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

  const settings = getAppSettings();
  const customServerUrl = (settings.updateServerUrl || '').trim();

  // Mode 1: Custom HTTPS Update Server (version.json + changelog.json + manifest.json)
  if (customServerUrl) {
    try {
      broadcastStatus({
        state: 'checking',
        source: 'custom-server',
        message: 'กำลังตรวจสอบเวอร์ชันล่าสุดจาก Update Server (HTTPS)...',
      });

      const bundle = await fetchUpdateServerBundle(customServerUrl, !app.isPackaged);
      latestServerMeta = bundle.versionInfo;
      if (bundle.changelog.length > 0) {
        cachedChangelog = bundle.changelog;
      }

      const cmp = compareSemver(bundle.versionInfo.version, app.getVersion());
      if (cmp > 0) {
        const logEntry = bundle.changelog.find((c) => c.version === bundle.versionInfo.version);
        const notes =
          bundle.versionInfo.changelog ||
          (logEntry ? logEntry.changes.map((line) => `• ${line}`).join('\n') : 'ปรับปรุงประสิทธิภาพและเพิ่มฟีเจอร์ใหม่');

        return broadcastStatus({
          state: 'available',
          source: 'custom-server',
          availableVersion: bundle.versionInfo.version,
          availableBuild: bundle.versionInfo.build,
          releaseDate: bundle.versionInfo.release_date,
          mandatory: Boolean(bundle.versionInfo.mandatory),
          fileSizeBytes: bundle.versionInfo.size_bytes,
          sha256: bundle.versionInfo.sha256,
          releaseNotes: notes,
          canPauseResume: true,
          message: `พบเวอร์ชันใหม่ v${bundle.versionInfo.version} (Build ${bundle.versionInfo.build}) พร้อมอัปเดตแบบ In-place`,
        });
      }

      return broadcastStatus({
        state: 'not-available',
        source: 'custom-server',
        availableVersion: app.getVersion(),
        message: `คุณกำลังใช้งานเวอร์ชันล่าสุดแล้ว (v${app.getVersion()})`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ Update Server ได้';
      return broadcastStatus({ ...formatUpdaterError(msg), source: 'custom-server' });
    }
  }

  // Mode 2: GitHub Releases via electron-updater
  if (!app.isPackaged) {
    return broadcastStatus({
      state: 'not-available',
      source: 'github',
      availableVersion: app.getVersion(),
      message: `โหมดพัฒนา (v${app.getVersion()}) — สามารถทดสอบอัปเดตได้ทันทีโดยระบุ HTTPS Update Server URL ในหน้าตั้งค่า หรือติดตั้งจาก Setup.exe`,
    });
  }

  try {
    if (settings.githubOwner && settings.githubRepo) {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner: settings.githubOwner,
        repo: settings.githubRepo,
      });
    }
    broadcastStatus({
      state: 'checking',
      source: 'github',
      message: 'กำลังตรวจสอบเวอร์ชันใหม่จาก GitHub Releases...',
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
