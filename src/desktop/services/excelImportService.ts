import {readFile,writeFile} from '@tauri-apps/plugin-fs';
import ExcelJS from 'exceljs';
import { and, eq } from 'drizzle-orm';
import { getDb, getRawSqlite, persistDatabase } from '../db/database';
import { classrooms, subjects, teachers, teachingAssignments } from '../db/schema';

export interface ExcelImportSummary {
  teachersAdded: number;
  teachersUpdated: number;
  subjectsAdded: number;
  subjectsUpdated: number;
  classroomsAdded: number;
  classroomsUpdated: number;
  assignmentsAdded: number;
  warnings: string[];
}

const DEFAULT_COLORS = ['#2563eb', '#059669', '#7c3aed', '#ea580c', '#db2777', '#0891b2', '#4f46e5', '#d97706'];

function cellStr(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object' && 'text' in val) return String((val as { text?: string }).text || '').trim();
  if (typeof val === 'object' && 'result' in val) return String((val as { result?: unknown }).result ?? '').trim();
  return String(val).trim();
}

function cellNum(val: ExcelJS.CellValue, fallback: number): number {
  const n = Number(cellStr(val));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Generates a formatted 4-sheet Excel Import Template (100% offline).
 */
export async function generateImportTemplateExcel(outputPath: string): Promise<{ filePath: string }> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Teacher Timetable';

  const styleHeader = (sheet: ExcelJS.Worksheet, headers: string[], widths: number[]) => {
    sheet.addRow(headers);
    const row = sheet.getRow(1);
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    row.alignment = { vertical: 'middle', horizontal: 'center' };
    row.height = 24;
    widths.forEach((w, i) => {
      sheet.getColumn(i + 1).width = w;
    });
  };

  // Sheet 1: ครูผู้สอน
  const shTeachers = wb.addWorksheet('ครูผู้สอน');
  styleHeader(
    shTeachers,
    ['รหัสครู', 'คำนำหน้า', 'ชื่อ', 'นามสกุล', 'กลุ่มสาระการเรียนรู้', 'คาบสูงสุด/สัปดาห์', 'เบอร์โทร', 'อีเมล'],
    [12, 12, 18, 18, 24, 18, 16, 24]
  );
  shTeachers.addRow(['T101', 'ครู', 'สมชาย', 'รักการสอน', 'คณิตศาสตร์', 20, '081-111-1111', 't101@school.th']);
  shTeachers.addRow(['T102', 'ครู', 'มาลี', 'ใจงาม', 'ภาษาไทย', 20, '081-222-2222', 't102@school.th']);

  // Sheet 2: รายวิชา
  const shSubjects = wb.addWorksheet('รายวิชา');
  styleHeader(
    shSubjects,
    ['รหัสวิชา (เว้นว่างได้)', 'ชื่อรายวิชา', 'ชื่อย่อ', 'กลุ่มสาระการเรียนรู้', 'หน่วยกิต', 'คาบ/สัปดาห์', 'คาบต่อครั้ง', 'วิชาหนัก (ใช่/ไม่ใช่)', 'ระดับชั้น'],
    [18, 26, 14, 24, 12, 14, 14, 20, 22]
  );
  shSubjects.addRow(['ค31101', 'คณิตศาสตร์พื้นฐาน ม.4', 'คณิต ม.4', 'คณิตศาสตร์', 1.5, 3, 1, 'ใช่', 'มัธยมศึกษาปีที่ 4']);
  shSubjects.addRow(['ท31101', 'ภาษาไทยพื้นฐาน ม.4', 'ไทย ม.4', 'ภาษาไทย', 1.0, 2, 1, 'ไม่ใช่', 'มัธยมศึกษาปีที่ 4']);

  // Sheet 3: ห้องเรียน
  const shClassrooms = wb.addWorksheet('ห้องเรียน');
  styleHeader(shClassrooms, ['ชื่อห้องเรียน', 'ระดับชั้น', 'รหัสครูประจำชั้น (ถ้ามี)'], [18, 24, 24]);
  shClassrooms.addRow(['ม.4/1', 'มัธยมศึกษาปีที่ 4', 'T101']);
  shClassrooms.addRow(['ม.4/2', 'มัธยมศึกษาปีที่ 4', 'T102']);

  // Sheet 4: มอบหมายการสอน
  const shAssign = wb.addWorksheet('มอบหมายการสอน');
  styleHeader(
    shAssign,
    ['รหัสครู', 'รหัสวิชา', 'ชื่อห้องเรียน', 'กลุ่มนักเรียน (เว้นว่าง=ทั้งห้อง)', 'คาบ/สัปดาห์', 'คาบต่อครั้ง'],
    [14, 14, 16, 26, 14, 14]
  );
  shAssign.addRow(['T101', 'ค31101', 'ม.4/1', '', 3, 1]);
  shAssign.addRow(['T102', 'ท31101', 'ม.4/1', '', 2, 1]);

  await writeFile(outputPath, new Uint8Array(await wb.xlsx.writeBuffer()));
  return { filePath: outputPath };
}

