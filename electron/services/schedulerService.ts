import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { and, eq } from 'drizzle-orm';
import { getDb, getRawSqlite, persistDatabase } from '../db/database';
import { timetableEntries } from '../db/schema';
import { isTimeOverlapping, scanSchoolTimetableConflicts } from './conflictService';
import * as service from './timetableService';

export interface SoftWeights {
  spreadAcrossWeek: number;
  avoidConsecutiveSameSubject: number;
  balanceHeavyLight: number;
  minimizeTeacherGaps: number;
  balanceTeacherWorkload: number;
  avoidLongConsecutiveTeaching: number;
  avoidRepeatSubjectSameDay: number;
  contiguousTeacherFreeTime: number;
}

export interface GenerateTimetableRequest {
  academicYearId: number;
  semesterId: number;
  mode?: 'generate' | 'optimize' | 'regenerate';
  numSolutions?: number;
  timeLimitSeconds?: number;
  respectLockedEntries?: boolean;
  weights?: Partial<SoftWeights>;
}

export interface SolverProgressEvent {
  percent: number;
  stage: string;
  message: string;
}

export interface GeneratedEntryPreview {
  dayOfWeek: number;
  timeSlotId: number;
  teacherId: number;
  subjectId: number;
  classroomId: number;
  studentGroup: string;
  roomOverride: string;
  notes: string;
  isLocked: boolean;
  teacherName: string;
  teacherColor: string;
  subjectCode: string;
  subjectName: string;
  subjectShortName: string;
  subjectColor: string;
  classroomName: string;
}

export interface GeneratedSolution {
  index: number;
  label: string;
  fitnessScore: number;
  solverStatus: string;
  objectiveValue: number;
  verifiedHardConstraints: boolean;
  softMetrics: {
    sameDayRepeatPenalty: number;
    consecutiveSubjectPenalty: number;
    heavyLightPenalty: number;
    teacherGapPenalty: number;
    workloadBalancePenalty: number;
    longConsecutivePenalty: number;
    fragmentedFreePenalty: number;
  };
  entries: GeneratedEntryPreview[];
}

export interface ImpossibleScheduleDiagnostics {
  reasons: string[];
  constrainedTeachers: {
    teacherId: number;
    teacherName: string;
    requiredPeriods: number;
    availablePeriods: number;
    maxPeriodsPerWeek: number;
    reason: string;
  }[];
  unschedulableSubjects: {
    subjectId: number;
    subjectName: string;
    classroomName: string;
    teacherName: string;
    requiredPeriods: number;
    missingPeriods: number;
    reason: string;
  }[];
  missingPeriodsTotal: number;
  suggestions: string[];
}

export interface GenerateTimetableResult {
  status: 'ok' | 'infeasible' | 'stopped' | 'error';
  message: string;
  elapsedMs: number;
  engineType: 'executable' | 'python';
  stats: {
    totalClassrooms: number;
    totalTeachers: number;
    totalAssignments: number;
    totalRequiredPeriods: number;
    lockedPeriods: number;
    teachingSlotsPerWeek: number;
  };
  solutions: GeneratedSolution[];
  diagnostics: ImpossibleScheduleDiagnostics | null;
}

let activeSolverProcess: ChildProcess | null = null;
let stopRequested = false;

