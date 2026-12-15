'use client';

import React from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  GripVertical,
  User,
  GraduationCap,
  MapPin,
  Plus,
  Trash2,
  Ban,
  CheckCircle2,
  Copy,
  Lock,
  Unlock,
} from 'lucide-react';
import type { TimetableEntry } from '@/types/timetable';

export interface EntryDragData {
  source: 'entry';
  entry: TimetableEntry;
}

interface DraggableEntryCardProps {
  entry: TimetableEntry;
  viewMode: 'classroom' | 'teacher' | 'all';
  isConflictEntry: boolean;
  isDimmed: boolean;
  isSpotlit: boolean;
  copyMode: boolean;
  onEdit: (entry: TimetableEntry) => void;
  onQuickDelete: (entry: TimetableEntry) => void;
  onToggleLock?: (entry: TimetableEntry) => void;
}

export function DraggableEntryCard({
  entry,
  viewMode,
  isConflictEntry,
  isDimmed,
  isSpotlit,
  copyMode,
  onEdit,
  onQuickDelete,
  onToggleLock,
}: DraggableEntryCardProps) {
  const dragData: EntryDragData = { source: 'entry', entry };
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `timetable-entry-${entry.id}`,
    data: dragData,
  });

  const accentColor = isConflictEntry ? '#dc2626' : entry.subjectColor || '#2563eb';
  const roomLabel = entry.roomOverride || entry.roomNumber;
  const style: React.CSSProperties = {
    ...(transform ? { transform: CSS.Translate.toString(transform) } : {}),
    ...(isConflictEntry ? {} : { backgroundColor: `${accentColor}0E` }),
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation();
        onEdit(entry);
      }}
      title={
        copyMode
          ? 'โหมดคัดลอก: ลากไปวางอีกช่องเพื่อทำสำเนา'
          : 'คลิกเพื่อแก้ไข • ลากเพื่อย้าย/สลับคาบ • ลากลงถังขยะเพื่อลบ'
      }
      className={`group/card relative flex h-full min-h-[70px] cursor-grab gap-1.5 overflow-hidden rounded-lg border p-1.5 text-left transition-all duration-150 select-none active:cursor-grabbing ${
        isDragging
          ? 'opacity-35 shadow-none'
          : isConflictEntry
            ? 'border-red-300 bg-red-50/80 ring-1 ring-red-400'
            : isSpotlit
              ? 'scale-[1.01] border-blue-400 shadow-md ring-2 ring-blue-300/60'
              : 'border-slate-200/75 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-md'
      } ${isDimmed ? 'opacity-25' : 'opacity-100'}`}
    >
      {/* Left accent bar */}
      <div className="w-1 shrink-0 rounded-full" style={{ backgroundColor: accentColor }} />

      <div className="flex min-w-0 flex-1 flex-col justify-between">
        <div>
          <div className="flex items-start justify-between gap-0.5">
            <span className="line-clamp-1 text-[11px] font-bold leading-snug text-slate-900">
              {entry.subjectShortName || entry.subjectName}
            </span>
            <div className="no-print flex shrink-0 items-center gap-0.5">
              {isConflictEntry ? (
                <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
              ) : (
                <>
                  {copyMode && <Copy className="h-3 w-3 text-blue-500" />}
                  {onToggleLock && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLock(entry);
                      }}
                      className={`rounded p-0.5 transition ${
                        entry.isLocked
                          ? 'bg-amber-100 text-amber-700 opacity-100 hover:bg-amber-200'
                          : 'text-slate-400 opacity-0 hover:bg-amber-100 hover:text-amber-700 group-hover/card:opacity-100'
                      }`}
                      title={entry.isLocked ? 'คาบนี้ถูกล็อกไว้ (คลิกเพื่อปลดล็อก)' : 'ล็อกคาบนี้ไม่ให้ถูกเปลี่ยนเมื่อจัดตารางอัตโนมัติ'}
                    >
                      {entry.isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickDelete(entry);
                    }}
                    className="rounded p-0.5 text-slate-400 opacity-0 transition hover:bg-rose-100 hover:text-rose-600 group-hover/card:opacity-100"
                    title="ลบคาบนี้"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                  <GripVertical className="h-3.5 w-3.5 text-slate-400 opacity-0 transition group-hover/card:opacity-80" />
                </>
              )}
            </div>
          </div>

          {entry.subjectCode && (
            <span
              className="mt-0.5 inline-block font-mono text-[10px] font-semibold tracking-tight"
              style={{ color: accentColor }}
            >
              {entry.subjectCode}
            </span>
          )}
        </div>

        {/* Bottom metadata */}
        <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
          {viewMode === 'classroom' && (
            <>
              <span className="flex min-w-0 items-center gap-1 font-medium text-slate-700">
                <User className="h-3 w-3 shrink-0 text-slate-400" />
                <span className="truncate">{entry.teacherName}</span>
              </span>
              {roomLabel && (
                <span className="shrink-0 rounded-md bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200/70">
                  {roomLabel}
                </span>
              )}
            </>
          )}

          {viewMode === 'teacher' && (
            <>
              <span className="inline-flex items-center gap-1 rounded-md bg-white/95 px-1.5 py-0.5 text-[10.5px] font-bold text-blue-700 ring-1 ring-blue-200/70">
                <GraduationCap className="h-3 w-3 shrink-0" />
                {entry.classroomName}
              </span>
              {roomLabel && (
                <span className="flex items-center gap-0.5 text-[10px] font-medium text-slate-500">
                  <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                  {roomLabel}
                </span>
              )}
            </>
          )}

          {viewMode === 'all' && (
            <div className="w-full space-y-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="rounded bg-white/95 px-1.5 py-0.2 text-[10px] font-bold text-blue-700 ring-1 ring-blue-200/70">
                  {entry.classroomName}
                </span>
                {roomLabel && <span className="text-[10px] text-slate-500">ห้อง {roomLabel}</span>}
              </div>
              <div className="flex items-center gap-1 text-slate-700">
                <User className="h-3 w-3 shrink-0 text-slate-400" />
                <span className="truncate font-medium">{entry.teacherName}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface DroppableGridCellProps {
  dayId: number;
  slotId: number;
  isDraggingAny: boolean;
  isConflictCell: boolean;
  dropAvailability: 'idle' | 'valid' | 'blocked';
  blockedReason?: string;
  hasEntries: boolean;
  onAddClick: () => void;
  children: React.ReactNode;
}

export function DroppableGridCell({
  dayId,
  slotId,
  isDraggingAny,
  isConflictCell,
  dropAvailability,
  blockedReason,
  hasEntries,
  onAddClick,
  children,
}: DroppableGridCellProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `cell-${dayId}-${slotId}`,
    data: { dayId, slotId },
  });

  let cellClass = 'bg-white';
  if (isConflictCell) {
    cellClass = 'bg-red-50/90 ring-2 ring-inset ring-red-500';
  } else if (isDraggingAny) {
    if (dropAvailability === 'blocked') {
      cellClass = isOver
        ? 'bg-rose-100/90 ring-2 ring-inset ring-rose-500'
        : 'bg-rose-50/45';
    } else if (dropAvailability === 'valid') {
      cellClass = isOver
        ? 'bg-emerald-100/80 ring-2 ring-inset ring-emerald-500'
        : 'bg-emerald-50/30';
    }
  }

  return (
    <td
      ref={setNodeRef}
      title={isDraggingAny && dropAvailability === 'blocked' ? blockedReason : undefined}
      className={`relative h-[82px] border-r border-slate-100 p-1 align-top transition-all last:border-r-0 ${cellClass}`}
    >
      <div className="flex h-full flex-col gap-1">
        {children}

        {!hasEntries && !isDraggingAny && (
          <button
            type="button"
            onClick={onAddClick}
            className="no-print group/add flex h-full min-h-[70px] w-full flex-col items-center justify-center rounded-lg border border-dashed border-transparent text-slate-300 transition-all hover:border-blue-300 hover:bg-blue-50/40 hover:text-blue-600"
          >
            <Plus className="h-3.5 w-3.5 opacity-0 transition group-hover/add:scale-110 group-hover/add:opacity-100" />
            <span className="mt-0.5 text-[10px] font-semibold opacity-0 transition group-hover/add:opacity-100">
              เพิ่มคาบ
            </span>
          </button>
        )}

        {/* Real-time Drop Status Indicator while dragging */}
        {!hasEntries && isDraggingAny && (
          <div
            className={`flex h-full min-h-[86px] w-full flex-col items-center justify-center rounded-xl border border-dashed px-1 text-center text-[10.5px] font-semibold transition-all ${
              dropAvailability === 'blocked'
                ? 'border-rose-300 text-rose-500'
                : isOver
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                  : 'border-emerald-300/70 text-emerald-600/70'
            }`}
          >
            {dropAvailability === 'blocked' ? (
              <>
                <Ban className="h-4 w-4" />
                <span className="mt-0.5 line-clamp-1">วางไม่ได้</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span className="mt-0.5">{isOver ? 'ปล่อยเพื่อวาง' : 'ว่าง'}</span>
              </>
            )}
          </div>
        )}
      </div>
    </td>
  );
}

export function TrashDropZone({ visible }: { visible: boolean }) {
  const { setNodeRef, isOver } = useDroppable({
    id: 'trash-dropzone',
    data: { isTrash: true },
  });

  if (!visible) return null;

  return (
    <div
      ref={setNodeRef}
      className={`no-print flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-3 text-sm font-semibold transition-all ${
        isOver
          ? 'scale-[1.01] border-rose-500 bg-rose-100 text-rose-800 shadow-md'
          : 'border-rose-300 bg-rose-50/70 text-rose-600'
      }`}
    >
      <Trash2 className={`h-4 w-4 ${isOver ? 'animate-bounce' : ''}`} />
      <span>{isOver ? 'ปล่อยเพื่อลบคาบสอนนี้ออกจากตาราง' : 'ลากการ์ดมาวางที่นี่เพื่อลบออกจากตาราง'}</span>
    </div>
  );
}
