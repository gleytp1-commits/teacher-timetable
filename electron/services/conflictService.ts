import { eq, and } from 'drizzle-orm';
import { getDb } from '../db/database';
import {
  timetableEntries,
  timeSlots,
  teachers,
  subjects,
  classrooms,
} from '../db/schema';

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

export class TimetableConflictError extends Error {
  public readonly conflicts: ConflictDetail[];

  constructor(conflicts: ConflictDetail[]) {
    const primary = conflicts[0]?.message || 'พบความซ้ำซ้อนในตารางสอน ไม่สามารถบันทึกได้';
    super(primary);
    this.name = 'TimetableConflictError';
    this.conflicts = conflicts;
  }
}

const THAI_DAY_NAMES: Record<number, string> = {
  1: 'จันทร์',
  2: 'อังคาร',
  3: 'พุธ',
  4: 'พฤหัสบดี',
  5: 'ศุกร์',
  6: 'เสาร์',
  7: 'อาทิตย์',
};

/**
 * Convert "HH:MM" to minutes since midnight for exact interval comparison.
 */
export function parseTimeToMinutes(timeStr: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return -1;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Core Time Overlap Logic:
 * new_start < existing_end AND new_end > existing_start
 *
 * Examples:
 * - 08:30–09:30 vs 09:30–10:30 => false (touching edges do NOT overlap)
 * - 08:30–09:30 vs 09:00–10:00 => true
 * - 08:30–10:00 vs 09:30–10:30 => true
 * - 08:30–09:30 vs 08:30–09:30 => true
 */
export function isTimeOverlapping(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  const sA = parseTimeToMinutes(startA);
  const eA = parseTimeToMinutes(endA);
  const sB = parseTimeToMinutes(startB);
  const eB = parseTimeToMinutes(endB);
  if (sA < 0 || eA < 0 || sB < 0 || eB < 0) return false;
  return sA < eB && eA > sB;
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

function resolvePhysicalRoom(roomOverride: string, classroomRoomNumber: string, classroomName: string): string {
  const override = roomOverride.trim();
  if (override) return override;
  const roomNo = classroomRoomNumber.trim();
  if (roomNo) return roomNo;
  return classroomName.trim();
}

function resolveStudentGroup(studentGroup: string, classroomName: string): string {
  const group = studentGroup.trim();
  return group || classroomName.trim();
}

export interface ConflictCandidate {
  academicYearId: number;
  semesterId: number;
  dayOfWeek: number;
  timeSlotId: number;
  teacherId: number;
  classroomId: number;
  roomOverride?: string;
  studentGroup?: string;
}

/**
 * Checks a candidate timetable entry against all existing entries on the same
 * academicYearId, semesterId, and dayOfWeek using REAL start_time/end_time intervals.
 */
export function detectEntryConflicts(
  candidate: ConflictCandidate,
  excludeEntryIds: number[] = []
): ConflictDetail[] {
  const db = getDb();
  const excludeSet = new Set(excludeEntryIds);

  const proposedSlot = db
    .select()
    .from(timeSlots)
    .where(eq(timeSlots.id, candidate.timeSlotId))
    .get();

  if (!proposedSlot) {
    throw new Error('ไม่พบข้อมูลคาบเรียนและเวลาเรียนที่ระบุ');
  }
  if (proposedSlot.isBreak) {
    throw new Error(`ไม่สามารถจัดสอนในช่วงเวลาพัก (${proposedSlot.name}) ได้`);
  }

  const proposedClassroom = db
    .select()
    .from(classrooms)
    .where(eq(classrooms.id, candidate.classroomId))
    .get();

  if (!proposedClassroom) {
    throw new Error('ไม่พบข้อมูลห้องเรียนที่ระบุ');
  }

  const proposedRoom = resolvePhysicalRoom(
    candidate.roomOverride || '',
    proposedClassroom.roomNumber,
    proposedClassroom.name
  );
  const proposedGroup = resolveStudentGroup(
    candidate.studentGroup || '',
    proposedClassroom.name
  );
  const proposedTimeStr = `${proposedSlot.startTime}-${proposedSlot.endTime}`;
  const dayName = THAI_DAY_NAMES[candidate.dayOfWeek] || `วัน ${candidate.dayOfWeek}`;

  // Fetch all entries on the same year, semester, and dayOfWeek joined with timeSlots & master data
  const sameDayRows = db
    .select({
      entry: timetableEntries,
      slotStart: timeSlots.startTime,
      slotEnd: timeSlots.endTime,
      slotName: timeSlots.name,
      teacherPrefix: teachers.prefix,
      teacherFirstName: teachers.firstName,
      teacherLastName: teachers.lastName,
      subjectName: subjects.name,
      classroomName: classrooms.name,
      classroomRoomNumber: classrooms.roomNumber,
    })
    .from(timetableEntries)
    .innerJoin(timeSlots, eq(timetableEntries.timeSlotId, timeSlots.id))
    .innerJoin(teachers, eq(timetableEntries.teacherId, teachers.id))
    .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
    .innerJoin(classrooms, eq(timetableEntries.classroomId, classrooms.id))
    .where(
      and(
        eq(timetableEntries.academicYearId, candidate.academicYearId),
        eq(timetableEntries.semesterId, candidate.semesterId),
        eq(timetableEntries.dayOfWeek, candidate.dayOfWeek)
      )
    )
    .all();

  const conflicts: ConflictDetail[] = [];

  for (const row of sameDayRows) {
    if (excludeSet.has(row.entry.id)) continue;

    // 1. Real time-range overlap check
    if (!isTimeOverlapping(proposedSlot.startTime, proposedSlot.endTime, row.slotStart, row.slotEnd)) {
      continue;
    }

    const existingTeacherName = `${row.teacherPrefix}${row.teacherFirstName} ${row.teacherLastName}`;
    const existingRoom = resolvePhysicalRoom(
      row.entry.roomOverride,
      row.classroomRoomNumber,
      row.classroomName
    );
    const existingGroup = resolveStudentGroup(row.entry.studentGroup, row.classroomName);
    const existingTimeStr = `${row.slotStart}-${row.slotEnd}`;

    // Condition A: Teacher Conflict
    if (row.entry.teacherId === candidate.teacherId) {
      conflicts.push({
        type: 'teacher',
        typeLabel: 'ครูผู้สอนซ้ำซ้อน',
        message: `${existingTeacherName} มีคาบสอนทับซ้อนในวัน${dayName} เวลา ${existingTimeStr} (วิชา ${row.subjectName} ห้อง ${row.classroomName})`,
        dayOfWeek: candidate.dayOfWeek,
        dayName,
        proposedTime: proposedTimeStr,
        conflictingTime: existingTimeStr,
        conflictingEntryId: row.entry.id,
        conflictingTimeSlotId: row.entry.timeSlotId,
        conflictingSubjectName: row.subjectName,
        conflictingTeacherName: existingTeacherName,
        conflictingClassroomName: row.classroomName,
        conflictingRoom: existingRoom,
        conflictingStudentGroup: existingGroup,
      });
    }

    // Condition B: Classroom / Physical Room Conflict
    const samePhysicalRoom = normalizeText(existingRoom) === normalizeText(proposedRoom);
    const sameClassroomWithNoOverride =
      row.entry.classroomId === candidate.classroomId &&
      !candidate.roomOverride?.trim() &&
      !row.entry.roomOverride.trim();

    if (samePhysicalRoom || sameClassroomWithNoOverride) {
      conflicts.push({
        type: 'classroom',
        typeLabel: 'ห้องเรียนถูกจองซ้ำ',
        message: `ห้อง ${existingRoom} (${row.classroomName}) ถูกใช้งานแล้วในวัน${dayName} เวลา ${existingTimeStr} (วิชา ${row.subjectName} โดย ${existingTeacherName})`,
        dayOfWeek: candidate.dayOfWeek,
        dayName,
        proposedTime: proposedTimeStr,
        conflictingTime: existingTimeStr,
        conflictingEntryId: row.entry.id,
        conflictingTimeSlotId: row.entry.timeSlotId,
        conflictingSubjectName: row.subjectName,
        conflictingTeacherName: existingTeacherName,
        conflictingClassroomName: row.classroomName,
        conflictingRoom: existingRoom,
        conflictingStudentGroup: existingGroup,
      });
    }

    // Condition C: Student Group Conflict (even if taught in a different physical room!)
    const sameStudentGroup = normalizeText(existingGroup) === normalizeText(proposedGroup);
    if (sameStudentGroup) {
      conflicts.push({
        type: 'student_group',
        typeLabel: 'กลุ่มนักเรียนซ้ำซ้อน',
        message: `กลุ่มนักเรียน "${existingGroup}" มีเรียนวิชา ${row.subjectName} อยู่แล้วในวัน${dayName} เวลา ${existingTimeStr} (ห้อง ${existingRoom})`,
        dayOfWeek: candidate.dayOfWeek,
        dayName,
        proposedTime: proposedTimeStr,
        conflictingTime: existingTimeStr,
        conflictingEntryId: row.entry.id,
        conflictingTimeSlotId: row.entry.timeSlotId,
        conflictingSubjectName: row.subjectName,
        conflictingTeacherName: existingTeacherName,
        conflictingClassroomName: row.classroomName,
        conflictingRoom: existingRoom,
        conflictingStudentGroup: existingGroup,
      });
    }
  }

  return conflicts;
}

/**
 * Scans the entire school timetable for the specified academic year & semester
 * to detect any teacher, classroom, or student group time overlaps.
 */
export function scanSchoolTimetableConflicts(filters: {
  academicYearId?: number;
  semesterId?: number;
}): SchoolConflictReport {
  const db = getDb();
  const conditions = [];
  if (filters.academicYearId) {
    conditions.push(eq(timetableEntries.academicYearId, filters.academicYearId));
  }
  if (filters.semesterId) {
    conditions.push(eq(timetableEntries.semesterId, filters.semesterId));
  }

  const rows = db
    .select({
      entry: timetableEntries,
      slotStart: timeSlots.startTime,
      slotEnd: timeSlots.endTime,
      teacherPrefix: teachers.prefix,
      teacherFirstName: teachers.firstName,
      teacherLastName: teachers.lastName,
      subjectName: subjects.name,
      classroomName: classrooms.name,
      classroomRoomNumber: classrooms.roomNumber,
    })
    .from(timetableEntries)
    .innerJoin(timeSlots, eq(timetableEntries.timeSlotId, timeSlots.id))
    .innerJoin(teachers, eq(timetableEntries.teacherId, teachers.id))
    .innerJoin(subjects, eq(timetableEntries.subjectId, subjects.id))
    .innerJoin(classrooms, eq(timetableEntries.classroomId, classrooms.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .all();

  const teacherConflicts: ConflictPair[] = [];
  const classroomConflicts: ConflictPair[] = [];
  const studentGroupConflicts: ConflictPair[] = [];
  const affectedEntryIds = new Set<number>();
  const affectedCellKeys = new Set<string>();

  for (let i = 0; i < rows.length; i++) {
    const a = rows[i];
    const aTeacher = `${a.teacherPrefix}${a.teacherFirstName} ${a.teacherLastName}`;
    const aRoom = resolvePhysicalRoom(a.entry.roomOverride, a.classroomRoomNumber, a.classroomName);
    const aGroup = resolveStudentGroup(a.entry.studentGroup, a.classroomName);

    for (let j = i + 1; j < rows.length; j++) {
      const b = rows[j];
      if (
        a.entry.academicYearId !== b.entry.academicYearId ||
        a.entry.semesterId !== b.entry.semesterId ||
        a.entry.dayOfWeek !== b.entry.dayOfWeek
      ) {
        continue;
      }

      if (!isTimeOverlapping(a.slotStart, a.slotEnd, b.slotStart, b.slotEnd)) {
        continue;
      }

      const bTeacher = `${b.teacherPrefix}${b.teacherFirstName} ${b.teacherLastName}`;
      const bRoom = resolvePhysicalRoom(b.entry.roomOverride, b.classroomRoomNumber, b.classroomName);
      const bGroup = resolveStudentGroup(b.entry.studentGroup, b.classroomName);
      const dayName = THAI_DAY_NAMES[a.entry.dayOfWeek] || `วัน ${a.entry.dayOfWeek}`;

      const entryASummary = {
        id: a.entry.id,
        timeSlotId: a.entry.timeSlotId,
        timeRange: `${a.slotStart}-${a.slotEnd}`,
        subjectName: a.subjectName,
        teacherName: aTeacher,
        classroomName: a.classroomName,
        room: aRoom,
        studentGroup: aGroup,
      };
      const entryBSummary = {
        id: b.entry.id,
        timeSlotId: b.entry.timeSlotId,
        timeRange: `${b.slotStart}-${b.slotEnd}`,
        subjectName: b.subjectName,
        teacherName: bTeacher,
        classroomName: b.classroomName,
        room: bRoom,
        studentGroup: bGroup,
      };

      const markAffected = () => {
        affectedEntryIds.add(a.entry.id);
        affectedEntryIds.add(b.entry.id);
        affectedCellKeys.add(`${a.entry.dayOfWeek}-${a.entry.timeSlotId}`);
        affectedCellKeys.add(`${b.entry.dayOfWeek}-${b.entry.timeSlotId}`);
      };

      if (a.entry.teacherId === b.entry.teacherId) {
        markAffected();
        teacherConflicts.push({
          type: 'teacher',
          typeLabel: 'ครูผู้สอนซ้ำซ้อน',
          dayOfWeek: a.entry.dayOfWeek,
          dayName,
          resourceName: aTeacher,
          entryA: entryASummary,
          entryB: entryBSummary,
          message: `${aTeacher} สอนชนกันวัน${dayName} (${entryASummary.timeRange} และ ${entryBSummary.timeRange})`,
        });
      }

      if (normalizeText(aRoom) === normalizeText(bRoom)) {
        markAffected();
        classroomConflicts.push({
          type: 'classroom',
          typeLabel: 'ห้องเรียนถูกจองซ้ำ',
          dayOfWeek: a.entry.dayOfWeek,
          dayName,
          resourceName: `ห้อง ${aRoom}`,
          entryA: entryASummary,
          entryB: entryBSummary,
          message: `ห้อง ${aRoom} ถูกจองซ้ำวัน${dayName} (${entryASummary.timeRange} และ ${entryBSummary.timeRange})`,
        });
      }

      if (normalizeText(aGroup) === normalizeText(bGroup)) {
        markAffected();
        studentGroupConflicts.push({
          type: 'student_group',
          typeLabel: 'กลุ่มนักเรียนซ้ำซ้อน',
          dayOfWeek: a.entry.dayOfWeek,
          dayName,
          resourceName: aGroup,
          entryA: entryASummary,
          entryB: entryBSummary,
          message: `กลุ่มนักเรียน "${aGroup}" มีเรียนซ้ำซ้อนวัน${dayName} (${entryASummary.timeRange} และ ${entryBSummary.timeRange})`,
        });
      }
    }
  }

  return {
    totalConflicts: teacherConflicts.length + classroomConflicts.length + studentGroupConflicts.length,
    teacherConflicts,
    classroomConflicts,
    studentGroupConflicts,
    affectedEntryIds: Array.from(affectedEntryIds),
    affectedCellKeys: Array.from(affectedCellKeys),
    checkedEntriesCount: rows.length,
    checkedAt: new Date().toISOString(),
  };
}
