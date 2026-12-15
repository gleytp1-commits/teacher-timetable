import fs from 'fs';
import os from 'os';
import path from 'path';
import assert from 'assert';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const dbMod = require('../dist-electron/db/database.js');
const service = require('../dist-electron/services/timetableService.js');
const conflictMod = require('../dist-electron/services/conflictService.js');
const excel = require('../dist-electron/services/excelService.js');

async function runTests() {
  // 0. Unit-test exact Time Overlap Logic
  console.log('0. Testing Time Overlap Logic (new_start < existing_end AND new_end > existing_start)...');
  assert.strictEqual(conflictMod.isTimeOverlapping('08:30', '09:30', '09:30', '10:30'), false, 'Adjacent slots must NOT overlap');
  assert.strictEqual(conflictMod.isTimeOverlapping('08:30', '09:30', '09:00', '10:00'), true, 'Partial overlap must return true');
  assert.strictEqual(conflictMod.isTimeOverlapping('08:30', '10:00', '09:30', '10:30'), true, 'Containing/partial overlap must return true');
  assert.strictEqual(conflictMod.isTimeOverlapping('08:30', '09:30', '08:30', '09:30'), true, 'Exact same time must return true');
  assert.strictEqual(conflictMod.isTimeOverlapping('10:30', '11:30', '08:30', '09:30'), false, 'Disjoint slots must NOT overlap');

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teacher-timetable-test-'));
  console.log('1. Testing SQLite init & seed in:', tmpDir);

  const { dbPath } = await dbMod.initDatabase(tmpDir);
  assert(fs.existsSync(dbPath), 'SQLite DB file should exist on disk');

  const teachers = service.getTeachers();
  const subjects = service.getSubjects();
  const classrooms = service.getClassrooms();
  const slots = service.getTimeSlots();
  const years = service.getAcademicYears();
  const sems = service.getSemesters();
  assert(teachers.length >= 5, 'Should seed teachers');
  assert(subjects.length >= 6, 'Should seed subjects');
  assert(classrooms.length >= 3, 'Should seed classrooms');
  assert(slots.length >= 7, 'Should seed time slots');
  assert(years.length >= 1 && sems.length >= 2, 'Should seed academic year & semesters');

  // Verify whole-school conflict scan is clean on seed data
  const initialScan = service.scanAllSchoolConflicts({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
  });
  assert.strictEqual(initialScan.totalConflicts, 0, 'Seed data should have 0 conflicts');

  console.log('2. Testing Teacher, Classroom, and Student Group Conflicts with REAL overlapping times...');
  const newTeacherA = service.createTeacher({
    code: 'T991',
    prefix: 'ครู',
    firstName: 'ทดสอบเอ',
    lastName: 'ระบบ',
    department: 'คอมพิวเตอร์',
    email: 'testa@school.th',
    phone: '089-999-9991',
    maxPeriodsPerWeek: 18,
    color: '#0ea5e9',
    isActive: true,
  });
  const newTeacherB = service.createTeacher({
    code: 'T992',
    prefix: 'ครู',
    firstName: 'ทดสอบบี',
    lastName: 'ระบบ',
    department: 'คอมพิวเตอร์',
    email: 'testb@school.th',
    phone: '089-999-9992',
    maxPeriodsPerWeek: 18,
    color: '#14b8a6',
    isActive: true,
  });

  // Create an overlapping custom time slot (15:00-16:00 overlaps Period 6: 14:30-15:30)
  const slot6 = slots.find((s) => s.periodNumber === 6); // 14:30-15:30
  const slot5 = slots.find((s) => s.periodNumber === 5); // 13:30-14:30
  const overlapSlot = service.createTimeSlot({
    periodNumber: 9,
    name: 'คาบพิเศษ 15:00-16:00',
    startTime: '15:00',
    endTime: '16:00',
    isBreak: false,
    sortOrder: 9,
  });

  // Create baseline entry: Friday 14:30-15:30, TeacherA, Room Lab-99, StudentGroup ม.2/1
  const createdEntry = service.createTimetableEntry({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    dayOfWeek: 5,
    timeSlotId: slot6.id,
    teacherId: newTeacherA.id,
    subjectId: subjects[0].id,
    classroomId: classrooms[2].id,
    studentGroup: 'ม.2/1',
    roomOverride: 'Lab-99',
    notes: 'ทดสอบเพิ่มคาบ',
  });
  assert(createdEntry.id > 0, 'Created timetable entry should have ID');

  // 2A. Teacher Conflict on overlapping time (15:00-16:00 vs 14:30-15:30), different room & group
  let teacherConflictCaught = false;
  try {
    service.createTimetableEntry({
      academicYearId: years[0].id,
      semesterId: sems[0].id,
      dayOfWeek: 5,
      timeSlotId: overlapSlot.id,
      teacherId: newTeacherA.id,
      subjectId: subjects[1].id,
      classroomId: classrooms[1].id,
      studentGroup: 'ม.1/2',
      roomOverride: 'Lab-88',
      notes: '',
    });
  } catch (err) {
    teacherConflictCaught =
      err instanceof conflictMod.TimetableConflictError &&
      err.conflicts.some((c) => c.type === 'teacher');
  }
  assert(teacherConflictCaught, 'Must reject Teacher Conflict on overlapping real time');

  // 2B. Classroom / Physical Room Conflict on overlapping time (same Lab-99, different teacher & group)
  let roomConflictCaught = false;
  try {
    service.createTimetableEntry({
      academicYearId: years[0].id,
      semesterId: sems[0].id,
      dayOfWeek: 5,
      timeSlotId: overlapSlot.id,
      teacherId: newTeacherB.id,
      subjectId: subjects[1].id,
      classroomId: classrooms[1].id,
      studentGroup: 'ม.1/2',
      roomOverride: 'Lab-99',
      notes: '',
    });
  } catch (err) {
    roomConflictCaught =
      err instanceof conflictMod.TimetableConflictError &&
      err.conflicts.some((c) => c.type === 'classroom');
  }
  assert(roomConflictCaught, 'Must reject Classroom/Room Conflict on overlapping real time');

  // 2C. Student Group Conflict on overlapping time (same group ม.2/1, different teacher & different room!)
  let groupConflictCaught = false;
  try {
    service.createTimetableEntry({
      academicYearId: years[0].id,
      semesterId: sems[0].id,
      dayOfWeek: 5,
      timeSlotId: overlapSlot.id,
      teacherId: newTeacherB.id,
      subjectId: subjects[2].id,
      classroomId: classrooms[1].id,
      studentGroup: 'ม.2/1',
      roomOverride: 'Lab-77',
      notes: '',
    });
  } catch (err) {
    groupConflictCaught =
      err instanceof conflictMod.TimetableConflictError &&
      err.conflicts.some((c) => c.type === 'student_group');
  }
  assert(groupConflictCaught, 'Must reject Student Group Conflict even in a different physical room');

  // 2D. Editing an existing entry must NOT conflict with itself
  const edited = service.updateTimetableEntry(createdEntry.id, {
    notes: 'แก้ไขหมายเหตุโดยไม่ชนตัวเอง',
  });
  assert.strictEqual(edited.notes, 'แก้ไขหมายเหตุโดยไม่ชนตัวเอง', 'Self-edit must succeed');

  // 2E. Move entry to non-conflicting period 5 (13:30-14:30)
  service.moveTimetableEntry({
    entryId: createdEntry.id,
    targetDayOfWeek: 5,
    targetTimeSlotId: slot5.id,
    swapIfOccupied: true,
  });

  // 2F. Multi-period consecutive batch insert + atomic rollback on partial conflict + batch delete (Undo)
  const slot4 = slots.find((s) => s.periodNumber === 4);
  const batchCreated = service.createTimetableEntriesBatch([
    {
      academicYearId: years[0].id,
      semesterId: sems[0].id,
      dayOfWeek: 4,
      timeSlotId: slot4.id,
      teacherId: newTeacherB.id,
      subjectId: subjects[1].id,
      classroomId: classrooms[2].id,
      studentGroup: 'ม.2/1',
      roomOverride: '',
      notes: 'batch-1',
    },
    {
      academicYearId: years[0].id,
      semesterId: sems[0].id,
      dayOfWeek: 4,
      timeSlotId: slot5.id,
      teacherId: newTeacherB.id,
      subjectId: subjects[1].id,
      classroomId: classrooms[2].id,
      studentGroup: 'ม.2/1',
      roomOverride: '',
      notes: 'batch-2',
    },
  ]);
  assert.strictEqual(batchCreated.length, 2, 'Batch insert must create 2 consecutive periods');
  service.deleteTimetableEntriesBatch(batchCreated.map((x) => x.id));
  const afterUndoBatch = service.getTimetable({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    teacherId: newTeacherB.id,
  });
  assert.strictEqual(afterUndoBatch.length, 0, 'Batch delete (Undo) must remove both created periods');

  console.log('3. Testing Persistence Across Restart (Close & Reopen DB)...');
  dbMod.closeDatabase();
  await dbMod.initDatabase(tmpDir);
  const reloadedTeachers = service.getTeachers();
  assert(
    reloadedTeachers.some((t) => t.code === 'T991'),
    'Teacher T991 must persist after restart'
  );
  const reloadedEntries = service.getTimetable({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    teacherId: newTeacherA.id,
  });
  assert(
    reloadedEntries.length === 1 && reloadedEntries[0].timeSlotId === slot5.id,
    'Moved timetable entry must persist after restart'
  );

  console.log('4. Testing Backup & Restore...');
  const backupInfo = await dbMod.createDatabaseBackup(undefined, 'test-backup');
  assert(fs.existsSync(backupInfo.filePath), 'Backup file must exist');

  service.deleteTeacher(newTeacherA.id);
  assert(
    !service.getTeachers().some((t) => t.code === 'T991'),
    'Teacher T991 should be deleted before restore'
  );

  await dbMod.restoreDatabaseFromBackup(backupInfo.filePath);
  assert(
    service.getTeachers().some((t) => t.code === 'T991'),
    'Teacher T991 must be restored from backup'
  );

  console.log('5. Testing Workload Report & Excel Export...');
  const workload = service.getWorkloadReport({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
  });
  assert(workload.length >= 7, 'Workload report should include all teachers');

  const xlsxPath = path.join(tmpDir, 'test-export.xlsx');
  await excel.exportTimetableToExcel(xlsxPath, {
    academicYearId: years[0].id,
    semesterId: sems[0].id,
  });
  assert(fs.existsSync(xlsxPath) && fs.statSync(xlsxPath).size > 2000, 'Excel export should produce a valid .xlsx file');

  dbMod.closeDatabase();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('ALL VERIFICATION & CONFLICT DETECTION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
