/** The browser never reads the session, so the cookie can be httpOnly. */
export const authCookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: process.env.NODE_ENV === 'production',
};
