import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from 'sql.js';
import { drizzle, SQLJsDatabase } from 'drizzle-orm/sql-js';
import path from 'path';
import fs from 'fs';
import * as schema from './schema';

export type AppDatabase = SQLJsDatabase<typeof schema>;

let sqlStatic: SqlJsStatic | null = null;
let sqliteInstance: SqlJsDatabase | null = null;
let drizzleInstance: AppDatabase | null = null;
let currentDbPath = '';
let currentBackupDir = '';
let currentUserDataPath = '';

export function getDbPath(): string {
  return currentDbPath;
}

export function getBackupDir(): string {
  return currentBackupDir;
}

export function getUserDataPath(): string {
  return currentUserDataPath;
}

export function getDb(): AppDatabase {
  if (!drizzleInstance) {
    throw new Error('Database has not been initialized yet.');
  }
  return drizzleInstance;
}

export function getRawSqlite(): SqlJsDatabase {
  if (!sqliteInstance) {
    throw new Error('SQLite instance has not been initialized yet.');
  }
  return sqliteInstance;
}

function resolveSqlWasmPath(): string {
  // Works both in dev (node_modules) and packaged Electron (extraResources / asar.unpacked)
  const candidates = [
    path.join(process.resourcesPath || '', 'sql-wasm.wasm'),
    path.join(process.resourcesPath || '', 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(__dirname, '..', '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return require.resolve('sql.js/dist/sql-wasm.wasm');
}

async function ensureSqlJs(): Promise<SqlJsStatic> {
  if (!sqlStatic) {
    const wasmPath = resolveSqlWasmPath();
    const wasmBinary = fs.readFileSync(wasmPath);
    sqlStatic = await initSqlJs({ wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) });
  }
  return sqlStatic;
}

/**
 * Atomically persist the in-memory SQLite database to disk so data is never lost
 * on crash, power-off, restart, or application update.
 */
export function persistDatabase(): void {
  if (!sqliteInstance || !currentDbPath) return;
  const data = sqliteInstance.export();
  const buffer = Buffer.from(data);
  const tmpPath = `${currentDbPath}.tmp`;
  fs.writeFileSync(tmpPath, buffer);
  fs.renameSync(tmpPath, currentDbPath);
}

export async function initDatabase(userDataPath: string): Promise<{ db: AppDatabase; dbPath: string }> {
  currentUserDataPath = userDataPath;
  const dataDir = path.join(userDataPath, 'data');
  const backupDir = path.join(userDataPath, 'backups');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  currentDbPath = path.join(dataDir, 'teacher-timetable.db');
  currentBackupDir = backupDir;

  await openConnection();
  createTablesIfNotExist();
  ensureColumnMigrations();
  seedInitialDataIfEmpty();
  // Migrate placeholder GitHub owner from initial build to real repository owner
  getRawSqlite().run("UPDATE settings SET value = 'gleytp1-commits' WHERE key = 'githubOwner' AND value = 'school-dev'");
  persistDatabase();

  return { db: drizzleInstance!, dbPath: currentDbPath };
}

async function openConnection(): Promise<void> {
  const SQL = await ensureSqlJs();
  if (sqliteInstance) {
    try {
      sqliteInstance.close();
    } catch {
      // ignore
    }
  }
  if (fs.existsSync(currentDbPath)) {
    const fileBuffer = fs.readFileSync(currentDbPath);
    sqliteInstance = new SQL.Database(new Uint8Array(fileBuffer));
  } else {
    sqliteInstance = new SQL.Database();
  }
  sqliteInstance.run('PRAGMA foreign_keys = ON;');
  drizzleInstance = drizzle(sqliteInstance, { schema });
}

export function closeDatabase(): void {
  if (sqliteInstance) {
    try {
      persistDatabase();
      sqliteInstance.close();
    } catch {
      // ignore
    }
    sqliteInstance = null;
    drizzleInstance = null;
  }
}

function createTablesIfNotExist(): void {
  const db = getRawSqlite();
  db.run(`
    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      prefix TEXT NOT NULL DEFAULT 'ครู',
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      department TEXT NOT NULL DEFAULT 'ทั่วไป',
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      max_periods_per_week INTEGER NOT NULL DEFAULT 20,
      color TEXT NOT NULL DEFAULT '#2563eb',
      is_active INTEGER NOT NULL DEFAULT 1,
      qualified_subject_ids TEXT NOT NULL DEFAULT '[]',
      unavailable_days TEXT NOT NULL DEFAULT '[]',
      unavailable_slots TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      grade_level TEXT NOT NULL DEFAULT '',
      department TEXT NOT NULL DEFAULT 'ทั่วไป',
      credits REAL NOT NULL DEFAULT 1.0,
      periods_per_week INTEGER NOT NULL DEFAULT 2,
      periods_per_session INTEGER NOT NULL DEFAULT 1,
      is_heavy INTEGER NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#4f46e5',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classrooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      grade_level TEXT NOT NULL,
      room_number TEXT NOT NULL,
      building TEXT NOT NULL DEFAULT 'อาคาร 1',
      capacity INTEGER NOT NULL DEFAULT 40,
      homeroom_teacher_id INTEGER REFERENCES teachers(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS time_slots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      period_number INTEGER NOT NULL,
      name TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_break INTEGER NOT NULL DEFAULT 0,
      is_activity INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS semesters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      term_number INTEGER NOT NULL,
      name TEXT NOT NULL,
      start_date TEXT NOT NULL DEFAULT '',
      end_date TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS timetable_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
      day_of_week INTEGER NOT NULL,
      time_slot_id INTEGER NOT NULL REFERENCES time_slots(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      student_group TEXT NOT NULL DEFAULT '',
      room_override TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      is_locked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS teaching_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      student_group TEXT NOT NULL DEFAULT '',
      periods_per_week INTEGER NOT NULL DEFAULT 2,
      periods_per_session INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_assignments_year_sem ON teaching_assignments(academic_year_id, semester_id);

    CREATE INDEX IF NOT EXISTS idx_timetable_year_sem ON timetable_entries(academic_year_id, semester_id);
    CREATE INDEX IF NOT EXISTS idx_timetable_teacher_slot ON timetable_entries(academic_year_id, semester_id, teacher_id, day_of_week, time_slot_id);
    CREATE INDEX IF NOT EXISTS idx_timetable_class_slot ON timetable_entries(academic_year_id, semester_id, classroom_id, day_of_week, time_slot_id);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS substitutions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
      semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
      date_iso TEXT NOT NULL,
      day_of_week INTEGER NOT NULL,
      time_slot_id INTEGER NOT NULL REFERENCES time_slots(id) ON DELETE CASCADE,
      absent_teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      substitute_teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
      reason TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_substitutions_date ON substitutions(date_iso, academic_year_id, semester_id);
  `);
}

function ensureColumnMigrations(): void {
  const db = getRawSqlite();
  const addColIfMissing = (table: string, col: string, def: string) => {
    const res = db.exec(`PRAGMA table_info(${table})`);
    const names = new Set((res[0]?.values || []).map((row) => String(row[1])));
    if (!names.has(col)) {
      db.run(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
    }
  };

  addColIfMissing('timetable_entries', 'student_group', "TEXT NOT NULL DEFAULT ''");
  addColIfMissing('timetable_entries', 'is_locked', 'INTEGER NOT NULL DEFAULT 0');
  addColIfMissing('teachers', 'qualified_subject_ids', "TEXT NOT NULL DEFAULT '[]'");
  addColIfMissing('teachers', 'unavailable_days', "TEXT NOT NULL DEFAULT '[]'");
  addColIfMissing('teachers', 'unavailable_slots', "TEXT NOT NULL DEFAULT '[]'");
  addColIfMissing('subjects', 'grade_level', "TEXT NOT NULL DEFAULT ''");
  addColIfMissing('subjects', 'periods_per_session', 'INTEGER NOT NULL DEFAULT 1');
  addColIfMissing('subjects', 'is_heavy', 'INTEGER NOT NULL DEFAULT 0');
  addColIfMissing('time_slots', 'is_activity', 'INTEGER NOT NULL DEFAULT 0');
}

function getLastInsertId(db: SqlJsDatabase): number {
  const res = db.exec('SELECT last_insert_rowid() AS id');
  return Number(res[0]?.values[0]?.[0] || 0);
}

function seedInitialDataIfEmpty(): void {
  const db = getRawSqlite();
  const countRes = db.exec('SELECT COUNT(*) FROM academic_years');
  const yearCount = Number(countRes[0]?.values[0]?.[0] || 0);
  if (yearCount > 0) return;

  const now = new Date().toISOString();

  // 1. Default settings
  const defaultSettings: Record<string, string> = {
    schoolName: 'โรงเรียนสาธิตพัฒนาการ',
    schoolAddress: '123 ถนนการศึกษา อำเภอเมือง จังหวัดกรุงเทพมหานคร 10110',
    directorName: 'นายสมชาย รักเรียน',
    academicHeadName: 'นางสาววิภาดา พัฒนา',
    workingDays: JSON.stringify([1, 2, 3, 4, 5]),
    autoCheckUpdate: 'true',
    githubOwner: 'gleytp1-commits',
    githubRepo: 'teacher-timetable',
  };
  for (const [k, v] of Object.entries(defaultSettings)) {
    db.run('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)', [k, v, now]);
  }

  // 2. Academic Year & Semesters
  db.run('INSERT INTO academic_years (year, is_active, created_at) VALUES (?, 1, ?)', ['2569', now]);
  const yearId = getLastInsertId(db);

  db.run(
    'INSERT INTO semesters (academic_year_id, term_number, name, start_date, end_date, is_active) VALUES (?, 1, ?, ?, ?, 1)',
    [yearId, 'ภาคเรียนที่ 1', '2026-05-16', '2026-10-10']
  );
  const sem1Id = getLastInsertId(db);

  db.run(
    'INSERT INTO semesters (academic_year_id, term_number, name, start_date, end_date, is_active) VALUES (?, 2, ?, ?, ?, 0)',
    [yearId, 'ภาคเรียนที่ 2', '2026-11-01', '2027-03-31']
  );

  // 3. Time Slots
  const slots = [
    { period: 1, name: 'คาบ 1', start: '08:30', end: '09:30', isBreak: 0, sort: 1 },
    { period: 2, name: 'คาบ 2', start: '09:30', end: '10:30', isBreak: 0, sort: 2 },
    { period: 3, name: 'คาบ 3', start: '10:30', end: '11:30', isBreak: 0, sort: 3 },
    { period: 4, name: 'คาบ 4', start: '11:30', end: '12:30', isBreak: 0, sort: 4 },
    { period: 0, name: 'พักกลางวัน', start: '12:30', end: '13:30', isBreak: 1, sort: 5 },
    { period: 5, name: 'คาบ 5', start: '13:30', end: '14:30', isBreak: 0, sort: 6 },
    { period: 6, name: 'คาบ 6', start: '14:30', end: '15:30', isBreak: 0, sort: 7 },
  ];
  const slotIds: Record<number, number> = {};
  for (const s of slots) {
    db.run(
      'INSERT INTO time_slots (period_number, name, start_time, end_time, is_break, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
      [s.period, s.name, s.start, s.end, s.isBreak, s.sort]
    );
    if (s.period > 0) slotIds[s.period] = getLastInsertId(db);
  }

  // 4. Teachers
  const teacherRows = [
    { code: 'T001', prefix: 'ครู', first: 'สมหญิง', last: 'ใจดี', dept: 'ภาษาไทย', max: 20, color: '#2563eb' },
    { code: 'T002', prefix: 'ครู', first: 'วิชัย', last: 'เก่งคณิต', dept: 'คณิตศาสตร์', max: 22, color: '#059669' },
    { code: 'T003', prefix: 'ครู', first: 'สุดา', last: 'วิทยา', dept: 'วิทยาศาสตร์และเทคโนโลยี', max: 20, color: '#7c3aed' },
    { code: 'T004', prefix: 'ครู', first: 'ธนา', last: 'ภาษาอังกฤษ', dept: 'ภาษาต่างประเทศ', max: 18, color: '#ea580c' },
    { code: 'T005', prefix: 'ครู', first: 'ปิยะ', last: 'สังคมดี', dept: 'สังคมศึกษา', max: 20, color: '#db2777' },
  ];
  const teacherIds: number[] = [];
  for (const t of teacherRows) {
    db.run(
      'INSERT INTO teachers (code, prefix, first_name, last_name, department, email, phone, max_periods_per_week, color, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)',
      [t.code, t.prefix, t.first, t.last, t.dept, `${t.code.toLowerCase()}@school.th`, '081-000-0000', t.max, t.color, now]
    );
    teacherIds.push(getLastInsertId(db));
  }

  // 5. Subjects
  const subjectRows = [
    { code: 'ท21101', name: 'ภาษาไทย', short: 'ภาษาไทย', dept: 'ภาษาไทย', credits: 1.5, periods: 3, perSession: 1, heavy: 0, color: '#2563eb' },
    { code: 'ค21101', name: 'คณิตศาสตร์', short: 'คณิตศาสตร์', dept: 'คณิตศาสตร์', credits: 1.5, periods: 3, perSession: 1, heavy: 1, color: '#059669' },
    { code: 'ว21101', name: 'วิทยาศาสตร์', short: 'วิทยาศาสตร์', dept: 'วิทยาศาสตร์และเทคโนโลยี', credits: 1.5, periods: 3, perSession: 1, heavy: 1, color: '#7c3aed' },
    { code: 'อ21101', name: 'ภาษาอังกฤษ', short: 'อังกฤษ', dept: 'ภาษาต่างประเทศ', credits: 1.5, periods: 3, perSession: 1, heavy: 1, color: '#ea580c' },
    { code: 'ว21102', name: 'คอมพิวเตอร์', short: 'คอมพิวเตอร์', dept: 'วิทยาศาสตร์และเทคโนโลยี', credits: 1.0, periods: 2, perSession: 1, heavy: 0, color: '#0891b2' },
    { code: 'ส21101', name: 'สังคมศึกษา', short: 'สังคม', dept: 'สังคมศึกษา', credits: 1.5, periods: 3, perSession: 1, heavy: 0, color: '#db2777' },
  ];
  const subjectIds: number[] = [];
  for (const s of subjectRows) {
    db.run(
      'INSERT INTO subjects (code, name, short_name, department, credits, periods_per_week, periods_per_session, is_heavy, color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [s.code, s.name, s.short, s.dept, s.credits, s.periods, s.perSession, s.heavy, s.color, now]
    );
    subjectIds.push(getLastInsertId(db));
  }

  // Link teachers' qualified subjects
  const teacherQualifications: Record<number, number[]> = {
    0: [subjectIds[0]],
    1: [subjectIds[1]],
    2: [subjectIds[2], subjectIds[4]],
    3: [subjectIds[3]],
    4: [subjectIds[5]],
  };
  for (const [idxStr, subIds] of Object.entries(teacherQualifications)) {
    const tId = teacherIds[Number(idxStr)];
    db.run('UPDATE teachers SET qualified_subject_ids = ? WHERE id = ?', [JSON.stringify(subIds), tId]);
  }

  // 6. Classrooms
  const classRows = [
    { name: 'ม.1/1', grade: 'มัธยมศึกษาปีที่ 1', room: '101', building: 'อาคาร 1', cap: 36, homeroom: teacherIds[0] },
    { name: 'ม.1/2', grade: 'มัธยมศึกษาปีที่ 1', room: '102', building: 'อาคาร 1', cap: 35, homeroom: teacherIds[1] },
    { name: 'ม.2/1', grade: 'มัธยมศึกษาปีที่ 2', room: '201', building: 'อาคาร 2', cap: 38, homeroom: teacherIds[2] },
  ];
  const classIds: number[] = [];
  for (const c of classRows) {
    db.run(
      'INSERT INTO classrooms (name, grade_level, room_number, building, capacity, homeroom_teacher_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [c.name, c.grade, c.room, c.building, c.cap, c.homeroom, now]
    );
    classIds.push(getLastInsertId(db));
  }

  // 7. Sample Timetable Entries
  const sampleEntries = [
    { day: 1, period: 1, teacher: teacherIds[0], subject: subjectIds[0], classroom: classIds[0] },
    { day: 1, period: 2, teacher: teacherIds[1], subject: subjectIds[1], classroom: classIds[0] },
    { day: 1, period: 3, teacher: teacherIds[2], subject: subjectIds[2], classroom: classIds[0] },
    { day: 1, period: 4, teacher: teacherIds[3], subject: subjectIds[3], classroom: classIds[0] },
    { day: 1, period: 5, teacher: teacherIds[4], subject: subjectIds[5], classroom: classIds[0] },
    { day: 2, period: 1, teacher: teacherIds[1], subject: subjectIds[1], classroom: classIds[0] },
    { day: 2, period: 2, teacher: teacherIds[0], subject: subjectIds[0], classroom: classIds[0] },
    { day: 2, period: 3, teacher: teacherIds[2], subject: subjectIds[4], classroom: classIds[0] },
    { day: 2, period: 4, teacher: teacherIds[4], subject: subjectIds[5], classroom: classIds[0] },
    { day: 3, period: 1, teacher: teacherIds[3], subject: subjectIds[3], classroom: classIds[0] },
    { day: 3, period: 2, teacher: teacherIds[2], subject: subjectIds[2], classroom: classIds[0] },
    { day: 3, period: 3, teacher: teacherIds[0], subject: subjectIds[0], classroom: classIds[0] },
    { day: 3, period: 5, teacher: teacherIds[1], subject: subjectIds[1], classroom: classIds[0] },
    { day: 4, period: 1, teacher: teacherIds[2], subject: subjectIds[4], classroom: classIds[0] },
    { day: 4, period: 2, teacher: teacherIds[4], subject: subjectIds[5], classroom: classIds[0] },
    { day: 4, period: 3, teacher: teacherIds[3], subject: subjectIds[3], classroom: classIds[0] },
    { day: 5, period: 1, teacher: teacherIds[0], subject: subjectIds[0], classroom: classIds[0] },
    { day: 5, period: 2, teacher: teacherIds[1], subject: subjectIds[1], classroom: classIds[0] },
    { day: 5, period: 3, teacher: teacherIds[2], subject: subjectIds[2], classroom: classIds[0] },
    { day: 1, period: 1, teacher: teacherIds[1], subject: subjectIds[1], classroom: classIds[1] },
    { day: 1, period: 2, teacher: teacherIds[0], subject: subjectIds[0], classroom: classIds[1] },
    { day: 2, period: 1, teacher: teacherIds[3], subject: subjectIds[3], classroom: classIds[1] },
  ];

  for (const e of sampleEntries) {
    db.run(
      `INSERT INTO timetable_entries
        (academic_year_id, semester_id, day_of_week, time_slot_id, teacher_id, subject_id, classroom_id, room_override, notes, is_locked, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', '', 0, ?, ?)`,
      [yearId, sem1Id, e.day, slotIds[e.period], e.teacher, e.subject, e.classroom, now, now]
    );
  }

  // 8. Sample Teaching Assignments for Auto Timetable Generator (all 3 classrooms)
  const assignmentSpec = [
    { teacher: teacherIds[0], subject: subjectIds[0], periods: 3, perSession: 1 },
    { teacher: teacherIds[1], subject: subjectIds[1], periods: 3, perSession: 1 },
    { teacher: teacherIds[2], subject: subjectIds[2], periods: 3, perSession: 1 },
    { teacher: teacherIds[3], subject: subjectIds[3], periods: 3, perSession: 1 },
    { teacher: teacherIds[2], subject: subjectIds[4], periods: 2, perSession: 1 },
    { teacher: teacherIds[4], subject: subjectIds[5], periods: 3, perSession: 1 },
  ];
  for (const cId of classIds) {
    for (const a of assignmentSpec) {
      db.run(
        `INSERT INTO teaching_assignments
          (academic_year_id, semester_id, teacher_id, subject_id, classroom_id, student_group, periods_per_week, periods_per_session, created_at)
         VALUES (?, ?, ?, ?, ?, '', ?, ?, ?)`,
        [yearId, sem1Id, a.teacher, a.subject, cId, a.periods, a.perSession, now]
      );
    }
  }
}

export function pruneOldBackups(maxBackups = 10): number {
  const limit = Math.max(1, Math.min(100, Number(maxBackups) || 10));
  const list = listDatabaseBackups();
  if (list.length <= limit) return 0;
  let removed = 0;
  for (const old of list.slice(limit)) {
    try {
      if (fs.existsSync(old.filePath)) {
        fs.unlinkSync(old.filePath);
        removed += 1;
      }
    } catch {
      // ignore individual unlink failures
    }
  }
  return removed;
}

export async function resetDatabaseFull(): Promise<void> {
  closeDatabase();
  if (currentDbPath && fs.existsSync(currentDbPath)) {
    fs.unlinkSync(currentDbPath);
  }
  await openConnection();
  createTablesIfNotExist();
  ensureColumnMigrations();
  seedInitialDataIfEmpty();
  persistDatabase();
}

export async function createDatabaseBackup(
  destinationPath?: string,
  reason = 'manual',
  maxBackups?: number
): Promise<{ fileName: string; filePath: string; sizeBytes: number; createdAt: string; reason: string }> {
  const db = getRawSqlite();
  fs.mkdirSync(currentBackupDir, { recursive: true });

  const now = new Date();
  const stamp = now
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
  const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `timetable-backup_${stamp}_${safeReason || 'manual'}.db`;
  const targetPath = destinationPath || path.join(currentBackupDir, fileName);

  const exported = db.export();
  fs.writeFileSync(targetPath, Buffer.from(exported));

  if (!destinationPath && maxBackups && maxBackups > 0) {
    pruneOldBackups(maxBackups);
  }

  const stat = fs.statSync(targetPath);
  return {
    fileName: path.basename(targetPath),
    filePath: targetPath,
    sizeBytes: stat.size,
    createdAt: now.toISOString(),
    reason: safeReason || 'manual',
  };
}

export function listDatabaseBackups(): {
  fileName: string;
  filePath: string;
  sizeBytes: number;
  createdAt: string;
  reason: string;
}[] {
  if (!currentBackupDir || !fs.existsSync(currentBackupDir)) return [];
  return fs
    .readdirSync(currentBackupDir)
    .filter((f) => f.endsWith('.db'))
    .map((fileName) => {
      const filePath = path.join(currentBackupDir, fileName);
      const stat = fs.statSync(filePath);
      const parts = fileName.replace(/\.db$/, '').split('_');
      const reason = parts.length >= 4 ? parts[parts.length - 1] : 'manual';
      return {
        fileName,
        filePath,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        reason,
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function restoreDatabaseFromBackup(sourcePath: string): Promise<void> {
  if (!fs.existsSync(sourcePath)) {
    throw new Error('ไม่พบไฟล์สำรองข้อมูลที่ระบุ');
  }

  const SQL = await ensureSqlJs();
  const buf = fs.readFileSync(sourcePath);

  // Validate SQLite header & required tables before replacing active DB
  let testDb: SqlJsDatabase | null = null;
  try {
    testDb = new SQL.Database(new Uint8Array(buf));
    const res = testDb.exec("SELECT name FROM sqlite_master WHERE type='table'");
    const tableNames = new Set((res[0]?.values || []).map((row) => String(row[0])));
    const required = ['teachers', 'subjects', 'classrooms', 'time_slots', 'timetable_entries'];
    for (const req of required) {
      if (!tableNames.has(req)) {
        throw new Error(`ไฟล์สำรองไม่ถูกต้อง (ไม่พบตาราง ${req})`);
      }
    }
  } finally {
    if (testDb) {
      try {
        testDb.close();
      } catch {
        // ignore
      }
    }
  }

  // Safety backup before restoring
  await createDatabaseBackup(undefined, 'pre-restore');

  // Close current DB and copy backup file into live path
  closeDatabase();
  fs.copyFileSync(sourcePath, currentDbPath);

  // Reopen connection and ensure schema is up-to-date
  await openConnection();
  createTablesIfNotExist();
  ensureColumnMigrations();
  persistDatabase();
}
