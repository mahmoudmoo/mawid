'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';

import type { ReactNode } from 'react';

export const Drawer = DialogPrimitive.Root;

export interface DrawerContentProps {
  title: string;
  description: string;
  /** Wider panel for content that needs a table-like layout (the schedule editor). */
  wide?: boolean;
  children?: ReactNode;
}

/**
 * Side panel anchored to the `end` edge (the left in Arabic) with focus trap, Escape to close
 * and an accessible name/description (Radix).
 */
export function DrawerContent({ title, description, wide = false, children }: DrawerContentProps) {
  const t = useTranslations('common');

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-slate-900/50" />
      <DialogPrimitive.Content
        className={cn(
          'bg-background fixed inset-y-0 end-0 z-50 flex w-full flex-col overflow-y-auto p-6 shadow-xl',
          wide ? 'max-w-2xl' : 'max-w-md',
        )}
      >
        <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
        <DialogPrimitive.Description className="text-muted-foreground mt-1 text-sm">
          {description}
        </DialogPrimitive.Description>
        <div className="mt-5">{children}</div>
        <DialogPrimitive.Close
          aria-label={t('close')}
          className="focus-visible:ring-ring absolute end-4 top-4 rounded-sm focus-visible:ring-2 focus-visible:outline-none"
        >
          <X className="size-4" aria-hidden="true" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
