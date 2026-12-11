'use client';

import { useState, useTransition } from 'react';
import { CheckboxRow, ErrorText } from '@/components/app/form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useStrings } from '@/components/app/vocabulary';
import { addNoteAction, correctNoteAction } from './actions';

export interface NoteView {
  id: string;
  body: string;
  isInternal: boolean;
  meta: string;
  mine: boolean;
  previous: { id: string; body: string; meta: string }[];
}

export function NotesSection({
  ticketId,
  notes,
  canAdd,
}: {
  ticketId: string;
  notes: NoteView[];
  canAdd: boolean;
}) {
  const STRINGS = useStrings();
  return (
    <div className="flex flex-col gap-4">
      {notes.length === 0 ? <p className="text-muted-foreground">{STRINGS.notes.empty}</p> : null}
      <ul className="flex flex-col gap-3">
        {notes.map((note) => (
          <NoteItem key={note.id} note={note} canCorrect={canAdd && note.mine} />
        ))}
      </ul>
      {canAdd ? <AddNote ticketId={ticketId} /> : null}
    </div>
  );
}

function AddNote({ ticketId }: { ticketId: string }) {
  const STRINGS = useStrings();
  const [body, setBody] = useState('');
  const [isInternal, setInternal] = useState(true);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await addNoteAction({ ticketId, body, isInternal });
      if (!result.ok) return setError(result.error.fieldErrors?.body?.[0] ?? result.error.message);
      setError(undefined);
      setBody('');
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <Textarea
        aria-label={STRINGS.notes.body}
        placeholder={STRINGS.notes.body}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        required
      />
      <CheckboxRow
        label={STRINGS.notes.internal}
        checked={isInternal}
        onChange={(event) => setInternal(event.target.checked)}
      />
      <p className="text-xs text-muted-foreground">{STRINGS.notes.sharedHint}</p>
      <ErrorText message={error} />
      <Button type="submit" className="h-11 self-start" disabled={pending}>
        {pending ? STRINGS.common.saving : STRINGS.notes.add}
      </Button>
    </form>
  );
}

function NoteItem({ note, canCorrect }: { note: NoteView; canCorrect: boolean }) {
  const STRINGS = useStrings();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(note.body);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await correctNoteAction({ noteId: note.id, body });
      if (!result.ok) return setError(result.error.fieldErrors?.body?.[0] ?? result.error.message);
      setEditing(false);
    });
  }

  return (
    <li className="rounded-xl border p-3">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>{note.meta}</span>
        <Badge variant={note.isInternal ? 'secondary' : 'outline'}>
          {note.isInternal ? STRINGS.notes.internalBadge : STRINGS.notes.sharedBadge}
        </Badge>
        {note.previous.length > 0 ? <Badge variant="outline">{STRINGS.notes.edited}</Badge> : null}
      </p>
      {editing ? (
        <form onSubmit={submit} className="mt-2 flex flex-col gap-2">
          <Textarea
            aria-label={STRINGS.notes.correct}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            required
          />
          <ErrorText message={error} />
          <div className="flex gap-2">
            <Button type="submit" className="h-11" disabled={pending}>
              {pending ? STRINGS.common.saving : STRINGS.notes.saveCorrection}
            </Button>
            <Button type="button" variant="outline" className="h-11" onClick={() => setEditing(false)}>
              {STRINGS.common.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-wrap">{note.body}</p>
          {canCorrect ? (
            <Button type="button" variant="ghost" className="mt-1 h-11" onClick={() => setEditing(true)}>
              {STRINGS.notes.correct}
            </Button>
          ) : null}
        </>
      )}
      {note.previous.length > 0 ? (
        <details className="mt-2 text-sm text-muted-foreground">
          <summary>{STRINGS.notes.earlier}</summary>
          <ul className="mt-1 flex flex-col gap-1">
            {note.previous.map((version) => (
              <li key={version.id}>
                <span className="block text-xs">{version.meta}</span>
                <span className="whitespace-pre-wrap">{version.body}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}
