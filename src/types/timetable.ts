export interface TeacherUnavailableSlot {
  dayOfWeek: number;
  timeSlotId: number;
}

export interface Teacher {
  id: number;
  code: string;
  prefix: string;
  firstName: string;
  lastName: string;
  department: string;
  email: string;
  phone: string;
  maxPeriodsPerWeek: number;
  color: string;
  isActive: boolean;
  qualifiedSubjectIds?: number[];
  unavailableDays?: number[];
  unavailableSlots?: TeacherUnavailableSlot[];
  createdAt: string;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  shortName: string;
  gradeLevel?: string;
  department: string;
  credits: number;
  periodsPerWeek: number;
  periodsPerSession?: number;
  isHeavy?: boolean;
  color: string;
  createdAt: string;
}

export interface Classroom {
  id: number;
  name: string;
  gradeLevel: string;
  roomNumber: string;
  building: string;
  capacity: number;
  homeroomTeacherId: number | null;
  createdAt: string;
}

export interface TimeSlot {
  id: number;
  periodNumber: number;
  name: string;
  startTime: string;
  endTime: string;
  isBreak: boolean;
  isActivity?: boolean;
  sortOrder: number;
}

export interface AcademicYear {
  id: number;
  year: string;
  isActive: boolean;
  createdAt: string;
}