/**
 * Bulk imports Teachers, Subjects, Classrooms, and Teaching Assignments from an Excel (.xlsx) file
 * inside a single atomic SQLite transaction.
 */
export async function importSchoolDataFromExcel(
  inputPath: string,
  targetTerm: { academicYearId: number; semesterId: number }
): Promise<ExcelImportSummary> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await readFile(inputPath) as unknown as ExcelJS.Buffer);

  const summary: ExcelImportSummary = {
    teachersAdded: 0,
    teachersUpdated: 0,
    subjectsAdded: 0,
    subjectsUpdated: 0,
    classroomsAdded: 0,
    classroomsUpdated: 0,
    assignmentsAdded: 0,
    warnings: [],
  };

  const raw = getRawSqlite();
  raw.run('BEGIN TRANSACTION;');
  try {
    const db = getDb();
    const now = new Date().toISOString();

    // 1. Teachers sheet
    const shTeachers = wb.getWorksheet('ครูผู้สอน') || wb.getWorksheet('Teachers');
    if (shTeachers) {
      shTeachers.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        const code = cellStr(row.getCell(1).value);
        const prefix = cellStr(row.getCell(2).value) || 'ครู';
        const firstName = cellStr(row.getCell(3).value);
        const lastName = cellStr(row.getCell(4).value);
        const department = cellStr(row.getCell(5).value) || 'ทั่วไป';
        const maxPeriodsPerWeek = Math.max(1, Math.min(60, Math.round(cellNum(row.getCell(6).value, 20))));
        const phone = cellStr(row.getCell(7).value);
        const email = cellStr(row.getCell(8).value);

        if (!code && !firstName) return;
        if (!code || !firstName || !lastName) {
          summary.warnings.push(`ชีตครูผู้สอน แถว ${rowNum}: ข้อมูลรหัส/ชื่อ/นามสกุลไม่ครบ ข้ามรายการนี้`);
          return;
        }

        const existing = db.select().from(teachers).where(eq(teachers.code, code)).get();
        if (existing) {
          db.update(teachers)
            .set({ prefix, firstName, lastName, department, maxPeriodsPerWeek, phone, email })
            .where(eq(teachers.id, existing.id))
            .run();
          summary.teachersUpdated += 1;
        } else {
          const color = DEFAULT_COLORS[(summary.teachersAdded + rowNum) % DEFAULT_COLORS.length];
          db.insert(teachers)
            .values({
              code,
              prefix,
              firstName,
              lastName,
              department,
              phone,
              email,
              maxPeriodsPerWeek,
              color,
              isActive: true,
              qualifiedSubjectIds: '[]',
              unavailableDays: '[]',
              unavailableSlots: '[]',
              createdAt: now,
            })
            .run();
          summary.teachersAdded += 1;
        }
      });
    }

    // 2. Subjects sheet
    const shSubjects = wb.getWorksheet('รายวิชา') || wb.getWorksheet('Subjects');
    if (shSubjects) {
      shSubjects.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        const rawCode = cellStr(row.getCell(1).value);
        const name = cellStr(row.getCell(2).value);
        const shortName = cellStr(row.getCell(3).value) || name.slice(0, 12);
        const department = cellStr(row.getCell(4).value) || 'ทั่วไป';
        const credits = Math.max(0, Math.min(20, cellNum(row.getCell(5).value, 1.0)));
        const periodsPerWeek = Math.max(1, Math.min(30, Math.round(cellNum(row.getCell(6).value, 2))));
        const periodsPerSession = Math.max(1, Math.min(6, Math.round(cellNum(row.getCell(7).value, 1))));
        const heavyRaw = cellStr(row.getCell(8).value).toLowerCase();
        const isHeavy = heavyRaw === 'ใช่' || heavyRaw === 'true' || heavyRaw === '1' || heavyRaw === 'yes';
        const gradeLevel = cellStr(row.getCell(9).value);

        if (!rawCode && !name) return;
        if (!name) {
          summary.warnings.push(`ชีตรายวิชา แถว ${rowNum}: ไม่ได้ระบุชื่อรายวิชา ข้ามรายการนี้`);
          return;
        }
        const code =
          rawCode ||
          `SUB-${Date.now().toString(36).toUpperCase()}-${rowNum.toString().padStart(3, '0')}`;

        const existing = rawCode
          ? db.select().from(subjects).where(eq(subjects.code, code)).get()
          : undefined;
        if (existing) {
          db.update(subjects)
            .set({
              name,
              shortName,
              gradeLevel: gradeLevel || existing.gradeLevel,
              department,
              credits,
              periodsPerWeek,
              periodsPerSession,
              isHeavy,
            })
            .where(eq(subjects.id, existing.id))
            .run();
          summary.subjectsUpdated += 1;
        } else {
          const color = DEFAULT_COLORS[(summary.subjectsAdded + rowNum) % DEFAULT_COLORS.length];
          db.insert(subjects)
            .values({
              code,
              name,
              shortName,
              gradeLevel,
              department,
              credits,
              periodsPerWeek,
              periodsPerSession,
              isHeavy,
              color,
              createdAt: now,
            })
            .run();
          summary.subjectsAdded += 1;
        }
      });
    }

    // Reload teacher & subject lookup maps by code
    const teacherByCode = new Map(db.select().from(teachers).all().map((t) => [t.code.toLowerCase(), t]));
    const subjectByCode = new Map(db.select().from(subjects).all().map((s) => [s.code.toLowerCase(), s]));

    // 3. Classrooms sheet
    const shClassrooms = wb.getWorksheet('ห้องเรียน') || wb.getWorksheet('Classrooms');
    if (shClassrooms) {
      shClassrooms.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        const name = cellStr(row.getCell(1).value);
        const gradeLevel = cellStr(row.getCell(2).value) || 'มัธยมศึกษาปีที่ 1';
        const homeroomCode = cellStr(row.getCell(3).value);
        if (!name) return;

        const homeroomTeacher = homeroomCode ? teacherByCode.get(homeroomCode.toLowerCase()) : undefined;
        const existing = db.select().from(classrooms).where(eq(classrooms.name, name)).get();
        if (existing) {
          db.update(classrooms)
            .set({ gradeLevel, homeroomTeacherId: homeroomTeacher?.id ?? existing.homeroomTeacherId })
            .where(eq(classrooms.id, existing.id))
            .run();
          summary.classroomsUpdated += 1;
        } else {
          db.insert(classrooms)
            .values({
              name,
              gradeLevel,
              roomNumber: '',
              building: '',
              capacity: 40,
              homeroomTeacherId: homeroomTeacher?.id ?? null,
              createdAt: now,
            })
            .run();
          summary.classroomsAdded += 1;
        }
      });
    }

    const classroomByName = new Map(db.select().from(classrooms).all().map((c) => [c.name.toLowerCase(), c]));

    // 4. Teaching Assignments sheet
    const shAssign = wb.getWorksheet('มอบหมายการสอน') || wb.getWorksheet('Assignments');
    if (shAssign) {
      shAssign.eachRow((row, rowNum) => {
        if (rowNum === 1) return;
        const tCode = cellStr(row.getCell(1).value);
        const sCode = cellStr(row.getCell(2).value);
        const cName = cellStr(row.getCell(3).value);
        const studentGroup = cellStr(row.getCell(4).value);
        const periodsPerWeek = Math.max(1, Math.min(30, Math.round(cellNum(row.getCell(5).value, 2))));
        const periodsPerSession = Math.max(1, Math.min(6, Math.round(cellNum(row.getCell(6).value, 1))));

        if (!tCode && !sCode && !cName) return;
        const t = teacherByCode.get(tCode.toLowerCase());
        const s = subjectByCode.get(sCode.toLowerCase());
        const c = classroomByName.get(cName.toLowerCase());
        if (!t || !s || !c) {
          summary.warnings.push(
            `ชีตมอบหมายการสอน แถว ${rowNum}: ไม่พบครู (${tCode}) หรือวิชา (${sCode}) หรือห้องเรียน (${cName})`
          );
          return;
        }

        // Upsert by (year, sem, teacher, subject, classroom, studentGroup)
        const existing = db
          .select()
          .from(teachingAssignments)
          .where(
            and(
              eq(teachingAssignments.academicYearId, targetTerm.academicYearId),
              eq(teachingAssignments.semesterId, targetTerm.semesterId),
              eq(teachingAssignments.teacherId, t.id),
              eq(teachingAssignments.subjectId, s.id),
              eq(teachingAssignments.classroomId, c.id),
              eq(teachingAssignments.studentGroup, studentGroup)
            )
          )
          .get();

        if (existing) {
          db.update(teachingAssignments)
            .set({ periodsPerWeek, periodsPerSession })
            .where(eq(teachingAssignments.id, existing.id))
            .run();
        } else {
          db.insert(teachingAssignments)
            .values({
              academicYearId: targetTerm.academicYearId,
              semesterId: targetTerm.semesterId,
              teacherId: t.id,
              subjectId: s.id,
              classroomId: c.id,
              studentGroup,
              periodsPerWeek,
              periodsPerSession,
              createdAt: now,
            })
            .run();
          summary.assignmentsAdded += 1;
        }
      });
    }

    raw.run('COMMIT;');
    persistDatabase();
    return summary;
  } catch (err) {
    try {
      raw.run('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}
