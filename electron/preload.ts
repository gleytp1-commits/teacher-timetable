import { contextBridge, ipcRenderer } from 'electron';

// Whitelisted IPC bridge — never expose raw ipcRenderer or Node/SQLite to Renderer
const electronAPI = {
  // App Info & Window Controls
  getAppInfo: () => ipcRenderer.invoke('app:getInfo'),
  openDataFolder: () => ipcRenderer.invoke('app:openDataFolder'),
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.invoke('window:toggleMaximize'),
  windowIsMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  windowClose: () => ipcRenderer.invoke('window:close'),

  // Teachers
  getTeachers: () => ipcRenderer.invoke('teachers:list'),
  createTeacher: (data: unknown) => ipcRenderer.invoke('teachers:create', data),
  updateTeacher: (id: number, data: unknown) => ipcRenderer.invoke('teachers:update', id, data),
  deleteTeacher: (id: number) => ipcRenderer.invoke('teachers:delete', id),

  // Subjects
  getSubjects: () => ipcRenderer.invoke('subjects:list'),
  createSubject: (data: unknown) => ipcRenderer.invoke('subjects:create', data),
  updateSubject: (id: number, data: unknown) => ipcRenderer.invoke('subjects:update', id, data),
  deleteSubject: (id: number) => ipcRenderer.invoke('subjects:delete', id),

  // Classrooms
  getClassrooms: () => ipcRenderer.invoke('classrooms:list'),
  createClassroom: (data: unknown) => ipcRenderer.invoke('classrooms:create', data),
  updateClassroom: (id: number, data: unknown) => ipcRenderer.invoke('classrooms:update', id, data),
  deleteClassroom: (id: number) => ipcRenderer.invoke('classrooms:delete', id),

  // Time Slots
  getTimeSlots: () => ipcRenderer.invoke('timeSlots:list'),
  createTimeSlot: (data: unknown) => ipcRenderer.invoke('timeSlots:create', data),
  updateTimeSlot: (id: number, data: unknown) => ipcRenderer.invoke('timeSlots:update', id, data),
  deleteTimeSlot: (id: number) => ipcRenderer.invoke('timeSlots:delete', id),

  // Academic Years & Semesters
  getAcademicYears: () => ipcRenderer.invoke('academicYears:list'),
  createAcademicYear: (data: unknown) => ipcRenderer.invoke('academicYears:create', data),
  setActiveAcademicYear: (id: number) => ipcRenderer.invoke('academicYears:setActive', id),
  deleteAcademicYear: (id: number) => ipcRenderer.invoke('academicYears:delete', id),

  getSemesters: (academicYearId?: number) => ipcRenderer.invoke('semesters:list', academicYearId),
  createSemester: (data: unknown) => ipcRenderer.invoke('semesters:create', data),
  setActiveSemester: (id: number) => ipcRenderer.invoke('semesters:setActive', id),
  deleteSemester: (id: number) => ipcRenderer.invoke('semesters:delete', id),
  cloneTermData: (payload: unknown) => ipcRenderer.invoke('terms:clone', payload),

  // Substitute Teacher Management
  findSubstituteCandidates: (params: unknown) => ipcRenderer.invoke('substitutions:findCandidates', params),
  listSubstitutions: (filters?: unknown) => ipcRenderer.invoke('substitutions:list', filters),
  saveSubstitution: (payload: unknown) => ipcRenderer.invoke('substitutions:save', payload),
  deleteSubstitution: (id: number) => ipcRenderer.invoke('substitutions:delete', id),
  exportSubstitutionNoticePdf: (filters: unknown) => ipcRenderer.invoke('substitutions:exportNoticePdf', filters),

  // Bulk Excel Import
  downloadExcelImportTemplate: () => ipcRenderer.invoke('excelImport:downloadTemplate'),
  importSchoolExcel: (targetTerm: unknown) => ipcRenderer.invoke('excelImport:importFile', targetTerm),

  // Timetable
  getTimetable: (filters: unknown) => ipcRenderer.invoke('timetable:list', filters),
  createTimetableEntry: (data: unknown) => ipcRenderer.invoke('timetable:create', data),
  updateTimetableEntry: (id: number, data: unknown) => ipcRenderer.invoke('timetable:update', id, data),
  moveTimetableEntry: (payload: unknown) => ipcRenderer.invoke('timetable:move', payload),
  deleteTimetableEntry: (id: number) => ipcRenderer.invoke('timetable:delete', id),
  createTimetableEntriesBatch: (items: unknown[]) => ipcRenderer.invoke('timetable:createBatch', items),
  deleteTimetableEntriesBatch: (ids: number[]) => ipcRenderer.invoke('timetable:deleteBatch', ids),
  checkTimetableConflicts: (candidate: unknown, excludeId?: number) =>
    ipcRenderer.invoke('timetable:checkConflicts', candidate, excludeId),
  scanAllConflicts: (filters?: unknown) => ipcRenderer.invoke('timetable:scanAllConflicts', filters),
  toggleTimetableEntryLock: (id: number, isLocked: boolean) =>
    ipcRenderer.invoke('timetable:toggleLock', id, isLocked),

  // Teaching Assignments
  getTeachingAssignments: (filters?: unknown) => ipcRenderer.invoke('assignments:list', filters),
  createTeachingAssignment: (data: unknown) => ipcRenderer.invoke('assignments:create', data),
  updateTeachingAssignment: (id: number, data: unknown) => ipcRenderer.invoke('assignments:update', id, data),
  deleteTeachingAssignment: (id: number) => ipcRenderer.invoke('assignments:delete', id),
  importAssignmentsFromTimetable: (academicYearId: number, semesterId: number) =>
    ipcRenderer.invoke('assignments:importFromTimetable', academicYearId, semesterId),

  // Automatic Timetable Generator
  generateTimetable: (payload: unknown) => ipcRenderer.invoke('scheduler:generate', payload),
  stopTimetableGeneration: () => ipcRenderer.invoke('scheduler:stop'),
  applyGeneratedTimetable: (payload: unknown) => ipcRenderer.invoke('scheduler:apply', payload),
  onSchedulerProgress: (callback: (progress: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: unknown) => callback(progress);
    ipcRenderer.on('scheduler:progress', listener);
    return () => {
      ipcRenderer.removeListener('scheduler:progress', listener);
    };
  },

  // Reports & Exports
  getWorkloadReport: (filters: unknown) => ipcRenderer.invoke('reports:workload', filters),
  exportExcel: (options: unknown) => ipcRenderer.invoke('export:excel', options),
  exportPdf: (options?: unknown) => ipcRenderer.invoke('export:pdf', options),
  printCurrentView: () => ipcRenderer.invoke('export:print'),

  // Bulk Export PDF & PNG
  bulkExportPdf: (options: unknown) => ipcRenderer.invoke('bulkExport:exportPdf', options),
  bulkExportClassroomsPdf: (options: unknown) => ipcRenderer.invoke('bulkExport:exportClassroomsPdf', options),
  bulkChooseDirectory: () => ipcRenderer.invoke('bulkExport:chooseDirectory'),
  bulkChooseZipPath: () => ipcRenderer.invoke('bulkExport:chooseZipPath'),
  bulkSavePngFile: (payload: unknown) => ipcRenderer.invoke('bulkExport:savePngFile', payload),
  bulkSaveSinglePngDialog: (payload: unknown) => ipcRenderer.invoke('bulkExport:saveSinglePngDialog', payload),
  bulkStartZip: (targetZipPath: string) => ipcRenderer.invoke('bulkExport:startZip', targetZipPath),
  bulkAddPngToZip: (payload: unknown) => ipcRenderer.invoke('bulkExport:addPngToZip', payload),
  bulkFinishZip: () => ipcRenderer.invoke('bulkExport:finishZip'),
  bulkCancelZip: () => ipcRenderer.invoke('bulkExport:cancelZip'),
  bulkOpenLocation: (targetPath: string) => ipcRenderer.invoke('bulkExport:openLocation', targetPath),
  onBulkExportProgress: (callback: (progress: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: unknown) => callback(progress);
    ipcRenderer.on('bulkExport:progress', listener);
    return () => {
      ipcRenderer.removeListener('bulkExport:progress', listener);
    };
  },

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (data: unknown) => ipcRenderer.invoke('settings:update', data),

  // Backup & Restore
  listBackups: () => ipcRenderer.invoke('backup:list'),
  createBackup: (options?: unknown) => ipcRenderer.invoke('backup:create', options),
  restoreBackup: (filePath?: string) => ipcRenderer.invoke('backup:restore', filePath),
  deleteBackup: (filePath: string) => ipcRenderer.invoke('backup:delete', filePath),

  // Auto Updater & Version Management
  getUpdateStatus: () => ipcRenderer.invoke('updater:getStatus'),
  getAboutInfo: () => ipcRenderer.invoke('updater:getAbout'),
  getChangelog: () => ipcRenderer.invoke('updater:getChangelog'),
  acknowledgeUpdateBanner: () => ipcRenderer.invoke('updater:acknowledgeBanner'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  pauseUpdateDownload: () => ipcRenderer.invoke('updater:pause'),
  resumeUpdateDownload: () => ipcRenderer.invoke('updater:resume'),
  installUpdateAndRestart: () => ipcRenderer.invoke('updater:install'),
  onUpdateStatus: (callback: (status: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: unknown) => callback(status);
    ipcRenderer.on('updater:status', listener);
    return () => {
      ipcRenderer.removeListener('updater:status', listener);
    };
  },

  // Factory Reset
  performFactoryReset: (payload: unknown) => ipcRenderer.invoke('system:factoryReset', payload),
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
