import { eq, and, asc, desc, ne } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, getRawSqlite, persistDatabase } from '../db/database';
import { readAppConfig, writeAppConfig } from './configService';
import {
  detectEntryConflicts,
  scanSchoolTimetableConflicts,
  TimetableConflictError,
  type ConflictCandidate,
} from './conflictService';

function runInSqliteTransaction<T>(fn: () => T): T {
  const raw = getRawSqlite();
  raw.run('BEGIN TRANSACTION;');
  try {
    const result = fn();
    raw.run('COMMIT;');
    persistDatabase();
    return result;
  } catch (err) {
    try {
      raw.run('ROLLBACK;');
    } catch {
      // ignore rollback error if transaction already closed
    }
    throw err;
  }
}
import {
  teachers,
  subjects,
  classrooms,
  timeSlots,
  academicYears,
  semesters,
  timetableEntries,
  teachingAssignments,
  settings,
} from '../db/schema';

function safeParseJsonArray<T>(raw: string | null | undefined, fallback: T[] = []): T[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function hydrateTeacher<
  T extends {
    qualifiedSubjectIds: string;
    unavailableDays: string;
    unavailableSlots: string;
  }
>(row: T) {
  return {
    ...row,
    qualifiedSubjectIds: safeParseJsonArray<number>(row.qualifiedSubjectIds, []),
    unavailableDays: safeParseJsonArray<number>(row.unavailableDays, []),
    unavailableSlots: safeParseJsonArray<{ dayOfWeek: number; timeSlotId: number }>(row.unavailableSlots, []),
  };
}

const unavailableSlotSchema = z.object({
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  timeSlotId: z.coerce.number().int().positive(),
});

// Zod Validation Schemas
export const teacherSchema = z.object({
  code: z.string().trim().min(1, 'กรุณาระบุรหัสครู').max(30),
  prefix: z.string().trim().min(1).max(30).default('ครู'),
  firstName: z.string().trim().min(1, 'กรุณาระบุชื่อ').max(100),
  lastName: z.string().trim().min(1, 'กรุณาระบุนามสกุล').max(100),
  department: z.string().trim().max(100).default('ทั่วไป'),
  email: z.string().trim().max(150).default(''),
  phone: z.string().trim().max(30).default(''),
  maxPeriodsPerWeek: z.coerce.number().int().min(1).max(60).default(20),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#2563eb'),
  isActive: z.boolean().default(true),
  qualifiedSubjectIds: z.array(z.coerce.number().int().positive()).optional().default([]),
  unavailableDays: z.array(z.coerce.number().int().min(1).max(7)).optional().default([]),
  unavailableSlots: z.array(unavailableSlotSchema).optional().default([]),
});

export const subjectSchema = z.object({
  code: z.string().trim().max(30).optional().default(''),
  name: z.string().trim().min(1, 'กรุณาระบุชื่อรายวิชา').max(120),
  shortName: z.string().trim().min(1, 'กรุณาระบุชื่อย่อ').max(40),
  gradeLevel: z.string().trim().max(60).optional().default(''),
  department: z.string().trim().max(100).default('ทั่วไป'),
  credits: z.coerce.number().min(0).max(20).default(1.0),
  periodsPerWeek: z.coerce.number().int().min(1).max(30).default(2),
  periodsPerSession: z.coerce.number().int().min(1).max(6).optional().default(1),
  isHeavy: z.boolean().optional().default(false),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#4f46e5'),
});

export const classroomSchema = z.object({
  name: z.string().trim().min(1, 'กรุณาระบุชื่อห้องเรียน').max(50),
  gradeLevel: z.string().trim().min(1, 'กรุณาระบุระดับชั้น').max(60),
  roomNumber: z.string().trim().max(30).optional().default(''),
  building: z.string().trim().max(60).optional().default(''),
  capacity: z.coerce.number().int().min(0).max(200).optional().default(40),
  homeroomTeacherId: z
    .preprocess((v) => (v === '' || v === null || v === undefined ? null : Number(v)), z.number().int().positive().nullable())
    .optional()
    .default(null),
});

export const timeSlotSchema = z.object({
  periodNumber: z.coerce.number().int().min(0).max(20),
  name: z.string().trim().min(1, 'กรุณาระบุชื่อคาบ').max(50),
  startTime: z.string().trim().regex(/^\d{2}:\d{2}$/, 'รูปแบบเวลาต้องเป็น HH:MM'),
  endTime: z.string().trim().regex(/^\d{2}:\d{2}$/, 'รูปแบบเวลาต้องเป็น HH:MM'),
  isBreak: z.boolean().default(false),
  isActivity: z.boolean().optional().default(false),
  sortOrder: z.coerce.number().int().min(1).max(50).default(1),
});

export const timetableEntrySchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  semesterId: z.coerce.number().int().positive(),
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  timeSlotId: z.coerce.number().int().positive(),
  teacherId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  classroomId: z.coerce.number().int().positive(),
  studentGroup: z.string().trim().max(80).default(''),
  roomOverride: z.string().trim().max(40).default(''),
  notes: z.string().trim().max(300).default(''),
  isLocked: z.boolean().optional().default(false),
});

