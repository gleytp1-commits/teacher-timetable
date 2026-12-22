import * as React from 'react';
import { cn } from '@/lib/utils';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export function Switch({ checked, onCheckedChange, disabled, className }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'relative inline-flex h-[22px] w-[38px] shrink-0 cursor-pointer items-center rounded-full p-[2px] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ios-blue)]/40 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-[var(--action)]' : 'bg-[#898994]/40',
        className
      )}
    >
      <span
        className={cn(
          'pointer-events-none block h-[18px] w-[18px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.22)] switch-thumb transition-transform duration-200',
          checked ? 'translate-x-[16px]' : 'translate-x-0'
        )}
      />
    </button>
  );
}
