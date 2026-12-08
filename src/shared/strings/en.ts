/** Every user-facing string lives here (PLAN D19). */
export const STRINGS = {
  app: { name: 'QUE ZONE', description: 'Service ticketing for repair and service businesses' },
  nav: { dashboard: 'Dashboard', signOut: 'Sign out' },
  auth: {
    title: 'Sign in',
    email: 'Email',
    password: 'Password',
    submit: 'Sign in',
    submitting: 'Signing in…',
    invalidCredentials: 'Email or password is incorrect.',
    noAccess: 'Your account has no active access. Ask your administrator.',
  },
  password: {
    title: 'Set a new password',
    intro: 'You are using a temporary password. Choose your own to continue.',
    newPassword: 'New password',
    confirmPassword: 'Repeat new password',
    submit: 'Save password',
    submitting: 'Saving…',
    mismatch: 'The passwords do not match.',
    tooShort: 'Use at least 8 characters.',
    failed: 'Could not change the password. Try a different one.',
  },
  dashboard: { title: 'Dashboard', welcome: 'Signed in as {name}', roles: 'Roles: {roles}' },
  notFound: { title: 'Page not found', back: 'Go to the dashboard' },
  errors: {
    QZ_VALIDATION: 'Please check the highlighted fields.',
    QZ_FORBIDDEN: 'You are not allowed to do this.',
    QZ_NOT_FOUND: 'Not found.',
    QZ_CONFLICT: 'This was changed by someone else. Reload and try again.',
    QZ_WORKFLOW: 'This step is not allowed right now.',
    QZ_RATE_LIMIT: 'Too many requests. Wait a minute and try again.',
    QZ_INTERNAL: 'Something went wrong. Please try again.',
    retry: 'Try again',
  },
} as const;

/** Replaces {placeholders} in a string from STRINGS. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => String(vars[key] ?? match));
}