export const teachingAssignmentSchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  semesterId: z.coerce.number().int().positive(),
  teacherId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  classroomId: z.coerce.number().int().positive(),
  studentGroup: z.string().trim().max(80).optional().default(''),
  periodsPerWeek: z.coerce.number().int().min(1).max(30),
  periodsPerSession: z.coerce.number().int().min(1).max(6).optional().default(1),
});

// ==================== TEACHERS ====================
export function getTeachers() {
  return getDb().select().from(teachers).orderBy(asc(teachers.code)).all().map(hydrateTeacher);
}

export function createTeacher(raw: unknown) {
  const data = teacherSchema.parse(raw);
  const existing = getDb().select().from(teachers).where(eq(teachers.code, data.code)).get();
  if (existing) {
    throw new Error(`มีรหัสครู "${data.code}" อยู่ในระบบแล้ว กรุณาใช้รหัสอื่น`);
  }
  const now = new Date().toISOString();
  const created = getDb()
    .insert(teachers)
    .values({
      ...data,
      qualifiedSubjectIds: JSON.stringify(data.qualifiedSubjectIds),
      unavailableDays: JSON.stringify(data.unavailableDays),
      unavailableSlots: JSON.stringify(data.unavailableSlots),
      createdAt: now,
    })
    .returning()
    .get();
  persistDatabase();
  return hydrateTeacher(created);
}

export function updateTeacher(id: number, raw: unknown) {
  const data = teacherSchema.partial().parse(raw);
  if (data.code) {
    const dup = getDb()
      .select()
      .from(teachers)
      .where(and(eq(teachers.code, data.code), ne(teachers.id, id)))
      .get();
    if (dup) {
      throw new Error(`มีรหัสครู "${data.code}" อยู่ในระบบแล้ว กรุณาใช้รหัสอื่น`);
    }
  }
  const dbPatch: Record<string, unknown> = { ...data };
  if (data.qualifiedSubjectIds !== undefined) {
    dbPatch.qualifiedSubjectIds = JSON.stringify(data.qualifiedSubjectIds);
  }
  if (data.unavailableDays !== undefined) {
    dbPatch.unavailableDays = JSON.stringify(data.unavailableDays);
  }
  if (data.unavailableSlots !== undefined) {
    dbPatch.unavailableSlots = JSON.stringify(data.unavailableSlots);
  }
  const updated = getDb().update(teachers).set(dbPatch).where(eq(teachers.id, id)).returning().get();
  persistDatabase();
  return hydrateTeacher(updated);
}

export function deleteTeacher(id: number) {
  getDb().delete(teachers).where(eq(teachers.id, id)).run();
  persistDatabase();
}

// ==================== SUBJECTS ====================
export function getSubjects() {
  return getDb().select().from(subjects).orderBy(asc(subjects.code)).all();
}

export function createSubject(raw: unknown) {
  const data = subjectSchema.parse(raw);
  const resolvedCode =
    data.code && data.code.trim().length > 0
      ? data.code.trim()
      : `SUB-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)
          .toString()
          .padStart(3, '0')}`;
  const existing = getDb().select().from(subjects).where(eq(subjects.code, resolvedCode)).get();
  if (existing) {
    throw new Error(`มีรหัสวิชา "${resolvedCode}" อยู่ในระบบแล้ว`);
  }
  const now = new Date().toISOString();
  const created = getDb()
    .insert(subjects)
    .values({ ...data, code: resolvedCode, createdAt: now })
    .returning()
    .get();
  persistDatabase();
  return created;
}

export function updateSubject(id: number, raw: unknown) {
  const data = subjectSchema.partial().parse(raw);
  if (data.code !== undefined && data.code.trim() === '') {
    delete data.code;
  } else if (data.code) {
    const dup = getDb()
      .select()
      .from(subjects)
      .where(and(eq(subjects.code, data.code), ne(subjects.id, id)))
      .get();
    if (dup) {
      throw new Error(`มีรหัสวิชา "${data.code}" อยู่ในระบบแล้ว`);
    }
  }
  const updated = getDb().update(subjects).set(data).where(eq(subjects.id, id)).returning().get();
  persistDatabase();
  return updated;
}

export function deleteSubject(id: number) {
  getDb().delete(subjects).where(eq(subjects.id, id)).run();
  persistDatabase();
}

// ==================== CLASSROOMS ====================
export function getClassrooms() {
  return getDb().select().from(classrooms).orderBy(asc(classrooms.name)).all();
}

export function createClassroom(raw: unknown) {
  const data = classroomSchema.parse(raw);
  const existing = getDb().select().from(classrooms).where(eq(classrooms.name, data.name)).get();
  if (existing) {
    throw new Error(`มีห้องเรียนชื่อ "${data.name}" อยู่ในระบบแล้ว`);
  }
  const now = new Date().toISOString();
  const created = getDb()
    .insert(classrooms)
    .values({ ...data, createdAt: now })
    .returning()
    .get();
  persistDatabase();
  return created;
}

