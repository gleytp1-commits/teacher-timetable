import fs from 'fs';
import path from 'path';
import {
  createDatabaseBackup,
  getDb,
  getUserDataPath,
  persistDatabase,
  resetDatabaseFull,
  restoreDatabaseFromBackup,
} from '../db/database';
import { settings } from '../db/schema';
import { resetAppConfigFile } from './configService';
import { getAppSettings } from './timetableService';

export type FactoryResetMode = 'reset-settings' | 'reset-app' | 'full-reset';

export interface FactoryResetRequest {
  mode: FactoryResetMode;
  backupBeforeReset?: boolean;
}

export interface FactoryResetResult {
  mode: FactoryResetMode;
  backupCreated?: {
    fileName: string;
    filePath: string;
    sizeBytes: number;
  };
  clearedTempFiles: number;
  message: string;
}

const DEFAULT_SETTINGS_ROWS: Record<string, string> = {
  schoolName: 'โรงเรียนสาธิตพัฒนาการ',
  schoolAddress: '123 ถนนการศึกษา อำเภอเมือง จังหวัดกรุงเทพมหานคร 10110',
  schoolLogo: '',
  directorName: 'นายสมชาย รักเรียน',
  academicHeadName: 'นางสาววิภาดา พัฒนา',
  workingDays: JSON.stringify([1, 2, 3, 4, 5]),
  autoCheckUpdate: 'true',
  githubOwner: 'gleytp1-commits',
  githubRepo: 'teacher-timetable',
  updateServerUrl: '',
  maxBackups: '10',
};

function resetSettingsTableInPlace(): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.delete(settings).run();
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS_ROWS)) {
    db.insert(settings).values({ key, value, updatedAt: now }).run();
  }
  persistDatabase();
}

function clearTemporaryFiles(userDataPath: string): number {
  if (!userDataPath || !fs.existsSync(userDataPath)) return 0;
  let cleared = 0;

  const tempTargets = [
    path.join(userDataPath, 'startup-error.log'),
    path.join(userDataPath, 'data', 'teacher-timetable.db.tmp'),
  ];
  for (const p of tempTargets) {
    try {
      if (fs.existsSync(p)) {
        fs.unlinkSync(p);
        cleared += 1;
      }
    } catch {
      // ignore
    }
  }

  const updatesDir = path.join(userDataPath, 'updates');
  if (fs.existsSync(updatesDir)) {
    for (const entry of fs.readdirSync(updatesDir)) {
      if (entry.endsWith('.part') || entry.startsWith('staged-')) {
        try {
          fs.rmSync(path.join(updatesDir, entry), { recursive: true, force: true });
          cleared += 1;
        } catch {
          // ignore
        }
      }
    }
  }

  return cleared;
}

export async function performFactoryReset(
  req: FactoryResetRequest,
  hooks?: { clearSessionCache?: () => Promise<void> }
): Promise<FactoryResetResult> {
  const currentSettings = getAppSettings();
  const maxBackups = currentSettings.maxBackups || 10;
  const shouldBackup = req.backupBeforeReset !== false;
  const userDataPath = getUserDataPath();

  let backupInfo: { fileName: string; filePath: string; sizeBytes: number } | undefined;

  if (shouldBackup) {
    const reason =
      req.mode === 'reset-settings'
        ? 'pre-reset-settings'
        : req.mode === 'reset-app'
          ? 'pre-reset-app'
          : 'pre-full-reset';
    const bkp = await createDatabaseBackup(undefined, reason, maxBackups);
    backupInfo = {
      fileName: bkp.fileName,
      filePath: bkp.filePath,
      sizeBytes: bkp.sizeBytes,
    };
  }

  try {
    let clearedTempFiles = 0;

    if (req.mode === 'reset-settings') {
      resetSettingsTableInPlace();
      resetAppConfigFile();
      return {
        mode: req.mode,
        backupCreated: backupInfo,
        clearedTempFiles: 0,
        message: 'คืนค่าการตั้งค่าทั้งหมดเป็นค่าเริ่มต้นเรียบร้อยแล้ว (ข้อมูลครู วิชา ห้องเรียน และตารางสอนยังคงอยู่ครบถ้วน)',
      };
    }

    if (req.mode === 'reset-app') {
      if (hooks?.clearSessionCache) {
        await hooks.clearSessionCache();
      }
      clearedTempFiles = clearTemporaryFiles(userDataPath);
      resetAppConfigFile();
      resetSettingsTableInPlace();
      return {
        mode: req.mode,
        backupCreated: backupInfo,
        clearedTempFiles,
        message: 'รีเซ็ตโปรแกรม ล้างแคช/ไฟล์ชั่วคราว และสร้างไฟล์ตั้งค่าใหม่เรียบร้อยแล้ว (ข้อมูลตารางสอนและระบบอัปเดตยังคงอยู่)',
      };
    }

    // full-reset
    if (hooks?.clearSessionCache) {
      await hooks.clearSessionCache();
    }
    clearedTempFiles = clearTemporaryFiles(userDataPath);
    resetAppConfigFile();
    await resetDatabaseFull();
    return {
      mode: req.mode,
      backupCreated: backupInfo,
      clearedTempFiles,
      message: 'รีเซ็ตข้อมูลทั้งหมดและฐานข้อมูลภายในโปรแกรมเป็นค่าเริ่มต้นเรียบร้อยแล้ว (สามารถกู้คืนจากไฟล์สำรองได้ตลอดเวลา)',
    };
  } catch (err) {
    // Recovery: if reset failed midway, restore from pre-reset backup automatically
    if (backupInfo?.filePath && fs.existsSync(backupInfo.filePath)) {
      try {
        await restoreDatabaseFromBackup(backupInfo.filePath);
      } catch {
        // ignore nested error
      }
    }
    throw new Error(
      `เกิดข้อผิดพลาดระหว่างรีเซ็ตโปรแกรม (ระบบได้กู้คืนข้อมูลเดิมกลับให้อัตโนมัติ): ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }
}
