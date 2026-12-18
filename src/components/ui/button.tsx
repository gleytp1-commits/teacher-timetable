import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007AFF]/40 disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        default: 'bg-[#007AFF] text-white shadow-[0_2px_8px_rgba(0,122,255,0.25)] hover:bg-[#0066D6]',
        destructive: 'bg-[#FF3B30] text-white shadow-[0_2px_8px_rgba(255,59,48,0.24)] hover:bg-[#E02E24]',
        outline: 'border border-black/[0.08] bg-white text-[#1C1C1E] shadow-[0_1px_2px_rgba(0,0,0,0.03)] hover:bg-[#F2F2F7]',
        secondary: 'bg-[#E5E5EA]/85 text-[#1C1C1E] hover:bg-[#D1D1D6]/85',
        ghost: 'text-[#1C1C1E] hover:bg-black/[0.05]',
        link: 'text-[#007AFF] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-xl px-3 text-xs',
        lg: 'h-11 rounded-2xl px-6 text-sm',
        icon: 'h-9 w-9 rounded-xl',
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
      <button className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };
