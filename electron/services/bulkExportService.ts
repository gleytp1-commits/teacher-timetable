import fs from 'fs';
import path from 'path';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import JSZip from 'jszip';
import * as service from './timetableService';

export interface BulkExportProgress {
  current: number;
  total: number;
  percent: number;
  message: string;
}

export interface BulkPdfOptions {
  academicYearId?: number;
  semesterId?: number;
  teacherIds: number[];
  paperSize: 'A4' | 'A3';
  orientation: 'landscape' | 'portrait';
  fontFamily: 'Sarabun' | 'Kanit';
  sortBy: 'name' | 'code' | 'department';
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

const DAY_COLORS: Record<number, string> = {
  1: '#eab308',
  2: '#ec4899',
  3: '#10b981',
  4: '#f97316',
  5: '#3b82f6',
  6: '#8b5cf6',
  7: '#ef4444',
};

function resolveFontFile(fileName: string): string {
  const candidates = [
    path.join(process.resourcesPath || '', 'fonts', fileName),
    path.join(__dirname, '..', 'build', 'fonts', fileName),
    path.join(__dirname, '..', '..', 'build', 'fonts', fileName),
    path.join(process.cwd(), 'build', 'fonts', fileName),
    path.join(process.cwd(), 'public', 'fonts', fileName),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error(`ไม่พบไฟล์ฟอนต์ภาษาไทย (${fileName}) สำหรับฝังใน PDF`);
}

function hexToRgbTuple(hex: string): { r: number; g: number; b: number } {
  const clean = (hex || '#2563eb').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

function tintHex(hex: string, amount = 0.88): { r: number; g: number; b: number } {
  const { r, g, b } = hexToRgbTuple(hex);
  return {
    r: r + (1 - r) * amount,
    g: g + (1 - g) * amount,
    b: b + (1 - b) * amount,
  };
}

function fitTextToWidth(text: string, font: PDFFont, maxFontSize: number, maxWidth: number, minFontSize = 6.5): { text: string; size: number } {
  const clean = (text || '').trim();
  if (!clean) return { text: '', size: maxFontSize };
  let size = maxFontSize;
  while (size > minFontSize && font.widthOfTextAtSize(clean, size) > maxWidth) {
    size -= 0.5;
  }
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) {
    return { text: clean, size };
  }
  // Truncate cleanly with ellipsis only if still wider than minFontSize
  let trimmed = clean;
  while (trimmed.length > 1 && font.widthOfTextAtSize(`${trimmed}…`, size) > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return { text: `${trimmed}…`, size };
}

function wrapThaiText(text: string, font: PDFFont, fontSize: number, maxWidth: number, maxLines = 2): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (font.widthOfTextAtSize(clean, fontSize) <= maxWidth) return [clean];

  const lines: string[] = [];
  let current = '';
  for (const ch of clean) {
    const candidate = current + ch;
    if (font.widthOfTextAtSize(candidate, fontSize) > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines - 1) break;
    } else {
      current = candidate;
    }
  }
  const rest = clean.slice(lines.join('').length);
  if (rest) {
    const fitted = fitTextToWidth(rest, font, fontSize, maxWidth, fontSize);
    lines.push(fitted.text);
  }
  return lines.slice(0, maxLines);
}

export function sanitizeFileName(name: string): string {
  return (name || 'teacher')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
}

/**
 * Generates a single multi-page PDF with 1 teacher per page using pdf-lib + embedded Thai font.
 * Reads real data directly from SQLite. 100% Offline.
 */
export async function exportBulkTeachersPdf(
  outputPath: string,
  options: BulkPdfOptions,
  onProgress?: (progress: BulkExportProgress) => void
): Promise<{ filePath: string; pageCount: number; teacherCount: number }> {
  const settings = service.getAppSettings();
  const allTeachers = service.getTeachers();
  const timeSlots = service.getTimeSlots();
  const years = service.getAcademicYears();
  const semesters = service.getSemesters();

  const activeYear = years.find((y) => y.id === options.academicYearId) || years.find((y) => y.isActive) || years[0];
  const activeSemester =
    semesters.find((s) => s.id === options.semesterId) ||
    semesters.find((s) => s.isActive && (!activeYear || s.academicYearId === activeYear.id)) ||
    semesters[0];

  const selectedSet = new Set(options.teacherIds);
  const selectedTeachers = allTeachers.filter((t) => selectedSet.has(t.id));
  if (selectedTeachers.length === 0) {
    throw new Error('กรุณาเลือกครูอย่างน้อย 1 ท่านก่อนส่งออก PDF');
  }

  // Sort teachers
  selectedTeachers.sort((a, b) => {
    const nameA = `${a.firstName} ${a.lastName}`;
    const nameB = `${b.firstName} ${b.lastName}`;
    if (options.sortBy === 'code') return a.code.localeCompare(b.code, 'th');
    if (options.sortBy === 'department') {
      const deptCmp = a.department.localeCompare(b.department, 'th');
      return deptCmp !== 0 ? deptCmp : nameA.localeCompare(nameB, 'th');
    }
    return nameA.localeCompare(nameB, 'th');
  });

  const allEntries = service.getTimetable({
    academicYearId: activeYear?.id,
    semesterId: activeSemester?.id,
  });

  const entriesByTeacher = new Map<number, typeof allEntries>();
  for (const e of allEntries) {
    const arr = entriesByTeacher.get(e.teacherId) || [];
    arr.push(e);
    entriesByTeacher.set(e.teacherId, arr);
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const fontPrefix = options.fontFamily === 'Kanit' ? 'Kanit' : 'Sarabun';
  const regularBytes = fs.readFileSync(resolveFontFile(`${fontPrefix}-Regular.ttf`));
  const boldBytes = fs.readFileSync(resolveFontFile(`${fontPrefix}-Bold.ttf`));
  const fontRegular = await pdfDoc.embedFont(regularBytes, { subset: true });
  const fontBold = await pdfDoc.embedFont(boldBytes, { subset: true });

  // Embed optional school logo from settings (PNG or JPEG data URL)
  let logoImage: PDFImage | null = null;
  if (settings.schoolLogo && settings.schoolLogo.startsWith('data:image/')) {
    try {
      const commaIdx = settings.schoolLogo.indexOf(',');
      const b64 = settings.schoolLogo.slice(commaIdx + 1);
      const buf = Buffer.from(b64, 'base64');
      if (settings.schoolLogo.includes('image/png')) {
        logoImage = await pdfDoc.embedPng(buf);
      } else if (settings.schoolLogo.includes('image/jpeg') || settings.schoolLogo.includes('image/jpg')) {
        logoImage = await pdfDoc.embedJpg(buf);
      }
    } catch {
      logoImage = null;
    }
  }

  // Page dimensions in points (72 pt = 1 inch)
  const baseDims = options.paperSize === 'A3' ? { w: 841.89, h: 1190.55 } : { w: 595.28, h: 841.89 };
  const pageWidth = options.orientation === 'landscape' ? baseDims.h : baseDims.w;
  const pageHeight = options.orientation === 'landscape' ? baseDims.w : baseDims.h;
  const isA3 = options.paperSize === 'A3';
  const scale = isA3 ? 1.32 : 1.0;

  const workingDays = settings.workingDays.length > 0 ? settings.workingDays : [1, 2, 3, 4, 5];

  for (let tIdx = 0; tIdx < selectedTeachers.length; tIdx++) {
    const teacher = selectedTeachers[tIdx];
    const teacherName = `${teacher.prefix}${teacher.firstName} ${teacher.lastName}`;
    onProgress?.({
      current: tIdx + 1,
      total: selectedTeachers.length,
      percent: Math.round(((tIdx + 1) / selectedTeachers.length) * 90),
      message: `กำลังสร้างหน้า PDF (${tIdx + 1}/${selectedTeachers.length}): ${teacherName}`,
    });

    const page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
    const margin = 28 * scale;
    const contentWidth = pageWidth - margin * 2;
    const headerHeight = 68 * scale;
    const footerHeight = 20 * scale;

    // Background
    page.drawRectangle({
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
      color: rgb(1, 1, 1),
    });

    // Header banner
    const headerY = pageHeight - margin - headerHeight;
    page.drawRectangle({
      x: margin,
      y: headerY,
      width: contentWidth,
      height: headerHeight,
      color: rgb(0.965, 0.975, 0.995),
      borderColor: rgb(0.84, 0.88, 0.94),
      borderWidth: 1,
    });

    // Accent strip on left of header
    const tColor = hexToRgbTuple(teacher.color || '#2563eb');
    page.drawRectangle({
      x: margin,
      y: headerY,
      width: 5 * scale,
      height: headerHeight,
      color: rgb(tColor.r, tColor.g, tColor.b),
    });

    // Logo or school monogram badge
    const logoSize = 42 * scale;
    const logoX = margin + 14 * scale;
    const logoY = headerY + (headerHeight - logoSize) / 2;
    if (logoImage) {
      page.drawImage(logoImage, { x: logoX, y: logoY, width: logoSize, height: logoSize });
    } else {
      page.drawRectangle({
        x: logoX,
        y: logoY,
        width: logoSize,
        height: logoSize,
        color: rgb(0.145, 0.388, 0.922),
      });
      const monogram = 'TT';
      const mw = fontBold.widthOfTextAtSize(monogram, 16 * scale);
      page.drawText(monogram, {
        x: logoX + (logoSize - mw) / 2,
        y: logoY + 14 * scale,
        size: 16 * scale,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
    }

    const textStartX = logoX + logoSize + 12 * scale;
    const teacherEntries = entriesByTeacher.get(teacher.id) || [];
    const termLabel = `${activeSemester?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา ${activeYear?.year || ''}`.trim();

    // School Name
    const schoolTitle = fitTextToWidth(settings.schoolName, fontBold, 14 * scale, contentWidth * 0.52, 9);
    page.drawText(schoolTitle.text, {
      x: textStartX,
      y: headerY + headerHeight - 23 * scale,
      size: schoolTitle.size,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });

    // Subtitle: ตารางสอนครู + Term
    const subTitle = fitTextToWidth(`ตารางสอนครูผู้สอน • ${termLabel}`, fontRegular, 10 * scale, contentWidth * 0.55, 7.5);
    page.drawText(subTitle.text, {
      x: textStartX,
      y: headerY + headerHeight - 40 * scale,
      size: subTitle.size,
      font: fontRegular,
      color: rgb(0.32, 0.38, 0.48),
    });

    // Teacher info line
    const teacherMeta = fitTextToWidth(
      `กลุ่มสาระฯ ${teacher.department} • รหัสครู ${teacher.code}`,
      fontRegular,
      9 * scale,
      contentWidth * 0.55,
      7
    );
    page.drawText(teacherMeta.text, {
      x: textStartX,
      y: headerY + 11 * scale,
      size: teacherMeta.size,
      font: fontRegular,
      color: rgb(0.42, 0.47, 0.55),
    });

    // Right side of header: Teacher Name + Total Periods pill
    const rightMaxW = contentWidth * 0.36;
    const tNameFit = fitTextToWidth(teacherName, fontBold, 15 * scale, rightMaxW, 10);
    const tNameW = fontBold.widthOfTextAtSize(tNameFit.text, tNameFit.size);
    page.drawText(tNameFit.text, {
      x: margin + contentWidth - 14 * scale - tNameW,
      y: headerY + headerHeight - 28 * scale,
      size: tNameFit.size,
      font: fontBold,
      color: rgb(0.11, 0.31, 0.85),
    });

    const loadLabel = `ภาระสอนรวม ${teacherEntries.length} / ${teacher.maxPeriodsPerWeek} คาบ/สัปดาห์`;
    const loadW = fontBold.widthOfTextAtSize(loadLabel, 9.5 * scale);
    page.drawText(loadLabel, {
      x: margin + contentWidth - 14 * scale - loadW,
      y: headerY + 14 * scale,
      size: 9.5 * scale,
      font: fontBold,
      color: rgb(0.18, 0.25, 0.35),
    });

    // ==================== TIMETABLE GRID ====================
    const gridTop = headerY - 12 * scale;
    const gridBottom = margin + footerHeight;
    const gridHeight = gridTop - gridBottom;
    const colHeaderH = 38 * scale;
    const bodyHeight = gridHeight - colHeaderH;
    const rowHeight = bodyHeight / Math.max(1, workingDays.length);

    const dayColW = 68 * scale;
    const breakSlots = timeSlots.filter((s) => s.isBreak || s.isActivity);
    const teachSlots = timeSlots.filter((s) => !s.isBreak && !s.isActivity);
    const breakColW = Math.min(44 * scale, (contentWidth - dayColW) * 0.08);
    const remainingW = contentWidth - dayColW - breakSlots.length * breakColW;
    const teachColW = remainingW / Math.max(1, teachSlots.length);

    const colRects: { slot: (typeof timeSlots)[number]; x: number; w: number }[] = [];
    let curX = margin + dayColW;
    for (const slot of timeSlots) {
      const w = slot.isBreak || slot.isActivity ? breakColW : teachColW;
      colRects.push({ slot, x: curX, w });
      curX += w;
    }

    // Header Row Background
    page.drawRectangle({
      x: margin,
      y: gridTop - colHeaderH,
      width: contentWidth,
      height: colHeaderH,
      color: rgb(0.95, 0.965, 0.985),
      borderColor: rgb(0.78, 0.82, 0.88),
      borderWidth: 0.8,
    });

    // Day / Period corner label
    const cornerText = 'วัน / คาบ';
    const cornerW = fontBold.widthOfTextAtSize(cornerText, 9.5 * scale);
    page.drawText(cornerText, {
      x: margin + (dayColW - cornerW) / 2,
      y: gridTop - colHeaderH / 2 - 3 * scale,
      size: 9.5 * scale,
      font: fontBold,
      color: rgb(0.28, 0.33, 0.42),
    });

    // Period Headers (Name on top, Time underneath)
    for (const col of colRects) {
      const isSpecial = col.slot.isBreak || col.slot.isActivity;
      if (isSpecial) {
        page.drawRectangle({
          x: col.x,
          y: gridTop - colHeaderH,
          width: col.w,
          height: colHeaderH,
          color: rgb(1.0, 0.97, 0.9),
        });
      }
      page.drawLine({
        start: { x: col.x, y: gridTop },
        end: { x: col.x, y: gridBottom },
        thickness: 0.6,
        color: rgb(0.82, 0.85, 0.9),
      });

      const nameFit = fitTextToWidth(col.slot.name, fontBold, 9.5 * scale, col.w - 4 * scale, 6.5);
      const nw = fontBold.widthOfTextAtSize(nameFit.text, nameFit.size);
      page.drawText(nameFit.text, {
        x: col.x + (col.w - nw) / 2,
        y: gridTop - 15 * scale,
        size: nameFit.size,
        font: fontBold,
        color: isSpecial ? rgb(0.72, 0.42, 0.05) : rgb(0.1, 0.14, 0.22),
      });

      const timeStr = `${col.slot.startTime}-${col.slot.endTime}`;
      const timeFit = fitTextToWidth(timeStr, fontRegular, 7.5 * scale, col.w - 4 * scale, 5.5);
      const tw = fontRegular.widthOfTextAtSize(timeFit.text, timeFit.size);
      page.drawText(timeFit.text, {
        x: col.x + (col.w - tw) / 2,
        y: gridTop - 30 * scale,
        size: timeFit.size,
        font: fontRegular,
        color: rgb(0.42, 0.47, 0.55),
      });
    }

    // Rows for each working day
    for (let dIdx = 0; dIdx < workingDays.length; dIdx++) {
      const dayId = workingDays[dIdx];
      const rowTop = gridTop - colHeaderH - dIdx * rowHeight;
      const rowBottom = rowTop - rowHeight;

      // Day cell background
      page.drawRectangle({
        x: margin,
        y: rowBottom,
        width: dayColW,
        height: rowHeight,
        color: rgb(0.98, 0.985, 0.992),
      });

      // Colored day accent strip
      const dc = hexToRgbTuple(DAY_COLORS[dayId] || '#3b82f6');
      page.drawRectangle({
        x: margin + 4 * scale,
        y: rowBottom + 6 * scale,
        width: 3.5 * scale,
        height: Math.max(8, rowHeight - 12 * scale),
        color: rgb(dc.r, dc.g, dc.b),
      });

      const dayName = THAI_DAY_NAMES[dayId] || `วัน ${dayId}`;
      const dayEntriesCount = teacherEntries.filter((e) => e.dayOfWeek === dayId).length;
      page.drawText(dayName, {
        x: margin + 12 * scale,
        y: rowBottom + rowHeight / 2 + 2 * scale,
        size: 10 * scale,
        font: fontBold,
        color: rgb(0.12, 0.16, 0.24),
      });
      page.drawText(`${dayEntriesCount} คาบ`, {
        x: margin + 12 * scale,
        y: rowBottom + rowHeight / 2 - 11 * scale,
        size: 7.5 * scale,
        font: fontRegular,
        color: rgb(0.45, 0.5, 0.58),
      });

      // Cells across periods
      for (const col of colRects) {
        if (col.slot.isBreak || col.slot.isActivity) {
          page.drawRectangle({
            x: col.x,
            y: rowBottom,
            width: col.w,
            height: rowHeight,
            color: rgb(1.0, 0.98, 0.93),
          });
          if (dIdx === Math.floor(workingDays.length / 2)) {
            const lbl = col.slot.isBreak ? 'พัก' : 'กิจกรรม';
            const lw = fontBold.widthOfTextAtSize(lbl, 8 * scale);
            page.drawText(lbl, {
              x: col.x + (col.w - lw) / 2,
              y: rowBottom + rowHeight / 2 - 3 * scale,
              size: 8 * scale,
              font: fontBold,
              color: rgb(0.75, 0.48, 0.1),
            });
          }
          continue;
        }

        const cellEntries = teacherEntries.filter(
          (e) => e.dayOfWeek === dayId && e.timeSlotId === col.slot.id
        );
        if (cellEntries.length === 0) continue;

        const pad = 3 * scale;
        const innerH = (rowHeight - pad * 2) / cellEntries.length;

        cellEntries.forEach((entry, eIdx) => {
          const cardTop = rowTop - pad - eIdx * innerH;
          const cardH = Math.max(14, innerH - (cellEntries.length > 1 ? 2 : 0));
          const cardY = cardTop - cardH;
          const cardX = col.x + pad;
          const cardW = col.w - pad * 2;

          const subRgb = hexToRgbTuple(entry.subjectColor || '#4f46e5');
          const bgTint = tintHex(entry.subjectColor || '#4f46e5', 0.9);

          // Card background
          page.drawRectangle({
            x: cardX,
            y: cardY,
            width: cardW,
            height: cardH,
            color: rgb(bgTint.r, bgTint.g, bgTint.b),
            borderColor: rgb(subRgb.r, subRgb.g, subRgb.b),
            borderWidth: 0.6,
          });

          // Left accent bar
          page.drawRectangle({
            x: cardX,
            y: cardY,
            width: 3 * scale,
            height: cardH,
            color: rgb(subRgb.r, subRgb.g, subRgb.b),
          });

          const tx = cardX + 6 * scale;
          const availW = Math.max(20, cardW - 9 * scale);

          // Subject Name (auto-wrapped up to 2 lines)
          const subSize = Math.min(9 * scale, cardH * 0.26);
          const nameLines = wrapThaiText(entry.subjectName || entry.subjectShortName || '', fontBold, subSize, availW, 2);
          let cursorY = cardTop - subSize - 3 * scale;
          for (const line of nameLines) {
            if (cursorY > cardY + 2) {
              page.drawText(line, {
                x: tx,
                y: cursorY,
                size: subSize,
                font: fontBold,
                color: rgb(0.08, 0.12, 0.2),
              });
            }
            cursorY -= subSize + 1.5 * scale;
          }

          // Subject code
          if (entry.subjectCode && cursorY > cardY + 9 * scale) {
            const codeFit = fitTextToWidth(entry.subjectCode, fontRegular, 7 * scale, availW, 5.5);
            page.drawText(codeFit.text, {
              x: tx,
              y: cursorY,
              size: codeFit.size,
              font: fontRegular,
              color: rgb(subRgb.r, subRgb.g, subRgb.b),
            });
          }

          // Classroom label at bottom of card
          const clsLabel = `ห้อง ${entry.classroomName || ''}${entry.studentGroup ? ` (${entry.studentGroup})` : ''}`.trim();
          const clsFit = fitTextToWidth(clsLabel, fontBold, 7.8 * scale, availW, 5.8);
          page.drawText(clsFit.text, {
            x: tx,
            y: cardY + 4 * scale,
            size: clsFit.size,
            font: fontBold,
            color: rgb(0.24, 0.3, 0.4),
          });
        });
      }

      // Horizontal row border
      page.drawLine({
        start: { x: margin, y: rowBottom },
        end: { x: margin + contentWidth, y: rowBottom },
        thickness: 0.6,
        color: rgb(0.82, 0.85, 0.9),
      });
    }

    // Outer Grid Border
    page.drawRectangle({
      x: margin,
      y: gridBottom,
      width: contentWidth,
      height: gridHeight,
      borderColor: rgb(0.68, 0.74, 0.82),
      borderWidth: 1,
    });

    // Footer
    const footerLeft = `${settings.schoolName} • ${termLabel}`;
    page.drawText(footerLeft, {
      x: margin,
      y: margin + 4 * scale,
      size: 7.5 * scale,
      font: fontRegular,
      color: rgb(0.48, 0.53, 0.6),
    });

    const pageNumStr = `หน้า ${tIdx + 1} / ${selectedTeachers.length}`;
    const pnw = fontRegular.widthOfTextAtSize(pageNumStr, 7.5 * scale);
    page.drawText(pageNumStr, {
      x: margin + contentWidth - pnw,
      y: margin + 4 * scale,
      size: 7.5 * scale,
      font: fontRegular,
      color: rgb(0.48, 0.53, 0.6),
    });
  }

  onProgress?.({
    current: selectedTeachers.length,
    total: selectedTeachers.length,
    percent: 96,
    message: 'กำลังบันทึกไฟล์ PDF ลงดิสก์...',
  });

  const pdfBytes = await pdfDoc.save();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, pdfBytes);

  onProgress?.({
    current: selectedTeachers.length,
    total: selectedTeachers.length,
    percent: 100,
    message: `ส่งออก PDF สำเร็จ (${selectedTeachers.length} หน้า)`,
  });

  return {
    filePath: outputPath,
    pageCount: selectedTeachers.length,
    teacherCount: selectedTeachers.length,
  };
}

// ==================== MEMORY-SAFE PNG & ZIP SESSION ====================
let activeZip: { zip: JSZip; targetPath: string; count: number } | null = null;

export function saveSingleTeacherPng(dirPath: string, fileName: string, base64Data: string): { filePath: string } {
  fs.mkdirSync(dirPath, { recursive: true });
  const safeName = `${sanitizeFileName(fileName.replace(/\.png$/i, ''))}.png`;
  const targetPath = path.join(dirPath, safeName);
  const commaIdx = base64Data.indexOf(',');
  const rawB64 = commaIdx >= 0 ? base64Data.slice(commaIdx + 1) : base64Data;
  const buffer = Buffer.from(rawB64, 'base64');
  fs.writeFileSync(targetPath, buffer);
  return { filePath: targetPath };
}

export function startPngZipSession(targetZipPath: string): { started: boolean } {
  activeZip = {
    zip: new JSZip(),
    targetPath: targetZipPath,
    count: 0,
  };
  return { started: true };
}

export function addPngToZipSession(fileName: string, base64Data: string): { count: number } {
  if (!activeZip) {
    throw new Error('ยังไม่ได้เริ่มเซสชันสร้างไฟล์ ZIP');
  }
  const safeName = `${sanitizeFileName(fileName.replace(/\.png$/i, ''))}.png`;
  const commaIdx = base64Data.indexOf(',');
  const rawB64 = commaIdx >= 0 ? base64Data.slice(commaIdx + 1) : base64Data;
  const buffer = Buffer.from(rawB64, 'base64');
  activeZip.zip.file(safeName, buffer);
  activeZip.count += 1;
  return { count: activeZip.count };
}

export async function finishPngZipSession(): Promise<{ filePath: string; fileCount: number; sizeBytes: number }> {
  if (!activeZip) {
    throw new Error('ไม่มีเซสชัน ZIP ที่กำลังทำงาน');
  }
  const { zip, targetPath, count } = activeZip;
  activeZip = null;
  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 3 },
  });
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, zipBuffer);
  return {
    filePath: targetPath,
    fileCount: count,
    sizeBytes: zipBuffer.length,
  };
}

