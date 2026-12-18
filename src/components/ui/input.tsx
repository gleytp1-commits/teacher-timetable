import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-9 w-full rounded-[12px] border border-[var(--ios-border)] bg-[var(--ios-surface-2)] px-3 py-1 text-sm text-[var(--ios-label)] transition-all placeholder:text-[var(--ios-label-3)] focus-visible:border-[var(--ios-blue)] focus-visible:bg-[var(--ios-surface)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--ios-blue)]/18 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export { Input };
