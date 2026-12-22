import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'ios-action inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[10px] text-sm font-medium transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ios-blue)]/40 disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        default: 'bg-[var(--action)] text-white shadow-sm hover:bg-[var(--ios-blue-hover)]',
        destructive: 'bg-[var(--ios-red)] text-white shadow-[0_2px_10px_rgba(255,59,48,0.25)] hover:opacity-90',
        outline: 'border border-[var(--ios-border)] bg-[var(--ios-surface)] text-[var(--ios-label)] hover:bg-[var(--ios-surface-2)]',
        secondary: 'bg-[var(--ios-surface-3)] text-[var(--ios-label)] hover:bg-[var(--ios-surface-3)]',
        ghost: 'text-[var(--ios-label-2)] hover:bg-[var(--ios-surface-3)]/60 hover:text-[var(--ios-label)]',
        link: 'text-[var(--ios-blue)] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-[10px] px-3 text-xs',
        lg: 'h-11 rounded-[10px] px-6 text-sm',
        icon: 'h-8 w-8 rounded-[10px]',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button data-variant={variant ?? "default"} className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