export interface Semester {
  id: number;
  academicYearId: number;
  termNumber: number;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

export interface TimetableEntry {
  id: number;
  academicYearId: number;
  semesterId: number;
  dayOfWeek: number;
  timeSlotId: number;
  teacherId: number;
  subjectId: number;
  classroomId: number;
  studentGroup: string;
  roomOverride: string;
  notes: string;
  isLocked?: boolean;
  createdAt: string;
  updatedAt: string;
  // Joined display fields
  teacherName?: string;
  teacherColor?: string;
  subjectCode?: string;
  subjectName?: string;
  subjectShortName?: string;
  subjectColor?: string;
  classroomName?: string;
  roomNumber?: string;
}

export interface TeachingAssignment {
  id: number;
  academicYearId: number;
  semesterId: number;
  teacherId: number;
  subjectId: number;
  classroomId: number;
  studentGroup: string;
  periodsPerWeek: number;
  periodsPerSession: number;
  createdAt: string;
  teacherName?: string;
  teacherColor?: string;
  subjectCode?: string;
  subjectName?: string;
  subjectShortName?: string;
  subjectColor?: string;
  subjectDepartment?: string;
  classroomName?: string;
  gradeLevel?: string;
}

export interface SoftWeights {
  spreadAcrossWeek: number;
  avoidConsecutiveSameSubject: number;
  balanceHeavyLight: number;
  minimizeTeacherGaps: number;
  balanceTeacherWorkload: number;
  avoidLongConsecutiveTeaching: number;
  avoidRepeatSubjectSameDay: number;
  contiguousTeacherFreeTime: number;
}

export interface SolverProgressEvent {
  percent: number;
  stage: string;
  message: string;
}

export interface GeneratedEntryPreview {
  dayOfWeek: number;
  timeSlotId: number;
  teacherId: number;
  subjectId: number;
  classroomId: number;
  studentGroup: string;
  roomOverride: string;
  notes: string;
  isLocked: boolean;
  teacherName: string;
  teacherColor: string;
  subjectCode: string;
  subjectName: string;
  subjectShortName: string;
  subjectColor: string;
  classroomName: string;
}

export interface GeneratedSolution {
  index: number;
  label: string;
  fitnessScore: number;
  solverStatus: string;
  objectiveValue: number;
  verifiedHardConstraints: boolean;
  softMetrics: {
    sameDayRepeatPenalty: number;
    consecutiveSubjectPenalty: number;
    heavyLightPenalty: number;
    teacherGapPenalty: number;
    workloadBalancePenalty: number;
    longConsecutivePenalty: number;
    fragmentedFreePenalty: number;
  };
  entries: GeneratedEntryPreview[];
}

export interface ImpossibleScheduleDiagnostics {
  reasons: string[];
  constrainedTeachers: {
    teacherId: number;
    teacherName: string;
    requiredPeriods: number;
    availablePeriods: number;
    maxPeriodsPerWeek: number;
    reason: string;
  }[];
  unschedulableSubjects: {
    subjectId: number;
    subjectName: string;
    classroomName: string;
    teacherName: string;
    requiredPeriods: number;
    missingPeriods: number;
    reason: string;
  }[];
  missingPeriodsTotal: number;
  suggestions: string[];
}

export interface GenerateTimetableResult {
  status: 'ok' | 'infeasible' | 'stopped' | 'error';
  message: string;
  elapsedMs: number;
  engineType: 'executable' | 'python';
  stats: {
    totalClassrooms: number;
    totalTeachers: number;
    totalAssignments: number;
    totalRequiredPeriods: number;
    lockedPeriods: number;
    teachingSlotsPerWeek: number;
  };
  solutions: GeneratedSolution[];
  diagnostics: ImpossibleScheduleDiagnostics | null;
}

export interface AppSettings {
  schoolName: string;
  schoolAddress: string;
  schoolLogo?: string;
  directorName: string;
  academicHeadName: string;
  workingDays: number[]; // e.g., [1,2,3,4,5]
  autoCheckUpdate: boolean;
  githubOwner: string;
  githubRepo: string;
  updateServerUrl?: string;
  maxBackups?: number;
}

export interface BackupFileInfo {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  createdAt: string;
  reason: string;
}

export interface WorkloadItem {
  teacherId: number;
  teacherCode: string;
  teacherName: string;
  department: string;
  maxPeriodsPerWeek: number;
  totalPeriods: number;
  utilizationPercent: number;
  isOverloaded: boolean;
  subjectBreakdown: {
    subjectId: number;
    subjectCode: string;
    subjectName: string;
    classroomNames: string[];
    periods: number;
  }[];
  dailyCounts: Record<number, number>;
}

export interface UpdateStatus {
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
  source?: 'github' | 'custom-server';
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

export interface ChangelogEntry {
  version: string;
  build?: number;
  release_date: string;
  changes: string[];
}

export type FactoryResetMode = 'reset-settings' | 'reset-app' | 'full-reset';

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

export type ConflictType = 'teacher' | 'classroom' | 'student_group';

export interface ConflictDetail {
  type: ConflictType;
  typeLabel: string;
  message: string;
  dayOfWeek: number;
  dayName: string;
  proposedTime: string;
  conflictingTime: string;
  conflictingEntryId: number;
  conflictingTimeSlotId: number;
  conflictingSubjectName: string;
  conflictingTeacherName: string;
  conflictingClassroomName: string;
  conflictingRoom: string;
  conflictingStudentGroup: string;
}

export interface ConflictPair {
  type: ConflictType;
  typeLabel: string;
  dayOfWeek: number;
  dayName: string;
  resourceName: string;
  entryA: {
    id: number;
    timeSlotId: number;
    timeRange: string;
    subjectName: string;
    teacherName: string;
    classroomName: string;
    room: string;
    studentGroup: string;
  };
  entryB: {
    id: number;
    timeSlotId: number;
    timeRange: string;
    subjectName: string;
    teacherName: string;
    classroomName: string;
    room: string;
    studentGroup: string;
  };
  message: string;
}

export interface SchoolConflictReport {
  totalConflicts: number;
  teacherConflicts: ConflictPair[];
  classroomConflicts: ConflictPair[];
  studentGroupConflicts: ConflictPair[];
  affectedEntryIds: number[];
  affectedCellKeys: string[];
  checkedEntriesCount: number;
  checkedAt: string;
}

export interface IpcResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  conflicts?: ConflictDetail[];
}

export interface BulkExportProgress {
  current: number;
  total: number;
  percent: number;
  message: string;
}

export interface BulkPdfOptions {
  academicYearId?: number;
  semesterId?: number;
  teacherIds: number[];
  paperSize: 'A4' | 'A3';
  orientation: 'landscape' | 'portrait';
  fontFamily: 'Sarabun' | 'Kanit';
  sortBy: 'name' | 'code' | 'department';
}

export interface BulkClassroomPdfOptions {
  academicYearId?: number;
  semesterId?: number;
  classroomIds: number[];
  paperSize: 'A4' | 'A3';
  orientation: 'landscape' | 'portrait';
  fontFamily: 'Sarabun' | 'Kanit';
  sortBy: 'name' | 'grade';
}

export interface SubstituteCandidate {
  teacherId: number;
  teacherCode: string;
  teacherName: string;
  department: string;
  color: string;
  isQualified: boolean;
  sameDepartment: boolean;
  weeklyPeriods: number;
  dayPeriods: number;
  maxPeriodsPerWeek: number;
  score: number;
  reasonTag: string;
}

export interface AbsentPeriodSlot {
  entryId: number;
  dayOfWeek: number;
  timeSlotId: number;
  slotName: string;
  startTime: string;
  endTime: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  subjectDepartment: string;
  classroomId: number;
  classroomName: string;
  existingSubstitutionId?: number;
  assignedSubstituteId?: number;
  assignedSubstituteName?: string;
  candidates: SubstituteCandidate[];
}

export interface SubstitutionRecord {
  id: number;
  academicYearId: number;
  semesterId: number;
  dateIso: string;
  dayOfWeek: number;
  timeSlotId: number;
  absentTeacherId: number;
  substituteTeacherId: number;
  subjectId: number;
  classroomId: number;
  reason: string;
  notes: string;
  createdAt: string;
  absentTeacherName: string;
  substituteTeacherName: string;
  subjectCode: string;
  subjectName: string;
  classroomName: string;
  slotName: string;
  startTime: string;
  endTime: string;
}

export interface ExcelImportSummary {
  teachersAdded: number;
  teachersUpdated: number;
  subjectsAdded: number;
  subjectsUpdated: number;
  classroomsAdded: number;
  classroomsUpdated: number;
  assignmentsAdded: number;
  warnings: string[];
}

export interface ElectronAPI {
  // App info & Window Controls
  getAppInfo: () => Promise<IpcResult<{ version: string; dbPath: string; userDataPath: string; platform: string }>>;
  openDataFolder: () => Promise<IpcResult<void>>;
  windowMinimize?: () => Promise<IpcResult<void>>;
  windowToggleMaximize?: () => Promise<IpcResult<boolean>>;
  windowIsMaximized?: () => Promise<IpcResult<boolean>>;
  windowClose?: () => Promise<IpcResult<void>>;

