import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from 'sql.js';
import { drizzle, SQLJsDatabase } from 'drizzle-orm/sql-js';
import { invoke } from '@tauri-apps/api/core';
import * as schema from './schema';

export type AppDatabase = SQLJsDatabase<typeof schema>;
let sqlStatic: SqlJsStatic;
let sqliteInstance: SqlJsDatabase;
let drizzleInstance: AppDatabase;
let dirty = false;

export function getDb() { return drizzleInstance; }
export function getRawSqlite() { return sqliteInstance; }
export function persistDatabase() { dirty = true; }
export function snapshot() {
  const bytes = sqliteInstance.export();
  sqliteInstance.run('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF');
  return bytes;
}
export function replaceDatabase(bytes?: Uint8Array) {
  const next = new sqlStatic.Database(bytes?.length ? bytes : undefined);
  if (bytes?.length) {
    try {
      if (next.exec('PRAGMA quick_check')[0]?.values[0]?.[0] !== 'ok') throw Error('ไฟล์ฐานข้อมูลเสียหาย');
      for (const name of ['teachers','subjects','classrooms','timetable_entries','academic_years','semesters','settings','time_slots']) {
        if (!next.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='" + name + "'").length)
          throw Error('ไฟล์นี้ไม่ใช่ฐานข้อมูลตารางสอน');
      }
    } catch (err) { next.close(); throw err; }
  }
  sqliteInstance?.close();
  sqliteInstance = next;
  sqliteInstance.run('PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF');
  drizzleInstance = drizzle(sqliteInstance,{schema});
  createTablesIfNotExist();
  ensureColumnMigrations();
  if (!bytes?.length) seedInitialDataIfEmpty();
  dirty = true;
}
export async function flushDatabase() {
  if (!dirty) return;
  await invoke('save_database', snapshot());
  dirty = false;
}
export async function reloadDatabase() {
  const bytes = await invoke<ArrayBuffer>('read_database');
  replaceDatabase(new Uint8Array(bytes));
  await flushDatabase();
}
export async function initDatabase() {
  sqlStatic = await initSqlJs({ locateFile: () => '/sql-wasm.wasm' });
  await reloadDatabase();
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
