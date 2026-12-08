-- The business the current user is acting in. NULL makes every policy false.
CREATE FUNCTION app.current_business_id() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT m.business_id FROM public.memberships m
    JOIN public.businesses b ON b.id = m.business_id AND b.deleted_at IS NULL
    WHERE m.user_id = auth.uid() AND m.is_active
  )
  SELECT CASE
    WHEN nullif(current_setting('app.business_id', true), '') IS NOT NULL
      THEN (SELECT business_id FROM mine WHERE business_id::text = current_setting('app.business_id', true))
    WHEN (SELECT count(*) FROM mine) = 1 THEN (SELECT business_id FROM mine)
  END
$$;
--> statement-breakpoint
-- Widest scope the current user's roles grant for a permission, or NULL.
CREATE FUNCTION app.perm_scope(perm text) RETURNS public.perm_scope
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN bool_or(rp.scope = 'all') THEN 'all'::public.perm_scope
    WHEN count(*) > 0 THEN 'assigned'::public.perm_scope
  END
  FROM public.memberships m
  JOIN public.member_roles mr ON mr.membership_id = m.id
  JOIN public.role_permissions rp ON rp.role_id = mr.role_id
  WHERE m.user_id = auth.uid() AND m.is_active
    AND m.business_id = app.current_business_id()
    AND rp.permission_key = perm
$$;
--> statement-breakpoint
CREATE FUNCTION app.mark_password_changed() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.memberships SET must_change_password = false
  WHERE user_id = auth.uid() AND business_id = app.current_business_id()
$$;
--> statement-breakpoint
CREATE FUNCTION app.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.current_business_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_business_id() TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.perm_scope(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.perm_scope(text) TO authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.mark_password_changed() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.mark_password_changed() TO authenticated;
--> statement-breakpoint
CREATE TRIGGER businesses_touch BEFORE UPDATE ON public.businesses FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER memberships_touch BEFORE UPDATE ON public.memberships FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER roles_touch BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.businesses FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.businesses FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.business_counters ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.business_counters FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.business_counters FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.memberships FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.memberships FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.permissions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.permissions FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.roles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.roles FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.member_roles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.member_roles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.member_roles FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.role_permissions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.role_permissions FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, UPDATE ON public.businesses TO authenticated;
--> statement-breakpoint
CREATE POLICY businesses_select ON public.businesses FOR SELECT TO authenticated
  USING (id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY businesses_update ON public.businesses FOR UPDATE TO authenticated
  USING (id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('business.settings.manage')) IS NOT NULL)
  WITH CHECK (id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.business_counters TO authenticated;
--> statement-breakpoint
CREATE POLICY business_counters_select ON public.business_counters FOR SELECT TO authenticated USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY business_counters_insert ON public.business_counters FOR INSERT TO authenticated WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY business_counters_update ON public.business_counters FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id())) WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT ON public.permissions TO authenticated;
--> statement-breakpoint
CREATE POLICY permissions_select ON public.permissions FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.memberships TO authenticated;
--> statement-breakpoint
CREATE POLICY memberships_select ON public.memberships FOR SELECT TO authenticated USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY memberships_insert ON public.memberships FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY memberships_update ON public.memberships FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL) WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.roles TO authenticated;
--> statement-breakpoint
CREATE POLICY roles_select ON public.roles FOR SELECT TO authenticated USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY roles_insert ON public.roles FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY roles_update ON public.roles FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL) WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.member_roles TO authenticated;
--> statement-breakpoint
CREATE POLICY member_roles_select ON public.member_roles FOR SELECT TO authenticated USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY member_roles_insert ON public.member_roles FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY member_roles_update ON public.member_roles FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL) WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.role_permissions TO authenticated;
--> statement-breakpoint
CREATE POLICY role_permissions_select ON public.role_permissions FOR SELECT TO authenticated USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY role_permissions_insert ON public.role_permissions FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY role_permissions_update ON public.role_permissions FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('user.manage')) IS NOT NULL) WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
-- Global permission catalog; mirrors src/shared/permissions/keys.ts.
INSERT INTO public.permissions (key, description, allowed_scopes) VALUES
  ('business.settings.manage', 'Edit business settings, branding and feature flags', '{all}'),
  ('user.manage', 'Create, deactivate and assign roles to staff', '{all}'),
  ('service_type.manage', 'Create and edit service types', '{all}'),
  ('label_preset.manage', 'Create and edit label presets', '{all}'),
  ('workflow.manage', 'Edit workflow stages and transitions', '{all}'),
  ('audit.read', 'Read the audit log', '{all}'),
  ('dashboard.view', 'See the dashboard', '{all,assigned}'),
  ('customer.read', 'Read customers', '{all,assigned}'),
  ('customer.create', 'Create customers', '{all}'),
  ('customer.update', 'Edit customers', '{all}'),
  ('ticket.read', 'Read tickets', '{all,assigned}'),
  ('ticket.create', 'Create tickets', '{all}'),
  ('ticket.update', 'Edit ticket details', '{all,assigned}'),
  ('ticket.assign', 'Assign technicians', '{all}'),
  ('ticket.transition', 'Move tickets through the workflow', '{all,assigned}'),
  ('ticket.hold', 'Set or release on hold', '{all,assigned}'),
  ('ticket.reopen', 'Reopen closed tickets', '{all}'),
  ('inspection.record', 'Record inspection findings', '{all,assigned}'),
  ('estimate.create', 'Create estimates', '{all,assigned}'),
  ('approval.record', 'Record customer approval', '{all,assigned}'),
  ('repair.record', 'Record repair notes', '{all,assigned}'),
  ('test.record', 'Record test results', '{all,assigned}'),
  ('handover.record', 'Record handover', '{all,assigned}'),
  ('note.create', 'Add notes', '{all,assigned}'),
  ('note.read_internal', 'Read internal notes', '{all,assigned}'),
  ('photo.upload', 'Upload photos', '{all,assigned}'),
  ('qr.manage', 'Regenerate or revoke QR tags', '{all}'),
  ('label.print', 'Print labels', '{all,assigned}');
