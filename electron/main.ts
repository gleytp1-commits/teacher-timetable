import { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, session } from 'electron';
import path from 'path';
import fs from 'fs';
import { pathToFileURL } from 'url';
import {
  initDatabase,
  closeDatabase,
  getDbPath,
  createDatabaseBackup,
  listDatabaseBackups,
  restoreDatabaseFromBackup,
} from './db/database';
import * as service from './services/timetableService';
import * as scheduler from './services/schedulerService';
import * as bulkExport from './services/bulkExportService';
import * as substituteSvc from './services/substituteService';
import * as excelImportSvc from './services/excelImportService';
import { TimetableConflictError } from './services/conflictService';
import { exportTimetableToExcel } from './services/excelService';
import {
  initAutoUpdater,
  getUpdateStatus,
  getAboutProgramInfo,
  getChangelogHistory,
  acknowledgeUpdateBanner,
  checkForUpdatesSafe,
  downloadUpdateSafe,
  pauseUpdateDownload,
  resumeUpdateDownload,
  installUpdateAndRestartSafe,
} from './services/updaterService';
import { initConfigStore } from './services/configService';
import { performFactoryReset, type FactoryResetRequest } from './services/resetService';

let mainWindow: BrowserWindow | null = null;
const smokeTest = process.argv.includes('--smoke-test-ui');
if (smokeTest) {
  const profile = fs.mkdtempSync(path.join(app.getPath('temp'), 'timetable-ui-'));
  app.setPath('userData', profile);
}

function localDateIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// Register privileged custom protocol for serving Next.js static export offline
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

function registerOfflineStaticProtocol(): void {
  const outDir = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar', 'out')
    : path.join(__dirname, '..', 'out');

  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/' || pathname === '') {
      pathname = '/index.html';
    }

    // Prevent directory traversal outside outDir
    const resolvedOutDir = path.resolve(outDir);
    // URL paths start with /, which would reset path.resolve to the drive root.
    let filePath = path.resolve(resolvedOutDir, '.' + pathname);
    const relCheck = path.relative(resolvedOutDir, filePath);
    if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      return new Response(null, { status: 404 });
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    } else if (!fs.existsSync(filePath)) {
      const htmlCandidate = `${filePath}.html`;
      if (fs.existsSync(htmlCandidate)) {
        filePath = htmlCandidate;
      } else if (!path.extname(filePath)) {
        filePath = path.join(outDir, 'index.html');
      } else {
        return new Response(null, { status: 404 });
      }
    }

    return net.fetch(pathToFileURL(filePath).toString());
  });
}

function handleIpc<T>(channel: string, handler: (...args: any[]) => Promise<T> | T) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      const data = await handler(...args);
      return { success: true, data };
    } catch (err) {
      if (err instanceof TimetableConflictError) {
        return { success: false, error: err.message, conflicts: err.conflicts };
      }
      const message = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ';
      return { success: false, error: message };
    }
  });
}

