import Image from 'next/image';
import { labelGeometry, LINE_HEIGHT, type LabelSize } from '@/shared/labels/geometry';
import type { LabelLayout } from '@/shared/schemas/labels';

const mm = (value: number) => `${value}mm`;

/**
 * One label for the browser, placed by the same geometry as the PDF (PLAN §11, spec §6.4), so the
 * designer preview, the browser print and the PDF match. Plain component: works on the server and in
 * the designer on the client.
 */
export function LabelView({
  size,
  layout,
  qrSvg,
  lines,
  logo,
}: {
  size: LabelSize;
  layout: LabelLayout;
  /** SVG markup from the QR library. */
  qrSvg: string;
  lines: string[];
  /** The logo's address, when the layout shows it. */
  logo: string | null;
}) {
  const g = labelGeometry(size, layout, { lines: lines.length, logo: logo !== null });
  return (
    <div className="label" style={{ width: mm(g.page.width), height: mm(g.page.height) }}>
      {g.border ? (
        <div
          className="absolute border-solid border-black"
          style={{
            left: mm(g.border.x),
            top: mm(g.border.y),
            width: mm(g.border.width),
            height: mm(g.border.height),
            borderWidth: mm(g.border.strokeMm),
          }}
        />
      ) : null}
      {g.qr.size > 0 ? (
        <div
          className="label-qr"
          style={{ left: mm(g.qr.x), top: mm(g.qr.y), width: mm(g.qr.size), height: mm(g.qr.size) }}
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />
      ) : null}
      {logo && g.logo ? (
        // Fitted into its box keeping its shape, like the PDF does.
        <Image
          src={logo}
          alt=""
          width={200}
          height={80}
          unoptimized
          className="absolute object-contain"
          style={{
            left: mm(g.logo.x),
            top: mm(g.logo.y),
            width: mm(g.logo.width),
            height: mm(g.logo.height),
            objectPosition: g.align === 'center' ? 'center' : 'left center',
          }}
        />
      ) : null}
      {g.lines.map((line, index) => (
        <p
          key={index}
          className="label-line"
          style={{
            left: mm(line.x),
            top: mm(line.y),
            width: mm(line.width),
            fontSize: mm(line.fontMm),
            lineHeight: LINE_HEIGHT,
            fontWeight: line.bold ? 700 : 400,
            textAlign: g.align,
          }}
        >
          {lines[index]}
        </p>
      ))}
    </div>
  );
}

/** Sets the printed page to the label's size (bleed included). Once per print page. */
export function LabelPageSize({ size, layout }: { size: LabelSize; layout: LabelLayout }) {
  const width = size.widthMm + 2 * layout.bleedMm;
  const height = size.heightMm + 2 * layout.bleedMm;
  const css = `@page { size: ${width}mm ${height}mm; margin: 0; }`;
  return <style>{css}</style>;
}