export function updateClassroom(id: number, raw: unknown) {
  const data = classroomSchema.partial().parse(raw);
  if (data.name) {
    const dup = getDb()
      .select()
      .from(classrooms)
      .where(and(eq(classrooms.name, data.name), ne(classrooms.id, id)))
      .get();
    if (dup) {
      throw new Error(`มีห้องเรียนชื่อ "${data.name}" อยู่ในระบบแล้ว`);
    }
  }
  const updated = getDb().update(classrooms).set(data).where(eq(classrooms.id, id)).returning().get();
  persistDatabase();
  return updated;
}

export function deleteClassroom(id: number) {
  getDb().delete(classrooms).where(eq(classrooms.id, id)).run();
  persistDatabase();
}

// ==================== TIME SLOTS ====================
export function getTimeSlots() {
  return getDb().select().from(timeSlots).orderBy(asc(timeSlots.sortOrder), asc(timeSlots.startTime)).all();
}

function assertValidTimeRange(startTime: string, endTime: string) {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  if (toMin(startTime) >= toMin(endTime)) {
    throw new Error(`เวลาเริ่มต้น (${startTime}) ต้องน้อยกว่าเวลาสิ้นสุด (${endTime})`);
  }
}

export function createTimeSlot(raw: unknown) {
  const data = timeSlotSchema.parse(raw);
  assertValidTimeRange(data.startTime, data.endTime);
  const created = getDb().insert(timeSlots).values(data).returning().get();
  persistDatabase();
  return created;
}

export function updateTimeSlot(id: number, raw: unknown) {
  const data = timeSlotSchema.partial().parse(raw);
  const existing = getDb().select().from(timeSlots).where(eq(timeSlots.id, id)).get();
  if (!existing) throw new Error('ไม่พบคาบเรียนที่ระบุ');
  const nextStart = data.startTime ?? existing.startTime;
  const nextEnd = data.endTime ?? existing.endTime;
  assertValidTimeRange(nextStart, nextEnd);
  const updated = getDb().update(timeSlots).set(data).where(eq(timeSlots.id, id)).returning().get();
  persistDatabase();
  return updated;
}

export function deleteTimeSlot(id: number) {
  getDb().delete(timeSlots).where(eq(timeSlots.id, id)).run();
  persistDatabase();
}

// ==================== ACADEMIC YEARS & SEMESTERS ====================
export function getAcademicYears() {
  return getDb().select().from(academicYears).orderBy(desc(academicYears.year)).all();
}

export function createAcademicYear(raw: { year: string; isActive?: boolean }) {
  const parsed = z
    .object({
      year: z.string().trim().min(4, 'กรุณาระบุปีการศึกษา เช่น 2569').max(10),
      isActive: z.boolean().optional().default(false),
    })
    .parse(raw);

  const db = getDb();
  const existingYear = db.select().from(academicYears).where(eq(academicYears.year, parsed.year)).get();
  if (existingYear) {
    throw new Error(`มีปีการศึกษา ${parsed.year} อยู่ในระบบแล้ว`);
  }
  const now = new Date().toISOString();
  if (parsed.isActive) {
    db.update(academicYears).set({ isActive: false }).run();
    db.update(semesters).set({ isActive: false }).run();
  }
  const created = db
    .insert(academicYears)
    .values({ year: parsed.year, isActive: parsed.isActive, createdAt: now })
    .returning()
    .get();

  // Auto-create Semester 1 and Semester 2 for convenience
  db.insert(semesters)
    .values([
      {
        academicYearId: created.id,
        termNumber: 1,
        name: 'ภาคเรียนที่ 1',
        startDate: '',
        endDate: '',
        isActive: parsed.isActive,
      },
      {
        academicYearId: created.id,
        termNumber: 2,
        name: 'ภาคเรียนที่ 2',
        startDate: '',
        endDate: '',
        isActive: false,
      },
    ])
    .run();

  persistDatabase();
  return created;
}

export function setActiveAcademicYear(id: number) {
  const db = getDb();
  db.update(academicYears).set({ isActive: false }).run();
  db.update(academicYears).set({ isActive: true }).where(eq(academicYears.id, id)).run();

  // Also activate first semester of this year if none is active
  const sems = db.select().from(semesters).where(eq(semesters.academicYearId, id)).orderBy(asc(semesters.termNumber)).all();
  if (sems.length > 0) {
    db.update(semesters).set({ isActive: false }).run();
    db.update(semesters).set({ isActive: true }).where(eq(semesters.id, sems[0].id)).run();
  }
  persistDatabase();
}