function registerIpcHandlers(): void {
  // App Info
  handleIpc('app:getInfo', () => ({
    version: app.getVersion(),
    dbPath: getDbPath(),
    userDataPath: app.getPath('userData'),
    platform: process.platform,
  }));

  handleIpc('app:openDataFolder', async () => {
    await shell.openPath(app.getPath('userData'));
  });

  // Custom Frameless Window Controls
  handleIpc('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
  });
  handleIpc('window:toggleMaximize', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
      return false;
    }
    mainWindow.maximize();
    return true;
  });
  handleIpc('window:isMaximized', () => Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMaximized()));
  handleIpc('window:close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  });

  // Teachers
  handleIpc('teachers:list', () => service.getTeachers());
  handleIpc('teachers:create', (data) => service.createTeacher(data));
  handleIpc('teachers:update', (id: number, data) => service.updateTeacher(id, data));
  handleIpc('teachers:delete', (id: number) => service.deleteTeacher(id));

  // Subjects
  handleIpc('subjects:list', () => service.getSubjects());
  handleIpc('subjects:create', (data) => service.createSubject(data));
  handleIpc('subjects:update', (id: number, data) => service.updateSubject(id, data));
  handleIpc('subjects:delete', (id: number) => service.deleteSubject(id));

  // Classrooms
  handleIpc('classrooms:list', () => service.getClassrooms());
  handleIpc('classrooms:create', (data) => service.createClassroom(data));
  handleIpc('classrooms:update', (id: number, data) => service.updateClassroom(id, data));
  handleIpc('classrooms:delete', (id: number) => service.deleteClassroom(id));

  // Time Slots
  handleIpc('timeSlots:list', () => service.getTimeSlots());
  handleIpc('timeSlots:create', (data) => service.createTimeSlot(data));
  handleIpc('timeSlots:update', (id: number, data) => service.updateTimeSlot(id, data));
  handleIpc('timeSlots:delete', (id: number) => service.deleteTimeSlot(id));

  // Academic Years & Semesters
  handleIpc('academicYears:list', () => service.getAcademicYears());
  handleIpc('academicYears:create', (data) => service.createAcademicYear(data));
  handleIpc('academicYears:setActive', (id: number) => service.setActiveAcademicYear(id));
  handleIpc('academicYears:delete', (id: number) => service.deleteAcademicYear(id));

  handleIpc('semesters:list', (yearId?: number) => service.getSemesters(yearId));
  handleIpc('semesters:create', (data) => service.createSemester(data));
  handleIpc('semesters:setActive', (id: number) => service.setActiveSemester(id));
  handleIpc('semesters:delete', (id: number) => service.deleteSemester(id));
  handleIpc('terms:clone', (payload) => service.cloneTermData(payload));

  // Substitute Teacher Management
  handleIpc('substitutions:findCandidates', (params) => substituteSvc.findSubstituteCandidates(params));
  handleIpc('substitutions:list', (filters) => substituteSvc.listSubstitutions(filters || {}));
  handleIpc('substitutions:save', (payload) => substituteSvc.saveSubstitution(payload));
  handleIpc('substitutions:delete', (id: number) => substituteSvc.deleteSubstitution(id));
  handleIpc('substitutions:exportNoticePdf', async (filters: { academicYearId?: number; semesterId?: number; dateIso: string }) => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'บันทึกใบแจ้งการสอนแทน (PDF)',
      defaultPath: `Substitute-Notice-${filters.dateIso || localDateIso()}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการบันทึกใบแจ้งสอนแทน');
    }
    return substituteSvc.exportSubstitutionNoticePdf(result.filePath, filters);
  });

  // Bulk Excel Import
  handleIpc('excelImport:downloadTemplate', async () => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'บันทึกไฟล์ตัวอย่าง Excel สำหรับนำเข้าข้อมูลโรงเรียน',
      defaultPath: 'Teacher-Timetable-Import-Template.xlsx',
      filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการดาวน์โหลดไฟล์ตัวอย่าง');
    }
    return excelImportSvc.generateImportTemplateExcel(result.filePath);
  });

  handleIpc('excelImport:importFile', async (targetTerm: { academicYearId: number; semesterId: number }) => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'เลือกไฟล์ Excel (.xlsx) เพื่อนำเข้าข้อมูล',
      properties: ['openFile'],
      filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
    });
    if (result.canceled || result.filePaths.length === 0) {
      throw new Error('ยกเลิกการนำเข้าไฟล์ Excel');
    }
    return excelImportSvc.importSchoolDataFromExcel(result.filePaths[0], targetTerm);
  });

  // Timetable
  handleIpc('timetable:list', (filters) => service.getTimetable(filters || {}));
  handleIpc('timetable:create', (data) => service.createTimetableEntry(data));
  handleIpc('timetable:update', (id: number, data) => service.updateTimetableEntry(id, data));
  handleIpc('timetable:move', (payload) => service.moveTimetableEntry(payload));
  handleIpc('timetable:delete', (id: number) => service.deleteTimetableEntry(id));
  handleIpc('timetable:createBatch', (items: unknown[]) => service.createTimetableEntriesBatch(items));
  handleIpc('timetable:deleteBatch', (ids: number[]) => service.deleteTimetableEntriesBatch(ids));
  handleIpc('timetable:checkConflicts', (candidate, excludeId?: number) =>
    service.checkTimetableConflicts(candidate, excludeId)
  );
  handleIpc('timetable:scanAllConflicts', (filters) =>
    service.scanAllSchoolConflicts(filters || {})
  );
  handleIpc('timetable:toggleLock', (id: number, isLocked: boolean) =>
    service.toggleTimetableEntryLock(id, isLocked)
  );

  // Teaching Assignments
  handleIpc('assignments:list', (filters) => service.getTeachingAssignments(filters || {}));
  handleIpc('assignments:create', (data) => service.createTeachingAssignment(data));
  handleIpc('assignments:update', (id: number, data) => service.updateTeachingAssignment(id, data));
  handleIpc('assignments:delete', (id: number) => service.deleteTeachingAssignment(id));
  handleIpc('assignments:importFromTimetable', (academicYearId: number, semesterId: number) =>
    service.importAssignmentsFromTimetable(academicYearId, semesterId)
  );

  // Automatic Timetable Generator (OR-Tools CP-SAT)
  handleIpc('scheduler:generate', (payload) =>
    scheduler.generateTimetableSolutions(payload, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('scheduler:progress', progress);
      }
    })
  );
  handleIpc('scheduler:stop', () => scheduler.stopTimetableGeneration());
  handleIpc('scheduler:apply', (payload) => scheduler.applyGeneratedTimetable(payload));

  // Reports
  handleIpc('reports:workload', (filters) => service.getWorkloadReport(filters || {}));

  // Excel Export
  handleIpc('export:excel', async (options) => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'ส่งออกตารางสอนเป็นไฟล์ Excel',
      defaultPath: `Teacher-Timetable-${localDateIso()}.xlsx`,
      filters: [{ name: 'Excel Workbook', extensions: ['xlsx'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการส่งออกไฟล์');
    }
    await exportTimetableToExcel(result.filePath, options || {});
    return { filePath: result.filePath };
  });

  // PDF Export
  handleIpc('export:pdf', async (options?: { landscape?: boolean; title?: string }) => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'บันทึกตารางสอนเป็นไฟล์ PDF',
      defaultPath: `Teacher-Timetable-${localDateIso()}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการบันทึก PDF');
    }
    const pdfBuffer = await mainWindow.webContents.printToPDF({
      landscape: options?.landscape !== false,
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0.4, bottom: 0.4, left: 0.4, right: 0.4 },
    });
    fs.writeFileSync(result.filePath, pdfBuffer);
    return { filePath: result.filePath };
  });

  // Native Print
  handleIpc('export:print', () => {
    if (!mainWindow) throw new Error('Window not ready');
    mainWindow.webContents.print({ silent: false, printBackground: true });
  });

  // Bulk Export (Multi-Teacher PDF, PNG Folder, PNG ZIP)
  handleIpc('bulkExport:exportPdf', async (options) => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'บันทึกตารางสอนครูรวม (PDF)',
      defaultPath: `Teacher-Timetables-Bulk-${localDateIso()}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการส่งออก PDF');
    }
    return bulkExport.exportBulkTeachersPdf(result.filePath, options, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bulkExport:progress', progress);
      }
    });
  });

  handleIpc('bulkExport:exportClassroomsPdf', async (options) => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'บันทึกตารางเรียนห้องเรียนรวม (PDF)',
      defaultPath: `Classroom-Timetables-Bulk-${localDateIso()}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการส่งออก PDF ห้องเรียน');
    }
    return bulkExport.exportBulkClassroomsPdf(result.filePath, options, (progress) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('bulkExport:progress', progress);
      }
    });
  });

  handleIpc('bulkExport:chooseDirectory', async () => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'เลือกโฟลเดอร์สำหรับบันทึกไฟล์ PNG ตารางสอนครู',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || result.filePaths.length === 0) {
      throw new Error('ยกเลิกการเลือกโฟลเดอร์');
    }
    return { dirPath: result.filePaths[0] };
  });

  handleIpc('bulkExport:chooseZipPath', async () => {
    if (!mainWindow) throw new Error('Window not ready');
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'บันทึกไฟล์ ZIP รวมตารางสอนครู (PNG)',
      defaultPath: `Teacher-Timetables-PNG-${localDateIso()}.zip`,
      filters: [{ name: 'ZIP Archive', extensions: ['zip'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการบันทึกไฟล์ ZIP');
    }
    return { filePath: result.filePath };
  });

  handleIpc('bulkExport:savePngFile', (payload: { dirPath: string; fileName: string; base64Data: string }) =>
    bulkExport.saveSingleTeacherPng(payload.dirPath, payload.fileName, payload.base64Data)
  );
  handleIpc('bulkExport:saveSinglePngDialog', async (payload: { defaultFileName: string; base64Data: string }) => {
    if (!mainWindow) throw new Error('Window not ready');
    const safeDefault = `${bulkExport.sanitizeFileName((payload.defaultFileName || 'timetable').replace(/\.png$/i, ''))}.png`;
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'บันทึกตารางสอนเป็นไฟล์ภาพ PNG',
      defaultPath: safeDefault,
      filters: [{ name: 'PNG Image', extensions: ['png'] }],
    });
    if (result.canceled || !result.filePath) {
      throw new Error('ยกเลิกการบันทึกภาพ PNG');
    }
    const commaIdx = payload.base64Data.indexOf(',');
    const rawB64 = commaIdx >= 0 ? payload.base64Data.slice(commaIdx + 1) : payload.base64Data;
    fs.mkdirSync(path.dirname(result.filePath), { recursive: true });
    fs.writeFileSync(result.filePath, Buffer.from(rawB64, 'base64'));
    return { filePath: result.filePath };
  });
  handleIpc('bulkExport:startZip', (targetZipPath: string) => bulkExport.startPngZipSession(targetZipPath));
  handleIpc('bulkExport:addPngToZip', (payload: { fileName: string; base64Data: string }) =>
    bulkExport.addPngToZipSession(payload.fileName, payload.base64Data)
  );
  handleIpc('bulkExport:finishZip', () => bulkExport.finishPngZipSession());
  handleIpc('bulkExport:cancelZip', () => bulkExport.cancelPngZipSession());
  handleIpc('bulkExport:openLocation', async (targetPath: string) => {
    if (!targetPath || !fs.existsSync(targetPath)) {
      throw new Error('ไม่พบไฟล์หรือโฟลเดอร์ที่ระบุ');
    }
    if (fs.statSync(targetPath).isDirectory()) {
      await shell.openPath(targetPath);
    } else {
      shell.showItemInFolder(targetPath);
    }
  });

  // Settings
  handleIpc('settings:get', () => service.getAppSettings());
  handleIpc('settings:update', (data) => service.updateAppSettings(data || {}));

  // Backup & Restore
  handleIpc('backup:list', () => listDatabaseBackups());
  handleIpc('backup:create', async (options?: { customLocation?: boolean; reason?: string }) => {
    if (options?.customLocation && mainWindow) {
      const result = await dialog.showSaveDialog(mainWindow, {
        title: 'เลือกตำแหน่งบันทึกไฟล์สำรองฐานข้อมูล',
        defaultPath: `teacher-timetable-backup-${localDateIso()}.db`,
        filters: [{ name: 'SQLite Database', extensions: ['db'] }],
      });
      if (result.canceled || !result.filePath) {
        throw new Error('ยกเลิกการสำรองข้อมูล');
      }
      return createDatabaseBackup(result.filePath, 'custom');
    }
    const cfg = service.getAppSettings();
    return createDatabaseBackup(undefined, options?.reason || 'manual', cfg.maxBackups);
  });

  handleIpc('backup:restore', async (filePath?: string) => {
    let targetPath = filePath;
    if (!targetPath && mainWindow) {
      const result = await dialog.showOpenDialog(mainWindow, {
        title: 'เลือกไฟล์สำรองข้อมูล (.db) ที่ต้องการกู้คืน',
        properties: ['openFile'],
        filters: [{ name: 'SQLite Database', extensions: ['db'] }],
      });
      if (result.canceled || result.filePaths.length === 0) {
        throw new Error('ยกเลิกการกู้คืนข้อมูล');
      }
      targetPath = result.filePaths[0];
    }
    if (!targetPath) throw new Error('ไม่ได้ระบุไฟล์สำรองข้อมูล');
    await restoreDatabaseFromBackup(targetPath);
    return { restoredFrom: targetPath };
  });

  handleIpc('backup:delete', (filePath: string) => {
    const backupDir = path.resolve(app.getPath('userData'), 'backups');
    const resolved = path.resolve(filePath);
    const rel = path.relative(backupDir, resolved);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('ไม่อนุญาตให้ลบไฟล์นอกโฟลเดอร์สำรองข้อมูล');
    }
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  });

  // Auto Updater & Version Management
  handleIpc('updater:getStatus', () => getUpdateStatus());
  handleIpc('updater:getAbout', () => getAboutProgramInfo());
  handleIpc('updater:getChangelog', () => getChangelogHistory());
  handleIpc('updater:acknowledgeBanner', () => acknowledgeUpdateBanner());
  handleIpc('updater:check', () => checkForUpdatesSafe());
  handleIpc('updater:download', () => downloadUpdateSafe());
  handleIpc('updater:pause', () => pauseUpdateDownload());
  handleIpc('updater:resume', () => resumeUpdateDownload());
  handleIpc('updater:install', () => installUpdateAndRestartSafe());

  // Factory Reset (3 Modes + Auto Backup & Cache Clear)
  handleIpc('system:factoryReset', (payload: FactoryResetRequest) =>
    performFactoryReset(payload, {
      clearSessionCache: async () => {
        await session.defaultSession.clearCache();
      },
    })
  );
}

