-- M15: the items of a ticket. Same rules as the ticket's other child tables (PLAN D4, D24): readable and
-- writable only by someone who can read the ticket. Removal is a soft delete (deleted_at).
ALTER TABLE public.ticket_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.ticket_items FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.ticket_items FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.ticket_items TO authenticated;
--> statement-breakpoint
GRANT UPDATE (position, item_type, brand, model, identifier, accessories, condition_notes, problem, deleted_at)
  ON public.ticket_items TO authenticated;
--> statement-breakpoint
CREATE POLICY ticket_items_select ON public.ticket_items FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY ticket_items_insert ON public.ticket_items FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY ticket_items_update ON public.ticket_items FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id))
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE TRIGGER ticket_items_touch BEFORE UPDATE ON public.ticket_items
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
-- One item per existing ticket, from the columns that now mirror it.
INSERT INTO public.ticket_items
  (business_id, ticket_id, position, item_type, brand, model, identifier, condition_notes, problem,
   created_at, updated_at, created_by)
SELECT business_id, id, 1, item_type, item_brand, item_model, item_identifier, item_condition_notes,
       problem_description, created_at, created_at, created_by
FROM public.tickets;
