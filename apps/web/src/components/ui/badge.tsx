import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/utils';

import type { HTMLAttributes } from 'react';

const badgeVariants = cva(
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
  {
    variants: {
      status: {
        success: 'bg-success-soft text-success',
        info: 'bg-primary-soft text-primary-hover',
        warning: 'bg-warning-soft text-warning',
        danger: 'bg-red-100 text-red-800',
        neutral: 'bg-muted text-muted-foreground',
      },
    },
    defaultVariants: { status: 'neutral' },
  },
);

export type BadgeStatus = NonNullable<VariantProps<typeof badgeVariants>['status']>;

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, status, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ status }), className)} {...props} />;
}
