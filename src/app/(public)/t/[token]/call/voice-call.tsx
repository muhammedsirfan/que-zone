'use client';

import { Mic, MicOff, PhoneOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Panel } from '@/components/app/panel';
import { Button } from '@/components/ui/button';
import type { PreferredLanguage } from '@/shared/domain/enums';
import type { fillDeep } from '@/shared/domain/vocabulary';
import { fmt, type STRINGS } from '@/shared/strings/en';
import {
  base64ToBytes,
  bytesToBase64,
  clock,
  downsampleTo16k,
  int16ToBytes,
  INPUT_RATE,
  OUTPUT_RATE,
  pcm16ToFloat,
} from '@/shared/voice/pcm';
import { callToolAction, startCallAction } from '../actions';
import { LanguagePicker } from '../language-picker';

type Text = ReturnType<typeof fillDeep<typeof STRINGS.assistant>>;
type Phase = 'pick' | 'connecting' | 'live' | 'ended';
interface Caption {
  who: 'you' | 'assistant';
  text: string;
}

/** One live call's moving parts, kept outside React state so audio callbacks see them at once. */
interface Line {
  ws: WebSocket;
  ctx: AudioContext;
  stream: MediaStream;
  processor: ScriptProcessorNode | null;
  playing: AudioBufferSourceNode[];
  playAt: number;
  usage: Record<string, number>;
  callId: string;
  done: boolean;
}

/** Messages the Live API sends; only the fields this page uses. */
interface ServerMessage {
  setupComplete?: object;
  serverContent?: {
    modelTurn?: { parts?: { inlineData?: { data?: string } }[] };
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
  };
  toolCall?: { functionCalls?: { id?: string; name: string; args?: unknown }[] };
  usageMetadata?: Record<string, unknown>;
  goAway?: object;
}

const USAGE_KEYS = [
  'promptTokenCount',
  'responseTokenCount',
  'totalTokenCount',
  'thoughtsTokenCount',
] as const;

/**
 * The customer's live call with the assistant (M32). The browser talks to Google's Live API directly, with a
 * one-use token our server minted; the prompt and the tools are fixed in that token. Tools run on our server.
 * The microphone uses a ScriptProcessorNode: the content security policy blocks AudioWorklet modules (Q135).
 */
