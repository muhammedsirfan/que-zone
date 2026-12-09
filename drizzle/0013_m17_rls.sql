-- M17: estimate lines and handover ticks. Same rules as the other ticket records (PLAN D4, D24, D12):
-- readable and writable only by someone who can read the ticket, append-only.
ALTER TABLE public.estimate_lines ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.estimate_lines FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.estimate_lines FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.estimate_lines TO authenticated;
--> statement-breakpoint
CREATE POLICY estimate_lines_select ON public.estimate_lines FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY estimate_lines_insert ON public.estimate_lines FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE TRIGGER estimate_lines_append_only BEFORE UPDATE OR DELETE ON public.estimate_lines
  FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
ALTER TABLE public.handover_item_checks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.handover_item_checks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.handover_item_checks FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.handover_item_checks TO authenticated;
--> statement-breakpoint
CREATE POLICY handover_item_checks_select ON public.handover_item_checks FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY handover_item_checks_insert ON public.handover_item_checks FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE TRIGGER handover_item_checks_append_only BEFORE UPDATE OR DELETE ON public.handover_item_checks
  FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
-- Closing a ticket at Handover now also needs every item ticked (design §3, Q16). Existing businesses get
-- the guard on their handover steps; new ones get it from the defaults.
UPDATE public.workflow_stages
SET close_guards = close_guards || '[{"key": "all_items_checked"}]'::jsonb
WHERE key = 'handover' AND closable AND NOT (close_guards @> '[{"key": "all_items_checked"}]'::jsonb);
