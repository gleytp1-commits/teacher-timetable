'use client';

import React from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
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

  const accentColor = isConflictEntry ? '#FF3B30' : entry.subjectColor || '#007AFF';
  const roomLabel = entry.roomOverride?.trim() || '';

  const cardStyle: React.CSSProperties = {
    ...(transform ? { transform: CSS.Translate.toString(transform) } : {}),
    background: isConflictEntry
      ? 'color-mix(in srgb, #FF3B30 14%, var(--ios-surface))'
      : `color-mix(in srgb, ${accentColor} 13%, var(--ios-surface))`,
    borderColor: isConflictEntry
      ? 'rgba(255, 59, 48, 0.55)'
      : isSpotlit
        ? accentColor
        : `color-mix(in srgb, ${accentColor} 28%, var(--ios-border))`,
    ...(isSpotlit
      ? { boxShadow: `0 0 0 2px color-mix(in srgb, ${accentColor} 35%, transparent)` }
      : {}),
  };

  return (
    <div
      ref={setNodeRef}
      style={cardStyle}
      {...listeners}
      {...attributes}
      onClick={(e) => {
        e.stopPropagation();
        onEdit(entry);
      }}
      title={
        copyMode
          ? 'โหมดคัดลอก: ลากไปวางอีกช่องเพื่อทำสำเนา'
          : `${entry.subjectName}${entry.teacherName ? ` • ${entry.teacherName}` : ''}${entry.classroomName ? ` (${entry.classroomName})` : ''} — คลิกเพื่อแก้ไข หรือลากเพื่อย้าย`
      }
      className={`lesson-card group/card relative flex h-full min-h-[72px] cursor-grab items-stretch gap-2 overflow-hidden rounded-[12px] border px-2.5 py-2 text-left transition-[opacity,box-shadow] duration-150 select-none active:cursor-grabbing ${
        isDragging
          ? 'opacity-30 shadow-none'
          : 'hover:-translate-y-[1px] hover:shadow-md'
      } ${isDimmed ? 'opacity-20 grayscale-[40%]' : 'opacity-100'}`}
    >
      {/* Crisp Apple-Calendar style Left Accent Bar */}
      <div
        className="w-[3.5px] shrink-0 rounded-full"
        style={{ backgroundColor: accentColor }}
      />

      {/* Minimal Floating Top-Right Actions (only visible on hover, or when locked/conflict) */}
      <div className="lesson-tools no-print absolute right-1.5 top-1.5 z-10 flex items-center gap-0.5">
        {isConflictEntry ? (
          <span
            className="inline-flex h-5 w-5 items-center justify-center rounded-full text-white shadow-xs"
            style={{ background: '#FF3B30' }}
            title="คาบนี้มีข้อมูลชนกัน"
          >
            <AlertTriangle className="h-3 w-3" />
          </span>
        ) : (
          <>
            {copyMode && (
              <span
                className="inline-flex h-5 w-5 items-center justify-center rounded-full shadow-xs"
                style={{ background: 'var(--ios-surface)', color: 'var(--ios-blue)' }}
              >
                <Copy className="h-2.5 w-2.5" />
              </span>
            )}
            <div
              className={`flex items-center gap-0.5 rounded-full border p-0.5 shadow-sm backdrop-blur-md transition-opacity duration-150 ${
                entry.isLocked
                  ? 'opacity-100'
                  : 'pointer-events-none opacity-0 group-hover/card:pointer-events-auto group-hover/card:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100'
              }`}
              style={{
                background: 'var(--ios-glass)',
                borderColor: 'var(--ios-border)',
              }}
            >
              {onToggleLock && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLock(entry);
                  }}
                  className="flex h-5 w-5 items-center justify-center rounded-full transition"
                  style={
                    entry.isLocked
                      ? { background: 'rgba(255, 149, 0, 0.2)', color: '#FF9500' }
                      : { color: 'var(--ios-label-2)' }
                  }
                  title={
                    entry.isLocked
                      ? 'คาบนี้ถูกล็อกไว้ (คลิกเพื่อปลดล็อก)'
                      : 'ล็อกคาบนี้ไม่ให้ถูกเปลี่ยนเมื่อจัดตารางอัตโนมัติ'
                  }
                >
                  {entry.isLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
                </button>
              )}
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickDelete(entry);
                }}
                className={`flex h-5 w-5 items-center justify-center rounded-full transition hover:bg-[#FF3B30]/15 hover:text-[#FF3B30] ${
                  entry.isLocked ? 'hidden group-hover/card:flex' : 'flex'
                }`}
                style={{ color: 'var(--ios-label-2)' }}
                title="ลบคาบนี้"
              >
                <Trash2 className="h-2.5 w-2.5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Main Readable Content */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
        {/* Subject Title — Clear, Bold, Easy to Scan */}
        <p
          className={`line-clamp-2 text-[12.5px] font-bold leading-[1.3] tracking-[-0.01em] ${
            entry.isLocked || isConflictEntry ? 'pr-6' : 'pr-1'
          }`}
          style={{ color: 'var(--ios-label)' }}
        >
          {entry.subjectName || entry.subjectShortName}
        </p>

        {/* Clean Single-Row Footer Metadata */}
        <div className="flex items-center justify-between gap-1.5 text-[11px]">
          {viewMode === 'classroom' && (
            <>
              <span
                className="inline-flex min-w-0 items-center gap-1 font-medium"
                style={{ color: 'var(--ios-label-2)' }}
              >
                <User className="h-3 w-3 shrink-0 opacity-80" style={{ color: accentColor }} />
                <span className="truncate">{entry.teacherName}</span>
              </span>
              {roomLabel && (
                <span
                  className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{
                    background: `color-mix(in srgb, ${accentColor} 18%, var(--ios-surface))`,
                    color: `color-mix(in srgb, ${accentColor} 55%, var(--ios-label))`,
                  }}
                >
                  {roomLabel}
                </span>
              )}
            </>
          )}

          {viewMode === 'teacher' && (
            <>
              <span
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold"
                style={{
                  background: `color-mix(in srgb, ${accentColor} 18%, var(--ios-surface))`,
                  color: `color-mix(in srgb, ${accentColor} 55%, var(--ios-label))`,
                }}
              >
                <GraduationCap className="h-3 w-3 shrink-0" />
                {entry.classroomName}
              </span>
              {roomLabel && (
                <span
                  className="flex min-w-0 items-center gap-0.5 truncate text-[10px] font-medium"
                  style={{ color: 'var(--ios-label-2)' }}
                >
                  <MapPin className="h-2.5 w-2.5 shrink-0 opacity-70" />
                  <span className="truncate">{roomLabel}</span>
                </span>
              )}
            </>
          )}

          {viewMode === 'all' && (
            <div className="flex w-full items-center justify-between gap-1.5">
              <span
                className="shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                style={{
                  background: `color-mix(in srgb, ${accentColor} 18%, var(--ios-surface))`,
                  color: `color-mix(in srgb, ${accentColor} 55%, var(--ios-label))`,
                }}
              >
                {entry.classroomName}
              </span>
              <span
                className="truncate text-[10.5px] font-medium"
                style={{ color: 'var(--ios-label-2)' }}
              >
                {entry.teacherName}
              </span>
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

  let cellStyle: React.CSSProperties = {
    background: 'var(--ios-surface)',
    borderColor: 'var(--ios-border)',
  };

  if (isConflictCell) {
    cellStyle = {
      background: 'rgba(255, 59, 48, 0.14)',
      borderColor: 'var(--ios-border)',
      boxShadow: 'inset 0 0 0 2px #FF3B30',
    };
  } else if (isDraggingAny) {
    if (dropAvailability === 'blocked') {
      cellStyle = {
        background: isOver ? 'rgba(255, 59, 48, 0.18)' : 'rgba(255, 59, 48, 0.06)',
        borderColor: 'var(--ios-border)',
        ...(isOver ? { boxShadow: 'inset 0 0 0 2px #FF3B30' } : {}),
      };
    } else if (dropAvailability === 'valid') {
      cellStyle = {
        background: isOver ? 'rgba(52, 199, 89, 0.18)' : 'rgba(52, 199, 89, 0.06)',
        borderColor: 'var(--ios-border)',
        ...(isOver ? { boxShadow: 'inset 0 0 0 2px #34C759' } : {}),
      };
    }
  }

  return (
    <td
      ref={setNodeRef}
      style={cellStyle}
      title={isDraggingAny && dropAvailability === 'blocked' ? blockedReason : undefined}
      className="relative h-[84px] border-r p-1.5 align-top transition-all last:border-r-0"
    >
      <div className="flex h-full flex-col gap-1">
        {children}

        {!hasEntries && !isDraggingAny && (
          <button
            type="button"
            aria-label="เพิ่มคาบ" onClick={onAddClick}
            className="empty-lesson no-print group/add flex h-full min-h-[72px] w-full flex-col items-center justify-center rounded-[12px] border border-dashed border-transparent transition-all hover:border-[#007AFF]/50 hover:bg-[#007AFF]/[0.07]"
            style={{ color: 'var(--ios-blue)' }}
          >
            <Plus className="h-4 w-4 opacity-0 transition-all duration-150 group-hover/add:scale-110 group-hover/add:opacity-100" />
            <span className="mt-0.5 text-[10px] font-semibold opacity-0 transition-all duration-150 group-hover/add:opacity-100">
              เพิ่มคาบ
            </span>
          </button>
        )}

        {/* Real-time Drop Status Indicator while dragging */}
        {!hasEntries && isDraggingAny && (
          <div
            className="flex h-full min-h-[72px] w-full flex-col items-center justify-center rounded-[12px] border border-dashed px-1 text-center text-[10.5px] font-semibold transition-all"
            style={
              dropAvailability === 'blocked'
                ? { borderColor: 'rgba(255, 59, 48, 0.5)', color: '#FF3B30' }
                : isOver
                  ? {
                      borderColor: '#34C759',
                      background: 'rgba(52, 199, 89, 0.14)',
                      color: '#34C759',
                    }
                  : { borderColor: 'rgba(52, 199, 89, 0.45)', color: 'rgba(52, 199, 89, 0.85)' }
            }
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
      className={`planner-trash no-print flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-3 text-sm font-semibold transition-all ${
        isOver ? 'scale-[1.01] shadow-md' : ''
      }`}
      style={{
        borderColor: isOver ? '#FF3B30' : 'rgba(255, 59, 48, 0.5)',
        background: isOver ? 'rgba(255, 59, 48, 0.18)' : 'rgba(255, 59, 48, 0.08)',
        color: '#FF3B30',
      }}
    >
      <Trash2 className={`h-4 w-4 ${isOver ? 'animate-bounce' : ''}`} />
      <span>{isOver ? 'ปล่อยเพื่อลบคาบสอนนี้ออกจากตาราง' : 'ลากการ์ดมาวางที่นี่เพื่อลบออกจากตาราง'}</span>
    </div>
  );
}
