import {readFile,writeFile} from '@tauri-apps/plugin-fs';
import ExcelJS from 'exceljs';
import {
  getAppSettings,
  getTimeSlots,
  getTimetable,
  getWorkloadReport,
  getAcademicYears,
  getSemesters,
} from './timetableService';

const THAI_DAY_NAMES: Record<number, string> = {
  1: 'จันทร์',
  2: 'อังคาร',
  3: 'พุธ',
  4: 'พฤหัสบดี',
  5: 'ศุกร์',
  6: 'เสาร์',
  7: 'อาทิตย์',
};

export async function exportTimetableToExcel(
  filePath: string,
  options: {
    academicYearId?: number;
    semesterId?: number;
    teacherId?: number;
    classroomId?: number;
    title?: string;
  }
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Teacher Timetable';
  workbook.created = new Date();

  const appSettings = getAppSettings();
  const slots = getTimeSlots();
  const entries = getTimetable(options);
  const years = getAcademicYears();
  const sems = getSemesters(options.academicYearId);
  const activeYear = years.find((y) => y.id === options.academicYearId) || years.find((y) => y.isActive);
  const activeSem = sems.find((s) => s.id === options.semesterId) || sems.find((s) => s.isActive);

  // ==================== SHEET 1: TIMETABLE ====================
  const sheet = workbook.addWorksheet('ตารางสอน', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });

  const totalCols = slots.length + 1;

  // Title Row
  sheet.mergeCells(1, 1, 1, totalCols);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = options.title || `ตารางเรียนและตารางสอน - ${appSettings.schoolName}`;
  titleCell.font = { name: 'TH Sarabun New', size: 18, bold: true, color: { argb: 'FF1E3A8A' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(1).height = 30;

  // Subtitle Row
  sheet.mergeCells(2, 1, 2, totalCols);
  const subCell = sheet.getCell(2, 1);
  subCell.value = `${activeSem?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา ${activeYear?.year || ''}`;
  subCell.font = { name: 'TH Sarabun New', size: 14, bold: true };
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sheet.getRow(2).height = 24;

  // Header Row 1: วัน | คาบ 1 | คาบ 2 | ...
  const headerRow1 = sheet.getRow(4);
  headerRow1.getCell(1).value = 'วัน / คาบ';
  slots.forEach((slot, idx) => {
    headerRow1.getCell(idx + 2).value = slot.name;
  });
  headerRow1.height = 24;
  headerRow1.eachCell((cell) => {
    cell.font = { name: 'TH Sarabun New', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  // Header Row 2: เวลา | 08:30-09:30 | ...
  const headerRow2 = sheet.getRow(5);
  headerRow2.getCell(1).value = 'เวลา';
  slots.forEach((slot, idx) => {
    headerRow2.getCell(idx + 2).value = `${slot.startTime}-${slot.endTime}`;
  });
  headerRow2.height = 22;
  headerRow2.eachCell((cell) => {
    cell.font = { name: 'TH Sarabun New', size: 12, bold: true, color: { argb: 'FF1E3A8A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };
  });

  // Day Rows
  const workingDays = appSettings.workingDays || [1, 2, 3, 4, 5];
  workingDays.forEach((dayId, rowIdx) => {
    const row = sheet.getRow(6 + rowIdx);
    row.height = 48;
    const dayCell = row.getCell(1);
    dayCell.value = THAI_DAY_NAMES[dayId] || `วัน ${dayId}`;
    dayCell.font = { name: 'TH Sarabun New', size: 13, bold: true };
    dayCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    dayCell.alignment = { horizontal: 'center', vertical: 'middle' };
    dayCell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' },
    };

    slots.forEach((slot, colIdx) => {
      const cell = row.getCell(colIdx + 2);
      if (slot.isBreak) {
        cell.value = slot.name;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
        cell.font = { name: 'TH Sarabun New', size: 12, italic: true, color: { argb: 'FF92400E' } };
      } else {
        const cellEntries = entries.filter((e) => e.dayOfWeek === dayId && e.timeSlotId === slot.id);
        if (cellEntries.length > 0) {
          cell.value = cellEntries
            .map(
              (e) =>
                `${e.subjectName}\n${e.classroomName} (${e.roomOverride || e.roomNumber || '-'})\n${e.teacherName}`
            )
            .join('\n---\n');
          cell.font = { name: 'TH Sarabun New', size: 11, bold: false };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        } else {
          cell.value = '';
        }
      }
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
    });
  });

  // Set column widths
  sheet.getColumn(1).width = 16;
  slots.forEach((_, idx) => {
    sheet.getColumn(idx + 2).width = 20;
  });

  // ==================== SHEET 2: WORKLOAD REPORT ====================
  const workloadSheet = workbook.addWorksheet('รายงานภาระงานสอน', {
    pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 },
  });

  const workloadData = getWorkloadReport({
    academicYearId: options.academicYearId,
    semesterId: options.semesterId,
  });

  workloadSheet.mergeCells('A1:G1');
  const wTitle = workloadSheet.getCell('A1');
  wTitle.value = `รายงานภาระงานสอนครู - ${appSettings.schoolName}`;
  wTitle.font = { name: 'TH Sarabun New', size: 16, bold: true, color: { argb: 'FF1E3A8A' } };
  wTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  workloadSheet.getRow(1).height = 28;

  const wHeader = workloadSheet.getRow(3);
  wHeader.values = ['รหัสครู', 'ชื่อ-นามสกุล', 'กลุ่มสาระฯ', 'คาบสอน/สัปดาห์', 'เกณฑ์สูงสุด', 'คิดเป็น %', 'รายวิชาที่สอน'];
  wHeader.height = 24;
  wHeader.eachCell((cell) => {
    cell.font = { name: 'TH Sarabun New', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
  });

  workloadData.forEach((w, idx) => {
    const row = workloadSheet.getRow(4 + idx);
    row.values = [
      w.teacherCode,
      w.teacherName,
      w.department,
      w.totalPeriods,
      w.maxPeriodsPerWeek,
      `${w.utilizationPercent}%`,
      w.subjectBreakdown.map((s) => `${s.subjectName} (${s.periods} คาบ)`).join(', ') || '-',
    ];
    row.height = 22;
    row.eachCell((cell, colNum) => {
      cell.font = { name: 'TH Sarabun New', size: 12 };
      cell.alignment = {
        horizontal: colNum === 1 || colNum >= 4 && colNum <= 6 ? 'center' : 'left',
        vertical: 'middle',
        wrapText: true,
      };
      cell.border = { top: { style: 'thin' }, left: { style: 'thin' }, bottom: { style: 'thin' }, right: { style: 'thin' } };
    });
  });

  workloadSheet.columns = [
    { width: 12 },
    { width: 24 },
    { width: 22 },
    { width: 16 },
    { width: 14 },
    { width: 12 },
    { width: 42 },
  ];

  await writeFile(filePath, new Uint8Array(await workbook.xlsx.writeBuffer()));
}
