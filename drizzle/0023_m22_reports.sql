-- M22: report permissions (mirrors src/shared/permissions/keys.ts) for admin and manager (Q118).
INSERT INTO public.permissions (key, description, allowed_scopes) VALUES
  ('report.read', 'See the reports', '{all}'),
  ('report.export', 'Download reports as CSV or PDF', '{all}');
--> statement-breakpoint
INSERT INTO public.role_permissions (business_id, role_id, permission_key, scope)
SELECT r.business_id, r.id, k.key, 'all'
FROM public.roles r CROSS JOIN (VALUES ('report.read'), ('report.export')) AS k(key)
WHERE r.key IN ('admin', 'manager')
ON CONFLICT (role_id, permission_key) DO NOTHING;
