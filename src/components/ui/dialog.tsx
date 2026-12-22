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
  const ref = React.useRef<HTMLDialogElement>(null);
  React.useEffect(() => {
    const sheet = ref.current;
    if (!open || !sheet) return;
    sheet.showModal();
    return () => sheet.close();
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); onOpenChange(false); }}
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        if (event.clientX < box.left || event.clientX > box.right ||
            event.clientY < box.top || event.clientY > box.bottom) onOpenChange(false);
      }}
      className={cn(
        'ios-sheet ios-glass m-auto max-h-[90vh] w-[calc(100%-2rem)] overflow-auto max-w-lg rounded-[18px] border border-[var(--ios-border)] p-6 text-[var(--ios-label)] shadow-[0_24px_70px_rgba(0,0,0,0.28)]',
        className
      )}
    >
      <div className="sheet-heading mb-5 flex items-start justify-between gap-4 border-b border-[var(--ios-border)] pb-3">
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
    </dialog>
  );
}