function resolveSolverExecutable(): { cmd: string; args: string[]; engineType: 'executable' | 'python' } {
  const exeCandidates = [
    path.join(process.resourcesPath || '', 'solver', 'timetable-solver.exe'),
    path.join(__dirname, '..', 'build', 'solver', 'timetable-solver.exe'),
    path.join(__dirname, '..', '..', 'build', 'solver', 'timetable-solver.exe'),
    path.join(process.cwd(), 'build', 'solver', 'timetable-solver.exe'),
  ];

  for (const candidate of exeCandidates) {
    if (candidate && fs.existsSync(candidate)) {
      return { cmd: candidate, args: [], engineType: 'executable' };
    }
  }

  // Development fallback if .exe is not built yet
  const scriptCandidates = [
    path.join(process.cwd(), 'solver', 'scheduler.py'),
    path.join(__dirname, '..', 'solver', 'scheduler.py'),
    path.join(__dirname, '..', '..', 'solver', 'scheduler.py'),
  ];
  const scriptPath = scriptCandidates.find((p) => fs.existsSync(p));
  if (!scriptPath) {
    throw new Error('ไม่พบ Scheduling Engine (timetable-solver.exe หรือ solver/scheduler.py)');
  }

  const venvPython = path.join(process.cwd(), '.venv-solver', 'Scripts', 'python.exe');
  const pythonCmd = fs.existsSync(venvPython) ? venvPython : 'python';
  return { cmd: pythonCmd, args: [scriptPath], engineType: 'python' };
}

