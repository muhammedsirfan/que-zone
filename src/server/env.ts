import { z } from 'zod';

/** `a:<base64>,b:<base64>`: QR signing keys by one-character id. */
const QrSecrets = z.string().transform((value, ctx) => {
  const keys = new Map<string, Buffer>();
  for (const entry of value.split(',')) {
    const [, kid, secret] = /^\s*([A-Za-z0-9_-]):([A-Za-z0-9+/_=-]+)\s*$/.exec(entry) ?? [];
    const key = Buffer.from(secret ?? '', 'base64');
    if (!kid || key.length < 32) {
      ctx.addIssue({ code: 'custom', message: 'Each entry is <id>:<32 or more bytes in base64>' });
      return z.NEVER;
    }
    keys.set(kid, key);
  }
  return keys;
});

/** An optional variable: an empty value in the env file counts as not set. */
const optionalVar = z
  .string()
  .transform((value) => value.trim() || undefined)
  .optional();

const EnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  SUPABASE_SECRET_KEY: z.string().min(1),
  DATABASE_URL: z.string().min(1),
  APP_BASE_URL: z.url().transform((url) => url.replace(/\/+$/, '')),
  QR_SECRETS: QrSecrets,
  QR_ACTIVE_KID: z.string().length(1),
  IP_HASH_SECRET: z.string().min(16),
  /** Customer status page requests allowed per address per minute. */
  STATUS_PAGE_LIMIT: z.coerce.number().int().positive().default(30),
  /** Sign-in tries allowed per minute from one address, and for one email. */
  LOGIN_IP_LIMIT: z.coerce.number().int().positive().default(10),
  LOGIN_EMAIL_LIMIT: z.coerce.number().int().positive().default(5),
  /** Outgoing email (M18). Without SMTP_HOST nothing is sent; messages are only logged. */
  SMTP_HOST: optionalVar,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: optionalVar,
  SMTP_PASSWORD: optionalVar,
  /** The sender address. Each business's name is added as the display name. */
  SMTP_FROM: z.string().trim().min(3).default('noreply@localhost'),
  /** The customer assistant (M31, M32; Q133). Without a key the chat and the web call are off. */
  GEMINI_API_KEY: optionalVar,
  GEMINI_CHAT_MODEL: z.string().trim().min(1).default('gemini-3.5-flash-lite'),
  GEMINI_LIVE_MODEL: z.string().trim().min(1).default('gemini-4-live'),
});

export type Env = z.infer<typeof EnvSchema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = EnvSchema.safeParse(source);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Invalid or missing environment variables: ${names.join(', ')}. See .env.example.`);
  }
  if (!result.data.QR_SECRETS.has(result.data.QR_ACTIVE_KID)) {
    throw new Error('QR_ACTIVE_KID is not one of the ids in QR_SECRETS. See .env.example.');
  }
  return result.data;
}

let cached: Env | undefined;

/** Server only. Validated on first use so that `next build` needs no secrets. */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
