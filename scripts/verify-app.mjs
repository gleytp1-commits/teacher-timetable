import fs from 'fs';
import os from 'os';
import path from 'path';
import assert from 'assert';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const dbMod = require('../dist-electron/db/database.js');
const service = require('../dist-electron/services/timetableService.js');
const excel = require('../dist-electron/services/excelService.js');

async function runTests() {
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

  console.log('2. Testing CRUD, Conflict Detection & Move/Swap...');
  const newTeacher = service.createTeacher({
    code: 'T999',
    prefix: 'ครู',
    firstName: 'ทดสอบ',
    lastName: 'ระบบ',
    department: 'คอมพิวเตอร์',
    email: 'test@school.th',
    phone: '089-999-9999',
    maxPeriodsPerWeek: 18,
    color: '#0ea5e9',
    isActive: true,
  });
  assert(newTeacher.id > 0, 'Created teacher should have ID');

  const nonBreakSlot6 = slots.find((s) => s.periodNumber === 6);
  const nonBreakSlot5 = slots.find((s) => s.periodNumber === 5);
  const createdEntry = service.createTimetableEntry({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    dayOfWeek: 5,
    timeSlotId: nonBreakSlot6.id,
    teacherId: newTeacher.id,
    subjectId: subjects[0].id,
    classroomId: classrooms[2].id,
    roomOverride: 'Lab-1',
    notes: 'ทดสอบเพิ่มคาบ',
  });
  assert(createdEntry.id > 0, 'Created timetable entry should have ID');

  // Verify conflict detection blocks duplicate booking
  let conflictCaught = false;
  try {
    service.createTimetableEntry({
      academicYearId: years[0].id,
      semesterId: sems[0].id,
      dayOfWeek: 5,
      timeSlotId: nonBreakSlot6.id,
      teacherId: newTeacher.id,
      subjectId: subjects[1].id,
      classroomId: classrooms[1].id,
      roomOverride: '',
      notes: '',
    });
  } catch (err) {
    conflictCaught = String(err.message).includes('ชนกัน');
  }
  assert(conflictCaught, 'Conflict detection must reject double-booked teacher');

  // Move entry to period 5
  service.moveTimetableEntry({
    entryId: createdEntry.id,
    targetDayOfWeek: 5,
    targetTimeSlotId: nonBreakSlot5.id,
    swapIfOccupied: true,
  });

  console.log('3. Testing Persistence Across Restart (Close & Reopen DB)...');
  dbMod.closeDatabase();
  await dbMod.initDatabase(tmpDir);
  const reloadedTeachers = service.getTeachers();
  assert(
    reloadedTeachers.some((t) => t.code === 'T999'),
    'Teacher T999 must persist after restart'
  );
  const reloadedEntries = service.getTimetable({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    teacherId: newTeacher.id,
  });
  assert(
    reloadedEntries.length === 1 && reloadedEntries[0].timeSlotId === nonBreakSlot5.id,
    'Moved timetable entry must persist after restart'
  );

  console.log('4. Testing Backup & Restore...');
  const backupInfo = await dbMod.createDatabaseBackup(undefined, 'test-backup');
  assert(fs.existsSync(backupInfo.filePath), 'Backup file must exist');

  // Delete T999 after backup
  service.deleteTeacher(newTeacher.id);
  assert(
    !service.getTeachers().some((t) => t.code === 'T999'),
    'Teacher T999 should be deleted before restore'
  );

  // Restore backup and verify T999 is back!
  await dbMod.restoreDatabaseFromBackup(backupInfo.filePath);
  assert(
    service.getTeachers().some((t) => t.code === 'T999'),
    'Teacher T999 must be restored from backup'
  );

  console.log('5. Testing Workload Report & Excel Export...');
  const workload = service.getWorkloadReport({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
  });
  assert(workload.length >= 6, 'Workload report should include all teachers');

  const xlsxPath = path.join(tmpDir, 'test-export.xlsx');
  await excel.exportTimetableToExcel(xlsxPath, {
    academicYearId: years[0].id,
    semesterId: sems[0].id,
  });
  assert(fs.existsSync(xlsxPath) && fs.statSync(xlsxPath).size > 2000, 'Excel export should produce a valid .xlsx file');

  dbMod.closeDatabase();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('ALL VERIFICATION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
