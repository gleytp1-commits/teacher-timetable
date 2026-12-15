import { eq, and, asc, desc, ne } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, persistDatabase } from '../db/database';
import {
  teachers,
  subjects,
  classrooms,
  timeSlots,
  academicYears,
  semesters,
  timetableEntries,
  settings,
} from '../db/schema';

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
});

export const subjectSchema = z.object({
  code: z.string().trim().min(1, 'กรุณาระบุรหัสวิชา').max(30),
  name: z.string().trim().min(1, 'กรุณาระบุชื่อรายวิชา').max(120),
  shortName: z.string().trim().min(1, 'กรุณาระบุชื่อย่อ').max(40),
  department: z.string().trim().max(100).default('ทั่วไป'),
  credits: z.coerce.number().min(0).max(20).default(1.0),
  periodsPerWeek: z.coerce.number().int().min(1).max(30).default(2),
  color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default('#4f46e5'),
});

export const classroomSchema = z.object({
  name: z.string().trim().min(1, 'กรุณาระบุชื่อห้องเรียน').max(50),
  gradeLevel: z.string().trim().min(1, 'กรุณาระบุระดับชั้น').max(60),
  roomNumber: z.string().trim().min(1, 'กรุณาระบุเลขห้อง').max(30),
  building: z.string().trim().max(60).default('อาคาร 1'),
  capacity: z.coerce.number().int().min(1).max(200).default(40),
  homeroomTeacherId: z.number().int().positive().nullable().optional().default(null),
});

export const timeSlotSchema = z.object({
  periodNumber: z.coerce.number().int().min(0).max(20),
  name: z.string().trim().min(1, 'กรุณาระบุชื่อคาบ').max(50),
  startTime: z.string().trim().regex(/^\d{2}:\d{2}$/, 'รูปแบบเวลาต้องเป็น HH:MM'),
  endTime: z.string().trim().regex(/^\d{2}:\d{2}$/, 'รูปแบบเวลาต้องเป็น HH:MM'),
  isBreak: z.boolean().default(false),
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
  roomOverride: z.string().trim().max(40).default(''),
  notes: z.string().trim().max(300).default(''),
});

// ==================== TEACHERS ====================
export function getTeachers() {
  return getDb().select().from(teachers).orderBy(asc(teachers.code)).all();
}

export function createTeacher(raw: unknown) {
  const data = teacherSchema.parse(raw);
  const now = new Date().toISOString();
  const created = getDb()
    .insert(teachers)
    .values({ ...data, createdAt: now })
    .returning()
    .get();
  persistDatabase();
  return created;
}

export function updateTeacher(id: number, raw: unknown) {
  const data = teacherSchema.partial().parse(raw);
  const updated = getDb().update(teachers).set(data).where(eq(teachers.id, id)).returning().get();
  persistDatabase();
  return updated;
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
  const now = new Date().toISOString();
  const created = getDb()
    .insert(subjects)
    .values({ ...data, createdAt: now })
    .returning()
    .get();
  persistDatabase();
  return created;
}

