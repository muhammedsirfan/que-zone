'use client';

import jsQR from 'jsqr';
import { Camera, CameraOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Panel } from '@/components/app/panel';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { parseScan, scanTarget } from '@/shared/scan/parse';

/** The browser's own QR reader, where it has one (not in every browser, so declared here). */
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}
interface BarcodeDetectorClass {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

/** Uses the browser's reader when it really reads QR codes, otherwise jsQR on video frames. */
async function makeReader(
  canvas: HTMLCanvasElement,
): Promise<(video: HTMLVideoElement) => Promise<string | null>> {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorClass }).BarcodeDetector;
  if (Detector) {
    try {
      // Some platforms (Windows Chrome among them) have the class but read nothing.
      if ((await Detector.getSupportedFormats()).includes('qr_code')) {
        const detector = new Detector({ formats: ['qr_code'] });
        return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
      }
    } catch {
      // Fall through to jsQR.
    }
  }
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    if (!context || !video.videoWidth) return null;
    // A smaller frame is read faster and is still sharp enough for a sticker.
    const scale = Math.min(1, 640 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })?.data ?? null;
  };
}

type CameraState = 'off' | 'starting' | 'on' | 'denied' | 'unavailable' | 'insecure';

export function Scanner() {
  const STRINGS = useStrings();
  const text = STRINGS.scan;
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camera, setCamera] = useState<CameraState>('off');

  const stop = useCallback(() => {
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    setCamera((state) => (state === 'on' || state === 'starting' ? 'off' : state));
  }, []);

  const open = useCallback(
    (raw: string) => {
      const result = parseScan(raw);
      if (!result) return false;
      stop();
      router.push(scanTarget(result));
      return true;
    },
    [router, stop],
  );

  // Ready for a USB scanner as soon as the page opens; the camera is turned off when leaving.
  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    };
  }, []);

  useEffect(() => {
    if (camera !== 'on') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    void (async () => {
      const read = await makeReader(canvasRef.current!);
      const tick = async () => {
        if (cancelled) return;
        const video = videoRef.current;
        const found = video ? await read(video).catch(() => null) : null;
        if (found && parseScan(found)?.kind === 'tag' && open(found)) return;
        timer = setTimeout(tick, 250);
      };
      void tick();
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [camera, open]);

  async function start() {
    if (!window.isSecureContext) return setCamera('insecure');
    if (!navigator.mediaDevices?.getUserMedia) return setCamera('unavailable');
    setCamera('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      setCamera('on');
    } catch (error) {
      setCamera(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable');
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = inputRef.current!;
    if (open(input.value)) input.value = '';
  }

  const problem = { denied: text.denied, unavailable: text.noCamera, insecure: text.insecure }[
    camera as 'denied' | 'unavailable' | 'insecure'
  ];
  const live = camera === 'on' || camera === 'starting';

  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <p className="text-muted-foreground lg:col-span-2">{text.intro}</p>
      <Panel>
        <form onSubmit={submit} className="flex flex-col gap-2">
          <Label htmlFor="scan-input">{text.input}</Label>
          <div className="flex gap-2">
            <Input
              id="scan-input"
              ref={inputRef}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="go"
              className="h-11"
            />
            <Button type="submit" className="h-11">
              {text.go}
            </Button>
          </div>
        </form>
      </Panel>
      <Panel>
        <div className="flex flex-col gap-3">
          {live ? (
            <Button type="button" variant="outline" className="h-11 gap-2 self-start" onClick={stop}>
              <CameraOff aria-hidden className="size-4" />
              {text.stop}
            </Button>
          ) : (
            <Button type="button" className="h-11 gap-2 self-start" onClick={start}>
              <Camera aria-hidden className="size-4" />
              {text.start}
            </Button>
          )}
          {problem ? (
            <p role="alert" className="text-sm">
              {problem}
            </p>
          ) : null}
          <video
            ref={videoRef}
            playsInline
            muted
            aria-hidden
            className={live ? 'aspect-square max-h-[60vh] w-full rounded-xl bg-black object-cover' : 'hidden'}
          />
          {live ? (
            <p role="status" className="text-sm text-muted-foreground">
              {text.looking}
            </p>
          ) : null}
          <canvas ref={canvasRef} hidden />
        </div>
      </Panel>
    </div>
  );
}