export function stopTimetableGeneration(): { stopped: boolean } {
  if (!activeSolverProcess) {
    return { stopped: false };
  }
  stopRequested = true;
  try {
    activeSolverProcess.kill('SIGTERM');
    setTimeout(() => {
      if (activeSolverProcess && !activeSolverProcess.killed) {
        try {
          activeSolverProcess.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }, 500);
  } catch {
    // ignore
  }
  return { stopped: true };
}

function normGroup(studentGroup: string, classroomName: string): string {
  const g = (studentGroup || '').trim();
  return (g || classroomName).trim().toLowerCase();
}

/**
 * Independent post-solve Hard Constraint verifier (Step 7 of Generation Workflow).
 * Ensures zero violations of all 9 hard constraints before showing any solution to the admin.
 */
function verifySolutionHardConstraints(
  entries: {
    dayOfWeek: number;
    timeSlotId: number;
    teacherId: number;
    subjectId: number;
    classroomId: number;
    studentGroup: string;
    isLocked: boolean;
  }[],
  ctx: {
    teachersById: Map<number, ReturnType<typeof service.getTeachers>[number]>;
    classroomsById: Map<number, ReturnType<typeof service.getClassrooms>[number]>;
    slotsById: Map<number, ReturnType<typeof service.getTimeSlots>[number]>;
    assignments: ReturnType<typeof service.getTeachingAssignments>;
    lockedEntries: ReturnType<typeof service.getTimetable>;
  }
): string[] {
  const errors: string[] = [];

  // 1-3 & 8: Pairwise teacher / classroom / student group overlap check
  for (let i = 0; i < entries.length; i++) {
    const a = entries[i];
    const slotA = ctx.slotsById.get(a.timeSlotId);
    const teacherA = ctx.teachersById.get(a.teacherId);
    const classA = ctx.classroomsById.get(a.classroomId);

    if (!slotA) {
      errors.push(`ไม่พบข้อมูลคาบเรียน ID ${a.timeSlotId}`);
      continue;
    }
    // 5: No break / activity
    if (slotA.isBreak || slotA.isActivity) {
      errors.push(`มีการจัดสอนลงในช่วงพัก/กิจกรรม (${slotA.name})`);
    }
    // 4: Teacher qualification
    if (teacherA && teacherA.qualifiedSubjectIds.length > 0 && !teacherA.qualifiedSubjectIds.includes(a.subjectId)) {
      errors.push(`ครู ${teacherA.firstName} ไม่มีคุณสมบัติสอนรายวิชา ID ${a.subjectId}`);
    }
    // 6: Teacher unavailable days/slots
    if (teacherA) {
      if (teacherA.unavailableDays.includes(a.dayOfWeek)) {
        errors.push(`ครู ${teacherA.firstName} ถูกจัดสอนในวันที่ไม่สะดวก (วัน ${a.dayOfWeek})`);
      }
      if (teacherA.unavailableSlots.some((u) => u.dayOfWeek === a.dayOfWeek && u.timeSlotId === a.timeSlotId)) {
        errors.push(`ครู ${teacherA.firstName} ถูกจัดสอนในคาบที่ไม่สะดวก (${slotA.name})`);
      }
    }

    const groupA = normGroup(a.studentGroup, classA?.name || '');

    for (let j = i + 1; j < entries.length; j++) {
      const b = entries[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      const slotB = ctx.slotsById.get(b.timeSlotId);
      if (!slotB) continue;
      if (!isTimeOverlapping(slotA.startTime, slotA.endTime, slotB.startTime, slotB.endTime)) continue;

      if (a.teacherId === b.teacherId) {
        errors.push(`ครู ID ${a.teacherId} สอนชนกันในวัน ${a.dayOfWeek} (${slotA.startTime}-${slotA.endTime})`);
      }
      if (a.classroomId === b.classroomId) {
        errors.push(`ห้องเรียน ID ${a.classroomId} ชนกันในวัน ${a.dayOfWeek} (${slotA.startTime}-${slotA.endTime})`);
      }
      const classB = ctx.classroomsById.get(b.classroomId);
      const groupB = normGroup(b.studentGroup, classB?.name || '');
      if (groupA && groupA === groupB) {
        errors.push(`กลุ่มนักเรียน ${groupA} เรียนชนกันในวัน ${a.dayOfWeek} (${slotA.startTime}-${slotA.endTime})`);
      }
    }
  }

  // 7: Exact required periods per assignment
  const countByKey = new Map<string, number>();
  for (const e of entries) {
    const cName = ctx.classroomsById.get(e.classroomId)?.name || '';
    const key = `${e.teacherId}:${e.subjectId}:${e.classroomId}:${normGroup(e.studentGroup, cName)}`;
    countByKey.set(key, (countByKey.get(key) || 0) + 1);
  }
  for (const a of ctx.assignments) {
    const cName = ctx.classroomsById.get(a.classroomId)?.name || '';
    const key = `${a.teacherId}:${a.subjectId}:${a.classroomId}:${normGroup(a.studentGroup, cName)}`;
    const got = countByKey.get(key) || 0;
    if (got < a.periodsPerWeek) {
      errors.push(`วิชา ${a.subjectName} ห้อง ${a.classroomName} จัดได้ไม่ครบ (${got}/${a.periodsPerWeek} คาบ)`);
    }
  }

  // 9: Locked entries preserved
  for (const le of ctx.lockedEntries) {
    const found = entries.some(
      (e) =>
        e.dayOfWeek === le.dayOfWeek &&
        e.timeSlotId === le.timeSlotId &&
        e.teacherId === le.teacherId &&
        e.subjectId === le.subjectId &&
        e.classroomId === le.classroomId
    );
    if (!found) {
      errors.push(`คาบที่ล็อกไว้ (วัน ${le.dayOfWeek}, คาบ ID ${le.timeSlotId}) หายไปจากผลลัพธ์`);
    }
  }

  return errors;
}

export async function generateTimetableSolutions(
  req: GenerateTimetableRequest,
  onProgress?: (ev: SolverProgressEvent) => void
): Promise<GenerateTimetableResult> {
  if (activeSolverProcess) {
    throw new Error('กำลังประมวลผลจัดตารางเรียนอยู่ กรุณารอสักครู่หรือกดหยุดก่อน');
  }

  stopRequested = false;
  onProgress?.({ percent: 2, stage: 'loading', message: 'กำลังอ่านข้อมูลจากฐานข้อมูล SQLite...' });

  const settings = service.getAppSettings();
  const teachersList = service.getTeachers();
  const subjectsList = service.getSubjects();
  const classroomsList = service.getClassrooms();
  const timeSlotsList = service.getTimeSlots();
  const assignmentsList = service.getTeachingAssignments({
    academicYearId: req.academicYearId,
    semesterId: req.semesterId,
  });

  const existingEntries = service.getTimetable({
    academicYearId: req.academicYearId,
    semesterId: req.semesterId,
  });
  const lockedEntries =
    req.respectLockedEntries === false ? [] : existingEntries.filter((e) => Boolean(e.isLocked));

  const solverInput = {
    workingDays: settings.workingDays,
    timeSlots: timeSlotsList.map((s) => ({
      id: s.id,
      periodNumber: s.periodNumber,
      name: s.name,
      startTime: s.startTime,
      endTime: s.endTime,
      isBreak: Boolean(s.isBreak),
      isActivity: Boolean(s.isActivity),
      sortOrder: s.sortOrder,
    })),
    teachers: teachersList.map((t) => ({
      id: t.id,
      code: t.code,
      name: `${t.prefix}${t.firstName} ${t.lastName}`,
      department: t.department,
      maxPeriodsPerWeek: t.maxPeriodsPerWeek,
      isActive: Boolean(t.isActive),
      qualifiedSubjectIds: t.qualifiedSubjectIds || [],
      unavailableDays: t.unavailableDays || [],
      unavailableSlots: t.unavailableSlots || [],
    })),
    subjects: subjectsList.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      shortName: s.shortName,
      department: s.department,
      periodsPerWeek: s.periodsPerWeek,
      periodsPerSession: s.periodsPerSession || 1,
      isHeavy: Boolean(s.isHeavy),
    })),
    classrooms: classroomsList.map((c) => ({
      id: c.id,
      name: c.name,
      gradeLevel: c.gradeLevel,
    })),
    assignments: assignmentsList.map((a) => ({
      id: a.id,
      teacherId: a.teacherId,
      subjectId: a.subjectId,
      classroomId: a.classroomId,
      studentGroup: a.studentGroup || '',
      periodsPerWeek: a.periodsPerWeek,
      periodsPerSession: a.periodsPerSession || 1,
    })),
    lockedEntries: lockedEntries.map((e) => ({
      id: e.id,
      dayOfWeek: e.dayOfWeek,
      timeSlotId: e.timeSlotId,
      teacherId: e.teacherId,
      subjectId: e.subjectId,
      classroomId: e.classroomId,
      studentGroup: e.studentGroup || '',
      roomOverride: e.roomOverride || '',
      notes: e.notes || '',
    })),
    options: {
      mode: req.mode || 'generate',
      numSolutions: Math.max(1, Math.min(3, req.numSolutions ?? 3)),
      timeLimitSeconds: req.timeLimitSeconds ?? (req.mode === 'optimize' ? 30 : 15),
      randomSeed: Math.floor(Math.random() * 100000),
      weights: req.weights || {},
    },
  };

  const { cmd, args, engineType } = resolveSolverExecutable();
  const startedAt = Date.now();

  const rawResult = await new Promise<any>((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    });
    activeSolverProcess = child;

    let stdoutBuf = '';
    let stderrLineBuf = '';
    let rawStderr = '';

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', (chunk: string) => {
      stdoutBuf += chunk;
    });

    child.stderr.on('data', (chunk: string) => {
      rawStderr += chunk;
      stderrLineBuf += chunk;
      const lines = stderrLineBuf.split(/\r?\n/);
      stderrLineBuf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const msg = JSON.parse(trimmed);
          if (msg.type === 'progress') {
            onProgress?.({
              percent: Number(msg.percent) || 0,
              stage: String(msg.stage || 'solving'),
              message: String(msg.message || ''),
            });
          }
        } catch {
          // ignore non-JSON stderr lines
        }
      }
    });

    child.on('error', (err) => {
      activeSolverProcess = null;
      reject(new Error(`ไม่สามารถเรียกใช้งาน Scheduling Engine ได้: ${err.message}`));
    });

    child.on('close', (code) => {
      activeSolverProcess = null;
      if (stopRequested) {
        resolve({
          status: 'stopped',
          message: 'หยุดการคำนวณตารางเรียนแล้วตามคำสั่งผู้ใช้',
          elapsedMs: Date.now() - startedAt,
          stats: {
            totalClassrooms: classroomsList.length,
            totalTeachers: teachersList.length,
            totalAssignments: assignmentsList.length,
            totalRequiredPeriods: assignmentsList.reduce((acc, a) => acc + a.periodsPerWeek, 0),
            lockedPeriods: lockedEntries.length,
            teachingSlotsPerWeek:
              settings.workingDays.length * timeSlotsList.filter((s) => !s.isBreak && !s.isActivity).length,
          },
          solutions: [],
          diagnostics: null,
        });
        return;
      }

      if (!stdoutBuf.trim()) {
        reject(
          new Error(
            `Scheduling Engine หยุดทำงานโดยไม่ส่งผลลัพธ์ (exit code ${code})${rawStderr ? `: ${rawStderr.slice(0, 300)}` : ''}`
          )
        );
        return;
      }

      try {
        resolve(JSON.parse(stdoutBuf));
      } catch (err) {
        reject(new Error(`ไม่สามารถอ่านผลลัพธ์จาก Scheduling Engine ได้: ${(err as Error).message}`));
      }
    });

    child.stdin.write(JSON.stringify(solverInput), 'utf8');
    child.stdin.end();
  });

  const teachersById = new Map(teachersList.map((t) => [t.id, t]));
  const subjectsById = new Map(subjectsList.map((s) => [s.id, s]));
  const classroomsById = new Map(classroomsList.map((c) => [c.id, c]));
  const slotsById = new Map(timeSlotsList.map((s) => [s.id, s]));

  const verifiedSolutions: GeneratedSolution[] = [];
  if (rawResult.status === 'ok' && Array.isArray(rawResult.solutions)) {
    for (const sol of rawResult.solutions) {
      const hardErrors = verifySolutionHardConstraints(sol.entries || [], {
        teachersById,
        classroomsById,
        slotsById,
        assignments: assignmentsList,
        lockedEntries,
      });
      if (hardErrors.length > 0) {
        // Hard constraint violated -> reject solution
        continue;
      }

      const hydratedEntries: GeneratedEntryPreview[] = (sol.entries || []).map((e: any) => {
        const t = teachersById.get(e.teacherId);
        const sub = subjectsById.get(e.subjectId);
        const cls = classroomsById.get(e.classroomId);
        return {
          dayOfWeek: e.dayOfWeek,
          timeSlotId: e.timeSlotId,
          teacherId: e.teacherId,
          subjectId: e.subjectId,
          classroomId: e.classroomId,
          studentGroup: e.studentGroup || '',
          roomOverride: e.roomOverride || '',
          notes: e.notes || '',
          isLocked: Boolean(e.isLocked),
          teacherName: t ? `${t.prefix}${t.firstName} ${t.lastName}` : `ครู #${e.teacherId}`,
          teacherColor: t?.color || '#2563eb',
          subjectCode: sub?.code || '',
          subjectName: sub?.name || `วิชา #${e.subjectId}`,
          subjectShortName: sub?.shortName || sub?.name || '',
          subjectColor: sub?.color || '#4f46e5',
          classroomName: cls?.name || `ห้อง #${e.classroomId}`,
        };
      });

      verifiedSolutions.push({
        index: sol.index,
        label: sol.label,
        fitnessScore: sol.fitnessScore,
        solverStatus: sol.solverStatus,
        objectiveValue: sol.objectiveValue,
        verifiedHardConstraints: true,
        softMetrics: sol.softMetrics,
        entries: hydratedEntries,
      });
    }
  }

  onProgress?.({ percent: 100, stage: 'done', message: rawResult.message || 'เสร็จสิ้น' });

  return {
    status: rawResult.status,
    message: rawResult.message || '',
    elapsedMs: rawResult.elapsedMs ?? Date.now() - startedAt,
    engineType,
    stats: rawResult.stats || {
      totalClassrooms: classroomsList.length,
      totalTeachers: teachersList.length,
      totalAssignments: assignmentsList.length,
      totalRequiredPeriods: assignmentsList.reduce((acc, a) => acc + a.periodsPerWeek, 0),
      lockedPeriods: lockedEntries.length,
      teachingSlotsPerWeek:
        settings.workingDays.length * timeSlotsList.filter((s) => !s.isBreak && !s.isActivity).length,
    },
    solutions: verifiedSolutions,
    diagnostics: rawResult.diagnostics || null,
  };
}