export function deleteAcademicYear(id: number) {
  const db = getDb();
  db.delete(academicYears).where(eq(academicYears.id, id)).run();
  // Ensure there is always an active academic year & semester if any remain
  const remainingYears = db.select().from(academicYears).orderBy(desc(academicYears.year)).all();
  if (remainingYears.length > 0 && !remainingYears.some((y) => y.isActive)) {
    const fallbackYear = remainingYears[0];
    db.update(academicYears).set({ isActive: true }).where(eq(academicYears.id, fallbackYear.id)).run();
    const sems = db
      .select()
      .from(semesters)
      .where(eq(semesters.academicYearId, fallbackYear.id))
      .orderBy(asc(semesters.termNumber))
      .all();
    if (sems.length > 0) {
      db.update(semesters).set({ isActive: false }).run();
      db.update(semesters).set({ isActive: true }).where(eq(semesters.id, sems[0].id)).run();
    }
  }
  persistDatabase();
}

export function getSemesters(academicYearId?: number) {
  const db = getDb();
  if (academicYearId) {
    return db
      .select()
      .from(semesters)
      .where(eq(semesters.academicYearId, academicYearId))
      .orderBy(asc(semesters.termNumber))
      .all();
  }
  return db.select().from(semesters).orderBy(asc(semesters.academicYearId), asc(semesters.termNumber)).all();
}

export function createSemester(raw: unknown) {
  const data = z
    .object({
      academicYearId: z.coerce.number().int().positive(),
      termNumber: z.coerce.number().int().min(1).max(3),
      name: z.string().trim().min(1).max(50),
      startDate: z.string().trim().default(''),
      endDate: z.string().trim().default(''),
      isActive: z.boolean().default(false),
    })
    .parse(raw);

  const db = getDb();
  if (data.isActive) {
    db.update(semesters).set({ isActive: false }).run();
  }
  const created = db.insert(semesters).values(data).returning().get();
  persistDatabase();
  return created;
}

export function setActiveSemester(id: number) {
  const db = getDb();
  const sem = db.select().from(semesters).where(eq(semesters.id, id)).get();
  if (!sem) throw new Error('ไม่พบภาคเรียนที่ระบุ');
  db.update(academicYears).set({ isActive: false }).run();
  db.update(academicYears).set({ isActive: true }).where(eq(academicYears.id, sem.academicYearId)).run();
  db.update(semesters).set({ isActive: false }).run();
  db.update(semesters).set({ isActive: true }).where(eq(semesters.id, id)).run();
  persistDatabase();
}

export function deleteSemester(id: number) {
  getDb().delete(semesters).where(eq(semesters.id, id)).run();
  persistDatabase();
}

