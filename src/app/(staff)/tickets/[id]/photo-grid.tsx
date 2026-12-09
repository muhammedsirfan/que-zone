'use client';

import { X } from 'lucide-react';
import Image from 'next/image';
import { useState, useTransition } from 'react';
import { ErrorText } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { fmt } from '@/shared/strings/en';
import { removePhotoAction } from '../photo-actions';

/** The photos of a ticket. With `canRemove`, each one has a remove button that asks first (PLAN Q74). */
export function PhotoGrid({
  ticketId,
  photos,
  canRemove,
}: {
  ticketId: string;
  photos: { id: string; url: string }[];
  canRemove: boolean;
}) {
  const STRINGS = useStrings();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function remove(photoId: string) {
    startTransition(async () => {
      const result = await removePhotoAction({ ticketId, photoId });
      setConfirming(null);
      setError(result.ok ? undefined : result.error.message);
    });
  }

  if (photos.length === 0) return <p className="text-muted-foreground">{STRINGS.photos.empty}</p>;
  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((photo, index) => (
          <li key={photo.id} className="relative">
            <a href={photo.url} target="_blank" rel="noreferrer">
              <Image
                src={photo.url}
                alt={fmt(STRINGS.photos.alt, { n: index + 1 })}
                width={300}
                height={300}
                unoptimized
                className="aspect-square w-full rounded-lg border object-cover"
              />
            </a>
            {canRemove ? (
              <button
                type="button"
                className="absolute top-1 right-1 inline-flex size-11 items-center justify-center rounded-full bg-background/90 shadow"
                aria-label={fmt(STRINGS.photos.remove, { n: index + 1 })}
                onClick={() => setConfirming(photo.id)}
              >
                <X aria-hidden className="size-4" />
              </button>
            ) : null}
            {confirming === photo.id ? (
              <div
                role="alertdialog"
                className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-lg bg-background/95 p-1 text-center text-sm"
              >
                <p className="font-medium">{STRINGS.photos.confirmRemove}</p>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11"
                    disabled={pending}
                    onClick={() => remove(photo.id)}
                  >
                    {STRINGS.common.yes}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    onClick={() => setConfirming(null)}
                  >
                    {STRINGS.common.no}
                  </Button>
                </div>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <ErrorText message={error} />
    </>
  );
}