/**
 * Step 10 of Generation Workflow: Save confirmed generated timetable into SQLite.
 * Only called after the administrator reviews and explicitly confirms.
 * Atomically replaces unlocked entries while preserving locked entries, then verifies 0 conflicts.
 */
export function applyGeneratedTimetable(payload: {
  academicYearId: number;
  semesterId: number;
  entries: {
    dayOfWeek: number;
    timeSlotId: number;
    teacherId: number;
    subjectId: number;
    classroomId: number;
    studentGroup?: string;
    roomOverride?: string;
    notes?: string;
    isLocked?: boolean;
  }[];
  keepLockedEntries?: boolean;
}) {
  const raw = getRawSqlite();
  raw.run('BEGIN TRANSACTION;');
  try {
    const db = getDb();
    const keepLocked = payload.keepLockedEntries !== false;

    const existingLocked = keepLocked
      ? db
          .select()
          .from(timetableEntries)
          .where(
            and(
              eq(timetableEntries.academicYearId, payload.academicYearId),
              eq(timetableEntries.semesterId, payload.semesterId),
              eq(timetableEntries.isLocked, true)
            )
          )
          .all()
      : [];

    // Delete unlocked entries (or all entries if keepLocked is false)
    if (keepLocked) {
      db.delete(timetableEntries)
        .where(
          and(
            eq(timetableEntries.academicYearId, payload.academicYearId),
            eq(timetableEntries.semesterId, payload.semesterId),
            eq(timetableEntries.isLocked, false)
          )
        )
        .run();
    } else {
      db.delete(timetableEntries)
        .where(
          and(
            eq(timetableEntries.academicYearId, payload.academicYearId),
            eq(timetableEntries.semesterId, payload.semesterId)
          )
        )
        .run();
    }

    const lockedKeySet = new Set(
      existingLocked.map(
        (e) => `${e.dayOfWeek}:${e.timeSlotId}:${e.teacherId}:${e.subjectId}:${e.classroomId}`
      )
    );

    const now = new Date().toISOString();
    let inserted = 0;
    for (const item of payload.entries) {
      const key = `${item.dayOfWeek}:${item.timeSlotId}:${item.teacherId}:${item.subjectId}:${item.classroomId}`;
      if (keepLocked && lockedKeySet.has(key)) {
        // Already preserved in DB
        continue;
      }
      db.insert(timetableEntries)
        .values({
          academicYearId: payload.academicYearId,
          semesterId: payload.semesterId,
          dayOfWeek: item.dayOfWeek,
          timeSlotId: item.timeSlotId,
          teacherId: item.teacherId,
          subjectId: item.subjectId,
          classroomId: item.classroomId,
          studentGroup: (item.studentGroup || '').trim(),
          roomOverride: (item.roomOverride || '').trim(),
          notes: (item.notes || '').trim(),
          isLocked: Boolean(item.isLocked),
          createdAt: now,
          updatedAt: now,
        })
        .run();
      inserted += 1;
    }

    // Final safety check: zero conflicts across whole school
    const scan = scanSchoolTimetableConflicts({
      academicYearId: payload.academicYearId,
      semesterId: payload.semesterId,
    });
    if (scan.totalConflicts > 0) {
      throw new Error(
        `พบข้อขัดแย้ง ${scan.totalConflicts} รายการระหว่างบันทึกตารางเรียน ยกเลิกการบันทึกอัตโนมัติ`
      );
    }

    raw.run('COMMIT;');
    persistDatabase();
    return {
      savedCount: inserted + existingLocked.length,
      insertedCount: inserted,
      preservedLockedCount: existingLocked.length,
    };
  } catch (err) {
    try {
      raw.run('ROLLBACK;');
    } catch {
      // ignore
    }
    throw err;
  }
}