// ==================== TIMETABLE ENTRIES ====================
export function getTimetable(filters: {
  academicYearId?: number;
  semesterId?: number;
  teacherId?: number;
  classroomId?: number;
}) {
  const db = getDb();
  const conditions = [];
  if (filters.academicYearId) conditions.push(eq(timetableEntries.academicYearId, filters.academicYearId));
  if (filters.semesterId) conditions.push(eq(timetableEntries.semesterId, filters.semesterId));
  if (filters.teacherId) conditions.push(eq(timetableEntries.teacherId, filters.teacherId));
  if (filters.classroomId) conditions.push(eq(timetableEntries.classroomId, filters.classroomId));

  const rows = db
    .select({
      entry: timetableEntries,
      teacherPrefix: teachers.prefix,
      teacherFirstName: teachers.firstName,
      teacherLastName: teachers.lastName,
      teacherColor: teachers.color,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      subjectShortName: subjects.shortName,
      subjectColor: subjects.color,
      classroomName: classrooms.name,
      roomNumber: classrooms.roomNumber,
    })
    .from(timetableEntries)
    .innerJoin(teachers, eq(timetableEntries.teacherId, teachers.id))
    .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
    .innerJoin(classrooms, eq(timetableEntries.classroomId, classrooms.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .all();

  return rows.map((r) => ({
    ...r.entry,
    teacherName: `${r.teacherPrefix}${r.teacherFirstName} ${r.teacherLastName}`,
    teacherColor: r.teacherColor,
    subjectCode: r.subjectCode,
    subjectName: r.subjectName,
    subjectShortName: r.subjectShortName,
    subjectColor: r.subjectColor,
    classroomName: r.classroomName,
    roomNumber: r.roomNumber,
  }));
}

export function checkTimetableConflicts(
  candidate: ConflictCandidate,
  excludeEntryId?: number
) {
  return detectEntryConflicts(candidate, excludeEntryId ? [excludeEntryId] : []);
}

export function scanAllSchoolConflicts(filters: {
  academicYearId?: number;
  semesterId?: number;
}) {
  return scanSchoolTimetableConflicts(filters);
}

export function createTimetableEntry(raw: unknown) {
  const data = timetableEntrySchema.parse(raw);
  return runInSqliteTransaction(() => {
    const conflicts = detectEntryConflicts(data);
    if (conflicts.length > 0) {
      throw new TimetableConflictError(conflicts);
    }
    const now = new Date().toISOString();
    return getDb()
      .insert(timetableEntries)
      .values({ ...data, createdAt: now, updatedAt: now })
      .returning()
      .get();
  });
}

export function updateTimetableEntry(id: number, raw: unknown) {
  const partial = timetableEntrySchema.partial().parse(raw);
  return runInSqliteTransaction(() => {
    const db = getDb();
    const existing = db.select().from(timetableEntries).where(eq(timetableEntries.id, id)).get();
    if (!existing) throw new Error('ไม่พบรายการตารางสอน');

    const merged = { ...existing, ...partial };
    const conflicts = detectEntryConflicts(merged, [id]);
    if (conflicts.length > 0) {
      throw new TimetableConflictError(conflicts);
    }

    const now = new Date().toISOString();
    return db
      .update(timetableEntries)
      .set({ ...partial, updatedAt: now })
      .where(eq(timetableEntries.id, id))
      .returning()
      .get();
  });
}

export function moveTimetableEntry(payload: {
  entryId: number;
  targetDayOfWeek: number;
  targetTimeSlotId: number;
  swapIfOccupied?: boolean;
}) {
  const parsed = z
    .object({
      entryId: z.coerce.number().int().positive(),
      targetDayOfWeek: z.coerce.number().int().min(1).max(7),
      targetTimeSlotId: z.coerce.number().int().positive(),
      swapIfOccupied: z.boolean().optional().default(true),
    })
    .parse(payload);

  return runInSqliteTransaction(() => {
    const db = getDb();
    const source = db.select().from(timetableEntries).where(eq(timetableEntries.id, parsed.entryId)).get();
    if (!source) throw new Error('ไม่พบคาบสอนต้นทาง');

    if (source.dayOfWeek === parsed.targetDayOfWeek && source.timeSlotId === parsed.targetTimeSlotId) {
      return;
    }

    // Check if target exact slot is occupied by the same classroom for swapping
    const targetSameClass = db
      .select()
      .from(timetableEntries)
      .where(
        and(
          eq(timetableEntries.academicYearId, source.academicYearId),
          eq(timetableEntries.semesterId, source.semesterId),
          eq(timetableEntries.dayOfWeek, parsed.targetDayOfWeek),
          eq(timetableEntries.timeSlotId, parsed.targetTimeSlotId),
          eq(timetableEntries.classroomId, source.classroomId),
          ne(timetableEntries.id, source.id)
        )
      )
      .get();

    const now = new Date().toISOString();

    if (targetSameClass && parsed.swapIfOccupied) {
      // Validate BOTH swapped entries against real time overlaps (excluding the pair from each other)
      const excludePair = [source.id, targetSameClass.id];
      const sourceNewConflicts = detectEntryConflicts(
        {
          academicYearId: source.academicYearId,
          semesterId: source.semesterId,
          dayOfWeek: parsed.targetDayOfWeek,
          timeSlotId: parsed.targetTimeSlotId,
          teacherId: source.teacherId,
          classroomId: source.classroomId,
          roomOverride: source.roomOverride,
          studentGroup: source.studentGroup,
        },
        excludePair
      );
      const targetNewConflicts = detectEntryConflicts(
        {
          academicYearId: targetSameClass.academicYearId,
          semesterId: targetSameClass.semesterId,
          dayOfWeek: source.dayOfWeek,
          timeSlotId: source.timeSlotId,
          teacherId: targetSameClass.teacherId,
          classroomId: targetSameClass.classroomId,
          roomOverride: targetSameClass.roomOverride,
          studentGroup: targetSameClass.studentGroup,
        },
        excludePair
      );

      const allSwapConflicts = [...sourceNewConflicts, ...targetNewConflicts];
      if (allSwapConflicts.length > 0) {
        throw new TimetableConflictError(allSwapConflicts);
      }

      db.update(timetableEntries)
        .set({ dayOfWeek: parsed.targetDayOfWeek, timeSlotId: parsed.targetTimeSlotId, updatedAt: now })
        .where(eq(timetableEntries.id, source.id))
        .run();

      db.update(timetableEntries)
        .set({ dayOfWeek: source.dayOfWeek, timeSlotId: source.timeSlotId, updatedAt: now })
        .where(eq(timetableEntries.id, targetSameClass.id))
        .run();
      return;
    }

    const moveConflicts = detectEntryConflicts(
      {
        academicYearId: source.academicYearId,
        semesterId: source.semesterId,
        dayOfWeek: parsed.targetDayOfWeek,
        timeSlotId: parsed.targetTimeSlotId,
        teacherId: source.teacherId,
        classroomId: source.classroomId,
        roomOverride: source.roomOverride,
        studentGroup: source.studentGroup,
      },
      [source.id]
    );

    if (moveConflicts.length > 0) {
      throw new TimetableConflictError(moveConflicts);
    }

    db.update(timetableEntries)
      .set({ dayOfWeek: parsed.targetDayOfWeek, timeSlotId: parsed.targetTimeSlotId, updatedAt: now })
      .where(eq(timetableEntries.id, source.id))
      .run();
  });
}

export function deleteTimetableEntry(id: number) {
  runInSqliteTransaction(() => {
    getDb().delete(timetableEntries).where(eq(timetableEntries.id, id)).run();
  });
}

export function createTimetableEntriesBatch(rawList: unknown[]) {
  const list = z.array(timetableEntrySchema).min(1, 'ต้องระบุอย่างน้อย 1 คาบเรียน').parse(rawList);
  return runInSqliteTransaction(() => {
    const db = getDb();
    const now = new Date().toISOString();
    const createdRows = [];
    for (const data of list) {
      const conflicts = detectEntryConflicts(data);
      if (conflicts.length > 0) {
        throw new TimetableConflictError(conflicts);
      }
      const inserted = db
        .insert(timetableEntries)
        .values({ ...data, createdAt: now, updatedAt: now })
        .returning()
        .get();
      createdRows.push(inserted);
    }
    return createdRows;
  });
}

export function deleteTimetableEntriesBatch(ids: number[]) {
  const parsedIds = z.array(z.coerce.number().int().positive()).min(1).parse(ids);
  runInSqliteTransaction(() => {
    const db = getDb();
    for (const id of parsedIds) {
      db.delete(timetableEntries).where(eq(timetableEntries.id, id)).run();
    }
  });
}

// ==================== WORKLOAD REPORT ====================
export function getWorkloadReport(filters: { academicYearId?: number; semesterId?: number }) {
  const allTeachers = getTeachers();
  const entries = getTimetable({
    academicYearId: filters.academicYearId,
    semesterId: filters.semesterId,
  });

  return allTeachers.map((t) => {
    const teacherEntries = entries.filter((e) => e.teacherId === t.id);
    const totalPeriods = teacherEntries.length;
    const utilizationPercent =
      t.maxPeriodsPerWeek > 0 ? Math.round((totalPeriods / t.maxPeriodsPerWeek) * 100) : 0;

    const subjectMap = new Map<
      number,
      { subjectId: number; subjectCode: string; subjectName: string; classrooms: Set<string>; periods: number }
    >();
    const dailyCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0 };

    for (const e of teacherEntries) {
      dailyCounts[e.dayOfWeek] = (dailyCounts[e.dayOfWeek] || 0) + 1;
      const existing = subjectMap.get(e.subjectId);
      if (existing) {
        existing.periods += 1;
        if (e.classroomName) existing.classrooms.add(e.classroomName);
      } else {
        subjectMap.set(e.subjectId, {
          subjectId: e.subjectId,
          subjectCode: e.subjectCode || '',
          subjectName: e.subjectName || '',
          classrooms: new Set(e.classroomName ? [e.classroomName] : []),
          periods: 1,
        });
      }
    }

    return {
      teacherId: t.id,
      teacherCode: t.code,
      teacherName: `${t.prefix}${t.firstName} ${t.lastName}`,
      department: t.department,
      maxPeriodsPerWeek: t.maxPeriodsPerWeek,
      totalPeriods,
      utilizationPercent,
      isOverloaded: totalPeriods > t.maxPeriodsPerWeek,
      subjectBreakdown: Array.from(subjectMap.values()).map((s) => ({
        subjectId: s.subjectId,
        subjectCode: s.subjectCode,
        subjectName: s.subjectName,
        classroomNames: Array.from(s.classrooms),
        periods: s.periods,
      })),
      dailyCounts,
    };
  });
}

// ==================== SETTINGS ====================
export function getAppSettings() {
  const rows = getDb().select().from(settings).all();
  const map = new Map(rows.map((r) => [r.key, r.value]));

  let workingDays = [1, 2, 3, 4, 5];
  try {
    const parsed = JSON.parse(map.get('workingDays') || '[1,2,3,4,5]');
    if (Array.isArray(parsed) && parsed.length > 0) workingDays = parsed;
  } catch {
    workingDays = [1, 2, 3, 4, 5];
  }

  const fileCfg = readAppConfig();

  return {
    schoolName: map.get('schoolName') || 'โรงเรียนสาธิตพัฒนาการ',
    schoolAddress: map.get('schoolAddress') || '',
    schoolLogo: map.get('schoolLogo') || '',
    directorName: map.get('directorName') || '',
    academicHeadName: map.get('academicHeadName') || '',
    workingDays,
    autoCheckUpdate: (map.get('autoCheckUpdate') || String(fileCfg.autoCheckUpdate)) === 'true',
    githubOwner: map.get('githubOwner') || 'gleytp1-commits',
    githubRepo: map.get('githubRepo') || 'teacher-timetable',
    updateServerUrl: map.get('updateServerUrl') ?? fileCfg.updateServerUrl ?? '',
    maxBackups: Number(map.get('maxBackups') || fileCfg.maxBackups || 10),
  };
}

export function updateAppSettings(raw: Record<string, unknown>) {
  const db = getDb();
  const now = new Date().toISOString();
  const allowedKeys = new Set([
    'schoolName',
    'schoolAddress',
    'schoolLogo',
    'directorName',
    'academicHeadName',
    'workingDays',
    'autoCheckUpdate',
    'githubOwner',
    'githubRepo',
    'updateServerUrl',
    'maxBackups',
  ]);

  for (const [key, val] of Object.entries(raw)) {
    if (!allowedKeys.has(key) || val === undefined) continue;
    const serialized = typeof val === 'string' ? val : JSON.stringify(val);
    db.insert(settings)
      .values({ key, value: serialized, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: serialized, updatedAt: now },
      })
      .run();
  }

  // Sync runtime config keys to separated app-config.json
  const cfgPatch: Record<string, unknown> = {};
  if (raw.updateServerUrl !== undefined) cfgPatch.updateServerUrl = String(raw.updateServerUrl || '').trim();
  if (raw.autoCheckUpdate !== undefined) cfgPatch.autoCheckUpdate = Boolean(raw.autoCheckUpdate);
  if (raw.maxBackups !== undefined) cfgPatch.maxBackups = Math.max(1, Math.min(100, Number(raw.maxBackups) || 10));
  if (Object.keys(cfgPatch).length > 0) {
    writeAppConfig(cfgPatch);
  }

  persistDatabase();
  return getAppSettings();
}

