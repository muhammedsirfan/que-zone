-- The plans described in the user's words (2026-12-11). Only the descriptions change.
UPDATE public.plans SET description = 'The ticketing system.' WHERE key = 'basic';
--> statement-breakpoint
UPDATE public.plans SET description = 'The ticketing system, plus AI web chat and AI web voice chat for your customers.'
WHERE key = 'standard';
--> statement-breakpoint
UPDATE public.plans SET description = 'Everything in Standard, plus real AI cellular voice calls (coming soon).'
WHERE key = 'premium';
