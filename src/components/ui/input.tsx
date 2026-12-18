import * as React from 'react';
import { cn } from '@/lib/utils';

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-9 w-full rounded-xl border border-black/[0.08] bg-[#F2F2F7]/80 px-3 py-1 text-sm text-[#1C1C1E] transition-all placeholder:text-[#8E8E93] focus-visible:border-[#007AFF] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#007AFF]/15 disabled:cursor-not-allowed disabled:opacity-50',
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