// ==================== TIMETABLE LOCKING ====================
export function toggleTimetableEntryLock(id: number, isLocked: boolean) {
  const now = new Date().toISOString();
  const updated = getDb()
    .update(timetableEntries)
    .set({ isLocked: Boolean(isLocked), updatedAt: now })
    .where(eq(timetableEntries.id, id))
    .returning()
    .get();
  if (!updated) throw new Error('ไม่พบรายการตารางสอน');
  persistDatabase();
  return updated;
}

// ==================== TEACHING ASSIGNMENTS ====================
export function getTeachingAssignments(filters: {
  academicYearId?: number;
  semesterId?: number;
} = {}) {
  const db = getDb();
  const conditions = [];
  if (filters.academicYearId) conditions.push(eq(teachingAssignments.academicYearId, filters.academicYearId));
  if (filters.semesterId) conditions.push(eq(teachingAssignments.semesterId, filters.semesterId));

  const rows = db
    .select({
      assignment: teachingAssignments,
      teacherPrefix: teachers.prefix,
      teacherFirstName: teachers.firstName,
      teacherLastName: teachers.lastName,
      teacherColor: teachers.color,
      subjectCode: subjects.code,
      subjectName: subjects.name,
      subjectShortName: subjects.shortName,
      subjectColor: subjects.color,
      subjectDepartment: subjects.department,
      classroomName: classrooms.name,
      gradeLevel: classrooms.gradeLevel,
    })
    .from(teachingAssignments)
    .innerJoin(teachers, eq(teachingAssignments.teacherId, teachers.id))
    .innerJoin(subjects, eq(teachingAssignments.subjectId, subjects.id))
    .innerJoin(classrooms, eq(teachingAssignments.classroomId, classrooms.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(classrooms.name), asc(subjects.code))
    .all();

  return rows.map((r) => ({
    ...r.assignment,
    teacherName: `${r.teacherPrefix}${r.teacherFirstName} ${r.teacherLastName}`,
    teacherColor: r.teacherColor,
    subjectCode: r.subjectCode,
    subjectName: r.subjectName,
    subjectShortName: r.subjectShortName,
    subjectColor: r.subjectColor,
    subjectDepartment: r.subjectDepartment,
    classroomName: r.classroomName,
    gradeLevel: r.gradeLevel,
  }));
}

export function createTeachingAssignment(raw: unknown) {
  const data = teachingAssignmentSchema.parse(raw);
  const now = new Date().toISOString();
  const created = getDb()
    .insert(teachingAssignments)
    .values({ ...data, createdAt: now })
    .returning()
    .get();
  persistDatabase();
  return created;
}

export function updateTeachingAssignment(id: number, raw: unknown) {
  const data = teachingAssignmentSchema.partial().parse(raw);
  const updated = getDb()
    .update(teachingAssignments)
    .set(data)
    .where(eq(teachingAssignments.id, id))
    .returning()
    .get();
  if (!updated) throw new Error('ไม่พบรายการมอบหมายการสอน');
  persistDatabase();
  return updated;
}

export function deleteTeachingAssignment(id: number) {
  getDb().delete(teachingAssignments).where(eq(teachingAssignments.id, id)).run();
  persistDatabase();
}

export function importAssignmentsFromTimetable(academicYearId: number, semesterId: number) {
  return runInSqliteTransaction(() => {
    const db = getDb();
    const existingEntries = db
      .select()
      .from(timetableEntries)
      .where(
        and(
          eq(timetableEntries.academicYearId, academicYearId),
          eq(timetableEntries.semesterId, semesterId)
        )
      )
      .all();

    if (existingEntries.length === 0) {
      throw new Error('ไม่มีคาบสอนในตารางปัจจุบันสำหรับนำเข้าเป็นภาระงานสอน');
    }

    const grouped = new Map<
      string,
      {
        teacherId: number;
        subjectId: number;
        classroomId: number;
        studentGroup: string;
        count: number;
      }
    >();

    for (const e of existingEntries) {
      const key = `${e.teacherId}:${e.subjectId}:${e.classroomId}:${e.studentGroup || ''}`;
      const prev = grouped.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        grouped.set(key, {
          teacherId: e.teacherId,
          subjectId: e.subjectId,
          classroomId: e.classroomId,
          studentGroup: e.studentGroup || '',
          count: 1,
        });
      }
    }

    const allSubjects = db.select().from(subjects).all();
    const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));

    // Clear existing assignments for this term before importing
    db.delete(teachingAssignments)
      .where(
        and(
          eq(teachingAssignments.academicYearId, academicYearId),
          eq(teachingAssignments.semesterId, semesterId)
        )
      )
      .run();

    const now = new Date().toISOString();
    let imported = 0;
    for (const g of grouped.values()) {
      const sub = subjectMap.get(g.subjectId);
      const perSession = Math.min(sub?.periodsPerSession || 1, g.count);
      db.insert(teachingAssignments)
        .values({
          academicYearId,
          semesterId,
          teacherId: g.teacherId,
          subjectId: g.subjectId,
          classroomId: g.classroomId,
          studentGroup: g.studentGroup,
          periodsPerWeek: g.count,
          periodsPerSession: Math.max(1, perSession),
          createdAt: now,
        })
        .run();
      imported += 1;
    }

    return { imported };
  });
}