async function createMainWindow(): Promise<void> {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.ico')
    : path.join(__dirname, '..', 'build', 'icon.ico');

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 700,
    title: 'Teacher Timetable - โปรแกรมจัดตารางเรียนและตารางสอน',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: '#0D0F12',
    frame: false,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!smokeTest && mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Block external navigation inside the app window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const isDev = !smokeTest && !app.isPackaged && process.env.NODE_ENV !== 'production';
  if (isDev) {
    await mainWindow.loadURL('http://localhost:3000');
  } else {
    await mainWindow.loadURL('app://timetable/index.html');
  }

  if (smokeTest) {
    const contents = mainWindow.webContents;
    for (let attempt = 0; attempt < 60; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 250));
      const ready = await contents.executeJavaScript(`
        Array.from(document.querySelectorAll('aside')).some(el =>
          getComputedStyle(el).display === 'flex' &&
          el.innerText.includes(${JSON.stringify('v' + app.getVersion())})
        ) && document.querySelector('.overview') !== null
      `);
      if (ready) {
        const screenshot = await contents.capturePage();
        fs.writeFileSync(path.join(app.getPath('userData'), 'dashboard.png'), screenshot.toPNG());
        app.exit(0);
        return;
      }
    }
    app.exit(1);
    return;
  }

  initAutoUpdater(mainWindow);

  // Silently check for updates after startup if enabled & online
  const cfg = service.getAppSettings();
  if (cfg.autoCheckUpdate && app.isPackaged) {
    setTimeout(() => {
      checkForUpdatesSafe().catch(() => {
        // Never crash or hang if offline
      });
    }, 4000);
  }
}

// Single instance lock so user doesn't open two conflicting DB windows
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      if (process.platform === 'win32') {
        app.setAppUserModelId('th.school.teacher-timetable');
      }
      initConfigStore(app.getPath('userData'));
      await initDatabase(app.getPath('userData'));
      registerOfflineStaticProtocol();
      registerIpcHandlers();
      await createMainWindow();
    } catch (err) {
      const logPath = path.join(app.getPath('userData'), 'startup-error.log');
      fs.mkdirSync(path.dirname(logPath), { recursive: true });
      fs.writeFileSync(logPath, String(err instanceof Error ? err.stack : err));
      if (smokeTest) return app.exit(1);
      dialog.showErrorBox('Startup Error', String(err instanceof Error ? err.message : err));
      app.quit();
    }

    app.on('activate', async () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        await createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      closeDatabase();
      app.quit();
    }
  });

  app.on('before-quit', () => {
    closeDatabase();
  });
}
