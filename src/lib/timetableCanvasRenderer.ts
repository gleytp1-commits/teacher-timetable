import {
  THAI_DAYS,
  type AcademicYear,
  type AppSettings,
  type Classroom,
  type Semester,
  type Teacher,
  type TimeSlot,
  type TimetableEntry,
} from '@/types/timetable';

export interface RenderTeacherTimetableParams {
  teacher: Teacher;
  entries: TimetableEntry[];
  timeSlots: TimeSlot[];
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  width: number;
  height: number;
  fontFamily: 'Sarabun' | 'Kanit';
  canvas?: HTMLCanvasElement;
}

const DAY_COLORS: Record<number, string> = {
  1: '#eab308',
  2: '#ec4899',
  3: '#10b981',
  4: '#f97316',
  5: '#3b82f6',
  6: '#8b5cf6',
  7: '#ef4444',
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || '#4f46e5').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fitSingleLineText(
  ctx: CanvasRenderingContext2D,
  text: string,
  weight: 400 | 700,
  fontFamily: string,
  maxSize: number,
  maxWidth: number,
  minSize: number
): { text: string; size: number } {
  const clean = (text || '').trim();
  if (!clean) return { text: '', size: maxSize };
  let size = maxSize;
  ctx.font = `${weight} ${size}px "${fontFamily}", "Sarabun", sans-serif`;
  while (size > minSize && ctx.measureText(clean).width > maxWidth) {
    size -= 1;
    ctx.font = `${weight} ${size}px "${fontFamily}", "Sarabun", sans-serif`;
  }
  if (ctx.measureText(clean).width <= maxWidth) {
    return { text: clean, size };
  }
  let trimmed = clean;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return { text: `${trimmed}…`, size };
}

function wrapThaiCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const clean = (text || '').trim();
  if (!clean) return [];
  if (ctx.measureText(clean).width <= maxWidth) return [clean];

  const lines: string[] = [];
  let current = '';
  for (const ch of clean) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines - 1) break;
    } else {
      current = candidate;
    }
  }
  const rest = clean.slice(lines.join('').length);
  if (rest) {
    let trimmed = rest;
    if (ctx.measureText(trimmed).width > maxWidth) {
      while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
        trimmed = trimmed.slice(0, -1);
      }
      trimmed = `${trimmed}…`;
    }
    lines.push(trimmed);
  }
  return lines.slice(0, maxLines);
}

const logoCache = new Map<string, HTMLImageElement | null>();

async function loadLogoImage(dataUrl?: string): Promise<HTMLImageElement | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  if (logoCache.has(dataUrl)) return logoCache.get(dataUrl) || null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      logoCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = () => {
      logoCache.set(dataUrl, null);
      resolve(null);
    };
    img.src = dataUrl;
  });
}

export async function ensureOfflineFontLoaded(fontFamily: 'Sarabun' | 'Kanit'): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load(`400 24px "${fontFamily}"`),
      document.fonts.load(`700 24px "${fontFamily}"`),
    ]);
    await document.fonts.ready;
  } catch {
    // ignore if font API unavailable
  }
}

/**
 * Renders a teacher's timetable directly onto a Canvas at exact target resolution (e.g. 1920x1080, 3840x2160, A4 300DPI).
 * Never screenshots the small UI — uses vector Canvas drawing with embedded offline Thai fonts.
 */
