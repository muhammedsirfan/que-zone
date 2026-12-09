'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useStrings } from './vocabulary';

/**
 * A box the customer signs in with a finger, pen or mouse. Reports a PNG (dark ink on white, so it reads in
 * dark mode and on paper) after each stroke, or null after Clear.
 */
export function SignaturePad({ onChange }: { onChange: (png: Blob | null) => void }) {
  const STRINGS = useStrings();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [signed, setSigned] = useState(false);

  function reset() {
    const element = canvas.current;
    if (!element) return;
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = element.getBoundingClientRect();
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    const context = element.getContext('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.lineWidth = 2.5;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = '#111827';
  }

  useEffect(reset, []);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const context = event.currentTarget.getContext('2d');
    if (!context) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const { x, y } = point(event);
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + 0.1, y + 0.1);
    context.stroke();
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const context = event.currentTarget.getContext('2d');
    if (!context) return;
    const { x, y } = point(event);
    context.lineTo(x, y);
    context.stroke();
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    setSigned(true);
    canvas.current?.toBlob((blob) => onChange(blob), 'image/png');
  }

  function clear() {
    reset();
    setSigned(false);
    onChange(null);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-medium">{STRINGS.intake.signature}</p>
      <canvas
        ref={canvas}
        role="img"
        aria-label={STRINGS.intake.signatureArea}
        className="h-36 w-full touch-none rounded-lg border border-input bg-white"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{STRINGS.intake.signatureHint}</p>
        <Button type="button" variant="outline" className="h-11" disabled={!signed} onClick={clear}>
          {STRINGS.intake.clearSignature}
        </Button>
      </div>
    </div>
  );
}