  // Teachers
  getTeachers: () => Promise<IpcResult<Teacher[]>>;
  createTeacher: (data: Omit<Teacher, 'id' | 'createdAt'>) => Promise<IpcResult<Teacher>>;
  updateTeacher: (id: number, data: Partial<Omit<Teacher, 'id' | 'createdAt'>>) => Promise<IpcResult<Teacher>>;
  deleteTeacher: (id: number) => Promise<IpcResult<void>>;

  // Subjects
  getSubjects: () => Promise<IpcResult<Subject[]>>;
  createSubject: (data: Omit<Subject, 'id' | 'createdAt'>) => Promise<IpcResult<Subject>>;
  updateSubject: (id: number, data: Partial<Omit<Subject, 'id' | 'createdAt'>>) => Promise<IpcResult<Subject>>;
  deleteSubject: (id: number) => Promise<IpcResult<void>>;

  // Classrooms
  getClassrooms: () => Promise<IpcResult<Classroom[]>>;
  createClassroom: (
    data: Omit<Classroom, 'id' | 'createdAt' | 'roomNumber' | 'building' | 'capacity'> &
      Partial<Pick<Classroom, 'roomNumber' | 'building' | 'capacity'>>
  ) => Promise<IpcResult<Classroom>>;
  updateClassroom: (id: number, data: Partial<Omit<Classroom, 'id' | 'createdAt'>>) => Promise<IpcResult<Classroom>>;
  deleteClassroom: (id: number) => Promise<IpcResult<void>>;

