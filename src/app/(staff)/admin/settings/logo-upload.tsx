'use client';

import { ImageUp, Trash2 } from 'lucide-react';
import { useRef, useTransition } from 'react';
import { toast } from 'sonner';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { removeLogoAction, uploadLogoAction } from './actions';

/** Not a form of its own: it sits inside the settings form and sends the file as soon as it is chosen. */
/** `uploaded` is false when the logo shown comes from a link, which the form field below holds. */
export function LogoUpload({ logoUrl, uploaded }: { logoUrl: string | null; uploaded: boolean }) {
  const text = useStrings().settings;
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();

  function upload(file: File | undefined) {
    if (!file) return;
    const data = new FormData();
    data.set('logo', file);
    start(async () => {
      const result = await uploadLogoAction(data);
      if (result.ok) toast.success(text.logoSaved);
      else toast.error(result.error.message);
      if (input.current) input.current.value = '';
    });
  }

  function remove() {
    start(async () => {
      const result = await removeLogoAction();
      if (result.ok) toast.success(text.logoRemoved);
      else toast.error(result.error.message);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{text.logo}</span>
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-32 items-center justify-center overflow-hidden rounded-lg border bg-muted/40 p-2">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- logos come from storage or the business's own site
            <img src={logoUrl} alt={text.logoAlt} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-center text-xs text-muted-foreground">{text.logoNone}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            id="logo-file"
            type="file"
            aria-label={text.logo}
            // The button below is the control people use; this input only opens the file picker.
            tabIndex={-1}
            accept="image/png,image/jpeg"
            className="sr-only"
            onChange={(event) => upload(event.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={pending}
            onClick={() => input.current?.click()}
          >
            <ImageUp aria-hidden />
            {uploaded ? text.logoReplace : text.logoUpload}
          </Button>
          {uploaded ? (
            <Button type="button" variant="ghost" className="h-11" disabled={pending} onClick={remove}>
              <Trash2 aria-hidden />
              {text.logoRemove}
            </Button>
          ) : null}
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{text.logoHint}</p>
    </div>
  );
}
