import * as React from 'react';
import { cn } from '@/lib/utils';

const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-9 w-full rounded-[12px] border border-[var(--ios-border)] bg-[var(--ios-surface-2)] px-3 py-1 text-sm text-[var(--ios-label)] transition-all focus-visible:border-[var(--ios-blue)] focus-visible:bg-[var(--ios-surface)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--ios-blue)]/18 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = 'Select';

export { Select };
