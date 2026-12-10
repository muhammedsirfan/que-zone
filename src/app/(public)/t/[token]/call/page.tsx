import type { Metadata } from 'next';
import { openAssistant, type AssistantAccess } from '@/server/services/assistant';
import { getView } from '@/server/services/tracking';
import { WEB_CALL_MAX_SECONDS } from '@/server/services/voice';
import { DEFAULT_VOCABULARY, fill, fillDeep } from '@/shared/domain/vocabulary';
import { fmt, STRINGS } from '@/shared/strings/en';
import { AssistantFrame, NoticePanel } from '../assistant-frame';
import { VoiceCall } from './voice-call';

export const metadata: Metadata = {
  title: STRINGS.voice.webCallTitle,
  robots: { index: false },
};
export const dynamic = 'force-dynamic';

/**
 * The customer's live web call with the assistant (M32). Without a Gemini key, or with the company's voice
 * agent off, the page says so and points back to the tracking page (the M21 placeholder, Q116).
 */
export default async function WebCallPage({ params }: PageProps<'/t/[token]/call'>) {
  const { token } = await params;
  let access: AssistantAccess | null = null;
  try {
    access = await openAssistant(token, 'voice');
  } catch {
    access = null;
  }
  const view = access?.view ?? (await getView(token));
  if (!view?.ticket) {
    const invalid = fillDeep(STRINGS.publicStatus, DEFAULT_VOCABULARY);
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6 lg:py-10">
        <NoticePanel title={invalid.invalidTitle} body={invalid.invalidBody} />
      </main>
    );
  }
  const text = fillDeep(STRINGS.assistant, view.vocabulary);
  const back = { href: `/t/${token}`, label: fill(STRINGS.voice.webCallBack, view.vocabulary) };
  if (!access) {
    return (
      <AssistantFrame business={view.business}>
        <NoticePanel title={STRINGS.voice.webCallTitle} body={STRINGS.voice.webCallBody} back={back} />
      </AssistantFrame>
    );
  }
  const callText = { ...text, callIntro: fmt(text.callIntro, { minutes: WEB_CALL_MAX_SECONDS / 60 }) };
  return (
    <AssistantFrame business={view.business}>
      <VoiceCall token={token} languages={access.languages} text={callText} />
      <a href={back.href} className="inline-flex min-h-11 items-center underline">
        {back.label}
      </a>
    </AssistantFrame>
  );
}
