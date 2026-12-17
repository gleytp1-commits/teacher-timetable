import fs from 'fs';
import path from 'path';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { getDb, persistDatabase } from '../db/database';
import { classrooms, subjects, substitutions, teachers, timeSlots } from '../db/schema';
import { isTimeOverlapping } from './conflictService';
import * as service from './timetableService';

export interface SubstituteCandidate {
  teacherId: number;
  teacherCode: string;
  teacherName: string;
  department: string;
  color: string;
  isQualified: boolean;
  sameDepartment: boolean;
  weeklyPeriods: number;
  dayPeriods: number;
  maxPeriodsPerWeek: number;
  score: number;
  reasonTag: string;
}

export interface AbsentPeriodSlot {
  entryId: number;
  dayOfWeek: number;
  timeSlotId: number;
  slotName: string;
  startTime: string;
  endTime: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  subjectDepartment: string;
  classroomId: number;
  classroomName: string;
  existingSubstitutionId?: number;
  assignedSubstituteId?: number;
  assignedSubstituteName?: string;
  candidates: SubstituteCandidate[];
}

const substitutionCreateSchema = z.object({
  academicYearId: z.coerce.number().int().positive(),
  semesterId: z.coerce.number().int().positive(),
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'รูปแบบวันที่ต้องเป็น YYYY-MM-DD'),
  dayOfWeek: z.coerce.number().int().min(1).max(7),
  timeSlotId: z.coerce.number().int().positive(),
  absentTeacherId: z.coerce.number().int().positive(),
  substituteTeacherId: z.coerce.number().int().positive(),
  subjectId: z.coerce.number().int().positive(),
  classroomId: z.coerce.number().int().positive(),
  reason: z.string().trim().max(200).optional().default('ลา/ไปราชการ'),
  notes: z.string().trim().max(300).optional().default(''),
});

