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
  createdAt: string;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  shortName: string;
  department: string;
  credits: number;
  periodsPerWeek: number;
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

export interface AppSettings {
  schoolName: string;
  schoolAddress: string;
  directorName: string;
  academicHeadName: string;
  workingDays: number[]; // e.g., [1,2,3,4,5]
  autoCheckUpdate: boolean;
  githubOwner: string;
  githubRepo: string;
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

export interface ElectronAPI {
  // App info
  getAppInfo: () => Promise<IpcResult<{ version: string; dbPath: string; userDataPath: string; platform: string }>>;
  openDataFolder: () => Promise<IpcResult<void>>;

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
  createClassroom: (data: Omit<Classroom, 'id' | 'createdAt'>) => Promise<IpcResult<Classroom>>;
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

  // Settings
  getSettings: () => Promise<IpcResult<AppSettings>>;
  updateSettings: (data: Partial<AppSettings>) => Promise<IpcResult<AppSettings>>;

  // Backup & Restore
  listBackups: () => Promise<IpcResult<BackupFileInfo[]>>;
  createBackup: (options?: { customLocation?: boolean; reason?: string }) => Promise<IpcResult<BackupFileInfo>>;
  restoreBackup: (filePath?: string) => Promise<IpcResult<{ restoredFrom: string }>>;
  deleteBackup: (filePath: string) => Promise<IpcResult<void>>;

  // Auto Updater
  getUpdateStatus: () => Promise<IpcResult<UpdateStatus>>;
  checkForUpdates: () => Promise<IpcResult<UpdateStatus>>;
  downloadUpdate: () => Promise<IpcResult<void>>;
  installUpdateAndRestart: () => Promise<IpcResult<void>>;
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void;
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
