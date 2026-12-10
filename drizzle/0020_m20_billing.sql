-- M20: plans (global, D6) and billing (tenant, read-only to staff; written by services/billing only, Q102).
ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.plans FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.plans FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.plans TO authenticated;
--> statement-breakpoint
CREATE POLICY plans_select ON public.plans FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
CREATE TRIGGER plans_touch BEFORE UPDATE ON public.plans FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
ALTER TABLE public.plan_bands ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.plan_bands FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.plan_bands FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.plan_bands TO authenticated;
--> statement-breakpoint
CREATE POLICY plan_bands_select ON public.plan_bands FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
CREATE TRIGGER plan_bands_touch BEFORE UPDATE ON public.plan_bands FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.subscriptions FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.subscriptions TO authenticated;
--> statement-breakpoint
CREATE POLICY subscriptions_select ON public.subscriptions FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE TRIGGER subscriptions_touch BEFORE UPDATE ON public.subscriptions FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.subscription_events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.subscription_events FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.subscription_events TO authenticated;
--> statement-breakpoint
CREATE POLICY subscription_events_select ON public.subscription_events FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
ALTER TABLE public.voice_wallets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.voice_wallets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.voice_wallets FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.voice_wallets TO authenticated;
--> statement-breakpoint
CREATE POLICY voice_wallets_select ON public.voice_wallets FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
ALTER TABLE public.wallet_ledger ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.wallet_ledger FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.wallet_ledger FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.wallet_ledger TO authenticated;
--> statement-breakpoint
CREATE POLICY wallet_ledger_select ON public.wallet_ledger FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.invoices FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.invoices TO authenticated;
--> statement-breakpoint
CREATE POLICY invoices_select ON public.invoices FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
-- Permission catalog (mirrors src/shared/permissions/keys.ts) and the admin role of every existing business.
INSERT INTO public.permissions (key, description, allowed_scopes) VALUES
  ('billing.read', 'See the plan, usage, invoices and voice wallet', '{all}'),
  ('billing.topup', 'Top up the voice wallet', '{all}');
--> statement-breakpoint
INSERT INTO public.role_permissions (business_id, role_id, permission_key, scope)
SELECT r.business_id, r.id, k.key, 'all'
FROM public.roles r CROSS JOIN (VALUES ('billing.read'), ('billing.topup')) AS k(key)
WHERE r.key = 'admin'
ON CONFLICT (role_id, permission_key) DO NOTHING;
--> statement-breakpoint
-- Product plans (spec §6.5). Prices in fils (AED minor units). The platform owner may change them.
INSERT INTO public.plans (key, name, description, features, voice_billing_modes, position) VALUES
  ('starter', 'Starter', 'Tickets, labels, tracking and email.', '{"voice": false, "reportsExport": false}', '{}', 1),
  ('voice', 'Voice', 'Everything in Starter, plus the AI voice agent and report exports.',
   '{"voice": true, "reportsExport": true}', '{prepaid,usage}', 2);
--> statement-breakpoint
INSERT INTO public.plan_bands (plan_id, min_staff, max_staff, monthly_price_minor)
SELECT p.id, b.min_staff, b.max_staff, b.price
FROM (VALUES
  ('starter', 1, 5, 19900), ('starter', 6, 15, 39900), ('starter', 16, 50, 79900),
  ('voice', 1, 5, 49900), ('voice', 6, 15, 79900), ('voice', 16, 50, 129900)
) AS b(plan_key, min_staff, max_staff, price)
JOIN public.plans p ON p.key = b.plan_key;