export function dateIsoToDayOfWeek(dateIso: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const jsDay = dt.getDay(); // 0=Sun, 1=Mon..6=Sat
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Finds all periods of an absent teacher on a given date and ranks available substitute teachers
 * (prioritizing qualified subjects, same department, and lower teaching load).
 */
export function findSubstituteCandidates(params: {
  academicYearId: number;
  semesterId: number;
  absentTeacherId: number;
  dateIso: string;
}): { dayOfWeek: number; periods: AbsentPeriodSlot[] } {
  const dayOfWeek = dateIsoToDayOfWeek(params.dateIso);
  const allTeachers = service.getTeachers();
  const allSubjects = service.getSubjects();
  const allSlots = service.getTimeSlots();
  const allEntries = service.getTimetable({
    academicYearId: params.academicYearId,
    semesterId: params.semesterId,
  });

  const existingSubs = getDb()
    .select()
    .from(substitutions)
    .where(
      and(
        eq(substitutions.academicYearId, params.academicYearId),
        eq(substitutions.semesterId, params.semesterId),
        eq(substitutions.dateIso, params.dateIso)
      )
    )
    .all();

  const slotMap = new Map(allSlots.map((s) => [s.id, s]));
  const subjectMap = new Map(allSubjects.map((s) => [s.id, s]));
  const teacherMap = new Map(allTeachers.map((t) => [t.id, t]));

  // Precompute weekly & daily period counts per teacher
  const weeklyCount = new Map<number, number>();
  const dayCount = new Map<number, number>();
  for (const e of allEntries) {
    weeklyCount.set(e.teacherId, (weeklyCount.get(e.teacherId) || 0) + 1);
    if (e.dayOfWeek === dayOfWeek) {
      dayCount.set(e.teacherId, (dayCount.get(e.teacherId) || 0) + 1);
    }
  }

  const absentEntries = allEntries
    .filter((e) => e.teacherId === params.absentTeacherId && e.dayOfWeek === dayOfWeek)
    .sort((a, b) => (slotMap.get(a.timeSlotId)?.sortOrder || 0) - (slotMap.get(b.timeSlotId)?.sortOrder || 0));

  const periods: AbsentPeriodSlot[] = absentEntries.map((entry) => {
    const slot = slotMap.get(entry.timeSlotId);
    const sub = subjectMap.get(entry.subjectId);
    const existingSub = existingSubs.find(
      (s) => s.absentTeacherId === params.absentTeacherId && s.timeSlotId === entry.timeSlotId
    );
    const assignedT = existingSub ? teacherMap.get(existingSub.substituteTeacherId) : undefined;

    const candidates: SubstituteCandidate[] = [];

    for (const t of allTeachers) {
      if (t.id === params.absentTeacherId || !t.isActive) continue;

      // Respect teacher unavailable days & slots
      if (t.unavailableDays.includes(dayOfWeek)) continue;
      if (t.unavailableSlots.some((u) => u.dayOfWeek === dayOfWeek && u.timeSlotId === entry.timeSlotId)) {
        continue;
      }

      // Check if busy in regular timetable on any overlapping slot that day
      const busyRegular = allEntries.some((other) => {
        if (other.teacherId !== t.id || other.dayOfWeek !== dayOfWeek) return false;
        const otherSlot = slotMap.get(other.timeSlotId);
        if (!slot || !otherSlot) return other.timeSlotId === entry.timeSlotId;
        return isTimeOverlapping(slot.startTime, slot.endTime, otherSlot.startTime, otherSlot.endTime);
      });
      if (busyRegular) continue;

      // Check if already substituting someone else on this exact date & overlapping slot
      const busySub = existingSubs.some((otherSub) => {
        if (otherSub.substituteTeacherId !== t.id) return false;
        if (existingSub && otherSub.id === existingSub.id) return false;
        const otherSlot = slotMap.get(otherSub.timeSlotId);
        if (!slot || !otherSlot) return otherSub.timeSlotId === entry.timeSlotId;
        return isTimeOverlapping(slot.startTime, slot.endTime, otherSlot.startTime, otherSlot.endTime);
      });
      if (busySub) continue;

      const isQualified = t.qualifiedSubjectIds.includes(entry.subjectId);
      const sameDepartment = Boolean(sub && t.department === sub.department);
      const wLoad = weeklyCount.get(t.id) || 0;
      const dLoad = dayCount.get(t.id) || 0;

      // Smart ranking score
      let score = 50;
      if (isQualified) score += 35;
      if (sameDepartment) score += 25;
      score -= dLoad * 4;
      score -= Math.round((wLoad / Math.max(1, t.maxPeriodsPerWeek)) * 15);

      const reasonTag = isQualified
        ? 'สอนวิชานี้ได้โดยตรง'
        : sameDepartment
          ? 'กลุ่มสาระเดียวกัน'
          : dLoad <= 2
            ? 'ภาระสอนวันนี้น้อย'
            : 'ว่างในคาบนี้';

      candidates.push({
        teacherId: t.id,
        teacherCode: t.code,
        teacherName: `${t.prefix}${t.firstName} ${t.lastName}`,
        department: t.department,
        color: t.color,
        isQualified,
        sameDepartment,
        weeklyPeriods: wLoad,
        dayPeriods: dLoad,
        maxPeriodsPerWeek: t.maxPeriodsPerWeek,
        score,
        reasonTag,
      });
    }

    candidates.sort((a, b) => b.score - a.score || a.dayPeriods - b.dayPeriods || a.weeklyPeriods - b.weeklyPeriods);

    return {
      entryId: entry.id,
      dayOfWeek,
      timeSlotId: entry.timeSlotId,
      slotName: slot?.name || `คาบ ${entry.timeSlotId}`,
      startTime: slot?.startTime || '',
      endTime: slot?.endTime || '',
      subjectId: entry.subjectId,
      subjectCode: sub?.code || '',
      subjectName: sub?.name || entry.subjectName || '',
      subjectDepartment: sub?.department || '',
      classroomId: entry.classroomId,
      classroomName: entry.classroomName || '',
      existingSubstitutionId: existingSub?.id,
      assignedSubstituteId: existingSub?.substituteTeacherId,
      assignedSubstituteName: assignedT ? `${assignedT.prefix}${assignedT.firstName} ${assignedT.lastName}` : undefined,
      candidates,
    };
  });

  return { dayOfWeek, periods };
}

export function listSubstitutions(filters: {
  academicYearId?: number;
  semesterId?: number;
  dateIso?: string;
} = {}) {
  const db = getDb();
  const conditions = [];
  if (filters.academicYearId) conditions.push(eq(substitutions.academicYearId, filters.academicYearId));
  if (filters.semesterId) conditions.push(eq(substitutions.semesterId, filters.semesterId));
  if (filters.dateIso) conditions.push(eq(substitutions.dateIso, filters.dateIso));

  const rows = db
    .select()
    .from(substitutions)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(substitutions.dateIso), desc(substitutions.id))
    .all();

  const teacherMap = new Map(db.select().from(teachers).all().map((t) => [t.id, t]));
  const subjectMap = new Map(db.select().from(subjects).all().map((s) => [s.id, s]));
  const classMap = new Map(db.select().from(classrooms).all().map((c) => [c.id, c]));
  const slotMap = new Map(db.select().from(timeSlots).all().map((s) => [s.id, s]));

  return rows.map((r) => {
    const abs = teacherMap.get(r.absentTeacherId);
    const subT = teacherMap.get(r.substituteTeacherId);
    const subj = subjectMap.get(r.subjectId);
    const cls = classMap.get(r.classroomId);
    const slot = slotMap.get(r.timeSlotId);
    return {
      ...r,
      absentTeacherName: abs ? `${abs.prefix}${abs.firstName} ${abs.lastName}` : `#${r.absentTeacherId}`,
      substituteTeacherName: subT ? `${subT.prefix}${subT.firstName} ${subT.lastName}` : `#${r.substituteTeacherId}`,
      subjectCode: subj?.code || '',
      subjectName: subj?.name || '',
      classroomName: cls?.name || '',
      slotName: slot?.name || '',
      startTime: slot?.startTime || '',
      endTime: slot?.endTime || '',
    };
  });
}

