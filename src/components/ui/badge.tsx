import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[hsl(var(--accent))] text-[var(--ios-blue)]',
        secondary: 'border-transparent bg-[var(--ios-surface-3)] text-[var(--ios-label)]',
        destructive: 'border-transparent bg-[#FF3B30]/14 text-[#FF3B30]',
        outline: 'border-[var(--ios-border)] bg-transparent text-[var(--ios-label-2)]',
        success: 'border-transparent bg-[#34C759]/16 text-[#248A3D] dark:text-[#30D158]',
        warning: 'border-transparent bg-[#FF9500]/16 text-[#B25000] dark:text-[#FF9F0A]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
