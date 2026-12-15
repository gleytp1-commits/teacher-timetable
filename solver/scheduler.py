#!/usr/bin/env python3
"""
Offline Automatic School Timetable Generator powered by Google OR-Tools CP-SAT.
Reads problem JSON from stdin, streams JSONL progress to stderr, and writes result JSON to stdout.
100% Offline — no network calls, no AI APIs.
"""

from __future__ import annotations

import json
import sys
import time
from collections import defaultdict
from typing import Any

from ortools.sat.python import cp_model

# Force UTF-8 for stdin/stdout/stderr on Windows so Thai text never garbles
for _stream in (sys.stdin, sys.stdout, sys.stderr):
    try:
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    except Exception:
        pass


def emit_progress(percent: int, stage: str, message: str) -> None:
    payload = {
        "type": "progress",
        "percent": max(0, min(100, int(percent))),
        "stage": stage,
        "message": message,
    }
    sys.stderr.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stderr.flush()


def to_minutes(hhmm: str) -> int:
    try:
        parts = hhmm.strip().split(":")
        return int(parts[0]) * 60 + int(parts[1])
    except Exception:
        return 0


def times_overlap(start_a: str, end_a: str, start_b: str, end_b: str) -> bool:
    sa, ea = to_minutes(start_a), to_minutes(end_a)
    sb, eb = to_minutes(start_b), to_minutes(end_b)
    return sa < eb and ea > sb


def norm_group(student_group: str, classroom_name: str) -> str:
    g = (student_group or "").strip()
    return (g if g else classroom_name).strip().lower()


def build_diagnostics(
    reasons: list[str],
    constrained_teachers: list[dict[str, Any]],
    unschedulable_subjects: list[dict[str, Any]],
    missing_periods_total: int,
    suggestions: list[str],
) -> dict[str, Any]:
    # Deduplicate suggestions preserving order
    seen = set()
    uniq_suggestions = []
    for s in suggestions:
        if s not in seen:
            seen.add(s)
            uniq_suggestions.append(s)
    return {
        "reasons": reasons,
        "constrainedTeachers": constrained_teachers,
        "unschedulableSubjects": unschedulable_subjects,
        "missingPeriodsTotal": missing_periods_total,
        "suggestions": uniq_suggestions,
    }


def preflight_validate(data: dict[str, Any]) -> tuple[dict[str, Any] | None, dict[str, Any]]:
    """
    Validates input data and detects impossible schedules before calling CP-SAT.
    Returns (error_diagnostics_or_None, prepared_context).
    """
    working_days: list[int] = sorted({int(d) for d in data.get("workingDays", [1, 2, 3, 4, 5])})
    all_slots: list[dict[str, Any]] = sorted(
        data.get("timeSlots", []),
        key=lambda s: (int(s.get("sortOrder", 0)), to_minutes(s.get("startTime", "00:00"))),
    )
    teaching_slots = [s for s in all_slots if not s.get("isBreak") and not s.get("isActivity")]
    teachers_by_id = {int(t["id"]): t for t in data.get("teachers", [])}
    subjects_by_id = {int(s["id"]): s for s in data.get("subjects", [])}
    classrooms_by_id = {int(c["id"]): c for c in data.get("classrooms", [])}
    assignments: list[dict[str, Any]] = data.get("assignments", [])
    locked_entries: list[dict[str, Any]] = data.get("lockedEntries", [])

    reasons: list[str] = []
    constrained_teachers: list[dict[str, Any]] = []
    unschedulable_subjects: list[dict[str, Any]] = []
    suggestions: list[str] = []
    missing_periods_total = 0

    if not working_days:
        reasons.append("ยังไม่ได้กำหนดวันเรียนในสัปดาห์")
        suggestions.append("ไปที่หน้าตั้งค่าโปรแกรมเพื่อกำหนดวันเรียนอย่างน้อย 1 วัน")
    if not teaching_slots:
        reasons.append("ไม่มีคาบสอนที่ใช้งานได้ (ทุกคาบเป็นคาบพักหรือคาบกิจกรรม)")
        suggestions.append("ไปที่หน้าจัดการเวลาเรียนเพื่อเพิ่มคาบสอน")
    if not assignments:
        reasons.append("ยังไม่มีข้อมูลการมอบหมายการสอน (Teaching Assignments)")
        suggestions.append("เพิ่มรายการมอบหมายการสอน (ครู-วิชา-ห้องเรียน-จำนวนคาบ) หรือกดนำเข้าจากตารางสอนปัจจุบัน")

    if reasons:
        return (
            build_diagnostics(reasons, constrained_teachers, unschedulable_subjects, 0, suggestions),
            {},
        )

    slot_by_id = {int(s["id"]): s for s in all_slots}
    teaching_slot_ids = [int(s["id"]) for s in teaching_slots]
    teaching_slot_set = set(teaching_slot_ids)
    total_slots_per_week = len(working_days) * len(teaching_slots)

    # Precompute overlapping pairs among teaching slots
    overlap_map: dict[int, set[int]] = {sid: {sid} for sid in teaching_slot_ids}
    for i, sa in enumerate(teaching_slots):
        for j in range(i + 1, len(teaching_slots)):
            sb = teaching_slots[j]
            if times_overlap(sa["startTime"], sa["endTime"], sb["startTime"], sb["endTime"]):
                overlap_map[int(sa["id"])].add(int(sb["id"]))
                overlap_map[int(sb["id"])].add(int(sa["id"]))

    # Precompute contiguous sequences of teaching slots (no break/activity in between)
    # Build ordered list of teaching slot indices where consecutive items have no break between them
    slot_pos_in_all = {int(s["id"]): idx for idx, s in enumerate(all_slots)}
    can_follow: dict[int, int | None] = {}
    for idx, ts in enumerate(teaching_slots):
        if idx + 1 < len(teaching_slots):
            nxt = teaching_slots[idx + 1]
            # Contiguous if no break/activity slot sits between them in all_slots
            if slot_pos_in_all[int(nxt["id"])] == slot_pos_in_all[int(ts["id"])] + 1:
                can_follow[int(ts["id"])] = int(nxt["id"])
            else:
                can_follow[int(ts["id"])] = None
        else:
            can_follow[int(ts["id"])] = None

    # Validate locked entries against breaks/activities & self-conflicts
    valid_locked: list[dict[str, Any]] = []
    for idx_a, le in enumerate(locked_entries):
        d = int(le["dayOfWeek"])
        sid = int(le["timeSlotId"])
        tid = int(le["teacherId"])
        sub_id = int(le["subjectId"])
        cid = int(le["classroomId"])
        slot = slot_by_id.get(sid)
        if not slot or slot.get("isBreak") or slot.get("isActivity"):
            reasons.append(f"พบคาบที่ล็อกไว้อยู่ในช่วงพักหรือคาบกิจกรรม (วัน {d}, คาบ ID {sid})")
            suggestions.append("ปลดล็อกหรือย้ายคาบที่ล็อกไว้ออกจากช่วงพัก/คาบกิจกรรม")
            continue
        t = teachers_by_id.get(tid)
        if t:
            unavail_days = set(int(x) for x in t.get("unavailableDays", []))
            unavail_slots = {(int(x["dayOfWeek"]), int(x["timeSlotId"])) for x in t.get("unavailableSlots", [])}
            if d in unavail_days or (d, sid) in unavail_slots:
                reasons.append(
                    f"คาบที่ล็อกไว้ของ {t['name']} (วัน {d}, {slot['name']}) ขัดกับเวลาไม่สะดวกสอนของครู"
                )
                suggestions.append(f"ปลดล็อกคาบดังกล่าว หรือปรับเวลาไม่สะดวกของ {t['name']}")
        valid_locked.append(le)

    # Check conflicts among locked entries themselves
    for i in range(len(valid_locked)):
        for j in range(i + 1, len(valid_locked)):
            a, b = valid_locked[i], valid_locked[j]
            if int(a["dayOfWeek"]) != int(b["dayOfWeek"]):
                continue
            sa, sb = slot_by_id.get(int(a["timeSlotId"])), slot_by_id.get(int(b["timeSlotId"]))
            if not sa or not sb or not times_overlap(sa["startTime"], sa["endTime"], sb["startTime"], sb["endTime"]):
                continue
            if int(a["teacherId"]) == int(b["teacherId"]):
                t_name = teachers_by_id.get(int(a["teacherId"]), {}).get("name", f"ID {a['teacherId']}")
                reasons.append(f"คาบที่ล็อกไว้ชนกันเอง: {t_name} ถูกกำหนดสอน 2 คาบซ้อนกันในวัน {a['dayOfWeek']}")
                suggestions.append("ตรวจสอบและปลดล็อกคาบที่ชนกันในหน้าตารางสอน")
            if int(a["classroomId"]) == int(b["classroomId"]):
                c_name = classrooms_by_id.get(int(a["classroomId"]), {}).get("name", f"ID {a['classroomId']}")
                reasons.append(f"คาบที่ล็อกไว้ชนกันเอง: ห้อง {c_name} มี 2 วิชาซ้อนกันในวัน {a['dayOfWeek']}")
                suggestions.append("ตรวจสอบและปลดล็อกคาบที่ชนกันในหน้าตารางสอน")
            ga = norm_group(a.get("studentGroup", ""), classrooms_by_id.get(int(a["classroomId"]), {}).get("name", ""))
            gb = norm_group(b.get("studentGroup", ""), classrooms_by_id.get(int(b["classroomId"]), {}).get("name", ""))
            if ga and ga == gb:
                reasons.append(f"คาบที่ล็อกไว้ชนกันเอง: กลุ่มนักเรียน {ga} เรียน 2 วิชาซ้อนกันในวัน {a['dayOfWeek']}")
                suggestions.append("ตรวจสอบและปลดล็อกคาบที่ชนกันในหน้าตารางสอน")

    # Map locked entries to assignments
    locked_count_by_key: dict[tuple[int, int, int, str], int] = defaultdict(int)
    for le in valid_locked:
        c_name = classrooms_by_id.get(int(le["classroomId"]), {}).get("name", "")
        key = (
            int(le["teacherId"]),
            int(le["subjectId"]),
            int(le["classroomId"]),
            norm_group(le.get("studentGroup", ""), c_name),
        )
        locked_count_by_key[key] += 1

    # Check teacher qualifications, teacher capacity, classroom capacity, student group capacity
    teacher_required: dict[int, int] = defaultdict(int)
    classroom_required: dict[int, int] = defaultdict(int)
    group_required: dict[str, int] = defaultdict(int)
    teacher_assignments_map: dict[int, list[dict[str, Any]]] = defaultdict(list)

    # Also count locked entries that might not be in assignments
    assigned_keys = set()
    prepared_assignments: list[dict[str, Any]] = []

    for a in assignments:
        tid = int(a["teacherId"])
        sub_id = int(a["subjectId"])
        cid = int(a["classroomId"])
        req = int(a["periodsPerWeek"])
        per_session = max(1, int(a.get("periodsPerSession", 1)))

        t = teachers_by_id.get(tid)
        sub = subjects_by_id.get(sub_id)
        cls = classrooms_by_id.get(cid)
        if not t or not sub or not cls:
            reasons.append(f"ข้อมูลมอบหมายการสอน ID {a.get('id')} อ้างอิงครู วิชา หรือห้องเรียนที่ไม่มีในระบบ")
            continue

        if not t.get("isActive", True):
            reasons.append(f"{t['name']} อยู่ในสถานะพักการสอน แต่ถูกมอบหมายให้สอนวิชา {sub['name']} ห้อง {cls['name']}")
            constrained_teachers.append(
                {
                    "teacherId": tid,
                    "teacherName": t["name"],
                    "requiredPeriods": req,
                    "availablePeriods": 0,
                    "maxPeriodsPerWeek": int(t.get("maxPeriodsPerWeek", 20)),
                    "reason": "ครูอยู่ในสถานะพักการสอน",
                }
            )
            unschedulable_subjects.append(
                {
                    "subjectId": sub_id,
                    "subjectName": sub["name"],
                    "classroomName": cls["name"],
                    "teacherName": t["name"],
                    "requiredPeriods": req,
                    "missingPeriods": req,
                    "reason": f"{t['name']} อยู่ในสถานะพักการสอน",
                }
            )
            missing_periods_total += req
            suggestions.append(f"เปิดสถานะปฏิบัติการสอนของ {t['name']} หรือเปลี่ยนครูผู้สอนวิชา {sub['name']}")

        # Hard Constraint 4: Teacher qualification check
        qual = [int(x) for x in t.get("qualifiedSubjectIds", [])]
        if qual and sub_id not in qual:
            reasons.append(f"{t['name']} ไม่มีคุณสมบัติสอนวิชา {sub['code']} {sub['name']} (ห้อง {cls['name']})")
            unschedulable_subjects.append(
                {
                    "subjectId": sub_id,
                    "subjectName": sub["name"],
                    "classroomName": cls["name"],
                    "teacherName": t["name"],
                    "requiredPeriods": req,
                    "missingPeriods": req,
                    "reason": "ครูไม่ได้ระบุว่าสอนรายวิชานี้ได้",
                }
            )
            missing_periods_total += req
            suggestions.append(
                f"เพิ่มวิชา {sub['name']} ในรายวิชาที่สอนได้ของ {t['name']} (หน้าจัดการครู) หรือเปลี่ยนครูผู้สอน"
            )

        grp = norm_group(a.get("studentGroup", ""), cls["name"])
        key = (tid, sub_id, cid, grp)
        assigned_keys.add(key)
        locked_cnt = locked_count_by_key.get(key, 0)
        remaining = max(0, req - locked_cnt)

        if locked_cnt > req:
            reasons.append(
                f"วิชา {sub['name']} ห้อง {cls['name']} ({t['name']}) มีคาบล็อกไว้ {locked_cnt} คาบ มากกว่าจำนวนที่กำหนด ({req} คาบ)"
            )
            suggestions.append(f"ปลดล็อกคาบเกินของวิชา {sub['name']} ห้อง {cls['name']} หรือเพิ่มจำนวนคาบต่อสัปดาห์")

        # Validate consecutive block feasibility
        if per_session > 1 and remaining > 0:
            # Check if there exists at least one valid contiguous sequence of length per_session
            has_block = False
            for ts in teaching_slots:
                cur = int(ts["id"])
                ok = True
                for _ in range(per_session - 1):
                    nxt = can_follow.get(cur)
                    if nxt is None:
                        ok = False
                        break
                    cur = nxt
                if ok:
                    has_block = True
                    break
            if not has_block:
                reasons.append(
                    f"วิชา {sub['name']} ต้องการสอนต่อเนื่อง {per_session} คาบต่อครั้ง แต่ไม่มีช่วงคาบที่ติดกันยาวพอ"
                )
                unschedulable_subjects.append(
                    {
                        "subjectId": sub_id,
                        "subjectName": sub["name"],
                        "classroomName": cls["name"],
                        "teacherName": t["name"],
                        "requiredPeriods": req,
                        "missingPeriods": remaining,
                        "reason": f"ไม่มีคาบติดกันยาว {per_session} คาบโดยไม่คั่นด้วยคาบพัก",
                    }
                )
                missing_periods_total += remaining
                suggestions.append(f"ลดจำนวนคาบต่อครั้งของวิชา {sub['name']} หรือเพิ่มคาบเรียนต่อเนื่อง")

        effective_total = max(req, locked_cnt)
        teacher_required[tid] += effective_total
        classroom_required[cid] += effective_total
        group_required[grp] += effective_total
        teacher_assignments_map[tid].append(a)

        prepared_assignments.append(
            {
                **a,
                "teacherId": tid,
                "subjectId": sub_id,
                "classroomId": cid,
                "studentGroup": (a.get("studentGroup") or "").strip(),
                "normGroup": grp,
                "periodsPerWeek": req,
                "periodsPerSession": per_session,
                "lockedCount": locked_cnt,
                "remainingPeriods": remaining,
            }
        )

    # Check teacher capacity vs maxPeriodsPerWeek and available slots
    for tid, req_total in teacher_required.items():
        t = teachers_by_id[tid]
        max_p = int(t.get("maxPeriodsPerWeek", 20))
        unavail_days = set(int(x) for x in t.get("unavailableDays", []))
        unavail_slots = {(int(x["dayOfWeek"]), int(x["timeSlotId"])) for x in t.get("unavailableSlots", [])}

        avail_slots = 0
        for d in working_days:
            if d in unavail_days:
                continue
            for sid in teaching_slot_ids:
                if (d, sid) not in unavail_slots:
                    avail_slots += 1

        effective_cap = min(max_p, avail_slots)
        if req_total > effective_cap:
            diff = req_total - effective_cap
            missing_periods_total += diff
            if req_total > max_p:
                reason = f"ภาระสอนที่มอบหมาย ({req_total} คาบ) เกินชั่วโมงสอนสูงสุดต่อสัปดาห์ของครู ({max_p} คาบ)"
                suggestions.append(f"เพิ่มชั่วโมงสอนสูงสุดของ {t['name']} เป็นอย่างน้อย {req_total} คาบ หรือแบ่งวิชาให้ครูท่านอื่น")
            else:
                reason = f"ภาระสอน ({req_total} คาบ) เกินจำนวนคาบที่ครูว่างสอนได้ ({avail_slots} คาบ) เนื่องจากวัน/คาบไม่สะดวก"
                suggestions.append(f"ลดวัน/คาบไม่สะดวกของ {t['name']} หรือเพิ่มครูช่วยสอน")
            reasons.append(f"{t['name']}: {reason}")
            constrained_teachers.append(
                {
                    "teacherId": tid,
                    "teacherName": t["name"],
                    "requiredPeriods": req_total,
                    "availablePeriods": effective_cap,
                    "maxPeriodsPerWeek": max_p,
                    "reason": reason,
                }
            )

    # Check classroom capacity vs available weekly teaching slots
    for cid, req_total in classroom_required.items():
        if req_total > total_slots_per_week:
            cls = classrooms_by_id[cid]
            diff = req_total - total_slots_per_week
            missing_periods_total += diff
            reasons.append(
                f"ห้องเรียน {cls['name']} มีชั่วโมงเรียนรวม {req_total} คาบ/สัปดาห์ แต่โรงเรียนมีคาบสอนทั้งหมดเพียง {total_slots_per_week} คาบ/สัปดาห์"
            )
            suggestions.append(f"เพิ่มจำนวนคาบเรียนต่อวัน หรือลดจำนวนคาบของห้อง {cls['name']} ลงอย่างน้อย {diff} คาบ")

    if reasons:
        return (
            build_diagnostics(
                reasons,
                constrained_teachers,
                unschedulable_subjects,
                missing_periods_total,
                suggestions,
            ),
            {},
        )

    context = {
        "working_days": working_days,
        "all_slots": all_slots,
        "teaching_slots": teaching_slots,
        "teaching_slot_ids": teaching_slot_ids,
        "teaching_slot_set": teaching_slot_set,
        "slot_by_id": slot_by_id,
        "overlap_map": overlap_map,
        "can_follow": can_follow,
        "teachers_by_id": teachers_by_id,
        "subjects_by_id": subjects_by_id,
        "classrooms_by_id": classrooms_by_id,
        "assignments": prepared_assignments,
        "locked_entries": valid_locked,
    }
    return None, context


