import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const teachers = sqliteTable('teachers', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: text('code').notNull().unique(),
  prefix: text('prefix').notNull().default('ครู'),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  department: text('department').notNull().default('ทั่วไป'),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  maxPeriodsPerWeek: integer('max_periods_per_week').notNull().default(20),
  color: text('color').notNull().default('#2563eb'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  qualifiedSubjectIds: text('qualified_subject_ids').notNull().default('[]'),
  unavailableDays: text('unavailable_days').notNull().default('[]'),
  unavailableSlots: text('unavailable_slots').notNull().default('[]'),
  createdAt: text('created_at').notNull(),
});

export const subjects = sqliteTable('subjects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  gradeLevel: text('grade_level').notNull().default(''),
  department: text('department').notNull().default('ทั่วไป'),
  credits: real('credits').notNull().default(1.0),
  periodsPerWeek: integer('periods_per_week').notNull().default(2),
  periodsPerSession: integer('periods_per_session').notNull().default(1),
  isHeavy: integer('is_heavy', { mode: 'boolean' }).notNull().default(false),
  color: text('color').notNull().default('#4f46e5'),
  createdAt: text('created_at').notNull(),
});

export const classrooms = sqliteTable('classrooms', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull().unique(),
  gradeLevel: text('grade_level').notNull(),
  roomNumber: text('room_number').notNull(),
  building: text('building').notNull().default('อาคาร 1'),
  capacity: integer('capacity').notNull().default(40),
  homeroomTeacherId: integer('homeroom_teacher_id').references(() => teachers.id, {
    onDelete: 'set null',
  }),
  createdAt: text('created_at').notNull(),
});

export const timeSlots = sqliteTable('time_slots', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  periodNumber: integer('period_number').notNull(),
  name: text('name').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  isBreak: integer('is_break', { mode: 'boolean' }).notNull().default(false),
  isActivity: integer('is_activity', { mode: 'boolean' }).notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(1),
});

export const academicYears = sqliteTable('academic_years', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  year: text('year').notNull().unique(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const semesters = sqliteTable('semesters', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  academicYearId: integer('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'cascade' }),
  termNumber: integer('term_number').notNull(),
  name: text('name').notNull(),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(false),
});

export const timetableEntries = sqliteTable('timetable_entries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  academicYearId: integer('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'cascade' }),
  semesterId: integer('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  dayOfWeek: integer('day_of_week').notNull(), // 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat, 7=Sun
  timeSlotId: integer('time_slot_id')
    .notNull()
    .references(() => timeSlots.id, { onDelete: 'cascade' }),
  teacherId: integer('teacher_id')
    .notNull()
    .references(() => teachers.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  classroomId: integer('classroom_id')
    .notNull()
    .references(() => classrooms.id, { onDelete: 'cascade' }),
  studentGroup: text('student_group').notNull().default(''),
  roomOverride: text('room_override').notNull().default(''),
  notes: text('notes').notNull().default(''),
  isLocked: integer('is_locked', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const teachingAssignments = sqliteTable('teaching_assignments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  academicYearId: integer('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'cascade' }),
  semesterId: integer('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  teacherId: integer('teacher_id')
    .notNull()
    .references(() => teachers.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  classroomId: integer('classroom_id')
    .notNull()
    .references(() => classrooms.id, { onDelete: 'cascade' }),
  studentGroup: text('student_group').notNull().default(''),
  periodsPerWeek: integer('periods_per_week').notNull().default(2),
  periodsPerSession: integer('periods_per_session').notNull().default(1),
  createdAt: text('created_at').notNull(),
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const substitutions = sqliteTable('substitutions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  academicYearId: integer('academic_year_id')
    .notNull()
    .references(() => academicYears.id, { onDelete: 'cascade' }),
  semesterId: integer('semester_id')
    .notNull()
    .references(() => semesters.id, { onDelete: 'cascade' }),
  dateIso: text('date_iso').notNull(), // YYYY-MM-DD
  dayOfWeek: integer('day_of_week').notNull(),
  timeSlotId: integer('time_slot_id')
    .notNull()
    .references(() => timeSlots.id, { onDelete: 'cascade' }),
  absentTeacherId: integer('absent_teacher_id')
    .notNull()
    .references(() => teachers.id, { onDelete: 'cascade' }),
  substituteTeacherId: integer('substitute_teacher_id')
    .notNull()
    .references(() => teachers.id, { onDelete: 'cascade' }),
  subjectId: integer('subject_id')
    .notNull()
    .references(() => subjects.id, { onDelete: 'cascade' }),
  classroomId: integer('classroom_id')
    .notNull()
    .references(() => classrooms.id, { onDelete: 'cascade' }),
  reason: text('reason').notNull().default(''),
  notes: text('notes').notNull().default(''),
  createdAt: text('created_at').notNull(),
});
