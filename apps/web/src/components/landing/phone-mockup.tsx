import Image from 'next/image';

import { cn } from '@/lib/utils';

interface PhoneMockupProps {
  /** File name (without locale or extension) in `public/landing`. */
  screen: 'm-home' | 'm-agent' | 'm-doctor' | 'm-today';
  locale: string;
  alt: string;
  /** Above-the-fold screens load eagerly; the rest are lazy. */
  preload?: boolean;
  className?: string;
}

/** A real app screenshot (docs/design) inside a simple phone frame. Native size 424 × 857. */
export function PhoneMockup({
  screen,
  locale,
  alt,
  preload = false,
  className,
}: Readonly<PhoneMockupProps>) {
  return (
    <div
      className={cn(
        'mx-auto w-full max-w-[260px] rounded-[2.25rem] border-[6px] border-slate-900 bg-slate-900 shadow-xl',
        className,
      )}
    >
      <Image
        src={`/landing/${screen}-${locale}.png`}
        alt={alt}
        width={424}
        height={857}
        sizes="260px"
        preload={preload}
        className="h-auto w-full rounded-[1.75rem]"
      />
    </div>
  );
}
