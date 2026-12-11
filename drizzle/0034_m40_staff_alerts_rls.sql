-- Q160: the staff bell. Alerts are written by the event handler only (withSystem); staff read the ones for
-- tickets they can read. Each person keeps only their own "last opened the bell" row (D24 grants).
ALTER TABLE public.staff_alerts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.staff_alerts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.staff_alerts FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.staff_alerts TO authenticated;
--> statement-breakpoint
CREATE POLICY staff_alerts_select ON public.staff_alerts FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
ALTER TABLE public.staff_alert_seen ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.staff_alert_seen FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.staff_alert_seen FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT ON public.staff_alert_seen TO authenticated;
--> statement-breakpoint
GRANT UPDATE (seen_at) ON public.staff_alert_seen TO authenticated;
--> statement-breakpoint
CREATE POLICY staff_alert_seen_select ON public.staff_alert_seen FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND user_id = (SELECT auth.uid()));
--> statement-breakpoint
CREATE POLICY staff_alert_seen_insert ON public.staff_alert_seen FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND user_id = (SELECT auth.uid()));
--> statement-breakpoint
CREATE POLICY staff_alert_seen_update ON public.staff_alert_seen FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND user_id = (SELECT auth.uid()))
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND user_id = (SELECT auth.uid()));
