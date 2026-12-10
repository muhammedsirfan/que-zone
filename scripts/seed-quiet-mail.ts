/**
 * Imported first by a seed script: an empty SMTP_HOST makes notifications use the log channel, and dotenv
 * keeps a variable that is already set. Seeding then sends no real email, even with Brevo in `.env.local`.
 */
process.env.SMTP_HOST = '';