def build_sessions(assignments: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Expand each assignment's remaining periods into atomic schedulable sessions of length L."""
    sessions: list[dict[str, Any]] = []
    sess_id = 0
    for a in assignments:
        rem = int(a["remainingPeriods"])
        per_sess = max(1, int(a["periodsPerSession"]))
        while rem > 0:
            length = min(per_sess, rem)
            sessions.append(
                {
                    "sessionId": sess_id,
                    "assignmentId": a.get("id", sess_id),
                    "teacherId": a["teacherId"],
                    "subjectId": a["subjectId"],
                    "classroomId": a["classroomId"],
                    "studentGroup": a["studentGroup"],
                    "normGroup": a["normGroup"],
                    "length": length,
                }
            )
            sess_id += 1
            rem -= length
    return sessions


def get_block_slots(start_slot_id: int, length: int, can_follow: dict[int, int | None]) -> list[int] | None:
    slots = [start_slot_id]
    cur = start_slot_id
    for _ in range(length - 1):
        nxt = can_follow.get(cur)
        if nxt is None:
            return None
        slots.append(nxt)
        cur = nxt
    return slots


def solve_once(
    ctx: dict[str, Any],
    sessions: list[dict[str, Any]],
    weights: dict[str, int],
    time_limit_sec: float,
    seed: int,
    previous_solutions_vars: list[dict[tuple[int, int, int], int]],
    variant_profile: int,
) -> tuple[str, list[dict[str, Any]], dict[str, int], int, dict[tuple[int, int, int], int]]:
    """
    Build and solve one CP-SAT model.
    Returns (status_str, entries, soft_metrics, objective_value, assignment_signature).
    """
    model = cp_model.CpModel()

    working_days: list[int] = ctx["working_days"]
    teaching_slots: list[dict[str, Any]] = ctx["teaching_slots"]
    teaching_slot_ids: list[int] = ctx["teaching_slot_ids"]
    overlap_map: dict[int, set[int]] = ctx["overlap_map"]
    can_follow: dict[int, int | None] = ctx["can_follow"]
    teachers_by_id: dict[int, dict[str, Any]] = ctx["teachers_by_id"]
    subjects_by_id: dict[int, dict[str, Any]] = ctx["subjects_by_id"]
    classrooms_by_id: dict[int, dict[str, Any]] = ctx["classrooms_by_id"]
    locked_entries: list[dict[str, Any]] = ctx["locked_entries"]

    slot_index_map = {sid: idx for idx, sid in enumerate(teaching_slot_ids)}
    num_slots = len(teaching_slot_ids)
    afternoon_start_idx = max(1, (num_slots + 1) // 2)

    # Precompute locked occupancy (expanded across overlapping slots)
    locked_teacher_busy: set[tuple[int, int, int]] = set()
    locked_class_busy: set[tuple[int, int, int]] = set()
    locked_group_busy: set[tuple[int, int, str]] = set()
    locked_teacher_day_slots: dict[tuple[int, int], set[int]] = defaultdict(set)
    locked_class_sub_day: dict[tuple[int, int, int], int] = defaultdict(int)
    locked_class_heavy_day: dict[tuple[int, int], int] = defaultdict(int)

    for le in locked_entries:
        d = int(le["dayOfWeek"])
        sid = int(le["timeSlotId"])
        tid = int(le["teacherId"])
        sub_id = int(le["subjectId"])
        cid = int(le["classroomId"])
        c_name = classrooms_by_id.get(cid, {}).get("name", "")
        grp = norm_group(le.get("studentGroup", ""), c_name)

        for ov in overlap_map.get(sid, {sid}):
            locked_teacher_busy.add((tid, d, ov))
            locked_class_busy.add((cid, d, ov))
            locked_group_busy.add((d, ov, grp))

        locked_teacher_day_slots[(tid, d)].add(sid)
        locked_class_sub_day[(cid, sub_id, d)] += 1
        if subjects_by_id.get(sub_id, {}).get("isHeavy"):
            locked_class_heavy_day[(cid, d)] += 1

    # Teacher unavailability lookup
    teacher_unavail_days: dict[int, set[int]] = {}
    teacher_unavail_slots: dict[int, set[tuple[int, int]]] = {}
    for tid, t in teachers_by_id.items():
        teacher_unavail_days[tid] = {int(x) for x in t.get("unavailableDays", [])}
        teacher_unavail_slots[tid] = {
            (int(x["dayOfWeek"]), int(x["timeSlotId"])) for x in t.get("unavailableSlots", [])
        }

    # Decision variables: x[(sessionId, day, startSlotId)] = BoolVar
    x: dict[tuple[int, int, int], cp_model.IntVar] = {}
    # Occupancy lists for Hard Constraints
    teacher_slot_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    class_slot_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    group_slot_vars: dict[tuple[int, int, str], list[cp_model.IntVar]] = defaultdict(list)
    # Tracking for Soft Constraints
    class_sub_day_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    class_sub_day_slot_vars: dict[tuple[int, int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    class_heavy_day_vars: dict[tuple[int, int], list[cp_model.IntVar]] = defaultdict(list)
    class_heavy_afternoon_vars: list[cp_model.IntVar] = []
    teacher_exact_slot_vars: dict[tuple[int, int, int], list[cp_model.IntVar]] = defaultdict(list)
    teacher_day_period_terms: dict[tuple[int, int], list[tuple[cp_model.IntVar, int]]] = defaultdict(list)

    for sess in sessions:
        sid_s = sess["sessionId"]
        tid = sess["teacherId"]
        sub_id = sess["subjectId"]
        cid = sess["classroomId"]
        grp = sess["normGroup"]
        length = sess["length"]
        is_heavy = bool(subjects_by_id.get(sub_id, {}).get("isHeavy", False))

        valid_vars_for_session: list[cp_model.IntVar] = []

        for d in working_days:
            if d in teacher_unavail_days.get(tid, set()):
                continue
            for start_slot in teaching_slot_ids:
                block = get_block_slots(start_slot, length, can_follow)
                if block is None:
                    continue

                # Check teacher unavailable slots and locked collisions across all slots in block
                blocked = False
                for b_slot in block:
                    if (d, b_slot) in teacher_unavail_slots.get(tid, set()):
                        blocked = True
                        break
                    if (tid, d, b_slot) in locked_teacher_busy:
                        blocked = True
                        break
                    if (cid, d, b_slot) in locked_class_busy:
                        blocked = True
                        break
                    if (d, b_slot, grp) in locked_group_busy:
                        blocked = True
                        break
                if blocked:
                    continue

                var = model.NewBoolVar(f"x_{sid_s}_{d}_{start_slot}")
                x[(sid_s, d, start_slot)] = var
                valid_vars_for_session.append(var)

                # Record occupancy across overlapping slots
                covered_overlaps: set[int] = set()
                for b_slot in block:
                    covered_overlaps.update(overlap_map.get(b_slot, {b_slot}))
                    teacher_exact_slot_vars[(tid, d, b_slot)].append(var)
                    class_sub_day_slot_vars[(cid, sub_id, d, b_slot)].append(var)
                    if is_heavy and slot_index_map[b_slot] >= afternoon_start_idx:
                        class_heavy_afternoon_vars.append(var)

                for ov in covered_overlaps:
                    teacher_slot_vars[(tid, d, ov)].append(var)
                    class_slot_vars[(cid, d, ov)].append(var)
                    group_slot_vars[(d, ov, grp)].append(var)

                class_sub_day_vars[(cid, sub_id, d)].append(var)
                if is_heavy:
                    class_heavy_day_vars[(cid, d)].append(var)
                teacher_day_period_terms[(tid, d)].append((var, length))

        # Hard Constraint 7: Every session must be scheduled exactly once
        if not valid_vars_for_session:
            return "INFEASIBLE", [], {}, 0, {}
        model.Add(sum(valid_vars_for_session) == 1)

    # Hard Constraint 1 & 8: Teacher no double-booking (including overlaps)
    for vars_list in teacher_slot_vars.values():
        if len(vars_list) > 1:
            model.Add(sum(vars_list) <= 1)

    # Hard Constraint 2 & 8: Classroom no double-booking (including overlaps)
    for vars_list in class_slot_vars.values():
        if len(vars_list) > 1:
            model.Add(sum(vars_list) <= 1)

    # Hard Constraint 3 & 8: Student group no double-booking (including overlaps)
    for vars_list in group_slot_vars.values():
        if len(vars_list) > 1:
            model.Add(sum(vars_list) <= 1)

    # Diversity cut for Multiple Solutions (ensure distinct timetables)
    if previous_solutions_vars and sessions:
        min_diff = max(2, len(sessions) // 5)
        for prev_sol in previous_solutions_vars:
            same_terms = [x[key] for key, val in prev_sol.items() if val == 1 and key in x]
            if same_terms:
                max_same = max(0, len(same_terms) - min_diff)
                model.Add(sum(same_terms) <= max_same)

    # ==================== SOFT CONSTRAINTS (WEIGHTED OPTIMIZATION) ====================
    # Slightly vary soft-constraint emphasis across variants 1, 2, 3 for genuinely distinct trade-offs
    w_spread = max(0, int(weights.get("spreadAcrossWeek", 10)))
    w_consec_sub = max(0, int(weights.get("avoidConsecutiveSameSubject", 8)))
    w_heavy = max(0, int(weights.get("balanceHeavyLight", 7)))
    w_gaps = max(0, int(weights.get("minimizeTeacherGaps", 9)))
    w_balance = max(0, int(weights.get("balanceTeacherWorkload", 8)))
    w_long_teach = max(0, int(weights.get("avoidLongConsecutiveTeaching", 7)))
    w_repeat_day = max(0, int(weights.get("avoidRepeatSubjectSameDay", 10)))
    w_free_block = max(0, int(weights.get("contiguousTeacherFreeTime", 6)))

    if variant_profile == 1:
        # Variant 2: emphasize teacher gaps & workload balance
        w_gaps = int(w_gaps * 1.4) + 2
        w_balance = int(w_balance * 1.3) + 1
    elif variant_profile == 2:
        # Variant 3: emphasize student subject spread & heavy/light balance
        w_spread = int(w_spread * 1.4) + 2
        w_heavy = int(w_heavy * 1.4) + 2

    penalty_terms: list[cp_model.LinearExpr] = []

    # Soft 1 & 7: Spread subjects across week & avoid repeating same subject on same day
    same_day_repeat_vars: list[cp_model.IntVar] = []
    all_class_sub_keys = {(s["classroomId"], s["subjectId"]) for s in sessions}
    for cid, sub_id in all_class_sub_keys:
        for d in working_days:
            vlist = class_sub_day_vars.get((cid, sub_id, d), [])
            locked_c = locked_class_sub_day.get((cid, sub_id, d), 0)
            if len(vlist) + locked_c > 1:
                excess = model.NewIntVar(0, len(vlist) + locked_c, f"rep_{cid}_{sub_id}_{d}")
                model.Add(excess >= sum(vlist) + locked_c - 1)
                same_day_repeat_vars.append(excess)
                if w_repeat_day + w_spread > 0:
                    penalty_terms.append(excess * (w_repeat_day + w_spread))

    # Soft 2: Avoid consecutive identical subjects (for 1-period sessions)
    consec_sub_vars: list[cp_model.IntVar] = []
    for cid, sub_id in all_class_sub_keys:
        for d in working_days:
            for idx in range(num_slots - 1):
                s1, s2 = teaching_slot_ids[idx], teaching_slot_ids[idx + 1]
                if can_follow.get(s1) != s2:
                    continue
                v1 = class_sub_day_slot_vars.get((cid, sub_id, d, s1), [])
                v2 = class_sub_day_slot_vars.get((cid, sub_id, d, s2), [])
                # Exclude single multi-period session covering both s1 and s2
                v1_set = set(v1)
                v2_only = [v for v in v2 if v not in v1_set]
                if v1 and v2_only:
                    both = model.NewBoolVar(f"csub_{cid}_{sub_id}_{d}_{idx}")
                    b1 = model.NewBoolVar(f"csub1_{cid}_{sub_id}_{d}_{idx}")
                    b2 = model.NewBoolVar(f"csub2_{cid}_{sub_id}_{d}_{idx}")
                    model.Add(sum(v1) >= b1)
                    model.Add(sum(v1) <= len(v1) * b1)
                    model.Add(sum(v2_only) >= b2)
                    model.Add(sum(v2_only) <= len(v2_only) * b2)
                    model.Add(both >= b1 + b2 - 1)
                    consec_sub_vars.append(both)
                    if w_consec_sub > 0:
                        penalty_terms.append(both * w_consec_sub)

    # Soft 3: Balance heavy vs light subjects (max 2 heavy per day per class + prefer morning)
    heavy_penalty_vars: list[cp_model.IntVar] = []
    active_class_ids = {s["classroomId"] for s in sessions}
    for cid in active_class_ids:
        for d in working_days:
            vlist = class_heavy_day_vars.get((cid, d), [])
            locked_h = locked_class_heavy_day.get((cid, d), 0)
            if len(vlist) + locked_h > 2:
                ex = model.NewIntVar(0, len(vlist) + locked_h, f"hvy_{cid}_{d}")
                model.Add(ex >= sum(vlist) + locked_h - 2)
                heavy_penalty_vars.append(ex)
                if w_heavy > 0:
                    penalty_terms.append(ex * (w_heavy * 2))
    if w_heavy > 0 and class_heavy_afternoon_vars:
        penalty_terms.append(sum(class_heavy_afternoon_vars) * max(1, w_heavy // 2))

    # Soft 4, 5, 6, 8: Teacher gaps, workload balance, long consecutive teaching, fragmented free time
    active_teacher_ids = sorted({s["teacherId"] for s in sessions})
    gap_vars: list[cp_model.IntVar] = []
    long_consec_vars: list[cp_model.IntVar] = []
    balance_vars: list[cp_model.IntVar] = []
    fragmented_free_vars: list[cp_model.IntVar] = []

    for tid in active_teacher_ids:
        daily_load_vars: list[cp_model.IntVar] = []
        avail_days_for_t = [d for d in working_days if d not in teacher_unavail_days.get(tid, set())]

        for d in avail_days_for_t:
            # Build teaching indicator t_teach[idx] for each slot idx on day d
            t_teach: list[cp_model.IntVar] = []
            locked_slots = locked_teacher_day_slots.get((tid, d), set())
            for idx, sid in enumerate(teaching_slot_ids):
                v = model.NewBoolVar(f"tt_{tid}_{d}_{idx}")
                if sid in locked_slots:
                    model.Add(v == 1)
                else:
                    vlist = teacher_exact_slot_vars.get((tid, d, sid), [])
                    if vlist:
                        model.Add(v == sum(vlist))
                    else:
                        model.Add(v == 0)
                t_teach.append(v)

            day_load = model.NewIntVar(0, num_slots, f"tload_{tid}_{d}")
            model.Add(day_load == sum(t_teach))
            daily_load_vars.append(day_load)

            # Soft 6: Avoid > 3 consecutive teaching periods
            if num_slots >= 4:
                for idx in range(num_slots - 3):
                    # Check if 4 slots are contiguous (or same half-day)
                    over = model.NewBoolVar(f"long_{tid}_{d}_{idx}")
                    model.Add(t_teach[idx] + t_teach[idx + 1] + t_teach[idx + 2] + t_teach[idx + 3] - 3 <= over)
                    long_consec_vars.append(over)
                    if w_long_teach > 0:
                        penalty_terms.append(over * w_long_teach)

            # Soft 4 & 8: Teacher idle gaps (1-0-1 pattern) & fragmented single free slot
            if num_slots >= 3:
                for idx in range(1, num_slots - 1):
                    # Single idle slot sandwiched between teaching slots
                    sandwiched = model.NewBoolVar(f"gap_{tid}_{d}_{idx}")
                    model.Add(t_teach[idx - 1] + (1 - t_teach[idx]) + t_teach[idx + 1] - 2 <= sandwiched)
                    gap_vars.append(sandwiched)
                    fragmented_free_vars.append(sandwiched)
                    if w_gaps + w_free_block > 0:
                        penalty_terms.append(sandwiched * (w_gaps + w_free_block))

                # Also detect wider gaps: taught before idx AND taught after idx while free at idx
                if num_slots >= 4:
                    prefix_any = [model.NewBoolVar(f"pre_{tid}_{d}_{i}") for i in range(num_slots)]
                    suffix_any = [model.NewBoolVar(f"suf_{tid}_{d}_{i}") for i in range(num_slots)]
                    model.Add(prefix_any[0] == t_teach[0])
                    for i in range(1, num_slots):
                        model.AddMaxEquality(prefix_any[i], [prefix_any[i - 1], t_teach[i]])
                    model.Add(suffix_any[num_slots - 1] == t_teach[num_slots - 1])
                    for i in range(num_slots - 2, -1, -1):
                        model.AddMaxEquality(suffix_any[i], [suffix_any[i + 1], t_teach[i]])
                    for i in range(1, num_slots - 1):
                        wide_gap = model.NewBoolVar(f"wgap_{tid}_{d}_{i}")
                        model.Add(prefix_any[i - 1] + (1 - t_teach[i]) + suffix_any[i + 1] - 2 <= wide_gap)
                        gap_vars.append(wide_gap)
                        if w_gaps > 0:
                            penalty_terms.append(wide_gap * max(1, w_gaps // 2))

        # Soft 5: Balance daily workload across teacher's available days (minimize max - min)
        if len(daily_load_vars) >= 2:
            max_load = model.NewIntVar(0, num_slots, f"tmax_{tid}")
            min_load = model.NewIntVar(0, num_slots, f"tmin_{tid}")
            model.AddMaxEquality(max_load, daily_load_vars)
            model.AddMinEquality(min_load, daily_load_vars)
            spread = model.NewIntVar(0, num_slots, f"tspr_{tid}")
            model.Add(spread == max_load - min_load)
            balance_vars.append(spread)
            if w_balance > 0:
                penalty_terms.append(spread * w_balance)

    if penalty_terms:
        model.Minimize(sum(penalty_terms))

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(2.0, float(time_limit_sec))
    solver.parameters.num_search_workers = 8
    solver.parameters.random_seed = int(seed)

    status = solver.Solve(model)
    status_name = solver.StatusName(status)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return status_name, [], {}, 0, {}

    # Extract scheduled entries (locked + newly generated)
    entries: list[dict[str, Any]] = []
    for le in locked_entries:
        entries.append(
            {
                "dayOfWeek": int(le["dayOfWeek"]),
                "timeSlotId": int(le["timeSlotId"]),
                "teacherId": int(le["teacherId"]),
                "subjectId": int(le["subjectId"]),
                "classroomId": int(le["classroomId"]),
                "studentGroup": (le.get("studentGroup") or "").strip(),
                "roomOverride": (le.get("roomOverride") or "").strip(),
                "notes": (le.get("notes") or "").strip(),
                "isLocked": True,
            }
        )

    sol_sig: dict[tuple[int, int, int], int] = {}
    for sess in sessions:
        sid_s = sess["sessionId"]
        length = sess["length"]
        for d in working_days:
            for start_slot in teaching_slot_ids:
                key = (sid_s, d, start_slot)
                var = x.get(key)
                if var is not None and solver.Value(var) == 1:
                    sol_sig[key] = 1
                    block = get_block_slots(start_slot, length, can_follow) or [start_slot]
                    for b_slot in block:
                        entries.append(
                            {
                                "dayOfWeek": d,
                                "timeSlotId": b_slot,
                                "teacherId": sess["teacherId"],
                                "subjectId": sess["subjectId"],
                                "classroomId": sess["classroomId"],
                                "studentGroup": sess["studentGroup"],
                                "roomOverride": "",
                                "notes": "",
                                "isLocked": False,
                            }
                        )

    soft_metrics = {
        "sameDayRepeatPenalty": int(sum(solver.Value(v) for v in same_day_repeat_vars)),
        "consecutiveSubjectPenalty": int(sum(solver.Value(v) for v in consec_sub_vars)),
        "heavyLightPenalty": int(
            sum(solver.Value(v) for v in heavy_penalty_vars)
            + sum(solver.Value(v) for v in class_heavy_afternoon_vars)
        ),
        "teacherGapPenalty": int(sum(solver.Value(v) for v in gap_vars)),
        "workloadBalancePenalty": int(sum(solver.Value(v) for v in balance_vars)),
        "longConsecutivePenalty": int(sum(solver.Value(v) for v in long_consec_vars)),
        "fragmentedFreePenalty": int(sum(solver.Value(v) for v in fragmented_free_vars)),
    }
    obj_val = int(round(solver.ObjectiveValue())) if penalty_terms else 0

    return status_name, entries, soft_metrics, obj_val, sol_sig


def compute_fitness_score(soft_metrics: dict[str, int], total_periods: int) -> float:
    """Convert raw soft penalties into an intuitive 0-100 quality score."""
    denom = max(10, total_periods)
    weighted_pen = (
        soft_metrics.get("sameDayRepeatPenalty", 0) * 3.0
        + soft_metrics.get("consecutiveSubjectPenalty", 0) * 2.0
        + soft_metrics.get("heavyLightPenalty", 0) * 1.2
        + soft_metrics.get("teacherGapPenalty", 0) * 1.5
        + soft_metrics.get("workloadBalancePenalty", 0) * 1.5
        + soft_metrics.get("longConsecutivePenalty", 0) * 2.5
        + soft_metrics.get("fragmentedFreePenalty", 0) * 1.0
    )
    score = 100.0 - (weighted_pen / denom) * 35.0
    return round(max(10.0, min(100.0, score)), 1)


def diagnose_infeasibility(ctx: dict[str, Any], sessions: list[dict[str, Any]]) -> dict[str, Any]:
    """
    When CP-SAT reports INFEASIBLE despite passing simple capacity checks,
    identify tight teachers, tight classrooms, or conflicting availability windows.
    """
    working_days = ctx["working_days"]
    teaching_slot_ids = ctx["teaching_slot_ids"]
    teachers_by_id = ctx["teachers_by_id"]
    subjects_by_id = ctx["subjects_by_id"]
    classrooms_by_id = ctx["classrooms_by_id"]
    assignments = ctx["assignments"]
    locked_entries = ctx["locked_entries"]

    reasons = [
        "ไม่พบตารางเรียนที่ปฏิบัติตามเงื่อนไขบังคับ (Hard Constraints) ทั้งหมดได้พร้อมกัน"
    ]
    constrained_teachers = []
    unschedulable_subjects = []
    suggestions = [
        "ตรวจสอบวัน/คาบไม่สะดวกสอนของครูที่มีภาระสอนสูง",
        "ปลดล็อกคาบบางส่วนที่ล็อกไว้เพื่อให้ระบบจัดวางได้ยืดหยุ่นขึ้น",
        "เพิ่มจำนวนคาบเรียนต่อวัน หรือกระจายภาระสอนให้ครูท่านอื่น",
    ]

    # Identify teachers with high utilization (> 75% of their available slots)
    locked_by_t = defaultdict(int)
    for le in locked_entries:
        locked_by_t[int(le["teacherId"])] += 1

    req_by_t = defaultdict(int)
    for a in assignments:
        req_by_t[int(a["teacherId"])] += max(int(a["periodsPerWeek"]), int(a["lockedCount"]))

    for tid, req in req_by_t.items():
        t = teachers_by_id[tid]
        unavail_days = set(int(x) for x in t.get("unavailableDays", []))
        unavail_slots = {(int(x["dayOfWeek"]), int(x["timeSlotId"])) for x in t.get("unavailableSlots", [])}
        avail = sum(
            1
            for d in working_days
            if d not in unavail_days
            for sid in teaching_slot_ids
            if (d, sid) not in unavail_slots
        )
        cap = min(int(t.get("maxPeriodsPerWeek", 20)), avail)
        if cap > 0 and req / cap >= 0.75:
            constrained_teachers.append(
                {
                    "teacherId": tid,
                    "teacherName": t["name"],
                    "requiredPeriods": req,
                    "availablePeriods": cap,
                    "maxPeriodsPerWeek": int(t.get("maxPeriodsPerWeek", 20)),
                    "reason": f"ตารางแน่นมาก ({req}/{cap} คาบว่าง) หรือวัน/คาบไม่สะดวกทับซ้อนกับห้องที่ต้องสอน",
                }
            )

    # Identify multi-period or high-period subjects
    for a in assignments:
        if int(a["remainingPeriods"]) > 0 and int(a["periodsPerSession"]) > 1:
            sub = subjects_by_id[a["subjectId"]]
            cls = classrooms_by_id[a["classroomId"]]
            t = teachers_by_id[a["teacherId"]]
            unschedulable_subjects.append(
                {
                    "subjectId": sub["id"],
                    "subjectName": sub["name"],
                    "classroomName": cls["name"],
                    "teacherName": t["name"],
                    "requiredPeriods": int(a["periodsPerWeek"]),
                    "missingPeriods": int(a["remainingPeriods"]),
                    "reason": f"ต้องการจัดต่อเนื่อง {a['periodsPerSession']} คาบต่อครั้ง อาจชนกับคาบล็อกหรือเวลาไม่สะดวกของครู",
                }
            )

    return build_diagnostics(reasons, constrained_teachers, unschedulable_subjects, 0, suggestions)


def main() -> None:
    t0 = time.perf_counter()
    try:
        raw_input = sys.stdin.read()
        if not raw_input.strip():
            raise ValueError("ไม่ได้รับข้อมูลนำเข้า (empty stdin)")
        data = json.loads(raw_input)
    except Exception as exc:
        out = {
            "status": "error",
            "message": f"ไม่สามารถอ่านข้อมูลนำเข้าได้: {exc}",
            "elapsedMs": int((time.perf_counter() - t0) * 1000),
            "solutions": [],
        }
        sys.stdout.write(json.dumps(out, ensure_ascii=False))
        sys.stdout.flush()
        return

    emit_progress(5, "validating", "กำลังตรวจสอบข้อมูลพื้นฐานและเงื่อนไขบังคับ...")
    err_diag, ctx = preflight_validate(data)
    if err_diag is not None:
        out = {
            "status": "infeasible",
            "message": err_diag["reasons"][0] if err_diag["reasons"] else "ไม่สามารถจัดตารางเรียนได้",
            "elapsedMs": int((time.perf_counter() - t0) * 1000),
            "stats": {
                "totalClassrooms": len(data.get("classrooms", [])),
                "totalTeachers": len(data.get("teachers", [])),
                "totalAssignments": len(data.get("assignments", [])),
                "totalRequiredPeriods": sum(int(a.get("periodsPerWeek", 0)) for a in data.get("assignments", [])),
                "lockedPeriods": len(data.get("lockedEntries", [])),
                "teachingSlotsPerWeek": 0,
            },
            "solutions": [],
            "diagnostics": err_diag,
        }
        sys.stdout.write(json.dumps(out, ensure_ascii=False))
        sys.stdout.flush()
        return

    options = data.get("options", {})
    mode = str(options.get("mode", "generate"))
    num_solutions = max(1, min(3, int(options.get("numSolutions", 3))))
    base_time_limit = float(options.get("timeLimitSeconds", 30 if mode == "optimize" else 15))
    base_seed = int(options.get("randomSeed", int(time.time()) % 100000))
    weights = options.get("weights", {})

    sessions = build_sessions(ctx["assignments"])
    total_required = sum(max(int(a["periodsPerWeek"]), int(a["lockedCount"])) for a in ctx["assignments"])
    stats = {
        "totalClassrooms": len({a["classroomId"] for a in ctx["assignments"]}),
        "totalTeachers": len({a["teacherId"] for a in ctx["assignments"]}),
        "totalAssignments": len(ctx["assignments"]),
        "totalRequiredPeriods": total_required,
        "lockedPeriods": len(ctx["locked_entries"]),
        "teachingSlotsPerWeek": len(ctx["working_days"]) * len(ctx["teaching_slots"]),
    }

    variant_labels = [
        "ตารางแบบที่ 1 (สมดุลภาพรวม)",
        "ตารางแบบที่ 2 (เน้นลดคาบว่างและสมดุลงานครู)",
        "ตารางแบบที่ 3 (เน้นกระจายวิชาและสมดุลวิชาหนัก-เบา)",
    ]

    solutions: list[dict[str, Any]] = []
    prev_sigs: list[dict[tuple[int, int, int], int]] = []
    per_run_limit = max(3.0, base_time_limit / num_solutions)

    for v_idx in range(num_solutions):
        pct = 15 + int((v_idx / num_solutions) * 75)
        emit_progress(
            pct,
            "solving",
            f"กำลังคำนวณด้วย Google OR-Tools CP-SAT ({variant_labels[v_idx]})...",
        )
        status_name, entries, soft_metrics, obj_val, sig = solve_once(
            ctx=ctx,
            sessions=sessions,
            weights=weights,
            time_limit_sec=per_run_limit,
            seed=base_seed + v_idx * 97,
            previous_solutions_vars=prev_sigs,
            variant_profile=v_idx,
        )

        if not entries:
            if v_idx == 0:
                # Even the very first solution is infeasible!
                diag = diagnose_infeasibility(ctx, sessions)
                out = {
                    "status": "infeasible",
                    "message": diag["reasons"][0],
                    "elapsedMs": int((time.perf_counter() - t0) * 1000),
                    "stats": stats,
                    "solutions": [],
                    "diagnostics": diag,
                }
                sys.stdout.write(json.dumps(out, ensure_ascii=False))
                sys.stdout.flush()
                return
            # Could not find another distinct solution; stop searching further variants
            break

        prev_sigs.append(sig)
        fitness = compute_fitness_score(soft_metrics, total_required)
        solutions.append(
            {
                "index": v_idx + 1,
                "label": variant_labels[v_idx],
                "fitnessScore": fitness,
                "solverStatus": status_name,
                "objectiveValue": obj_val,
                "softMetrics": soft_metrics,
                "entries": entries,
            }
        )

    # Sort solutions by highest fitnessScore first (keeping original labels clear)
    solutions.sort(key=lambda s: s["fitnessScore"], reverse=True)
    for i, s in enumerate(solutions):
        s["index"] = i + 1

    emit_progress(95, "verifying", "คำนวณเสร็จสิ้น กำลังส่งผลลัพธ์กลับไปตรวจสอบเงื่อนไข...")
    out = {
        "status": "ok",
        "message": f"จัดตารางเรียนสำเร็จ ({len(solutions)} รูปแบบ)",
        "elapsedMs": int((time.perf_counter() - t0) * 1000),
        "stats": stats,
        "solutions": solutions,
        "diagnostics": None,
    }
    sys.stdout.write(json.dumps(out, ensure_ascii=False))
    sys.stdout.flush()


if __name__ == "__main__":
    main()
