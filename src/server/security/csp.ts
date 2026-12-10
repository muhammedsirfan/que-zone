/**
 * Scripts need the nonce of the request (Next puts it on its own). Styles may be inline: the label's
 * millimetre sizes and a business's colour are set that way. Images may come from any https host,
 * because a business logo is an address the business chooses.
 */
export function contentSecurityPolicy({
  nonce,
  supabaseUrl,
  dev,
}: {
  nonce: string;
  supabaseUrl: string;
  dev: boolean;
}): string {
  const supabase = new URL(supabaseUrl).origin;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: https: ${supabase}`,
    // The customer's web call talks to Google's Live API directly with a one-use token (M32, Q133).
    `connect-src 'self' ${supabase} wss://generativelanguage.googleapis.com`,
    "font-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}
