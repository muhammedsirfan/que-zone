/**
 * Where to go after signing in, from a `next` parameter. Only a path on this site is accepted (no
 * `//host`, no `/\host`, no scheme), so the link cannot send someone to another site.
 */
export function safeNext(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 200) return null;
  return /^\/(?![/\\])[A-Za-z0-9/_\-?=&.%]*$/.test(value) ? value : null;
}