  // Time Slots
  getTimeSlots: () => Promise<IpcResult<TimeSlot[]>>;
  createTimeSlot: (data: Omit<TimeSlot, 'id'>) => Promise<IpcResult<TimeSlot>>;
  updateTimeSlot: (id: number, data: Partial<Omit<TimeSlot, 'id'>>) => Promise<IpcResult<TimeSlot>>;
  deleteTimeSlot: (id: number) => Promise<IpcResult<void>>;

  // Academic Years & Semesters
  getAcademicYears: () => Promise<IpcResult<AcademicYear[]>>;
  createAcademicYear: (data: { year: string; isActive?: boolean }) => Promise<IpcResult<AcademicYear>>;
  setActiveAcademicYear: (id: number) => Promise<IpcResult<void>>;
  deleteAcademicYear: (id: number) => Promise<IpcResult<void>>;

  getSemesters: (academicYearId?: number) => Promise<IpcResult<Semester[]>>;
  createSemester: (data: Omit<Semester, 'id'>) => Promise<IpcResult<Semester>>;
  setActiveSemester: (id: number) => Promise<IpcResult<void>>;
  deleteSemester: (id: number) => Promise<IpcResult<void>>;
  cloneTermData: (payload: {
    sourceAcademicYearId: number;
    sourceSemesterId: number;
    targetAcademicYearId: number;
    targetSemesterId: number;
    includeAssignments?: boolean;
    includeTimetable?: boolean;
    overwriteTarget?: boolean;
  }) => Promise<IpcResult<{ copiedAssignments: number; copiedTimetable: number }>>;

  // Substitute Teacher Management
  findSubstituteCandidates: (params: {
    academicYearId: number;
    semesterId: number;
    absentTeacherId: number;
    dateIso: string;
  }) => Promise<IpcResult<{ dayOfWeek: number; periods: AbsentPeriodSlot[] }>>;
  listSubstitutions: (filters?: {
    academicYearId?: number;
    semesterId?: number;
    dateIso?: string;
  }) => Promise<IpcResult<SubstitutionRecord[]>>;
  saveSubstitution: (payload: {
    academicYearId: number;
    semesterId: number;
    dateIso: string;
    dayOfWeek: number;
    timeSlotId: number;
    absentTeacherId: number;
    substituteTeacherId: number;
    subjectId: number;
    classroomId: number;
    reason?: string;
    notes?: string;
  }) => Promise<IpcResult<unknown>>;
  deleteSubstitution: (id: number) => Promise<IpcResult<void>>;
  exportSubstitutionNoticePdf: (filters: {
    academicYearId?: number;
    semesterId?: number;
    dateIso: string;
  }) => Promise<IpcResult<{ filePath: string; count: number }>>;

  // Bulk Excel Import
  downloadExcelImportTemplate: () => Promise<IpcResult<{ filePath: string }>>;
  importSchoolExcel: (targetTerm: {
    academicYearId: number;
    semesterId: number;
  }) => Promise<IpcResult<ExcelImportSummary>>;

