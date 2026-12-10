import type { Metadata } from 'next';
import { openAssistant, type AssistantAccess } from '@/server/services/assistant';
import { getView } from '@/server/services/tracking';
import { DEFAULT_VOCABULARY, fillDeep } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';
import { AssistantFrame, NoticePanel } from '../assistant-frame';
import { ChatPanel } from './chat-panel';

export const metadata: Metadata = {
  title: STRINGS.assistant.chatTitle,
  robots: { index: false },
};
export const dynamic = 'force-dynamic';

/** The customer's chat with the assistant (M31). The token in the address is the proof, as on `/t/{token}`. */
export default async function ChatPage({ params }: PageProps<'/t/[token]/chat'>) {
  const { token } = await params;
  let access: AssistantAccess | null = null;
  try {
    access = await openAssistant(token, 'chat');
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
  const back = { href: `/t/${token}`, label: text.back };
  return (
    <AssistantFrame business={view.business}>
      {access ? (
        <>
          <ChatPanel token={token} languages={access.languages} text={text} />
          <a href={back.href} className="inline-flex min-h-11 items-center underline">
            {back.label}
          </a>
        </>
      ) : (
        <NoticePanel title={text.offTitle} body={text.offBody} back={back} />
      )}
    </AssistantFrame>
  );
}
