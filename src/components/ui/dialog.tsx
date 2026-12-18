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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm transition-opacity"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onOpenChange(false);
      }}
    >
      <div
        className={cn(
          'dev-dark w-full max-w-lg rounded-xl border border-[#292D35] bg-[#1D2128] p-5 text-[#F8FAFC] shadow-2xl animate-in fade-in zoom-in-95 duration-150',
          className
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-[#292D35] pb-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[#F8FAFC]">{title}</h2>
            {description && <p className="mt-1 text-xs text-[#94A3B8]">{description}</p>}
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#292D35] bg-[#171A1F] text-[#94A3B8] transition hover:border-[#3A404D] hover:text-[#F8FAFC]"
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