export function saveSubstitution(raw: unknown) {
  const data = substitutionCreateSchema.parse(raw);
  if (data.absentTeacherId === data.substituteTeacherId) {
    throw new Error('ครูผู้สอนแทนต้องไม่ใช่ครูคนเดียวกับครูที่ลา');
  }
  const db = getDb();
  const now = new Date().toISOString();

  // Replace existing substitution for same date + absent teacher + slot if present
  const existing = db
    .select()
    .from(substitutions)
    .where(
      and(
        eq(substitutions.academicYearId, data.academicYearId),
        eq(substitutions.semesterId, data.semesterId),
        eq(substitutions.dateIso, data.dateIso),
        eq(substitutions.absentTeacherId, data.absentTeacherId),
        eq(substitutions.timeSlotId, data.timeSlotId)
      )
    )
    .get();

  if (existing) {
    const updated = db
      .update(substitutions)
      .set({
        substituteTeacherId: data.substituteTeacherId,
        reason: data.reason,
        notes: data.notes,
      })
      .where(eq(substitutions.id, existing.id))
      .returning()
      .get();
    persistDatabase();
    return updated;
  }

  const created = db
    .insert(substitutions)
    .values({ ...data, createdAt: now })
    .returning()
    .get();
  persistDatabase();
  return created;
}

export function deleteSubstitution(id: number) {
  getDb().delete(substitutions).where(eq(substitutions.id, id)).run();
  persistDatabase();
}

function resolveThaiFont(fileName: string): string {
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
  throw new Error(`ไม่พบไฟล์ฟอนต์ ${fileName}`);
}

/**
 * Exports a clean official Thai Substitute Teacher Notice PDF (ใบแจ้งสอนแทน) for a given date.
 */
