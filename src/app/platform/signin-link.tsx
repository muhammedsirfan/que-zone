'use client';

import { Copy } from 'lucide-react';
import { useState, useTransition } from 'react';
import { ErrorText } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { fmt, STRINGS } from '@/shared/strings/en';
import { newSignInLinkAction } from './actions';

/** The set-password link in a read-only box with a Copy button (M33). */
export function CopyLink({ link }: { link: string }) {
  const text = STRINGS.platform.link;
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-2">
        <input
          readOnly
          aria-label={text.label}
          value={link}
          className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 font-mono text-sm"
          onFocus={(event) => event.currentTarget.select()}
        />
        <Button
          type="button"
          variant="outline"
          className="h-11 gap-2"
          onClick={() => {
            void navigator.clipboard?.writeText(link);
            setCopied(true);
          }}
        >
          <Copy aria-hidden className="size-4" />
          {text.copy}
        </Button>
      </div>
      <p role="status" className="min-h-5 text-sm text-muted-foreground">
        {copied ? text.copied : ''}
      </p>
    </div>
  );
}

/**
 * On a company's page, while its first admin has not chosen a password: make a new link to copy, or make
 * one and email it. A new link stops the old one working.
 */
export function SignInLinkBox({ businessId, email }: { businessId: string; email: string }) {
  const text = STRINGS.platform.link;
  const [link, setLink] = useState<string>();
  const [note, setNote] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function make(sendEmail: boolean) {
    start(async () => {
      const result = await newSignInLinkAction(businessId, sendEmail);
      if (!result.ok) return setError(result.error.message);
      setError(undefined);
      setLink(result.data.link);
      setNote(
        result.data.emailed === null
          ? undefined
          : result.data.emailed === 'failed'
            ? STRINGS.platform.notEmailed
            : fmt(STRINGS.platform.emailed, { email }),
      );
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm">{fmt(text.pending, { email })}</p>
      {link ? (
        <>
          {note ? <p className="text-sm">{note}</p> : null}
          <CopyLink link={link} />
          <p className="text-sm text-muted-foreground">{text.hint}</p>
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={pending}
          onClick={() => make(false)}
        >
          {text.make}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={pending}
          onClick={() => make(true)}
        >
          {text.makeAndEmail}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{text.replaces}</p>
      <ErrorText message={error} />
    </div>
  );
}
