import { fmt, STRINGS } from '@/shared/strings/en';

/**
 * The Cue Zone email frame (Q144): every email to a customer or a new company admin has the same look,
 * in Cue Zone green, whatever colour the company picked. Built from tables with inline styles so it holds
 * up in Gmail, Outlook and phone mail apps. Web fonts do not load in most mail apps, so Manrope falls back
 * to the system font.
 */

export const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** Only http(s) addresses become links or images. */
export const safeUrl = (url: string | null | undefined) => (url && /^https?:\/\//i.test(url) ? url : null);

const C = {
  cue: '#0a7d5a',
  deep: '#064a36',
  bright: '#19c99a',
  surface: '#ecf7f2',
  page: '#f2f5f4',
  line: '#e2e8e5',
  ink: '#10201a',
  muted: '#55645e',
  faint: '#7c8a84',
} as const;

const FONT = "Manrope,'Segoe UI',system-ui,-apple-system,Roboto,Helvetica,Arial,sans-serif";

export type ButtonKind = 'primary' | 'secondary' | 'outline';

/** A link drawn as a button that works in every mail app (the table cell carries the colour). */
export function emailButton(url: string, label: string, kind: ButtonKind = 'primary', fullWidth = false) {
  const look = {
    primary: { bg: C.cue, fg: '#ffffff', border: C.cue },
    secondary: { bg: C.deep, fg: '#ffffff', border: C.deep },
    outline: { bg: '#ffffff', fg: C.cue, border: C.cue },
  }[kind];
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"${fullWidth ? ' width="100%"' : ''}><tr>
<td align="center" bgcolor="${look.bg}" style="border-radius:10px;background:${look.bg};border:2px solid ${look.border}">
<a href="${escapeHtml(url)}" style="display:block;padding:13px 22px;font-family:${FONT};font-size:15px;font-weight:700;line-height:20px;color:${look.fg};text-decoration:none;border-radius:10px">${escapeHtml(label)}</a>
</td></tr></table>`;
}

export const emailText = {
  p: (value: string, extra = '') =>
    `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:24px;color:${C.ink};${extra}">${escapeHtml(value)}</p>`,
  small: (html: string, extra = '') =>
    `<p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted};${extra}">${html}</p>`,
  linkStyle: `color:${C.cue};font-weight:600;word-break:break-all`,
};

/** A soft green box with label / value rows, e.g. the ticket number and its step. */
export function emailFacts(rows: { label: string; value: string }[]) {
  const cells = rows
    .map(
      (row) => `<td valign="top" style="padding:14px 18px">
<p style="margin:0 0 2px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;letter-spacing:0.02em;color:${C.muted}">${escapeHtml(row.label)}</p>
<p style="margin:0;font-family:${FONT};font-size:16px;line-height:22px;font-weight:700;color:${C.deep}">${escapeHtml(row.value)}</p>
</td>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.surface}" style="background:${C.surface};border-radius:12px;margin:0 0 22px"><tr>${cells}</tr></table>`;
}

/** A bordered panel inside the card, with a title and any content. */
export function emailPanel(title: string, intro: string, inner: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${C.line};border-radius:14px;margin:0 0 22px"><tr><td style="padding:18px 18px 20px">
<p style="margin:0 0 4px;font-family:${FONT};font-size:16px;line-height:22px;font-weight:700;color:${C.ink}">${escapeHtml(title)}</p>
<p style="margin:0 0 14px;font-family:${FONT};font-size:14px;line-height:21px;color:${C.muted}">${escapeHtml(intro)}</p>
${inner}
</td></tr></table>`;
}

/** Two buttons side by side; on a narrow screen they keep half the width each. */
export function emailButtonPair(left: string, right: string) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="50%" valign="top" style="padding-right:6px">${left}</td>
<td width="50%" valign="top" style="padding-left:6px">${right}</td>
</tr></table>`;
}

export interface FrameInput {
  /** Hidden first line shown by mail apps next to the subject. */
  preheader: string;
  /** The name in the green header: the company, or Cue Zone for platform emails. */
  senderName: string;
  logoUrl?: string | null;
  /** Small text at the right of the header, e.g. the ticket number. */
  badge?: string | null;
  headline: string;
  body: string;
  /** Lines under the card (contact details), already escaped HTML. */
  contactHtml?: string | null;
  footer: string;
  /** False for emails already sent in Cue Zone's own name. */
  poweredBy?: boolean;
}

export function emailFrame(input: FrameInput) {
  const logo = safeUrl(input.logoUrl);
  const initial = escapeHtml((input.senderName.trim()[0] ?? 'C').toUpperCase());
  const mark = logo
    ? `<img src="${escapeHtml(logo)}" alt="" width="40" height="40" style="display:block;width:40px;height:40px;border-radius:10px;background:#ffffff;object-fit:contain">`
    : `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="40" height="40" align="center" valign="middle" bgcolor="${C.bright}" style="width:40px;height:40px;border-radius:10px;background:${C.bright};font-family:${FONT};font-size:18px;font-weight:800;color:${C.deep}">${initial}</td></tr></table>`;
  const poweredBy = fmt(STRINGS.email.poweredBy, { app: STRINGS.app.name });

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${escapeHtml(input.headline)}</title></head>
<body style="margin:0;padding:0;background:${C.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.page}">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td bgcolor="${C.deep}" style="background:${C.deep};border-radius:16px 16px 0 0;padding:20px 28px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="40" valign="middle">${mark}</td>
<td valign="middle" style="padding-left:12px;font-family:${FONT};font-size:16px;line-height:22px;font-weight:700;color:#ffffff">${escapeHtml(input.senderName)}</td>
${input.badge ? `<td align="right" valign="middle" style="font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;color:${C.bright};white-space:nowrap">${escapeHtml(input.badge)}</td>` : ''}
</tr></table>
</td></tr>
<tr><td bgcolor="${C.bright}" style="background:${C.bright};height:4px;line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${C.line};border-top:0;border-radius:0 0 16px 16px;padding:32px 28px 28px">
<h1 style="margin:0 0 18px;font-family:${FONT};font-size:24px;line-height:32px;font-weight:800;color:${C.ink};letter-spacing:-0.01em">${escapeHtml(input.headline)}</h1>
${input.body}
${input.contactHtml ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid ${C.line}"><tr><td style="padding-top:20px">${input.contactHtml}</td></tr></table>` : ''}
</td></tr>
<tr><td align="center" style="padding:20px 12px 0">
<p style="margin:0 0 4px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint}">${escapeHtml(input.footer)}</p>
${input.poweredBy === false ? '' : `<p style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint}"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${C.cue};vertical-align:middle"></span>&nbsp;${escapeHtml(poweredBy)}</p>`}
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

/** The "Contact us" block. */
export function emailContact(title: string, lines: string[]) {
  return `<p style="margin:0 0 6px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:700;color:${C.ink}">${escapeHtml(title)}</p>
<p style="margin:0;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted}">${lines.map(escapeHtml).join('<br>')}</p>`;
}