export function VoiceCall({
  token,
  languages,
  text,
}: {
  token: string;
  languages: PreferredLanguage[];
  text: Text;
}) {
  const [phase, setPhase] = useState<Phase>('pick');
  const [language, setLanguage] = useState<PreferredLanguage>(languages[0] ?? 'en');
  const [error, setError] = useState<string>();
  const [muted, setMuted] = useState(false);
  const [left, setLeft] = useState(0);
  const [captions, setCaptions] = useState<Caption[]>([]);
  const line = useRef<Line | null>(null);
  const mutedRef = useRef(false);
  const endUrl = `/t/${token}/call/end`;

  const addCaption = (who: Caption['who'], piece: string) =>
    setCaptions((all) => {
      const last = all.at(-1);
      const next =
        last?.who === who
          ? [...all.slice(0, -1), { who, text: last.text + piece }]
          : [...all, { who, text: piece }];
      return next.slice(-6);
    });

  const stopPlayback = (l: Line) => {
    for (const source of l.playing) {
      try {
        source.stop();
      } catch {
        // Already finished.
      }
    }
    l.playing = [];
    l.playAt = l.ctx.currentTime;
  };

  /** Ends the call once: microphone off, socket closed, and the server told (it charges by its own clock). */
  const finish = (message?: string) => {
    const l = line.current;
    if (!l || l.done) return;
    l.done = true;
    l.processor?.disconnect();
    l.stream.getTracks().forEach((t) => t.stop());
    stopPlayback(l);
    if (l.ws.readyState <= WebSocket.OPEN) l.ws.close();
    void l.ctx.close();
    void fetch(endUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ callId: l.callId, usage: l.usage }),
      keepalive: true,
    }).catch(() => undefined);
    setError(message);
    setPhase('ended');
  };

  // Closing the tab still ends the call; sendBeacon survives the page going away.
  useEffect(() => {
    const onHide = () => {
      const l = line.current;
      if (!l || l.done) return;
      l.done = true;
      navigator.sendBeacon(
        endUrl,
        new Blob([JSON.stringify({ callId: l.callId, usage: l.usage })], { type: 'application/json' }),
      );
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [endUrl]);

  useEffect(() => () => finish(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const play = (l: Line, base64: string) => {
    const samples = pcm16ToFloat(base64ToBytes(base64));
    if (samples.length === 0) return;
    const buffer = l.ctx.createBuffer(1, samples.length, OUTPUT_RATE);
    buffer.copyToChannel(samples, 0);
    const source = l.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(l.ctx.destination);
    const at = Math.max(l.ctx.currentTime, l.playAt);
    source.start(at);
    l.playAt = at + buffer.duration;
    l.playing.push(source);
    source.onended = () => {
      l.playing = l.playing.filter((s) => s !== source);
    };
  };

  const startMicrophone = (l: Line) => {
    const input = l.ctx.createMediaStreamSource(l.stream);
    const processor = l.ctx.createScriptProcessor(4096, 1, 1);
    const silent = l.ctx.createGain();
    silent.gain.value = 0;
    processor.onaudioprocess = (event) => {
      if (l.done || mutedRef.current || l.ws.readyState !== WebSocket.OPEN) return;
      const pcm = downsampleTo16k(event.inputBuffer.getChannelData(0), l.ctx.sampleRate);
      l.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: { data: bytesToBase64(int16ToBytes(pcm)), mimeType: `audio/pcm;rate=${INPUT_RATE}` },
          },
        }),
      );
    };
    input.connect(processor);
    // A ScriptProcessorNode only runs while connected to the output; the gain keeps it silent.
    processor.connect(silent);
    silent.connect(l.ctx.destination);
    l.processor = processor;
  };

  const onMessage = async (l: Line, raw: MessageEvent) => {
    const data = typeof raw.data === 'string' ? raw.data : await (raw.data as Blob).text();
    const message = JSON.parse(data) as ServerMessage;
    if (message.setupComplete) {
      startMicrophone(l);
      setPhase('live');
      // The agent greets first instead of waiting in silence.
      l.ws.send(
        JSON.stringify({
          clientContent: {
            turns: [
              { role: 'user', parts: [{ text: 'The customer has joined the call. Greet them briefly.' }] },
            ],
            turnComplete: true,
          },
        }),
      );
    }
    const content = message.serverContent;
    if (content) {
      if (content.interrupted) stopPlayback(l);
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) play(l, part.inlineData.data);
      }
      if (content.inputTranscription?.text) addCaption('you', content.inputTranscription.text);
      if (content.outputTranscription?.text) addCaption('assistant', content.outputTranscription.text);
    }
    if (message.toolCall?.functionCalls?.length) {
      const functionResponses = [];
      for (const call of message.toolCall.functionCalls) {
        const response = await callToolAction(token, l.callId, call.name, call.args ?? {});
        functionResponses.push({ id: call.id, name: call.name, response });
      }
      if (!l.done) l.ws.send(JSON.stringify({ toolResponse: { functionResponses } }));
    }
    if (message.usageMetadata) {
      for (const key of USAGE_KEYS) {
        const value = message.usageMetadata[key];
        if (typeof value === 'number') l.usage[key] = (l.usage[key] ?? 0) + value;
      }
    }
    if (message.goAway) finish();
  };

  const start = async (chosen: PreferredLanguage) => {
    setLanguage(chosen);
    setError(undefined);
    setCaptions([]);
    setPhase('connecting');
    // Made inside the click, so the browser lets it play sound.
    const ctx = new AudioContext();
    if (!navigator.mediaDevices?.getUserMedia) {
      void ctx.close();
      setError(text.noMic);
      setPhase('pick');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
    } catch {
      void ctx.close();
      setError(text.micRefused);
      setPhase('pick');
      return;
    }
    const result = await startCallAction(token, { language: chosen });
    if (!result.ok) {
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      setError(result.error);
      setPhase('pick');
      return;
    }
    const { session } = result;
    const ws = new WebSocket(session.url);
    const l: Line = {
      ws,
      ctx,
      stream,
      processor: null,
      playing: [],
      playAt: 0,
      usage: {},
      callId: session.callId,
      done: false,
    };
    line.current = l;
    mutedRef.current = false;
    setMuted(false);

    const startedAt = Date.now();
    setLeft(session.maxSeconds);
    const timer = window.setInterval(() => {
      const remaining = session.maxSeconds - (Date.now() - startedAt) / 1000;
      setLeft(remaining);
      if (remaining <= 0 || l.done) {
        window.clearInterval(timer);
        if (!l.done) finish();
      }
    }, 1000);

    ws.onopen = () => {
      // The token fixes the real setup; Google still expects this first message.
      ws.send(JSON.stringify({ setup: { model: `models/${session.model}` } }));
    };
    ws.onmessage = (event) => {
      void onMessage(l, event).catch(() => finish(text.callFailed));
    };
    ws.onerror = () => finish(text.callFailed);
    ws.onclose = () => finish(l.done ? undefined : text.callFailed);
    void ctx.resume();
  };

  const toggleMute = () => {
    const l = line.current;
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (next && l?.ws.readyState === WebSocket.OPEN) {
      l.ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    }
  };

  const dir = language === 'ar' ? 'rtl' : 'ltr';

  return (
    <Panel>
      <h1 className="text-xl font-semibold">{text.callTitle}</h1>
      {phase === 'pick' ? (
        <>
          <p className="mt-2 text-muted-foreground">{text.callIntro}</p>
          {error ? (
            <p role="alert" className="mt-3 text-destructive">
              {error}
            </p>
          ) : null}
          <div className="mt-4">
            <LanguagePicker
              languages={languages}
              names={text.languageNames}
              title={text.chooseLanguage}
              onChoose={(l) => void start(l)}
            />
          </div>
        </>
      ) : null}

      {phase === 'connecting' ? (
        <p className="mt-4 text-lg" role="status">
          {text.connecting}
        </p>
      ) : null}

      {phase === 'live' ? (
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-lg font-medium" role="status">
            {text.live}
          </p>
          <p className="text-sm text-muted-foreground">{fmt(text.timeLeft, { time: clock(left) })}</p>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              className="min-h-14 flex-1"
              onClick={toggleMute}
              aria-pressed={muted}
            >
              {muted ? <MicOff aria-hidden="true" /> : <Mic aria-hidden="true" />}
              {muted ? text.unmute : text.mute}
            </Button>
            <Button type="button" variant="destructive" className="min-h-14 flex-1" onClick={() => finish()}>
              <PhoneOff aria-hidden="true" />
              {text.hangUp}
            </Button>
          </div>
        </div>
      ) : null}

      {phase === 'ended' ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-lg font-medium" role="status">
            {text.ended}
          </p>
          {error ? (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          ) : null}
          <p className="text-muted-foreground">{text.endedHint}</p>
          <Button type="button" className="min-h-11" onClick={() => setPhase('pick')}>
            {text.callAgain}
          </Button>
          <a href={`/t/${token}/chat`} className="inline-flex min-h-11 items-center underline">
            {text.chatLink}
          </a>
        </div>
      ) : null}

      {captions.length > 0 ? (
        <section className="mt-5" aria-label={text.captions}>
          <h2 className="text-sm font-medium text-muted-foreground">{text.captions}</h2>
          <ol className="mt-2 flex flex-col gap-2" aria-live="polite" lang={language} dir={dir}>
            {captions.map((caption, index) => (
              <li
                key={index}
                className={
                  caption.who === 'you' ? 'ms-8 rounded-2xl bg-muted p-3' : 'me-8 rounded-2xl border p-3'
                }
              >
                <span className="block text-xs text-muted-foreground">
                  {caption.who === 'you' ? text.captionYou : text.captionAssistant}
                </span>
                {caption.text}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <p className="mt-4 text-xs text-muted-foreground">{text.aiNote}</p>
    </Panel>
  );
}
