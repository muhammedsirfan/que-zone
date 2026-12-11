-- M36 (user request 2026-12-11; PLAN Q149, Q150, Q153). Prices are unchanged.
-- Standard: AI chat and the AI web call on the tracking link, 300 chats and 100 voice minutes a month included.
UPDATE public.plans SET
  features = features || '{"voice": true, "phone": false}'::jsonb,
  included_voice_minutes = 100,
  description = 'Everything in Basic, plus AI chat and AI web call for customers, and report exports. 300 chats and 100 voice minutes a month included.'
WHERE key = 'standard';
--> statement-breakpoint
-- Premium: everything in Standard plus real AI phone calls through the agent API (coming soon).
UPDATE public.plans SET
  features = features || '{"phone": true}'::jsonb,
  description = 'Everything in Standard, plus real AI phone calls (coming soon). 300 chats and 100 voice minutes a month included.'
WHERE key = 'premium';
--> statement-breakpoint
UPDATE public.plans SET features = features || '{"phone": false}'::jsonb WHERE key = 'basic';