  // Timetable
  getTimetable: (filters: {
    academicYearId?: number;
    semesterId?: number;
    teacherId?: number;
    classroomId?: number;
  }) => Promise<IpcResult<TimetableEntry[]>>;
  createTimetableEntry: (
    data: Omit<TimetableEntry, 'id' | 'createdAt' | 'updatedAt' | 'teacherName' | 'teacherColor' | 'subjectCode' | 'subjectName' | 'subjectShortName' | 'subjectColor' | 'classroomName' | 'roomNumber'>
  ) => Promise<IpcResult<TimetableEntry>>;
  updateTimetableEntry: (
    id: number,
    data: Partial<Omit<TimetableEntry, 'id' | 'createdAt' | 'updatedAt'>>
  ) => Promise<IpcResult<TimetableEntry>>;
  moveTimetableEntry: (payload: {
    entryId: number;
    targetDayOfWeek: number;
    targetTimeSlotId: number;
    swapIfOccupied?: boolean;
  }) => Promise<IpcResult<void>>;
  deleteTimetableEntry: (id: number) => Promise<IpcResult<void>>;
  createTimetableEntriesBatch: (
    items: Omit<TimetableEntry, 'id' | 'createdAt' | 'updatedAt' | 'teacherName' | 'teacherColor' | 'subjectCode' | 'subjectName' | 'subjectShortName' | 'subjectColor' | 'classroomName' | 'roomNumber'>[]
  ) => Promise<IpcResult<TimetableEntry[]>>;
  deleteTimetableEntriesBatch: (ids: number[]) => Promise<IpcResult<void>>;
  checkTimetableConflicts: (
    candidate: {
      academicYearId: number;
      semesterId: number;
      dayOfWeek: number;
      timeSlotId: number;
      teacherId: number;
      classroomId: number;
      roomOverride?: string;
      studentGroup?: string;
    },
    excludeId?: number
  ) => Promise<IpcResult<ConflictDetail[]>>;
  scanAllConflicts: (filters?: {
    academicYearId?: number;
    semesterId?: number;
  }) => Promise<IpcResult<SchoolConflictReport>>;
  toggleTimetableEntryLock: (id: number, isLocked: boolean) => Promise<IpcResult<TimetableEntry>>;

  // Teaching Assignments
  getTeachingAssignments: (filters?: {
    academicYearId?: number;
    semesterId?: number;
  }) => Promise<IpcResult<TeachingAssignment[]>>;
  createTeachingAssignment: (data: {
    academicYearId: number;
    semesterId: number;
    teacherId: number;
    subjectId: number;
    classroomId: number;
    studentGroup?: string;
    periodsPerWeek: number;
    periodsPerSession?: number;
  }) => Promise<IpcResult<TeachingAssignment>>;
  updateTeachingAssignment: (
    id: number,
    data: Partial<{
      teacherId: number;
      subjectId: number;
      classroomId: number;
      studentGroup: string;
      periodsPerWeek: number;
      periodsPerSession: number;
    }>
  ) => Promise<IpcResult<TeachingAssignment>>;
  deleteTeachingAssignment: (id: number) => Promise<IpcResult<void>>;
  importAssignmentsFromTimetable: (
    academicYearId: number,
    semesterId: number
  ) => Promise<IpcResult<{ imported: number }>>;

  // Automatic Timetable Generator
  generateTimetable: (payload: {
    academicYearId: number;
    semesterId: number;
    mode?: 'generate' | 'optimize' | 'regenerate';
    numSolutions?: number;
    timeLimitSeconds?: number;
    respectLockedEntries?: boolean;
    weights?: Partial<SoftWeights>;
  }) => Promise<IpcResult<GenerateTimetableResult>>;
  stopTimetableGeneration: () => Promise<IpcResult<{ stopped: boolean }>>;
  applyGeneratedTimetable: (payload: {
    academicYearId: number;
    semesterId: number;
    entries: {
      dayOfWeek: number;
      timeSlotId: number;
      teacherId: number;
      subjectId: number;
      classroomId: number;
      studentGroup?: string;
      roomOverride?: string;
      notes?: string;
      isLocked?: boolean;
    }[];
    keepLockedEntries?: boolean;
  }) => Promise<IpcResult<{ savedCount: number; insertedCount: number; preservedLockedCount: number }>>;
  onSchedulerProgress: (callback: (progress: SolverProgressEvent) => void) => () => void;

  // Reports & Exports
  getWorkloadReport: (filters: { academicYearId?: number; semesterId?: number }) => Promise<IpcResult<WorkloadItem[]>>;
  exportExcel: (options: {
    academicYearId?: number;
    semesterId?: number;
    teacherId?: number;
    classroomId?: number;
    title?: string;
  }) => Promise<IpcResult<{ filePath: string }>>;
  exportPdf: (options?: { landscape?: boolean; title?: string }) => Promise<IpcResult<{ filePath: string }>>;
  printCurrentView: () => Promise<IpcResult<void>>;

