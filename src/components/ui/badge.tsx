import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[#0EA5E9]/30 bg-[#0EA5E9]/15 text-[#38BDF8]',
        secondary: 'border-[#292D35] bg-[#232830] text-[#CBD5E1]',
        destructive: 'border-[#EF4444]/30 bg-[#EF4444]/15 text-[#F87171]',
        outline: 'border-[#292D35] bg-transparent text-[#94A3B8]',
        success: 'border-[#22C55E]/30 bg-[#22C55E]/15 text-[#4ADE80]',
        warning: 'border-[#F59E0B]/30 bg-[#F59E0B]/15 text-[#FBBF24]',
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
