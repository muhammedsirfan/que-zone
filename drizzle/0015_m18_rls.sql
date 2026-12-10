-- M18: callback requests (RLS, grants, D24) and the customer role on the two Approval moves.
ALTER TABLE public.callback_requests ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.callback_requests FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.callback_requests FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.callback_requests TO authenticated;
--> statement-breakpoint
GRANT UPDATE (status, done_by, done_at) ON public.callback_requests TO authenticated;
--> statement-breakpoint
CREATE POLICY callback_requests_select ON public.callback_requests FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY callback_requests_insert ON public.callback_requests FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY callback_requests_update ON public.callback_requests FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id))
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
-- A customer approves or declines on the tracking page (Q87): the role key 'customer' may use the two moves
-- that need an approval decision. Existing businesses get it here, new ones from the defaults.
UPDATE public.workflow_transitions t
SET allowed_role_keys = array_append(t.allowed_role_keys, 'customer')
FROM public.workflow_stages f
WHERE f.id = t.from_stage_id
  AND f.key = 'approval'
  AND t.kind = 'forward'
  AND t.guards @> '[{"key": "approval_is"}]'::jsonb
  AND NOT ('customer' = ANY (t.allowed_role_keys));
