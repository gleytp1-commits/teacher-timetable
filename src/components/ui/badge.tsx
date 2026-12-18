import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[#007AFF]/12 text-[#007AFF]',
        secondary: 'border-transparent bg-[#E5E5EA]/80 text-[#3A3A3C]',
        destructive: 'border-transparent bg-[#FF3B30]/12 text-[#FF3B30]',
        outline: 'border-black/[0.1] bg-white/80 text-[#1C1C1E]',
        success: 'border-transparent bg-[#34C759]/15 text-[#248A3D]',
        warning: 'border-transparent bg-[#FF9500]/15 text-[#B25000]',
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
