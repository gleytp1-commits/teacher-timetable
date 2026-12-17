import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import assert from 'assert';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const dbMod = require('../dist-electron/db/database.js');
const configMod = require('../dist-electron/services/configService.js');
const service = require('../dist-electron/services/timetableService.js');
const conflictMod = require('../dist-electron/services/conflictService.js');
const excel = require('../dist-electron/services/excelService.js');
const scheduler = require('../dist-electron/services/schedulerService.js');
const bulkExport = require('../dist-electron/services/bulkExportService.js');
const updaterCore = require('../dist-electron/services/inPlaceUpdaterCore.js');
const resetMod = require('../dist-electron/services/resetService.js');
const substituteSvc = require('../dist-electron/services/substituteService.js');
const excelImportSvc = require('../dist-electron/services/excelImportService.js');
const { PDFDocument } = require('pdf-lib');
const JSZip = require('jszip');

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

  configMod.initConfigStore(tmpDir);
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

  console.log('6. Testing Automatic School Timetable Generator (OR-Tools CP-SAT .exe) with Multiple Classrooms & Teachers...');
  // Add a 4th classroom & assign subjects + set unavailable day on a teacher + lock one entry
  const extraClass = service.createClassroom({
    name: 'ม.2/2',
    gradeLevel: 'มัธยมศึกษาปีที่ 2',
    homeroomTeacherId: teachers[3].id,
  });
  // Assign subjects for the 4th classroom matching each teacher's qualified subjects
  const subByCode = (code) => subjects.find((s) => s.code === code);
  const extraAssignments = [
    { teacherId: teachers[0].id, subjectId: subByCode('ท21101').id, periodsPerWeek: 3, periodsPerSession: 1 },
    { teacherId: teachers[1].id, subjectId: subByCode('ค21101').id, periodsPerWeek: 3, periodsPerSession: 1 },
    { teacherId: teachers[2].id, subjectId: subByCode('ว21101').id, periodsPerWeek: 3, periodsPerSession: 1 },
    { teacherId: teachers[3].id, subjectId: subByCode('อ21101').id, periodsPerWeek: 3, periodsPerSession: 1 },
    { teacherId: teachers[2].id, subjectId: subByCode('ว21102').id, periodsPerWeek: 2, periodsPerSession: 2 },
    { teacherId: teachers[4].id, subjectId: subByCode('ส21101').id, periodsPerWeek: 3, periodsPerSession: 1 },
  ];
  for (const a of extraAssignments) {
    service.createTeachingAssignment({
      academicYearId: years[0].id,
      semesterId: sems[0].id,
      classroomId: extraClass.id,
      ...a,
    });
  }

  // Mark teacher[4] unavailable on Friday (day 5)
  service.updateTeacher(teachers[4].id, { unavailableDays: [5] });

  // Lock one existing entry on Monday Period 1 for ม.1/1
  const currentEntries = service.getTimetable({ academicYearId: years[0].id, semesterId: sems[0].id });
  const entryToLock = currentEntries.find((e) => e.dayOfWeek === 1 && e.classroomId === classrooms[0].id);
  assert(entryToLock, 'Should find an entry to lock');
  service.toggleTimetableEntryLock(entryToLock.id, true);

  // Run CP-SAT Generator for 3 solutions
  const genResult = await scheduler.generateTimetableSolutions({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    mode: 'generate',
    numSolutions: 3,
    timeLimitSeconds: 30,
    respectLockedEntries: true,
  });

  console.log(
    `   Solver finished: status=${genResult.status}, engine=${genResult.engineType}, solutions=${genResult.solutions.length}, elapsed=${genResult.elapsedMs}ms`
  );
  assert.strictEqual(genResult.status, 'ok', `Generator must succeed, got: ${genResult.message}`);
  assert.strictEqual(genResult.engineType, 'executable', 'Must run compiled Windows timetable-solver.exe');
  assert(genResult.solutions.length >= 1, `Must produce at least 1 verified solution, got ${genResult.solutions.length}`);

  for (const sol of genResult.solutions) {
    assert.strictEqual(sol.verifiedHardConstraints, true, 'Every solution must pass independent Hard Constraint verification');
    assert(sol.entries.length >= 68, `Expected at least 68 scheduled periods across 4 classrooms, got ${sol.entries.length}`);
    // Verify teacher[4] has NO Friday classes
    const fridayForT4 = sol.entries.filter((e) => e.teacherId === teachers[4].id && e.dayOfWeek === 5);
    assert.strictEqual(fridayForT4.length, 0, 'Must respect teacher unavailable day (Friday)');
    // Verify locked entry is preserved
    const lockedPreserved = sol.entries.some(
      (e) =>
        e.isLocked &&
        e.dayOfWeek === entryToLock.dayOfWeek &&
        e.timeSlotId === entryToLock.timeSlotId &&
        e.teacherId === entryToLock.teacherId &&
        e.classroomId === entryToLock.classroomId
    );
    assert(lockedPreserved, 'Locked period must be preserved in generated solution');
  }

  // Apply Solution 1 to SQLite & verify 0 conflicts across whole school
  const applied = scheduler.applyGeneratedTimetable({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    entries: genResult.solutions[0].entries,
    keepLockedEntries: true,
  });
  assert(applied.savedCount >= 68 && applied.preservedLockedCount === 1, 'Applied schedule must save all entries and preserve locked entry');

  const postApplyScan = service.scanAllSchoolConflicts({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
  });
  assert.strictEqual(postApplyScan.totalConflicts, 0, 'Applied generated timetable must have 0 conflicts in SQLite');

  // Test Impossible Schedule Detection (overload teacher[0] beyond maxPeriodsPerWeek)
  service.updateTeacher(teachers[0].id, { maxPeriodsPerWeek: 4 });
  const infeasibleResult = await scheduler.generateTimetableSolutions({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    mode: 'generate',
    numSolutions: 1,
    timeLimitSeconds: 10,
    respectLockedEntries: true,
  });
  assert.strictEqual(infeasibleResult.status, 'infeasible', 'Overloaded teacher must trigger impossible schedule detection');
  assert.strictEqual(infeasibleResult.solutions.length, 0, 'Impossible schedule must NEVER return violating solutions');
  assert(
    infeasibleResult.diagnostics &&
      infeasibleResult.diagnostics.reasons.length > 0 &&
      infeasibleResult.diagnostics.constrainedTeachers.length > 0 &&
      infeasibleResult.diagnostics.suggestions.length > 0,
    'Impossible schedule diagnostics must report reasons, constrained teachers, and suggestions'
  );
  console.log('   Impossible Schedule Detection verified:', infeasibleResult.diagnostics.reasons[0]);

  console.log('7. Testing Bulk Export PDF (Multi-Teacher, Embedded Thai Fonts), Individual PNGs, and PNG ZIP...');
  const bulkTeacherIds = teachers.slice(0, 5).map((t) => t.id);

  // 7A. Bulk PDF (A4 Landscape, Sarabun)
  const bulkPdfPath = path.join(tmpDir, 'bulk-teachers-a4.pdf');
  const pdfRes = await bulkExport.exportBulkTeachersPdf(bulkPdfPath, {
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    teacherIds: bulkTeacherIds,
    paperSize: 'A4',
    orientation: 'landscape',
    fontFamily: 'Sarabun',
    sortBy: 'name',
  });
  assert.strictEqual(pdfRes.pageCount, 5, 'Bulk PDF must have exactly 1 page per selected teacher');
  assert(fs.existsSync(bulkPdfPath) && fs.statSync(bulkPdfPath).size > 10000, 'Bulk PDF must be non-empty with embedded Thai font');
  const loadedPdf = await PDFDocument.load(fs.readFileSync(bulkPdfPath));
  assert.strictEqual(loadedPdf.getPageCount(), 5, 'Loaded PDF document must contain 5 pages');

  // 7B. Bulk PDF (A3 Portrait, Kanit)
  const bulkPdfA3Path = path.join(tmpDir, 'bulk-teachers-a3-kanit.pdf');
  const pdfA3Res = await bulkExport.exportBulkTeachersPdf(bulkPdfA3Path, {
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    teacherIds: bulkTeacherIds.slice(0, 2),
    paperSize: 'A3',
    orientation: 'portrait',
    fontFamily: 'Kanit',
    sortBy: 'code',
  });
  assert.strictEqual(pdfA3Res.pageCount, 2, 'A3 Kanit Bulk PDF must have 2 pages');

  // 7C. Individual PNG Folder & ZIP Export (valid 1x1 PNG sample buffer)
  const samplePngBase64 =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const pngFolder = path.join(tmpDir, 'png-export');
  const zipPath = path.join(tmpDir, 'png-export.zip');
  bulkExport.startPngZipSession(zipPath);
  for (const t of teachers.slice(0, 5)) {
    const fileName = `${t.prefix}${t.firstName} ${t.lastName}.png`;
    const saved = bulkExport.saveSingleTeacherPng(pngFolder, fileName, samplePngBase64);
    assert(fs.existsSync(saved.filePath), `PNG file for ${fileName} must exist`);
    bulkExport.addPngToZipSession(fileName, samplePngBase64);
  }
  const zipRes = await bulkExport.finishPngZipSession();
  assert.strictEqual(zipRes.fileCount, 5, 'ZIP must contain 5 teacher PNG files');
  assert(fs.existsSync(zipPath), 'ZIP file must exist on disk');
  const loadedZip = await JSZip.loadAsync(fs.readFileSync(zipPath));
  assert.strictEqual(Object.keys(loadedZip.files).length, 5, 'Unpacked ZIP must contain exactly 5 PNG files');
  console.log('   Bulk PDF (5 pages A4 Sarabun + 2 pages A3 Kanit), 5 PNG files, and ZIP archive verified!');

  console.log('8. Testing In-Place Auto Update (HTTPS check, SHA-256, Digital Signature, Delta, Rollback) & 3-Mode Factory Reset...');
  // 8A. HTTPS enforcement check
  let httpRejected = false;
  try {
    updaterCore.validateTrustedUpdateUrl('http://untrusted-site.example.com/update.zip', false);
  } catch {
    httpRejected = true;
  }
  assert(httpRejected, 'Non-HTTPS remote update URL must be rejected');
  assert(updaterCore.compareSemver('1.2.0', '1.0.5') > 0, 'Multi-version jump 1.0.5 -> 1.2.0 must be detected');

  // 8B. Build signed update.zip & serve via local test server
  const fakeAppDir = path.join(tmpDir, 'fake-app');
  fs.mkdirSync(fakeAppDir, { recursive: true });
  fs.writeFileSync(path.join(fakeAppDir, 'unchanged.txt'), 'same-content-v1', 'utf8');
  fs.writeFileSync(path.join(fakeAppDir, 'app.js'), 'console.log("v1.0.5");', 'utf8');
  fs.writeFileSync(path.join(fakeAppDir, 'extra.js'), 'console.log("old-extra");', 'utf8');

  const updateZipObj = new JSZip();
  updateZipObj.file('unchanged.txt', 'same-content-v1');
  updateZipObj.file('app.js', 'console.log("v1.2.0");');
  updateZipObj.file('extra.js', 'console.log("new-extra-v1.2.0");');
  const updateZipBuf = await updateZipObj.generateAsync({ type: 'nodebuffer' });
  const zipSha256 = updaterCore.computeBufferSha256(updateZipBuf);

  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const signatureB64 = crypto.sign('sha256', updateZipBuf, privateKey).toString('base64');

  const server = http.createServer((req, res) => {
    if (req.url === '/version.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          version: '1.2.0',
          build: 120,
          download_url: `http://127.0.0.1:${server.address().port}/releases/update.zip`,
          mandatory: false,
          release_date: '2026-12-17',
          size_bytes: updateZipBuf.length,
          sha256: zipSha256,
          signature: signatureB64,
          public_key_pem: publicKey,
        })
      );
      return;
    }
    if (req.url === '/changelog.json') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ version: '1.2.0', build: 120, release_date: '2026-12-17', changes: ['Test update'] }]));
      return;
    }
    if (req.url === '/releases/update.zip') {
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': updateZipBuf.length });
      res.end(updateZipBuf);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const bundle = await updaterCore.fetchUpdateServerBundle(baseUrl, true);
    assert.strictEqual(bundle.versionInfo.version, '1.2.0', 'Must fetch version.json from Update Server');
    assert.strictEqual(bundle.changelog.length, 1, 'Must fetch changelog.json from Update Server');

    const dlPath = path.join(tmpDir, 'downloaded-update.zip');
    const downloader = new updaterCore.ResumableFileDownloader();
    const dlRes = await downloader.download(bundle.versionInfo.download_url, dlPath, () => {}, true);
    assert.strictEqual(dlRes.status, 'completed', 'Resumable download must complete');

    // Test Rollback on simulated mid-update failure
    const rollbackRes = await updaterCore.applyInPlaceZipUpdate({
      zipPath: dlPath,
      targetDir: fakeAppDir,
      backupDir: path.join(tmpDir, 'rollback-fail'),
      expectedSha256: zipSha256,
      signatureBase64: signatureB64,
      publicKeyPem: publicKey,
      simulateFailureAfterFiles: 1,
    });
    assert.strictEqual(rollbackRes.rolledBack, true, 'Failed in-place update must trigger automatic Rollback');
    assert.strictEqual(
      fs.readFileSync(path.join(fakeAppDir, 'app.js'), 'utf8'),
      'console.log("v1.0.5");',
      'Rollback must restore original app.js'
    );

    // Test clean In-Place Delta Update (skips unchanged.txt, updates app.js & extra.js)
    const applyRes = await updaterCore.applyInPlaceZipUpdate({
      zipPath: dlPath,
      targetDir: fakeAppDir,
      backupDir: path.join(tmpDir, 'rollback-ok'),
      expectedSha256: zipSha256,
      signatureBase64: signatureB64,
      publicKeyPem: publicKey,
    });
    assert.strictEqual(applyRes.rolledBack, false, 'Valid in-place update must succeed');
    assert(applyRes.skippedUnchangedFiles.includes('unchanged.txt'), 'Delta updater must skip unchanged files');
    assert.strictEqual(
      fs.readFileSync(path.join(fakeAppDir, 'app.js'), 'utf8'),
      'console.log("v1.2.0");',
      'In-place update must replace changed files'
    );
  } finally {
    server.close();
  }

  // 8C. Test 3-Mode Factory Reset + Backup Retention + Restore
  service.updateAppSettings({ schoolName: 'โรงเรียนทดสอบก่อนรีเซ็ต', maxBackups: 3 });
  const reset1 = await resetMod.performFactoryReset({ mode: 'reset-settings', backupBeforeReset: true });
  assert(reset1.backupCreated, 'Reset Settings must create pre-reset backup');
  assert.strictEqual(service.getAppSettings().schoolName, 'โรงเรียนสาธิตพัฒนาการ', 'Reset Settings must restore default schoolName');
  assert(service.getClassrooms().some((c) => c.name === 'ม.2/2'), 'Reset Settings must preserve user classrooms');

  const reset2 = await resetMod.performFactoryReset({ mode: 'reset-app', backupBeforeReset: true });
  assert(reset2.backupCreated, 'Reset Application must create pre-reset backup');
  assert(service.getClassrooms().some((c) => c.name === 'ม.2/2'), 'Reset Application must preserve user database');

  const reset3 = await resetMod.performFactoryReset({ mode: 'full-reset', backupBeforeReset: true });
  assert(reset3.backupCreated, 'Full Reset must create pre-reset backup');
  assert(!service.getClassrooms().some((c) => c.name === 'ม.2/2'), 'Full Reset must wipe added classrooms and re-initialize DB');

  // Restore from pre-full-reset backup -> must bring back ม.2/2!
  await dbMod.restoreDatabaseFromBackup(reset3.backupCreated.filePath);
  assert(service.getClassrooms().some((c) => c.name === 'ม.2/2'), 'Restore from pre-full-reset backup must recover user data');
  console.log('   In-Place Auto Update, SHA-256, RSA Signature, Rollback, and 3-Mode Factory Reset verified!');

  console.log('9. Testing Substitute Teacher, Bulk Excel Import, Classroom Bulk PDF & Clone Term...');
  // 9A. Substitute Teacher + Notice PDF
  const subSearch = substituteSvc.findSubstituteCandidates({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    absentTeacherId: teachers[0].id,
    dateIso: '2026-05-18', // Monday
  });
  assert(subSearch.periods.length >= 1, 'Absent teacher should have scheduled Monday periods');
  const firstPeriod = subSearch.periods[0];
  assert(firstPeriod.candidates.length >= 1, 'Should find at least 1 available substitute teacher');
  substituteSvc.saveSubstitution({
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    dateIso: '2026-05-18',
    dayOfWeek: firstPeriod.dayOfWeek,
    timeSlotId: firstPeriod.timeSlotId,
    absentTeacherId: teachers[0].id,
    substituteTeacherId: firstPeriod.candidates[0].teacherId,
    subjectId: firstPeriod.subjectId,
    classroomId: firstPeriod.classroomId,
    reason: 'ไปราชการ',
  });
  const noticePdfPath = path.join(tmpDir, 'substitute-notice.pdf');
  const noticeRes = await substituteSvc.exportSubstitutionNoticePdf(noticePdfPath, {
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    dateIso: '2026-05-18',
  });
  assert(noticeRes.count >= 1 && fs.existsSync(noticePdfPath), 'Substitute notice PDF must be generated');

  // 9B. Bulk Excel Import (Template -> Import)
  const tplPath = path.join(tmpDir, 'import-template.xlsx');
  await excelImportSvc.generateImportTemplateExcel(tplPath);
  assert(fs.existsSync(tplPath), 'Excel import template must be generated');
  const impRes = await excelImportSvc.importSchoolDataFromExcel(tplPath, {
    academicYearId: years[0].id,
    semesterId: sems[0].id,
  });
  assert(impRes.teachersAdded >= 2 && impRes.subjectsAdded >= 2 && impRes.classroomsAdded >= 2 && impRes.assignmentsAdded >= 2, 'Excel bulk import must add teachers, subjects, classrooms, and assignments');

  // 9C. Bulk Export Classrooms PDF
  const allCls = service.getClassrooms();
  const classPdfPath = path.join(tmpDir, 'bulk-classrooms.pdf');
  const clsPdfRes = await bulkExport.exportBulkClassroomsPdf(classPdfPath, {
    academicYearId: years[0].id,
    semesterId: sems[0].id,
    classroomIds: allCls.slice(0, 4).map((c) => c.id),
    paperSize: 'A4',
    orientation: 'landscape',
    fontFamily: 'Sarabun',
    sortBy: 'name',
  });
  assert.strictEqual(clsPdfRes.pageCount, 4, 'Classroom Bulk PDF must have 4 pages');
  const loadedClsPdf = await PDFDocument.load(fs.readFileSync(classPdfPath));
  assert.strictEqual(loadedClsPdf.getPageCount(), 4, 'Loaded Classroom PDF must have 4 pages');

  // 9D. Clone Term (Semester 1 -> Semester 2)
  const cloned = service.cloneTermData({
    sourceAcademicYearId: years[0].id,
    sourceSemesterId: sems[0].id,
    targetAcademicYearId: years[0].id,
    targetSemesterId: sems[1].id,
    includeAssignments: true,
    includeTimetable: true,
    overwriteTarget: true,
  });
  assert(cloned.copiedAssignments > 0 && cloned.copiedTimetable > 0, 'Clone Term must copy assignments and timetable to Semester 2');
  console.log(`   Substitute Teacher, Bulk Excel Import (+${impRes.teachersAdded}T/+${impRes.subjectsAdded}S/+${impRes.classroomsAdded}C), Classroom Bulk PDF (4p) & Clone Term (${cloned.copiedTimetable} entries) verified!`);

  dbMod.closeDatabase();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('ALL 9 VERIFICATION SUITES PASSED!');
}

runTests().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
