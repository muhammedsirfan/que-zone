import { Skeleton } from '@/components/ui/skeleton';
import { STRINGS } from '@/shared/strings/en';

/** The grey shape of a page while it loads (Q129), so the screen does not jump when the content arrives. */
export function PageSkeleton({ kind = 'list' }: { kind?: 'list' | 'detail' | 'tiles' }) {
  return (
    <div role="status" className="flex flex-col gap-6">
      <Skeleton className="h-8 w-48" />
      {kind === 'tiles' ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-24 rounded-xl" />
          ))}
        </div>
      ) : null}
      {kind === 'detail' ? (
        <>
          <Skeleton className="h-16 rounded-xl" />
          <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
            <Skeleton className="h-72 rounded-xl" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-3">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} className="h-16 rounded-xl" />
          ))}
        </div>
      )}
      <span className="sr-only">{STRINGS.loading}</span>
    </div>
  );
}
