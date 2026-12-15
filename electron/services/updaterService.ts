import { app, BrowserWindow, net } from 'electron';
import { autoUpdater } from 'electron-updater';
import { createDatabaseBackup } from '../db/database';
import { getAppSettings } from './timetableService';

export interface UpdaterStatusPayload {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error'
    | 'offline';
  currentVersion: string;
  availableVersion?: string;
  releaseNotes?: string;
  releaseDate?: string;
  progressPercent?: number;
  bytesPerSecond?: number;
  transferred?: number;
  total?: number;
  message?: string;
}

let currentStatus: UpdaterStatusPayload = {
  state: 'idle',
  currentVersion: app.getVersion(),
  message: 'พร้อมตรวจสอบอัปเดต',
};

let mainWindowRef: BrowserWindow | null = null;
let initialized = false;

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
        'ไม่พบคลัง GitHub Repository หรือยังไม่มีเวอร์ชันที่เผยแพร่ (404) — กรุณาตั้งค่า GitHub Owner / Repository ให้ตรงกับคลังจริงในเมนู "ตั้งค่าโปรแกรม" และเผยแพร่ Release บน GitHub',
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

  // Configure GitHub feed dynamically if settings specify owner/repo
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
      message: 'กำลังตรวจสอบเวอร์ชันใหม่จาก GitHub Releases...',
    });
  });

  autoUpdater.on('update-available', (info) => {
    broadcastStatus({
      state: 'available',
      availableVersion: info.version,
      releaseNotes: normalizeReleaseNotes(info.releaseNotes),
      releaseDate: info.releaseDate,
      message: `พบเวอร์ชันใหม่ v${info.version} พร้อมให้ดาวน์โหลด`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    broadcastStatus({
      state: 'not-available',
      message: `คุณกำลังใช้งานเวอร์ชันล่าสุดแล้ว (v${app.getVersion()})`,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    broadcastStatus({
      state: 'downloading',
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
      availableVersion: info.version,
      progressPercent: 100,
      message: `ดาวน์โหลดเวอร์ชัน v${info.version} เสร็จสมบูรณ์ พร้อมติดตั้ง`,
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

  if (!app.isPackaged) {
    return broadcastStatus({
      state: 'not-available',
      message: `โหมดพัฒนา (v${app.getVersion()}) — ระบบตรวจสอบอัปเดตจะทำงานเต็มรูปแบบเมื่อติดตั้งจากไฟล์ Setup.exe`,
    });
  }

  try {
    const cfg = getAppSettings();
    if (cfg.githubOwner && cfg.githubRepo) {
      autoUpdater.setFeedURL({
        provider: 'github',
        owner: cfg.githubOwner,
        repo: cfg.githubRepo,
      });
    }
    broadcastStatus({
      state: 'checking',
      message: 'กำลังตรวจสอบเวอร์ชันใหม่...',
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
  broadcastStatus({
    state: 'downloading',
    progressPercent: 0,
    message: 'กำลังเริ่มดาวน์โหลดไฟล์อัปเดต...',
  });
  await autoUpdater.downloadUpdate();
}

export async function installUpdateAndRestartSafe(): Promise<void> {
  // CRITICAL: Automatically backup SQLite database before applying update
  await createDatabaseBackup(undefined, 'pre-update');
  autoUpdater.quitAndInstall(false, true);
}
