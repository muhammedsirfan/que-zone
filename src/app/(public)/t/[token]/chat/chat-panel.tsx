'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Panel } from '@/components/app/panel';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { PreferredLanguage } from '@/shared/domain/enums';
import type { fillDeep } from '@/shared/domain/vocabulary';
import { CHAT_MAX_LENGTH, CHAT_MAX_MESSAGES, type ChatMessage } from '@/shared/schemas/assistant';
import type { STRINGS } from '@/shared/strings/en';
import { chatAction } from '../actions';
import { LanguagePicker } from '../language-picker';

type Text = ReturnType<typeof fillDeep<typeof STRINGS.assistant>>;

/** The chat. The conversation lives only in this page; each turn sends the last messages to the server. */
export function ChatPanel({
  token,
  languages,
  text,
}: {
  token: string;
  languages: PreferredLanguage[];
  text: Text;
}) {
  const [language, setLanguage] = useState<PreferredLanguage | null>(
    languages.length === 1 ? languages[0]! : null,
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const end = useRef<HTMLLIElement>(null);

  // Block body: newer browsers return a promise from scrollIntoView, which an effect must not return.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  if (!language) {
    return (
      <Panel>
        <h1 className="text-xl font-semibold">{text.chatTitle}</h1>
        <p className="mt-2 mb-4 text-sm text-muted-foreground">{text.chatIntro}</p>
        <LanguagePicker
          languages={languages}
          names={text.languageNames}
          title={text.chooseLanguage}
          onChoose={setLanguage}
        />
      </Panel>
    );
  }

  const dir = language === 'ar' ? 'rtl' : 'ltr';
  const send = () => {
    const question = draft.trim();
    if (!question || pending) return;
    const next = [...messages, { role: 'user' as const, text: question }].slice(-CHAT_MAX_MESSAGES);
    setMessages(next);
    setDraft('');
    setError(undefined);
    start(async () => {
      const result = await chatAction(token, { language, messages: next });
      if (result.ok) setMessages([...next, { role: 'assistant', text: result.reply }]);
      else setError(result.error);
    });
  };

  return (
    <Panel>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{text.chatTitle}</h1>
        {languages.length > 1 ? (
          <Button type="button" variant="ghost" className="min-h-11" onClick={() => setLanguage(null)}>
            {text.changeLanguage}
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">{text.chatIntro}</p>

      <ol className="mt-4 flex flex-col gap-3" aria-live="polite" lang={language} dir={dir}>
        {messages.map((message, index) => (
          <li
            key={index}
            className={
              message.role === 'user'
                ? 'ms-8 rounded-2xl bg-[var(--brand-primary)] p-3 text-white'
                : 'me-8 rounded-2xl bg-muted p-3'
            }
          >
            <span className="sr-only">{message.role === 'user' ? text.you : text.assistantName}</span>
            <span className="whitespace-pre-wrap">{message.text}</span>
          </li>
        ))}
        {pending ? (
          <li className="me-8 rounded-2xl bg-muted p-3 text-muted-foreground">{text.sending}</li>
        ) : null}
        <li ref={end} aria-hidden="true" />
      </ol>

      {error ? (
        <p role="alert" className="mt-3 text-destructive">
          {error}
        </p>
      ) : null}

      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label htmlFor="chat-message" className="sr-only">
          {text.chatPlaceholder}
        </label>
        <Textarea
          id="chat-message"
          value={draft}
          lang={language}
          dir={dir}
          rows={2}
          maxLength={CHAT_MAX_LENGTH}
          placeholder={text.chatPlaceholder}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send();
            }
          }}
        />
        <Button type="submit" className="min-h-11" disabled={pending || !draft.trim()}>
          {pending ? text.sending : text.send}
        </Button>
      </form>
      <p className="mt-3 text-xs text-muted-foreground">{text.aiNote}</p>
    </Panel>
  );
}
