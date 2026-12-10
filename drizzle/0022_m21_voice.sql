-- M21: voice (Q110). Staff read their own business's keys and calls; every write goes through services/voice.
ALTER TABLE public.agent_api_keys ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.agent_api_keys FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.agent_api_keys FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.agent_api_keys TO authenticated;
--> statement-breakpoint
CREATE POLICY agent_api_keys_select ON public.agent_api_keys FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
ALTER TABLE public.call_sessions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.call_sessions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.call_sessions FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.call_sessions TO authenticated;
--> statement-breakpoint
CREATE POLICY call_sessions_select ON public.call_sessions FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
-- Permission catalog (mirrors src/shared/permissions/keys.ts). The agent keys go to no role (Q109).
INSERT INTO public.permissions (key, description, allowed_scopes) VALUES
  ('voice.manage', 'Voice settings, API keys and the call simulator', '{all}'),
  ('voice.read', 'See the call log', '{all}'),
  ('callback.manage', 'See and close callback requests', '{all}'),
  ('agent.lookup', 'Voice agent: verified status lookup', '{all}'),
  ('agent.note', 'Voice agent: add a note or a callback request', '{all}');
--> statement-breakpoint
INSERT INTO public.role_permissions (business_id, role_id, permission_key, scope)
SELECT r.business_id, r.id, g.key, 'all'
FROM public.roles r
JOIN (VALUES
  ('admin', 'voice.manage'), ('admin', 'voice.read'), ('admin', 'callback.manage'),
  ('manager', 'voice.read'), ('manager', 'callback.manage'),
  ('reception', 'callback.manage')
) AS g(role_key, key) ON g.role_key = r.key
ON CONFLICT (role_id, permission_key) DO NOTHING;