  // Bulk Export PDF & PNG
  bulkExportPdf: (
    options: BulkPdfOptions
  ) => Promise<IpcResult<{ filePath: string; pageCount: number; teacherCount: number }>>;
  bulkExportClassroomsPdf: (
    options: BulkClassroomPdfOptions
  ) => Promise<IpcResult<{ filePath: string; pageCount: number; classroomCount: number }>>;
  bulkChooseDirectory: () => Promise<IpcResult<{ dirPath: string }>>;
  bulkChooseZipPath: () => Promise<IpcResult<{ filePath: string }>>;
  bulkSavePngFile: (payload: {
    dirPath: string;
    fileName: string;
    base64Data: string;
  }) => Promise<IpcResult<{ filePath: string }>>;
  bulkSaveSinglePngDialog: (payload: {
    defaultFileName: string;
    base64Data: string;
  }) => Promise<IpcResult<{ filePath: string }>>;
  bulkStartZip: (targetZipPath: string) => Promise<IpcResult<{ started: boolean }>>;
  bulkAddPngToZip: (payload: { fileName: string; base64Data: string }) => Promise<IpcResult<{ count: number }>>;
  bulkFinishZip: () => Promise<IpcResult<{ filePath: string; fileCount: number; sizeBytes: number }>>;
  bulkCancelZip: () => Promise<IpcResult<void>>;
  bulkOpenLocation: (targetPath: string) => Promise<IpcResult<void>>;
  onBulkExportProgress: (callback: (progress: BulkExportProgress) => void) => () => void;

  // Settings
  getSettings: () => Promise<IpcResult<AppSettings>>;
  updateSettings: (data: Partial<AppSettings>) => Promise<IpcResult<AppSettings>>;

  // Backup & Restore
  listBackups: () => Promise<IpcResult<BackupFileInfo[]>>;
  createBackup: (options?: { customLocation?: boolean; reason?: string }) => Promise<IpcResult<BackupFileInfo>>;
  restoreBackup: (filePath?: string) => Promise<IpcResult<{ restoredFrom: string }>>;
  deleteBackup: (filePath: string) => Promise<IpcResult<void>>;

  // Auto Updater & Version Management
  getUpdateStatus: () => Promise<IpcResult<UpdateStatus>>;
  getAboutInfo: () => Promise<IpcResult<AboutProgramInfo>>;
  getChangelog: () => Promise<IpcResult<ChangelogEntry[]>>;
  acknowledgeUpdateBanner: () => Promise<IpcResult<void>>;
  checkForUpdates: () => Promise<IpcResult<UpdateStatus>>;
  downloadUpdate: () => Promise<IpcResult<void>>;
  pauseUpdateDownload: () => Promise<IpcResult<{ paused: boolean }>>;
  resumeUpdateDownload: () => Promise<IpcResult<void>>;
  installUpdateAndRestart: () => Promise<IpcResult<void>>;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;

  // Factory Reset
  performFactoryReset: (payload: {
    mode: FactoryResetMode;
    backupBeforeReset?: boolean;
  }) => Promise<IpcResult<FactoryResetResult>>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export const THAI_DAYS: { id: number; name: string; shortName: string }[] = [
  { id: 1, name: 'จันทร์', shortName: 'จ.' },
  { id: 2, name: 'อังคาร', shortName: 'อ.' },
  { id: 3, name: 'พุธ', shortName: 'พ.' },
  { id: 4, name: 'พฤหัสบดี', shortName: 'พฤ.' },
  { id: 5, name: 'ศุกร์', shortName: 'ศ.' },
  { id: 6, name: 'เสาร์', shortName: 'ส.' },
  { id: 7, name: 'อาทิตย์', shortName: 'อา.' },
];
