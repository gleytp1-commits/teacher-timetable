import * as React from 'react';
import { cn } from '@/lib/utils';

interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: number;
  indicatorClassName?: string;
}

export function Progress({ value = 0, className, indicatorClassName, ...props }: ProgressProps) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn('relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--ios-surface-3)]', className)}
      role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamped}
      {...props}
    >
      <div
        className={cn('h-full rounded-full bg-[var(--ios-blue)] transition-all duration-300 ease-out', indicatorClassName)}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