export function updateSubject(id: number, raw: unknown) {
  const data = subjectSchema.partial().parse(raw);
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

export function createTimeSlot(raw: unknown) {
  const data = timeSlotSchema.parse(raw);
  const created = getDb().insert(timeSlots).values(data).returning().get();
  persistDatabase();
  return created;
}

export function updateTimeSlot(id: number, raw: unknown) {
  const data = timeSlotSchema.partial().parse(raw);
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
  const now = new Date().toISOString();
  if (parsed.isActive) {
    db.update(academicYears).set({ isActive: false }).run();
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
  getDb().delete(academicYears).where(eq(academicYears.id, id)).run();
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

function checkConflicts(
  data: {
    academicYearId: number;
    semesterId: number;
    dayOfWeek: number;
    timeSlotId: number;
    teacherId: number;
    classroomId: number;
  },
  excludeEntryId?: number
) {
  const db = getDb();

  // Check teacher conflict
  const teacherConditions = [
    eq(timetableEntries.academicYearId, data.academicYearId),
    eq(timetableEntries.semesterId, data.semesterId),
    eq(timetableEntries.dayOfWeek, data.dayOfWeek),
    eq(timetableEntries.timeSlotId, data.timeSlotId),
    eq(timetableEntries.teacherId, data.teacherId),
  ];
  if (excludeEntryId) teacherConditions.push(ne(timetableEntries.id, excludeEntryId));

  const teacherConflict = db
    .select({
      id: timetableEntries.id,
      classroomName: classrooms.name,
      subjectName: subjects.name,
    })
    .from(timetableEntries)
    .innerJoin(classrooms, eq(timetableEntries.classroomId, classrooms.id))
    .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
    .where(and(...teacherConditions))
    .get();

  if (teacherConflict) {
    throw new Error(
      `ครูมีตารางสอนชนกันในคาบนี้แล้ว (สอนวิชา ${teacherConflict.subjectName} ห้อง ${teacherConflict.classroomName})`
    );
  }

  // Check classroom conflict
  const classConditions = [
    eq(timetableEntries.academicYearId, data.academicYearId),
    eq(timetableEntries.semesterId, data.semesterId),
    eq(timetableEntries.dayOfWeek, data.dayOfWeek),
    eq(timetableEntries.timeSlotId, data.timeSlotId),
    eq(timetableEntries.classroomId, data.classroomId),
  ];
  if (excludeEntryId) classConditions.push(ne(timetableEntries.id, excludeEntryId));

  const classConflict = db
    .select({
      id: timetableEntries.id,
      subjectName: subjects.name,
      teacherFirstName: teachers.firstName,
    })
    .from(timetableEntries)
    .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
    .innerJoin(teachers, eq(timetableEntries.teacherId, teachers.id))
    .where(and(...classConditions))
    .get();

  if (classConflict) {
    throw new Error(
      `ห้องเรียนนี้มีวิชาเรียนในคาบนี้แล้ว (${classConflict.subjectName} โดยครู${classConflict.teacherFirstName})`
    );
  }
}

export function createTimetableEntry(raw: unknown) {
  const data = timetableEntrySchema.parse(raw);
  checkConflicts(data);
  const now = new Date().toISOString();
  const created = getDb()
    .insert(timetableEntries)
    .values({ ...data, createdAt: now, updatedAt: now })
    .returning()
    .get();
  persistDatabase();
  return created;
}

export function updateTimetableEntry(id: number, raw: unknown) {
  const db = getDb();
  const existing = db.select().from(timetableEntries).where(eq(timetableEntries.id, id)).get();
  if (!existing) throw new Error('ไม่พบรายการตารางสอน');

  const partial = timetableEntrySchema.partial().parse(raw);
  const merged = { ...existing, ...partial };
  checkConflicts(merged, id);

  const now = new Date().toISOString();
  const updated = db
    .update(timetableEntries)
    .set({ ...partial, updatedAt: now })
    .where(eq(timetableEntries.id, id))
    .returning()
    .get();
  persistDatabase();
  return updated;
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

  const db = getDb();
  const source = db.select().from(timetableEntries).where(eq(timetableEntries.id, parsed.entryId)).get();
  if (!source) throw new Error('ไม่พบคาบสอนต้นทาง');

  if (source.dayOfWeek === parsed.targetDayOfWeek && source.timeSlotId === parsed.targetTimeSlotId) {
    return;
  }

  // Check if target slot is occupied by the same classroom or same teacher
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
    // Swap the two entries (first check neither teacher conflicts with other classrooms)
    const sourceTeacherOtherConflict = db
      .select()
      .from(timetableEntries)
      .where(
        and(
          eq(timetableEntries.academicYearId, source.academicYearId),
          eq(timetableEntries.semesterId, source.semesterId),
          eq(timetableEntries.dayOfWeek, parsed.targetDayOfWeek),
          eq(timetableEntries.timeSlotId, parsed.targetTimeSlotId),
          eq(timetableEntries.teacherId, source.teacherId),
          ne(timetableEntries.id, source.id),
          ne(timetableEntries.id, targetSameClass.id)
        )
      )
      .get();

    if (sourceTeacherOtherConflict) {
      throw new Error('ไม่สามารถสลับคาบได้ เนื่องจากครูผู้สอนติดสอนห้องอื่นในคาบปลายทาง');
    }

    const targetTeacherOtherConflict = db
      .select()
      .from(timetableEntries)
      .where(
        and(
          eq(timetableEntries.academicYearId, targetSameClass.academicYearId),
          eq(timetableEntries.semesterId, targetSameClass.semesterId),
          eq(timetableEntries.dayOfWeek, source.dayOfWeek),
          eq(timetableEntries.timeSlotId, source.timeSlotId),
          eq(timetableEntries.teacherId, targetSameClass.teacherId),
          ne(timetableEntries.id, source.id),
          ne(timetableEntries.id, targetSameClass.id)
        )
      )
      .get();

    if (targetTeacherOtherConflict) {
      throw new Error('ไม่สามารถสลับคาบได้ เนื่องจากครูปลายทางติดสอนห้องอื่นในคาบต้นทาง');
    }

    db.update(timetableEntries)
      .set({ dayOfWeek: parsed.targetDayOfWeek, timeSlotId: parsed.targetTimeSlotId, updatedAt: now })
      .where(eq(timetableEntries.id, source.id))
      .run();

    db.update(timetableEntries)
      .set({ dayOfWeek: source.dayOfWeek, timeSlotId: source.timeSlotId, updatedAt: now })
      .where(eq(timetableEntries.id, targetSameClass.id))
      .run();
    persistDatabase();
    return;
  }

  checkConflicts(
    {
      academicYearId: source.academicYearId,
      semesterId: source.semesterId,
      dayOfWeek: parsed.targetDayOfWeek,
      timeSlotId: parsed.targetTimeSlotId,
      teacherId: source.teacherId,
      classroomId: source.classroomId,
    },
    source.id
  );

  db.update(timetableEntries)
    .set({ dayOfWeek: parsed.targetDayOfWeek, timeSlotId: parsed.targetTimeSlotId, updatedAt: now })
    .where(eq(timetableEntries.id, source.id))
    .run();
  persistDatabase();
}

export function deleteTimetableEntry(id: number) {
  getDb().delete(timetableEntries).where(eq(timetableEntries.id, id)).run();
  persistDatabase();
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

  return {
    schoolName: map.get('schoolName') || 'โรงเรียนสาธิตพัฒนาการ',
    schoolAddress: map.get('schoolAddress') || '',
    directorName: map.get('directorName') || '',
    academicHeadName: map.get('academicHeadName') || '',
    workingDays,
    autoCheckUpdate: (map.get('autoCheckUpdate') || 'true') === 'true',
    githubOwner: map.get('githubOwner') || 'gleytp1-commits',
    githubRepo: map.get('githubRepo') || 'teacher-timetable',
  };
}

export function updateAppSettings(raw: Record<string, unknown>) {
  const db = getDb();
  const now = new Date().toISOString();
  const allowedKeys = new Set([
    'schoolName',
    'schoolAddress',
    'directorName',
    'academicHeadName',
    'workingDays',
    'autoCheckUpdate',
    'githubOwner',
    'githubRepo',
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

  persistDatabase();
  return getAppSettings();
}