export async function exportSubstitutionNoticePdf(
  outputPath: string,
  filters: { academicYearId?: number; semesterId?: number; dateIso: string }
): Promise<{ filePath: string; count: number }> {
  const items = listSubstitutions(filters);
  if (items.length === 0) {
    throw new Error('ไม่มีรายการจัดครูสอนแทนในวันที่เลือกสำหรับสร้างใบแจ้งสอนแทน');
  }

  const cfg = service.getAppSettings();
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const fontRegular = await pdfDoc.embedFont(fs.readFileSync(resolveThaiFont('Sarabun-Regular.ttf')), { subset: true });
  const fontBold = await pdfDoc.embedFont(fs.readFileSync(resolveThaiFont('Sarabun-Bold.ttf')), { subset: true });

  const page = pdfDoc.addPage([595.28, 841.89]); // A4 Portrait
  const { width, height } = page.getSize();
  const margin = 42;
  const contentW = width - margin * 2;

  let y = height - margin;

  // Header
  const title = 'ใบแจ้งการสอนแทน (Substitute Teacher Notice)';
  const tw = fontBold.widthOfTextAtSize(title, 16);
  page.drawText(title, { x: (width - tw) / 2, y: y - 16, size: 16, font: fontBold, color: rgb(0.08, 0.14, 0.28) });
  y -= 34;

  const schoolW = fontBold.widthOfTextAtSize(cfg.schoolName, 12);
  page.drawText(cfg.schoolName, { x: (width - schoolW) / 2, y, size: 12, font: fontBold, color: rgb(0.2, 0.25, 0.35) });
  y -= 20;

  const dateLine = `วันที่: ${filters.dateIso} • จำนวนคาบสอนแทนทั้งหมด ${items.length} คาบ`;
  const dw = fontRegular.widthOfTextAtSize(dateLine, 10.5);
  page.drawText(dateLine, { x: (width - dw) / 2, y, size: 10.5, font: fontRegular, color: rgb(0.35, 0.4, 0.48) });
  y -= 26;

  // Table header
  const cols = [
    { label: 'คาบ / เวลา', w: 92 },
    { label: 'ห้อง', w: 55 },
    { label: 'รายวิชา', w: 110 },
    { label: 'ครูที่ลา', w: 115 },
    { label: 'ครูผู้สอนแทน', w: 139 },
  ];

  const rowH = 26;
  page.drawRectangle({
    x: margin,
    y: y - rowH,
    width: contentW,
    height: rowH,
    color: rgb(0.93, 0.95, 0.99),
    borderColor: rgb(0.72, 0.78, 0.88),
    borderWidth: 0.8,
  });

  let cx = margin;
  for (const col of cols) {
    page.drawText(col.label, { x: cx + 5, y: y - 17, size: 9.5, font: fontBold, color: rgb(0.1, 0.15, 0.25) });
    cx += col.w;
  }
  y -= rowH;

  for (const item of items) {
    if (y < margin + 100) break;
    page.drawRectangle({
      x: margin,
      y: y - rowH,
      width: contentW,
      height: rowH,
      borderColor: rgb(0.82, 0.85, 0.9),
      borderWidth: 0.6,
    });
    const values = [
      `${item.slotName} (${item.startTime})`,
      item.classroomName,
      `${item.subjectCode} ${item.subjectName}`.trim(),
      item.absentTeacherName,
      item.substituteTeacherName,
    ];
    let vx = margin;
    values.forEach((val, idx) => {
      const clipped = val.length > 22 ? `${val.slice(0, 21)}…` : val;
      page.drawText(clipped, {
        x: vx + 5,
        y: y - 17,
        size: 9,
        font: idx === 4 ? fontBold : fontRegular,
        color: idx === 4 ? rgb(0.05, 0.42, 0.22) : rgb(0.15, 0.2, 0.28),
      });
      vx += cols[idx].w;
    });
    y -= rowH;
  }

  // Signature block
  y = Math.max(margin + 70, y - 55);
  const sigLeft = 'ลงชื่อ ...........................................';
  const sigRight = 'ลงชื่อ ...........................................';
  page.drawText(sigLeft, { x: margin + 20, y, size: 10, font: fontRegular, color: rgb(0.2, 0.2, 0.2) });
  page.drawText(sigRight, { x: width - margin - 200, y, size: 10, font: fontRegular, color: rgb(0.2, 0.2, 0.2) });

  page.drawText(`(${cfg.academicHeadName || 'หัวหน้างานวิชาการ'})`, {
    x: margin + 35,
    y: y - 18,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.3, 0.35, 0.42),
  });
  page.drawText(`(${cfg.directorName || 'ผู้อำนวยการสถานศึกษา'})`, {
    x: width - margin - 185,
    y: y - 18,
    size: 9.5,
    font: fontRegular,
    color: rgb(0.3, 0.35, 0.42),
  });

  const pdfBytes = await pdfDoc.save();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, pdfBytes);
  return { filePath: outputPath, count: items.length };
}
