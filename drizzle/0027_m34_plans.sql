-- M34: three plans (Basic, Standard, Premium) by staff band, included AI use, credits beyond it.
-- chat_sessions: staff read their own business's rows; every write goes through services/billing (withSystem).
ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.chat_sessions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.chat_sessions FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.chat_sessions TO authenticated;
--> statement-breakpoint
CREATE POLICY chat_sessions_select ON public.chat_sessions FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
-- Starter becomes Basic and Voice becomes Premium; their rows (and every subscription on them) are kept.
UPDATE public.plans SET key = 'basic', name = 'Basic', position = 1,
  description = 'Tickets, labels, customer tracking and email.',
  features = '{"chat": false, "voice": false, "reportsExport": false}', voice_billing_modes = '{}',
  included_chats = 0, included_voice_minutes = 0
WHERE key = 'starter';
--> statement-breakpoint
UPDATE public.plans SET key = 'premium', name = 'Premium', position = 3,
  description = 'Everything in Standard, plus the AI voice agent. 300 chats and 100 voice minutes a month included.',
  features = '{"chat": true, "voice": true, "reportsExport": true}', voice_billing_modes = '{prepaid,usage}',
  included_chats = 300, included_voice_minutes = 100
WHERE key = 'voice';
--> statement-breakpoint
INSERT INTO public.plans (key, name, description, features, voice_billing_modes, position, included_chats, included_voice_minutes)
VALUES ('standard', 'Standard', 'Everything in Basic, plus AI chat for customers and report exports. 300 chats a month included.',
  '{"chat": true, "voice": false, "reportsExport": true}', '{prepaid,usage}', 2, 300, 0)
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
-- Bands move in place (1-5 -> 1-3, 6-15 -> 4-7, 16-50 -> 8-10) so subscriptions keep their band. Prices in fils.
UPDATE public.plan_bands b SET min_staff = n.min_staff, max_staff = n.max_staff, monthly_price_minor = n.price
FROM public.plans p, (VALUES
  ('basic', 1, 1, 3, 14900), ('basic', 6, 4, 7, 24900), ('basic', 16, 8, 10, 34900),
  ('premium', 1, 1, 3, 44900), ('premium', 6, 4, 7, 69900), ('premium', 16, 8, 10, 94900)
) AS n(plan_key, old_min, min_staff, max_staff, price)
WHERE p.id = b.plan_id AND p.key = n.plan_key AND b.min_staff = n.old_min;
--> statement-breakpoint
INSERT INTO public.plan_bands (plan_id, min_staff, max_staff, monthly_price_minor)
SELECT p.id, n.min_staff, n.max_staff, n.price
FROM public.plans p, (VALUES (1, 3, 24900), (4, 7, 39900), (8, 10, 54900)) AS n(min_staff, max_staff, price)
WHERE p.key = 'standard'
  AND NOT EXISTS (SELECT 1 FROM public.plan_bands x WHERE x.plan_id = p.id);
--> statement-breakpoint
-- A voice minute beyond the included ones costs AED 1.00.
UPDATE public.subscriptions SET voice_rate_minor_per_min = 100 WHERE voice_rate_minor_per_min = 50;