export function cancelPngZipSession(): void {
  activeZip = null;
}

export interface BulkClassroomPdfOptions {
  academicYearId?: number;
  semesterId?: number;
  classroomIds: number[];
  paperSize: 'A4' | 'A3';
  orientation: 'landscape' | 'portrait';
  fontFamily: 'Sarabun' | 'Kanit';
  sortBy: 'name' | 'grade';
}

/**
 * Generates a single multi-page PDF with 1 classroom per page (for posting on classroom doors).
 * Reads real SQLite data, embeds Thai TTF font (Sarabun / Kanit), and uses the shared timetable layout.
 */
export async function exportBulkClassroomsPdf(
  outputPath: string,
  options: BulkClassroomPdfOptions,
  onProgress?: (progress: BulkExportProgress) => void
): Promise<{ filePath: string; pageCount: number; classroomCount: number }> {
  const settings = service.getAppSettings();
  const allClassrooms = service.getClassrooms();
  const allTeachers = service.getTeachers();
  const timeSlots = service.getTimeSlots();
  const years = service.getAcademicYears();
  const semesters = service.getSemesters();

  const activeYear = years.find((y) => y.id === options.academicYearId) || years.find((y) => y.isActive) || years[0];
  const activeSemester =
    semesters.find((s) => s.id === options.semesterId) ||
    semesters.find((s) => s.isActive && (!activeYear || s.academicYearId === activeYear.id)) ||
    semesters[0];

  const selectedSet = new Set(options.classroomIds);
  const selectedClassrooms = allClassrooms.filter((c) => selectedSet.has(c.id));
  if (selectedClassrooms.length === 0) {
    throw new Error('กรุณาเลือกห้องเรียนอย่างน้อย 1 ห้องก่อนส่งออก PDF');
  }

  selectedClassrooms.sort((a, b) => {
    if (options.sortBy === 'grade') {
      const g = a.gradeLevel.localeCompare(b.gradeLevel, 'th');
      return g !== 0 ? g : a.name.localeCompare(b.name, 'th');
    }
    return a.name.localeCompare(b.name, 'th');
  });

  const teacherMap = new Map(allTeachers.map((t) => [t.id, t]));
  const allEntries = service.getTimetable({
    academicYearId: activeYear?.id,
    semesterId: activeSemester?.id,
  });

  const entriesByClass = new Map<number, typeof allEntries>();
  for (const e of allEntries) {
    const arr = entriesByClass.get(e.classroomId) || [];
    arr.push(e);
    entriesByClass.set(e.classroomId, arr);
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const fontPrefix = options.fontFamily === 'Kanit' ? 'Kanit' : 'Sarabun';
  const fontRegular = await pdfDoc.embedFont(fs.readFileSync(resolveFontFile(`${fontPrefix}-Regular.ttf`)), { subset: true });
  const fontBold = await pdfDoc.embedFont(fs.readFileSync(resolveFontFile(`${fontPrefix}-Bold.ttf`)), { subset: true });

  let logoImage: PDFImage | null = null;
  if (settings.schoolLogo && settings.schoolLogo.startsWith('data:image/')) {
    try {
      const b64 = settings.schoolLogo.slice(settings.schoolLogo.indexOf(',') + 1);
      const buf = Buffer.from(b64, 'base64');
      if (settings.schoolLogo.includes('image/png')) logoImage = await pdfDoc.embedPng(buf);
      else if (settings.schoolLogo.includes('image/jpeg') || settings.schoolLogo.includes('image/jpg')) logoImage = await pdfDoc.embedJpg(buf);
    } catch {
      logoImage = null;
    }
  }

  const baseDims = options.paperSize === 'A3' ? { w: 841.89, h: 1190.55 } : { w: 595.28, h: 841.89 };
  const pageWidth = options.orientation === 'landscape' ? baseDims.h : baseDims.w;
  const pageHeight = options.orientation === 'landscape' ? baseDims.w : baseDims.h;
  const scale = options.paperSize === 'A3' ? 1.32 : 1.0;
  const workingDays = settings.workingDays.length > 0 ? settings.workingDays : [1, 2, 3, 4, 5];

  for (let cIdx = 0; cIdx < selectedClassrooms.length; cIdx++) {
    const cls = selectedClassrooms[cIdx];
    const homeroom = cls.homeroomTeacherId ? teacherMap.get(cls.homeroomTeacherId) : undefined;
    const homeroomName = homeroom ? `${homeroom.prefix}${homeroom.firstName} ${homeroom.lastName}` : '-';

    onProgress?.({
      current: cIdx + 1,
      total: selectedClassrooms.length,
      percent: Math.round(((cIdx + 1) / selectedClassrooms.length) * 90),
      message: `กำลังสร้างหน้า PDF (${cIdx + 1}/${selectedClassrooms.length}): ห้อง ${cls.name}`,
    });

    const page: PDFPage = pdfDoc.addPage([pageWidth, pageHeight]);
    const margin = 28 * scale;
    const contentWidth = pageWidth - margin * 2;
    const headerHeight = 68 * scale;
    const footerHeight = 20 * scale;

    page.drawRectangle({ x: 0, y: 0, width: pageWidth, height: pageHeight, color: rgb(1, 1, 1) });

    const headerY = pageHeight - margin - headerHeight;
    page.drawRectangle({
      x: margin,
      y: headerY,
      width: contentWidth,
      height: headerHeight,
      color: rgb(0.965, 0.975, 0.995),
      borderColor: rgb(0.84, 0.88, 0.94),
      borderWidth: 1,
    });
    page.drawRectangle({
      x: margin,
      y: headerY,
      width: 5 * scale,
      height: headerHeight,
      color: rgb(0.145, 0.388, 0.922),
    });

    const logoSize = 42 * scale;
    const logoX = margin + 14 * scale;
    const logoY = headerY + (headerHeight - logoSize) / 2;
    if (logoImage) {
      page.drawImage(logoImage, { x: logoX, y: logoY, width: logoSize, height: logoSize });
    } else {
      page.drawRectangle({ x: logoX, y: logoY, width: logoSize, height: logoSize, color: rgb(0.145, 0.388, 0.922) });
      const mw = fontBold.widthOfTextAtSize('TT', 16 * scale);
      page.drawText('TT', { x: logoX + (logoSize - mw) / 2, y: logoY + 14 * scale, size: 16 * scale, font: fontBold, color: rgb(1, 1, 1) });
    }

    const textStartX = logoX + logoSize + 12 * scale;
    const classEntries = entriesByClass.get(cls.id) || [];
    const termLabel = `${activeSemester?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา ${activeYear?.year || ''}`.trim();

    const schoolTitle = fitTextToWidth(settings.schoolName, fontBold, 14 * scale, contentWidth * 0.52, 9);
    page.drawText(schoolTitle.text, { x: textStartX, y: headerY + headerHeight - 23 * scale, size: schoolTitle.size, font: fontBold, color: rgb(0.06, 0.09, 0.16) });

    const subTitle = fitTextToWidth(`ตารางเรียนประจำห้องเรียน • ${termLabel}`, fontRegular, 10 * scale, contentWidth * 0.55, 7.5);
    page.drawText(subTitle.text, { x: textStartX, y: headerY + headerHeight - 40 * scale, size: subTitle.size, font: fontRegular, color: rgb(0.32, 0.38, 0.48) });

    const metaLine = fitTextToWidth(`ระดับชั้น ${cls.gradeLevel} • ครูประจำชั้น: ${homeroomName}`, fontRegular, 9 * scale, contentWidth * 0.55, 7);
    page.drawText(metaLine.text, { x: textStartX, y: headerY + 11 * scale, size: metaLine.size, font: fontRegular, color: rgb(0.42, 0.47, 0.55) });

    const rightMaxW = contentWidth * 0.34;
    const clsTitle = fitTextToWidth(`ห้องเรียน ${cls.name}`, fontBold, 16 * scale, rightMaxW, 10);
    const clsTitleW = fontBold.widthOfTextAtSize(clsTitle.text, clsTitle.size);
    page.drawText(clsTitle.text, {
      x: margin + contentWidth - 14 * scale - clsTitleW,
      y: headerY + headerHeight - 28 * scale,
      size: clsTitle.size,
      font: fontBold,
      color: rgb(0.11, 0.31, 0.85),
    });

    const loadLabel = `รวม ${classEntries.length} คาบเรียน/สัปดาห์`;
    const loadW = fontBold.widthOfTextAtSize(loadLabel, 9.5 * scale);
    page.drawText(loadLabel, {
      x: margin + contentWidth - 14 * scale - loadW,
      y: headerY + 14 * scale,
      size: 9.5 * scale,
      font: fontBold,
      color: rgb(0.18, 0.25, 0.35),
    });

    // Grid
    const gridTop = headerY - 12 * scale;
    const gridBottom = margin + footerHeight;
    const gridHeight = gridTop - gridBottom;
    const colHeaderH = 38 * scale;
    const rowHeight = (gridHeight - colHeaderH) / Math.max(1, workingDays.length);

    const dayColW = 68 * scale;
    const breakSlots = timeSlots.filter((s) => s.isBreak || s.isActivity);
    const teachSlots = timeSlots.filter((s) => !s.isBreak && !s.isActivity);
    const breakColW = Math.min(44 * scale, (contentWidth - dayColW) * 0.08);
    const teachColW = (contentWidth - dayColW - breakSlots.length * breakColW) / Math.max(1, teachSlots.length);

    const colRects: { slot: (typeof timeSlots)[number]; x: number; w: number }[] = [];
    let curX = margin + dayColW;
    for (const slot of timeSlots) {
      const w = slot.isBreak || slot.isActivity ? breakColW : teachColW;
      colRects.push({ slot, x: curX, w });
      curX += w;
    }

    page.drawRectangle({
      x: margin,
      y: gridTop - colHeaderH,
      width: contentWidth,
      height: colHeaderH,
      color: rgb(0.95, 0.965, 0.985),
      borderColor: rgb(0.78, 0.82, 0.88),
      borderWidth: 0.8,
    });

    const cornerW = fontBold.widthOfTextAtSize('วัน / คาบ', 9.5 * scale);
    page.drawText('วัน / คาบ', {
      x: margin + (dayColW - cornerW) / 2,
      y: gridTop - colHeaderH / 2 - 3 * scale,
      size: 9.5 * scale,
      font: fontBold,
      color: rgb(0.28, 0.33, 0.42),
    });

    for (const col of colRects) {
      const isSpecial = col.slot.isBreak || col.slot.isActivity;
      if (isSpecial) {
        page.drawRectangle({ x: col.x, y: gridTop - colHeaderH, width: col.w, height: colHeaderH, color: rgb(1.0, 0.97, 0.9) });
      }
      page.drawLine({ start: { x: col.x, y: gridTop }, end: { x: col.x, y: gridBottom }, thickness: 0.6, color: rgb(0.82, 0.85, 0.9) });

      const nameFit = fitTextToWidth(col.slot.name, fontBold, 9.5 * scale, col.w - 4 * scale, 6.5);
      const nw = fontBold.widthOfTextAtSize(nameFit.text, nameFit.size);
      page.drawText(nameFit.text, {
        x: col.x + (col.w - nw) / 2,
        y: gridTop - 15 * scale,
        size: nameFit.size,
        font: fontBold,
        color: isSpecial ? rgb(0.72, 0.42, 0.05) : rgb(0.1, 0.14, 0.22),
      });

      const timeFit = fitTextToWidth(`${col.slot.startTime}-${col.slot.endTime}`, fontRegular, 7.5 * scale, col.w - 4 * scale, 5.5);
      const tw = fontRegular.widthOfTextAtSize(timeFit.text, timeFit.size);
      page.drawText(timeFit.text, {
        x: col.x + (col.w - tw) / 2,
        y: gridTop - 30 * scale,
        size: timeFit.size,
        font: fontRegular,
        color: rgb(0.42, 0.47, 0.55),
      });
    }

    for (let dIdx = 0; dIdx < workingDays.length; dIdx++) {
      const dayId = workingDays[dIdx];
      const rowTop = gridTop - colHeaderH - dIdx * rowHeight;
      const rowBottom = rowTop - rowHeight;

      page.drawRectangle({ x: margin, y: rowBottom, width: dayColW, height: rowHeight, color: rgb(0.98, 0.985, 0.992) });
      const dc = hexToRgbTuple(DAY_COLORS[dayId] || '#3b82f6');
      page.drawRectangle({
        x: margin + 4 * scale,
        y: rowBottom + 6 * scale,
        width: 3.5 * scale,
        height: Math.max(8, rowHeight - 12 * scale),
        color: rgb(dc.r, dc.g, dc.b),
      });

      const dayName = THAI_DAY_NAMES[dayId] || `วัน ${dayId}`;
      const dayCount = classEntries.filter((e) => e.dayOfWeek === dayId).length;
      page.drawText(dayName, { x: margin + 12 * scale, y: rowBottom + rowHeight / 2 + 2 * scale, size: 10 * scale, font: fontBold, color: rgb(0.12, 0.16, 0.24) });
      page.drawText(`${dayCount} คาบ`, { x: margin + 12 * scale, y: rowBottom + rowHeight / 2 - 11 * scale, size: 7.5 * scale, font: fontRegular, color: rgb(0.45, 0.5, 0.58) });

      for (const col of colRects) {
        if (col.slot.isBreak || col.slot.isActivity) {
          page.drawRectangle({ x: col.x, y: rowBottom, width: col.w, height: rowHeight, color: rgb(1.0, 0.98, 0.93) });
          if (dIdx === Math.floor(workingDays.length / 2)) {
            const lbl = col.slot.isBreak ? 'พัก' : 'กิจกรรม';
            const lw = fontBold.widthOfTextAtSize(lbl, 8 * scale);
            page.drawText(lbl, { x: col.x + (col.w - lw) / 2, y: rowBottom + rowHeight / 2 - 3 * scale, size: 8 * scale, font: fontBold, color: rgb(0.75, 0.48, 0.1) });
          }
          continue;
        }

        const cellEntries = classEntries.filter((e) => e.dayOfWeek === dayId && e.timeSlotId === col.slot.id);
        if (cellEntries.length === 0) continue;

        const pad = 3 * scale;
        const innerH = (rowHeight - pad * 2) / cellEntries.length;
        cellEntries.forEach((entry, eIdx) => {
          const cardTop = rowTop - pad - eIdx * innerH;
          const cardH = Math.max(14, innerH - (cellEntries.length > 1 ? 2 : 0));
          const cardY = cardTop - cardH;
          const cardX = col.x + pad;
          const cardW = col.w - pad * 2;
          const subRgb = hexToRgbTuple(entry.subjectColor || '#4f46e5');
          const bgTint = tintHex(entry.subjectColor || '#4f46e5', 0.9);

          page.drawRectangle({
            x: cardX,
            y: cardY,
            width: cardW,
            height: cardH,
            color: rgb(bgTint.r, bgTint.g, bgTint.b),
            borderColor: rgb(subRgb.r, subRgb.g, subRgb.b),
            borderWidth: 0.6,
          });
          page.drawRectangle({ x: cardX, y: cardY, width: 3 * scale, height: cardH, color: rgb(subRgb.r, subRgb.g, subRgb.b) });

          const tx = cardX + 6 * scale;
          const availW = Math.max(20, cardW - 9 * scale);
          const subSize = Math.min(9 * scale, cardH * 0.26);
          const nameLines = wrapThaiText(entry.subjectName || entry.subjectShortName || '', fontBold, subSize, availW, 2);
          let cursorY = cardTop - subSize - 3 * scale;
          for (const line of nameLines) {
            if (cursorY > cardY + 2) {
              page.drawText(line, { x: tx, y: cursorY, size: subSize, font: fontBold, color: rgb(0.08, 0.12, 0.2) });
            }
            cursorY -= subSize + 1.5 * scale;
          }

          if (entry.subjectCode && cursorY > cardY + 9 * scale) {
            const codeFit = fitTextToWidth(entry.subjectCode, fontRegular, 7 * scale, availW, 5.5);
            page.drawText(codeFit.text, { x: tx, y: cursorY, size: codeFit.size, font: fontRegular, color: rgb(subRgb.r, subRgb.g, subRgb.b) });
          }

          const teacherFit = fitTextToWidth(entry.teacherName || '', fontBold, 7.6 * scale, availW, 5.6);
          page.drawText(teacherFit.text, { x: tx, y: cardY + 4 * scale, size: teacherFit.size, font: fontBold, color: rgb(0.24, 0.3, 0.4) });
        });
      }

      page.drawLine({ start: { x: margin, y: rowBottom }, end: { x: margin + contentWidth, y: rowBottom }, thickness: 0.6, color: rgb(0.82, 0.85, 0.9) });
    }

    page.drawRectangle({ x: margin, y: gridBottom, width: contentWidth, height: gridHeight, borderColor: rgb(0.68, 0.74, 0.82), borderWidth: 1 });
    page.drawText(`${settings.schoolName} • ${termLabel}`, { x: margin, y: margin + 4 * scale, size: 7.5 * scale, font: fontRegular, color: rgb(0.48, 0.53, 0.6) });

    const pageNumStr = `หน้า ${cIdx + 1} / ${selectedClassrooms.length}`;
    const pnw = fontRegular.widthOfTextAtSize(pageNumStr, 7.5 * scale);
    page.drawText(pageNumStr, { x: margin + contentWidth - pnw, y: margin + 4 * scale, size: 7.5 * scale, font: fontRegular, color: rgb(0.48, 0.53, 0.6) });
  }

  onProgress?.({ current: selectedClassrooms.length, total: selectedClassrooms.length, percent: 96, message: 'กำลังบันทึกไฟล์ PDF ห้องเรียน...' });
  const pdfBytes = await pdfDoc.save();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, pdfBytes);
  onProgress?.({ current: selectedClassrooms.length, total: selectedClassrooms.length, percent: 100, message: `ส่งออก PDF ห้องเรียนสำเร็จ (${selectedClassrooms.length} หน้า)` });

  return { filePath: outputPath, pageCount: selectedClassrooms.length, classroomCount: selectedClassrooms.length };
}
