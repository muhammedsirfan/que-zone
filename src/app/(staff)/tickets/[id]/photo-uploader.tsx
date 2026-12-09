'use client';

import { useState } from 'react';
import { ErrorText, FormRow } from '@/components/app/form';
import { Input } from '@/components/ui/input';
import { useStrings } from '@/components/app/vocabulary';
import { uploadPhotos } from '../upload-photos';

export function PhotoUploader({ ticketId, maxLongEdge }: { ticketId: string; maxLongEdge: number }) {
  const STRINGS = useStrings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function onChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const files = [...(input.files ?? [])];
    if (files.length === 0) return;
    setBusy(true);
    setError(await uploadPhotos(ticketId, files, maxLongEdge));
    setBusy(false);
    input.value = '';
  }

  return (
    <div className="flex flex-col gap-2">
      <FormRow id="add-photos" label={busy ? STRINGS.photos.uploading : STRINGS.photos.add}>
        <Input
          id="add-photos"
          type="file"
          accept="image/*"
          multiple
          disabled={busy}
          className="h-11 py-2"
          onChange={onChange}
        />
      </FormRow>
      <ErrorText message={error} />
    </div>
  );
}
