import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

export function Dialog({ open, onOpenChange, title, description, children, className }: DialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-md transition-opacity"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <div
        className={cn(
          'ios-glass w-full max-w-lg rounded-[28px] border border-[var(--ios-border)] p-6 text-[var(--ios-label)] shadow-[0_24px_70px_rgba(0,0,0,0.28)] animate-in fade-in zoom-in-95 duration-150',
          className
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-[var(--ios-border)] pb-3">
          <div>
            <h2 className="text-[17px] font-bold tracking-tight text-[var(--ios-label)]">{title}</h2>
            {description && <p className="mt-1 text-xs text-[var(--ios-label-2)]">{description}</p>}
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--ios-surface-3)] text-[var(--ios-label-2)] transition hover:opacity-80"
            aria-label="ปิดหน้าต่าง"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