export async function renderTeacherTimetableCanvas(
  params: RenderTeacherTimetableParams
): Promise<HTMLCanvasElement> {
  const { teacher, entries, timeSlots, settings, activeYear, activeSemester, width, height, fontFamily } = params;
  await ensureOfflineFontLoaded(fontFamily);

  const canvas = params.canvas || document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('ไม่สามารถสร้าง Canvas 2D Context ได้');

  const scale = Math.min(width / 1920, height / 1080);
  const padX = Math.round(48 * scale);
  const padY = Math.round(40 * scale);
  const contentW = width - padX * 2;
  const headerH = Math.round(138 * scale);
  const footerH = Math.round(38 * scale);

  // White page background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // ==================== HEADER BANNER ====================
  drawRoundedRect(ctx, padX, padY, contentW, headerH, Math.round(16 * scale));
  ctx.fillStyle = '#f6f9fe';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, 2 * scale);
  ctx.strokeStyle = '#d6e0f0';
  ctx.stroke();

  // Left color bar on header
  ctx.save();
  drawRoundedRect(ctx, padX, padY, contentW, headerH, Math.round(16 * scale));
  ctx.clip();
  ctx.fillStyle = teacher.color || '#2563eb';
  ctx.fillRect(padX, padY, Math.round(10 * scale), headerH);
  ctx.restore();

  // School Logo
  const logoSize = Math.round(86 * scale);
  const logoX = padX + Math.round(28 * scale);
  const logoY = padY + Math.round((headerH - logoSize) / 2);
  const logoImg = await loadLogoImage(settings.schoolLogo);
  if (logoImg) {
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
  } else {
    drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, Math.round(16 * scale));
    ctx.fillStyle = '#2563eb';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(32 * scale)}px "${fontFamily}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('TT', logoX + logoSize / 2, logoY + logoSize / 2 + 2 * scale);
  }

  const textX = logoX + logoSize + Math.round(24 * scale);
  const leftMaxW = contentW * 0.52;
  const termLabel = `${activeSemester?.name || 'ภาคเรียนที่ 1'} ปีการศึกษา ${activeYear?.year || ''}`.trim();
  const teacherName = `${teacher.prefix}${teacher.firstName} ${teacher.lastName}`;
  const teacherEntries = entries.filter((e) => e.teacherId === teacher.id);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const schoolFit = fitSingleLineText(ctx, settings.schoolName, 700, fontFamily, Math.round(30 * scale), leftMaxW, Math.round(18 * scale));
  ctx.font = `700 ${schoolFit.size}px "${fontFamily}", sans-serif`;
  ctx.fillStyle = '#0f172a';
  ctx.fillText(schoolFit.text, textX, padY + Math.round(20 * scale));

  const subFit = fitSingleLineText(ctx, `ตารางสอนครูผู้สอน • ${termLabel}`, 400, fontFamily, Math.round(21 * scale), leftMaxW, Math.round(14 * scale));
  ctx.font = `400 ${subFit.size}px "${fontFamily}", sans-serif`;
  ctx.fillStyle = '#475569';
  ctx.fillText(subFit.text, textX, padY + Math.round(62 * scale));

  const metaFit = fitSingleLineText(
    ctx,
    `กลุ่มสาระฯ ${teacher.department} • รหัสครู ${teacher.code}`,
    400,
    fontFamily,
    Math.round(18 * scale),
    leftMaxW,
    Math.round(12 * scale)
  );
  ctx.font = `400 ${metaFit.size}px "${fontFamily}", sans-serif`;
  ctx.fillStyle = '#64748b';
  ctx.fillText(metaFit.text, textX, padY + Math.round(96 * scale));

  // Right side: Teacher name & workload
  const rightX = padX + contentW - Math.round(28 * scale);
  const rightMaxW = contentW * 0.36;
  ctx.textAlign = 'right';

  const nameFit = fitSingleLineText(ctx, teacherName, 700, fontFamily, Math.round(32 * scale), rightMaxW, Math.round(20 * scale));
  ctx.font = `700 ${nameFit.size}px "${fontFamily}", sans-serif`;
  ctx.fillStyle = '#1d4ed8';
  ctx.fillText(nameFit.text, rightX, padY + Math.round(26 * scale));

  const loadStr = `ภาระสอนรวม ${teacherEntries.length} / ${teacher.maxPeriodsPerWeek} คาบ/สัปดาห์`;
  ctx.font = `700 ${Math.round(20 * scale)}px "${fontFamily}", sans-serif`;
  ctx.fillStyle = '#334155';
  ctx.fillText(loadStr, rightX, padY + Math.round(80 * scale));

  // ==================== TIMETABLE GRID ====================
  const gridTop = padY + headerH + Math.round(22 * scale);
  const gridBottom = height - padY - footerH;
  const gridH = gridBottom - gridTop;

  const workingDays = THAI_DAYS.filter((d) =>
    (settings.workingDays.length > 0 ? settings.workingDays : [1, 2, 3, 4, 5]).includes(d.id)
  );

  const colHeaderH = Math.round(78 * scale);
  const bodyH = gridH - colHeaderH;
  const rowH = bodyH / Math.max(1, workingDays.length);

  const dayColW = Math.round(150 * scale);
  const breakSlots = timeSlots.filter((s) => s.isBreak || s.isActivity);
  const teachSlots = timeSlots.filter((s) => !s.isBreak && !s.isActivity);
  const breakColW = Math.min(Math.round(95 * scale), (contentW - dayColW) * 0.08);
  const teachColW = (contentW - dayColW - breakSlots.length * breakColW) / Math.max(1, teachSlots.length);

  const colRects: { slot: TimeSlot; x: number; w: number }[] = [];
  let cx = padX + dayColW;
  for (const slot of timeSlots) {
    const w = slot.isBreak || slot.isActivity ? breakColW : teachColW;
    colRects.push({ slot, x: cx, w });
    cx += w;
  }

  // Header row background
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(padX, gridTop, contentW, colHeaderH);

  // Corner cell
  ctx.fillStyle = '#475569';
  ctx.font = `700 ${Math.round(20 * scale)}px "${fontFamily}", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('วัน / คาบ', padX + dayColW / 2, gridTop + colHeaderH / 2);

  // Period headers (Name + Time underneath)
  for (const col of colRects) {
    const isSpecial = col.slot.isBreak || col.slot.isActivity;
    if (isSpecial) {
      ctx.fillStyle = '#fffbeb';
      ctx.fillRect(col.x, gridTop, col.w, colHeaderH);
    }

    const pFit = fitSingleLineText(ctx, col.slot.name, 700, fontFamily, Math.round(20 * scale), col.w - 10 * scale, Math.round(12 * scale));
    ctx.font = `700 ${pFit.size}px "${fontFamily}", sans-serif`;
    ctx.fillStyle = isSpecial ? '#b45309' : '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pFit.text, col.x + col.w / 2, gridTop + Math.round(26 * scale));

    const timeStr = `${col.slot.startTime}-${col.slot.endTime}`;
    const tFit = fitSingleLineText(ctx, timeStr, 400, fontFamily, Math.round(15 * scale), col.w - 8 * scale, Math.round(10 * scale));
    ctx.font = `400 ${tFit.size}px "${fontFamily}", sans-serif`;
    ctx.fillStyle = '#64748b';
    ctx.fillText(tFit.text, col.x + col.w / 2, gridTop + Math.round(56 * scale));
  }

  // Day rows & cells
  for (let dIdx = 0; dIdx < workingDays.length; dIdx++) {
    const day = workingDays[dIdx];
    const ry = gridTop + colHeaderH + dIdx * rowH;

    // Day column
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(padX, ry, dayColW, rowH);

    // Day accent pill
    const barPad = Math.round(14 * scale);
    drawRoundedRect(ctx, padX + Math.round(10 * scale), ry + barPad, Math.round(8 * scale), Math.max(16, rowH - barPad * 2), Math.round(4 * scale));
    ctx.fillStyle = DAY_COLORS[day.id] || '#3b82f6';
    ctx.fill();

    const dayCount = teacherEntries.filter((e) => e.dayOfWeek === day.id).length;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${Math.round(22 * scale)}px "${fontFamily}", sans-serif`;
    ctx.fillText(day.name, padX + Math.round(28 * scale), ry + rowH / 2 - Math.round(12 * scale));

    ctx.fillStyle = '#64748b';
    ctx.font = `400 ${Math.round(15 * scale)}px "${fontFamily}", sans-serif`;
    ctx.fillText(`${dayCount} คาบ`, padX + Math.round(28 * scale), ry + rowH / 2 + Math.round(15 * scale));

    for (const col of colRects) {
      if (col.slot.isBreak || col.slot.isActivity) {
        ctx.fillStyle = '#fffdf5';
        ctx.fillRect(col.x, ry, col.w, rowH);
        if (dIdx === Math.floor(workingDays.length / 2)) {
          ctx.fillStyle = '#b45309';
          ctx.font = `700 ${Math.round(17 * scale)}px "${fontFamily}", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(col.slot.isBreak ? 'พัก' : 'กิจกรรม', col.x + col.w / 2, ry + rowH / 2);
        }
        continue;
      }

      const cellEntries = teacherEntries.filter(
        (e) => e.dayOfWeek === day.id && e.timeSlotId === col.slot.id
      );
      if (cellEntries.length === 0) continue;

      const cellPad = Math.round(7 * scale);
      const innerH = (rowH - cellPad * 2) / cellEntries.length;

      cellEntries.forEach((entry, eIdx) => {
        const cardX = col.x + cellPad;
        const cardY = ry + cellPad + eIdx * innerH;
        const cardW = col.w - cellPad * 2;
        const cardH = Math.max(24, innerH - (cellEntries.length > 1 ? Math.round(4 * scale) : 0));
        const subColor = entry.subjectColor || '#4f46e5';

        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, Math.round(10 * scale));
        ctx.fillStyle = hexToRgba(subColor, 0.11);
        ctx.fill();
        ctx.lineWidth = Math.max(1, 1.5 * scale);
        ctx.strokeStyle = hexToRgba(subColor, 0.45);
        ctx.stroke();

        // Left color accent
        ctx.save();
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, Math.round(10 * scale));
        ctx.clip();
        ctx.fillStyle = subColor;
        ctx.fillRect(cardX, cardY, Math.round(6 * scale), cardH);
        ctx.restore();

        const tx = cardX + Math.round(14 * scale);
        const availW = Math.max(30, cardW - Math.round(22 * scale));

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';

        // Subject Name (auto-scaled & wrapped so zero clipping)
        const nameSize = Math.min(Math.round(20 * scale), Math.round(cardH * 0.25));
        ctx.font = `700 ${nameSize}px "${fontFamily}", sans-serif`;
        ctx.fillStyle = '#0f172a';
        const lines = wrapThaiCanvasText(ctx, entry.subjectName || entry.subjectShortName || '', availW, 2);
        let curY = cardY + Math.round(8 * scale);
        for (const line of lines) {
          ctx.fillText(line, tx, curY);
          curY += Math.round(nameSize * 1.2);
        }

        // Subject Code
        if (entry.subjectCode && curY + Math.round(24 * scale) < cardY + cardH) {
          const codeFit = fitSingleLineText(ctx, entry.subjectCode, 400, fontFamily, Math.round(14 * scale), availW, Math.round(10 * scale));
          ctx.font = `400 ${codeFit.size}px "${fontFamily}", sans-serif`;
          ctx.fillStyle = subColor;
          ctx.fillText(codeFit.text, tx, curY + Math.round(2 * scale));
        }

        // Classroom at bottom
        const clsLabel = `ห้อง ${entry.classroomName || ''}${entry.studentGroup ? ` (${entry.studentGroup})` : ''}`.trim();
        const clsFit = fitSingleLineText(ctx, clsLabel, 700, fontFamily, Math.round(16 * scale), availW, Math.round(11 * scale));
        ctx.font = `700 ${clsFit.size}px "${fontFamily}", sans-serif`;
        ctx.fillStyle = '#334155';
        ctx.textBaseline = 'bottom';
        ctx.fillText(clsFit.text, tx, cardY + cardH - Math.round(7 * scale));
      });
    }
  }

  // Grid Lines
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = Math.max(1, 1.5 * scale);

  // Horizontal lines
  ctx.beginPath();
  ctx.moveTo(padX, gridTop + colHeaderH);
  ctx.lineTo(padX + contentW, gridTop + colHeaderH);
  for (let dIdx = 1; dIdx < workingDays.length; dIdx++) {
    const ry = gridTop + colHeaderH + dIdx * rowH;
    ctx.moveTo(padX, ry);
    ctx.lineTo(padX + contentW, ry);
  }
  ctx.stroke();

  // Vertical lines
  ctx.beginPath();
  for (const col of colRects) {
    ctx.moveTo(col.x, gridTop);
    ctx.lineTo(col.x, gridBottom);
  }
  ctx.stroke();

  // Outer Grid Border
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = Math.max(1.5, 2 * scale);
  ctx.strokeRect(padX, gridTop, contentW, gridH);

  // Footer
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillStyle = '#64748b';
  ctx.font = `400 ${Math.round(15 * scale)}px "${fontFamily}", sans-serif`;
  ctx.fillText(`${settings.schoolName} • ${termLabel}`, padX, height - Math.round(12 * scale));

  ctx.textAlign = 'right';
  ctx.fillText(`ตารางสอน ${teacherName}`, padX + contentW, height - Math.round(12 * scale));

  return canvas;
}

/**
 * Renders 1 or multiple teachers into ONE single combined PNG image (stacked vertically).
 * Automatically scales page dimensions if many teachers are combined so canvas height stays within browser limits.
 */
export async function renderCombinedTeachersTimetableCanvas(params: {
  teachers: Teacher[];
  entries: TimetableEntry[];
  timeSlots: TimeSlot[];
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  width: number;
  height: number;
  fontFamily: 'Sarabun' | 'Kanit';
  onPageProgress?: (current: number, total: number, teacherName: string) => void;
}): Promise<HTMLCanvasElement> {
  const { teachers, width, height, onPageProgress } = params;
  if (teachers.length === 0) {
    throw new Error('ไม่มีครูที่เลือกสำหรับสร้างภาพ PNG');
  }

  if (teachers.length === 1) {
    const t = teachers[0];
    onPageProgress?.(1, 1, `${t.prefix}${t.firstName} ${t.lastName}`);
    return renderTeacherTimetableCanvas({
      teacher: t,
      entries: params.entries,
      timeSlots: params.timeSlots,
      settings: params.settings,
      activeYear: params.activeYear,
      activeSemester: params.activeSemester,
      width,
      height,
      fontFamily: params.fontFamily,
    });
  }

  // Keep total stacked height safely under 15,000 px for Windows/Chromium Canvas stability
  const MAX_TOTAL_HEIGHT = 15000;
  const gap = 16;
  const rawTotalH = teachers.length * height + (teachers.length - 1) * gap;
  const fitRatio = rawTotalH > MAX_TOTAL_HEIGHT ? MAX_TOTAL_HEIGHT / rawTotalH : 1;
  const pageW = Math.max(960, Math.round(width * fitRatio));
  const pageH = Math.max(540, Math.round(height * fitRatio));
  const scaledGap = Math.max(8, Math.round(gap * fitRatio));
  const totalH = teachers.length * pageH + (teachers.length - 1) * scaledGap;

  const combined = document.createElement('canvas');
  combined.width = pageW;
  combined.height = totalH;
  const outCtx = combined.getContext('2d');
  if (!outCtx) throw new Error('ไม่สามารถสร้าง Combined Canvas Context ได้');

  outCtx.fillStyle = '#e2e8f0';
  outCtx.fillRect(0, 0, pageW, totalH);

  const pageCanvas = document.createElement('canvas');
  for (let i = 0; i < teachers.length; i++) {
    const t = teachers[i];
    const tName = `${t.prefix}${t.firstName} ${t.lastName}`;
    onPageProgress?.(i + 1, teachers.length, tName);
    await new Promise((r) => requestAnimationFrame(() => r(null)));

    await renderTeacherTimetableCanvas({
      teacher: t,
      entries: params.entries,
      timeSlots: params.timeSlots,
      settings: params.settings,
      activeYear: params.activeYear,
      activeSemester: params.activeSemester,
      width: pageW,
      height: pageH,
      fontFamily: params.fontFamily,
      canvas: pageCanvas,
    });

    outCtx.drawImage(pageCanvas, 0, i * (pageH + scaledGap));
  }

  pageCanvas.width = 1;
  pageCanvas.height = 1;
  return combined;
}

/**
 * Renders a single classroom timetable onto a crisp high-res Canvas for 1-click PNG export.
 */
export async function renderClassroomTimetableCanvas(params: {
  classroom: Classroom;
  entries: TimetableEntry[];
  timeSlots: TimeSlot[];
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  width?: number;
  height?: number;
  fontFamily?: 'Sarabun' | 'Kanit';
}): Promise<HTMLCanvasElement> {
  const { classroom, entries, timeSlots, settings, activeYear, activeSemester } = params;
  const width = params.width || 1920;
  const height = params.height || 1080;
  const fontFamily = params.fontFamily || 'Sarabun';

  // Reuse teacher renderer by projecting classroom entries with teacherName shown in the bottom line
  const syntheticTeacher: Teacher = {
    id: -classroom.id,
    code: classroom.name,
    prefix: 'ห้องเรียน ',
    firstName: classroom.name,
    lastName: '',
    department: classroom.gradeLevel,
    email: '',
    phone: '',
    maxPeriodsPerWeek: timeSlots.filter((s) => !s.isBreak && !s.isActivity).length * (settings.workingDays.length || 5),
    color: '#2563eb',
    isActive: true,
    createdAt: classroom.createdAt,
  };

  const projectedEntries: TimetableEntry[] = entries
    .filter((e) => e.classroomId === classroom.id)
    .map((e) => ({
      ...e,
      teacherId: syntheticTeacher.id,
      classroomName: e.teacherName || '',
      studentGroup: '',
    }));

  return renderTeacherTimetableCanvas({
    teacher: syntheticTeacher,
    entries: projectedEntries,
    timeSlots,
    settings,
    activeYear,
    activeSemester,
    width,
    height,
    fontFamily,
  });
}

/**
 * Renders 1 or multiple classrooms into ONE single combined PNG image (stacked vertically).
 */
export async function renderCombinedClassroomsTimetableCanvas(params: {
  classrooms: Classroom[];
  entries: TimetableEntry[];
  timeSlots: TimeSlot[];
  settings: AppSettings;
  activeYear?: AcademicYear;
  activeSemester?: Semester;
  width: number;
  height: number;
  fontFamily: 'Sarabun' | 'Kanit';
  onPageProgress?: (current: number, total: number, classroomName: string) => void;
}): Promise<HTMLCanvasElement> {
  const { classrooms, width, height, onPageProgress } = params;
  if (classrooms.length === 0) throw new Error('ไม่มีห้องเรียนที่เลือกสำหรับสร้างภาพ PNG');

  if (classrooms.length === 1) {
    const c = classrooms[0];
    onPageProgress?.(1, 1, c.name);
    return renderClassroomTimetableCanvas({
      classroom: c,
      entries: params.entries,
      timeSlots: params.timeSlots,
      settings: params.settings,
      activeYear: params.activeYear,
      activeSemester: params.activeSemester,
      width,
      height,
      fontFamily: params.fontFamily,
    });
  }

  const MAX_TOTAL_HEIGHT = 15000;
  const gap = 16;
  const rawTotalH = classrooms.length * height + (classrooms.length - 1) * gap;
  const fitRatio = rawTotalH > MAX_TOTAL_HEIGHT ? MAX_TOTAL_HEIGHT / rawTotalH : 1;
  const pageW = Math.max(960, Math.round(width * fitRatio));
  const pageH = Math.max(540, Math.round(height * fitRatio));
  const scaledGap = Math.max(8, Math.round(gap * fitRatio));
  const totalH = classrooms.length * pageH + (classrooms.length - 1) * scaledGap;

  const combined = document.createElement('canvas');
  combined.width = pageW;
  combined.height = totalH;
  const outCtx = combined.getContext('2d');
  if (!outCtx) throw new Error('ไม่สามารถสร้าง Combined Canvas Context ได้');

  outCtx.fillStyle = '#e2e8f0';
  outCtx.fillRect(0, 0, pageW, totalH);

  for (let i = 0; i < classrooms.length; i++) {
    const c = classrooms[i];
    onPageProgress?.(i + 1, classrooms.length, `ห้อง ${c.name}`);
    await new Promise((r) => requestAnimationFrame(() => r(null)));

    const pageCanvas = await renderClassroomTimetableCanvas({
      classroom: c,
      entries: params.entries,
      timeSlots: params.timeSlots,
      settings: params.settings,
      activeYear: params.activeYear,
      activeSemester: params.activeSemester,
      width: pageW,
      height: pageH,
      fontFamily: params.fontFamily,
    });
    outCtx.drawImage(pageCanvas, 0, i * (pageH + scaledGap));
    pageCanvas.width = 1;
    pageCanvas.height = 1;
  }

  return combined;
}