// ==================== CLONE TERM (CROSS-SEMESTER / CROSS-YEAR) ====================
export function cloneTermData(payload: {
  sourceAcademicYearId: number;
  sourceSemesterId: number;
  targetAcademicYearId: number;
  targetSemesterId: number;
  includeAssignments?: boolean;
  includeTimetable?: boolean;
  overwriteTarget?: boolean;
}) {
  const parsed = z
    .object({
      sourceAcademicYearId: z.coerce.number().int().positive(),
      sourceSemesterId: z.coerce.number().int().positive(),
      targetAcademicYearId: z.coerce.number().int().positive(),
      targetSemesterId: z.coerce.number().int().positive(),
      includeAssignments: z.boolean().optional().default(true),
      includeTimetable: z.boolean().optional().default(true),
      overwriteTarget: z.boolean().optional().default(true),
    })
    .parse(payload);

  if (
    parsed.sourceAcademicYearId === parsed.targetAcademicYearId &&
    parsed.sourceSemesterId === parsed.targetSemesterId
  ) {
    throw new Error('ภาคเรียนต้นทางและภาคเรียนปลายทางต้องไม่ซ้ำกัน');
  }

  return runInSqliteTransaction(() => {
    const db = getDb();
    const now = new Date().toISOString();
    let copiedAssignments = 0;
    let copiedTimetable = 0;

    if (parsed.includeAssignments) {
      const srcAssignments = db
        .select()
        .from(teachingAssignments)
        .where(
          and(
            eq(teachingAssignments.academicYearId, parsed.sourceAcademicYearId),
            eq(teachingAssignments.semesterId, parsed.sourceSemesterId)
          )
        )
        .all();

      if (parsed.overwriteTarget) {
        db.delete(teachingAssignments)
          .where(
            and(
              eq(teachingAssignments.academicYearId, parsed.targetAcademicYearId),
              eq(teachingAssignments.semesterId, parsed.targetSemesterId)
            )
          )
          .run();
      }

      for (const a of srcAssignments) {
        db.insert(teachingAssignments)
          .values({
            academicYearId: parsed.targetAcademicYearId,
            semesterId: parsed.targetSemesterId,
            teacherId: a.teacherId,
            subjectId: a.subjectId,
            classroomId: a.classroomId,
            studentGroup: a.studentGroup,
            periodsPerWeek: a.periodsPerWeek,
            periodsPerSession: a.periodsPerSession,
            createdAt: now,
          })
          .run();
        copiedAssignments += 1;
      }
    }

    if (parsed.includeTimetable) {
      const srcEntries = db
        .select()
        .from(timetableEntries)
        .where(
          and(
            eq(timetableEntries.academicYearId, parsed.sourceAcademicYearId),
            eq(timetableEntries.semesterId, parsed.sourceSemesterId)
          )
        )
        .all();

      if (parsed.overwriteTarget) {
        db.delete(timetableEntries)
          .where(
            and(
              eq(timetableEntries.academicYearId, parsed.targetAcademicYearId),
              eq(timetableEntries.semesterId, parsed.targetSemesterId)
            )
          )
          .run();
      }

      for (const e of srcEntries) {
        db.insert(timetableEntries)
          .values({
            academicYearId: parsed.targetAcademicYearId,
            semesterId: parsed.targetSemesterId,
            dayOfWeek: e.dayOfWeek,
            timeSlotId: e.timeSlotId,
            teacherId: e.teacherId,
            subjectId: e.subjectId,
            classroomId: e.classroomId,
            studentGroup: e.studentGroup,
            roomOverride: e.roomOverride,
            notes: e.notes,
            isLocked: e.isLocked,
            createdAt: now,
            updatedAt: now,
          })
          .run();
        copiedTimetable += 1;
      }
    }

    return {
      copiedAssignments,
      copiedTimetable,
    };
  });
}
