import Image from 'next/image';
import { cn } from 'cn';
import { STRINGS } from '@/shared/strings/en';

/**
 * The Cue Zone logo (M35). `tile` is the full app icon (white mark on the green square); `mark` is the
 * green mark alone, `light` the white mark alone for dark or green backgrounds.
 */
export function CueMark({
  variant = 'tile',
  className,
  decorative = true,
}: {
  variant?: 'tile' | 'mark' | 'light';
  className?: string;
  decorative?: boolean;
}) {
  const src =
    variant === 'tile'
      ? '/brand/cue-zone-256.png'
      : variant === 'light'
        ? '/brand/cue-zone-mark-white.png'
        : '/brand/cue-zone-mark.png';
  return (
    <Image
      src={src}
      alt={decorative ? '' : STRINGS.app.name}
      width={256}
      height={256}
      unoptimized
      className={cn('size-9 shrink-0', variant === 'tile' && 'rounded-[28%]', className)}
    />
  );
}

/** The product name beside its mark. */
export function CueLogo({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <CueMark variant={light ? 'light' : 'tile'} className="size-8" />
      <span className="text-lg font-bold tracking-tight">{STRINGS.app.name}</span>
    </span>
  );
}
