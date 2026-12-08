-- May the current user read this ticket? Used by the policies of a ticket's child tables.
CREATE FUNCTION app.can_read_ticket(p_ticket uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tickets t
    WHERE t.id = p_ticket
      AND t.business_id = app.current_business_id()
      AND (app.perm_scope('ticket.read') = 'all'
           OR (app.perm_scope('ticket.read') = 'assigned' AND t.assigned_technician_id = auth.uid()))
  )
$$;
--> statement-breakpoint
-- Scope "assigned": the customer has a ticket assigned to the current user. SECURITY DEFINER avoids
-- recursion through the policies of tickets.
CREATE FUNCTION app.can_read_customer(p_customer uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE app.perm_scope('customer.read')
    WHEN 'all' THEN EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = p_customer AND c.business_id = app.current_business_id())
    WHEN 'assigned' THEN EXISTS (
      SELECT 1 FROM public.tickets t
      WHERE t.customer_id = p_customer AND t.business_id = app.current_business_id()
        AND t.assigned_technician_id = auth.uid() AND t.deleted_at IS NULL)
    ELSE false
  END
$$;
--> statement-breakpoint
-- Next ticket number of the CURRENT business. Takes no argument on purpose. Row lock makes it race free.
CREATE FUNCTION app.next_ticket_seq() RETURNS bigint
LANGUAGE sql VOLATILE SET search_path = '' AS $$
  INSERT INTO public.business_counters AS c (business_id, key, value)
  VALUES (app.current_business_id(), 'ticket', 1)
  ON CONFLICT (business_id, key) DO UPDATE SET value = c.value + 1
  RETURNING c.value
$$;
--> statement-breakpoint
CREATE FUNCTION app.forbid_update_delete() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION 'QZ_APPEND_ONLY: % rows cannot be changed or deleted', TG_TABLE_NAME;
END
$$;
--> statement-breakpoint
-- PLAN D9: only the workflow engine (which sets qz.engine inside its transaction) moves a ticket.
CREATE FUNCTION app.guard_ticket_engine_columns() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.workflow_stages s
      WHERE s.id = NEW.stage_id AND s.service_type_id = NEW.service_type_id
        AND s.business_id = NEW.business_id AND s.is_initial
    ) THEN
      RAISE EXCEPTION 'QZ_ENGINE_ONLY: a new ticket must start in the initial stage';
    END IF;
    IF NEW.on_hold OR NEW.hold_reason IS NOT NULL OR NEW.hold_note IS NOT NULL OR NEW.hold_since IS NOT NULL
       OR NEW.resolution IS NOT NULL OR NEW.closed_at IS NOT NULL THEN
      RAISE EXCEPTION 'QZ_ENGINE_ONLY: a new ticket cannot be on hold, resolved or closed';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.business_id, NEW.service_type_id, NEW.seq, NEW.ticket_number)
     IS DISTINCT FROM (OLD.business_id, OLD.service_type_id, OLD.seq, OLD.ticket_number) THEN
    RAISE EXCEPTION 'QZ_IMMUTABLE: business, service type and number of a ticket cannot change';
  END IF;
  IF (NEW.stage_id, NEW.on_hold, NEW.hold_reason, NEW.hold_note, NEW.hold_since, NEW.resolution, NEW.closed_at)
     IS DISTINCT FROM
     (OLD.stage_id, OLD.on_hold, OLD.hold_reason, OLD.hold_note, OLD.hold_since, OLD.resolution, OLD.closed_at)
     AND current_setting('qz.engine', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'QZ_ENGINE_ONLY: only the workflow engine changes stage, hold, resolution or closing';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE FUNCTION app.guard_event_columns() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (to_jsonb(NEW) - ARRAY['dispatched_at', 'attempts', 'last_error'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['dispatched_at', 'attempts', 'last_error']) THEN
    RAISE EXCEPTION 'QZ_APPEND_ONLY: only the dispatch columns of an event can change';
  END IF;
  RETURN NEW;
END
$$;
--> statement-breakpoint
-- Fixed window counter for public routes (PLAN D18). Returns false when the limit is exceeded.
CREATE FUNCTION app.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_count integer;
  v_cutoff timestamptz := now() - make_interval(secs => p_window_seconds);
BEGIN
  INSERT INTO public.rate_limit_buckets AS b (key, window_start, count) VALUES (p_key, now(), 1)
  ON CONFLICT (key) DO UPDATE SET
    window_start = CASE WHEN b.window_start <= v_cutoff THEN now() ELSE b.window_start END,
    count = CASE WHEN b.window_start <= v_cutoff THEN 1 ELSE b.count + 1 END
  RETURNING b.count INTO v_count;
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limit_buckets WHERE window_start < now() - interval '1 day';
  END IF;
  RETURN v_count <= p_max;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.can_read_ticket(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.can_read_customer(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.next_ticket_seq() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.forbid_update_delete() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.guard_ticket_engine_columns() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.guard_event_columns() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.rate_limit_hit(text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.can_read_ticket(uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.can_read_customer(uuid) TO authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.next_ticket_seq() TO authenticated;
--> statement-breakpoint
CREATE TRIGGER label_presets_touch BEFORE UPDATE ON public.label_presets FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER service_types_touch BEFORE UPDATE ON public.service_types FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER workflow_stages_touch BEFORE UPDATE ON public.workflow_stages FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER workflow_transitions_touch BEFORE UPDATE ON public.workflow_transitions FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER custom_field_definitions_touch BEFORE UPDATE ON public.custom_field_definitions FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER customers_touch BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER tickets_touch BEFORE UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
CREATE TRIGGER inspections_append_only BEFORE UPDATE OR DELETE ON public.inspections FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER estimates_append_only BEFORE UPDATE OR DELETE ON public.estimates FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER approvals_append_only BEFORE UPDATE OR DELETE ON public.approvals FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER repair_entries_append_only BEFORE UPDATE OR DELETE ON public.repair_entries FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER test_results_append_only BEFORE UPDATE OR DELETE ON public.test_results FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER handovers_append_only BEFORE UPDATE OR DELETE ON public.handovers FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER notes_append_only BEFORE UPDATE OR DELETE ON public.notes FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER ticket_history_append_only BEFORE UPDATE OR DELETE ON public.ticket_history FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON public.audit_log FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER events_dispatch_only BEFORE UPDATE ON public.events FOR EACH ROW EXECUTE FUNCTION app.guard_event_columns();
--> statement-breakpoint
CREATE TRIGGER events_no_delete BEFORE DELETE ON public.events FOR EACH ROW EXECUTE FUNCTION app.forbid_update_delete();
--> statement-breakpoint
CREATE TRIGGER tickets_engine_guard BEFORE INSERT OR UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION app.guard_ticket_engine_columns();
--> statement-breakpoint
ALTER TABLE public.label_presets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.label_presets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.label_presets FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.service_types ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.service_types FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.service_types FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.workflow_stages ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.workflow_stages FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.workflow_stages FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.workflow_transitions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.workflow_transitions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.workflow_transitions FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.custom_field_definitions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.custom_field_definitions FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.customers FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.tickets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.tickets FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.ticket_photos ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.ticket_photos FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.ticket_photos FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.inspections ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.inspections FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.inspections FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.estimates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.estimates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.estimates FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.approvals ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.approvals FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.approvals FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.repair_entries ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.repair_entries FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.repair_entries FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.test_results ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.test_results FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.test_results FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.handovers ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.handovers FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.handovers FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.notes FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.notes FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.ticket_history ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.ticket_history FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.ticket_history FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.audit_log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.audit_log FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.events FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.notification_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.notification_log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.notification_log FROM anon, authenticated;
--> statement-breakpoint
ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.rate_limit_buckets FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.rate_limit_buckets FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.label_presets TO authenticated;
--> statement-breakpoint
CREATE POLICY label_presets_select ON public.label_presets FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY label_presets_insert ON public.label_presets FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('label_preset.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY label_presets_update ON public.label_presets FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('label_preset.manage')) IS NOT NULL)
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.service_types TO authenticated;
--> statement-breakpoint
CREATE POLICY service_types_select ON public.service_types FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY service_types_insert ON public.service_types FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('service_type.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY service_types_update ON public.service_types FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('service_type.manage')) IS NOT NULL)
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.workflow_stages TO authenticated;
--> statement-breakpoint
CREATE POLICY workflow_stages_select ON public.workflow_stages FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY workflow_stages_insert ON public.workflow_stages FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('workflow.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY workflow_stages_update ON public.workflow_stages FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('workflow.manage')) IS NOT NULL)
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.workflow_transitions TO authenticated;
--> statement-breakpoint
CREATE POLICY workflow_transitions_select ON public.workflow_transitions FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY workflow_transitions_insert ON public.workflow_transitions FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('workflow.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY workflow_transitions_update ON public.workflow_transitions FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('workflow.manage')) IS NOT NULL)
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.custom_field_definitions TO authenticated;
--> statement-breakpoint
CREATE POLICY custom_field_definitions_select ON public.custom_field_definitions FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
CREATE POLICY custom_field_definitions_insert ON public.custom_field_definitions FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('workflow.manage')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY custom_field_definitions_update ON public.custom_field_definitions FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('workflow.manage')) IS NOT NULL)
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.customers TO authenticated;
--> statement-breakpoint
CREATE POLICY customers_select ON public.customers FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND ((SELECT app.perm_scope('customer.read')) = 'all'
         OR ((SELECT app.perm_scope('customer.read')) = 'assigned' AND app.can_read_customer(id))));
--> statement-breakpoint
CREATE POLICY customers_insert ON public.customers FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('customer.create')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY customers_update ON public.customers FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('customer.update')) IS NOT NULL)
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON public.tickets TO authenticated;
--> statement-breakpoint
CREATE POLICY tickets_select ON public.tickets FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND ((SELECT app.perm_scope('ticket.read')) = 'all'
         OR ((SELECT app.perm_scope('ticket.read')) = 'assigned' AND assigned_technician_id = (SELECT auth.uid()))));
--> statement-breakpoint
CREATE POLICY tickets_insert ON public.tickets FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('ticket.create')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY tickets_update ON public.tickets FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND ((SELECT app.perm_scope('ticket.read')) = 'all'
         OR ((SELECT app.perm_scope('ticket.read')) = 'assigned' AND assigned_technician_id = (SELECT auth.uid()))))
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.ticket_photos TO authenticated;
--> statement-breakpoint
CREATE POLICY ticket_photos_select ON public.ticket_photos FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY ticket_photos_insert ON public.ticket_photos FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.notes TO authenticated;
--> statement-breakpoint
CREATE POLICY notes_select ON public.notes FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY notes_insert ON public.notes FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.ticket_history TO authenticated;
--> statement-breakpoint
CREATE POLICY ticket_history_select ON public.ticket_history FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY ticket_history_insert ON public.ticket_history FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.inspections TO authenticated;
--> statement-breakpoint
CREATE POLICY inspections_select ON public.inspections FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY inspections_insert ON public.inspections FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.estimates TO authenticated;
--> statement-breakpoint
CREATE POLICY estimates_select ON public.estimates FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY estimates_insert ON public.estimates FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.approvals TO authenticated;
--> statement-breakpoint
CREATE POLICY approvals_select ON public.approvals FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY approvals_insert ON public.approvals FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.repair_entries TO authenticated;
--> statement-breakpoint
CREATE POLICY repair_entries_select ON public.repair_entries FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY repair_entries_insert ON public.repair_entries FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.test_results TO authenticated;
--> statement-breakpoint
CREATE POLICY test_results_select ON public.test_results FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY test_results_insert ON public.test_results FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.handovers TO authenticated;
--> statement-breakpoint
CREATE POLICY handovers_select ON public.handovers FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
CREATE POLICY handovers_insert ON public.handovers FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT UPDATE (deleted_at) ON public.ticket_photos TO authenticated;
--> statement-breakpoint
CREATE POLICY ticket_photos_update ON public.ticket_photos FOR UPDATE TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id))
  WITH CHECK (business_id = (SELECT app.current_business_id()) AND app.can_read_ticket(ticket_id));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.audit_log TO authenticated;
--> statement-breakpoint
CREATE POLICY audit_log_select ON public.audit_log FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('audit.read')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY audit_log_insert ON public.audit_log FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.events TO authenticated;
--> statement-breakpoint
CREATE POLICY events_select ON public.events FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('audit.read')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY events_insert ON public.events FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
GRANT SELECT, INSERT ON public.notification_log TO authenticated;
--> statement-breakpoint
CREATE POLICY notification_log_select ON public.notification_log FOR SELECT TO authenticated
  USING (business_id = (SELECT app.current_business_id()) AND (SELECT app.perm_scope('audit.read')) IS NOT NULL);
--> statement-breakpoint
CREATE POLICY notification_log_insert ON public.notification_log FOR INSERT TO authenticated
  WITH CHECK (business_id = (SELECT app.current_business_id()));
--> statement-breakpoint
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('ticket-photos', 'ticket-photos', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
-- Path is {business_id}/{ticket_id}/{file}. Reading needs access to that ticket. No write policy:
-- uploads use signed URLs created by the server.
CREATE POLICY ticket_photos_read ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'ticket-photos'
    AND (storage.foldername(name))[1] = (SELECT app.current_business_id())::text
    AND CASE
      WHEN (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN app.can_read_ticket(((storage.foldername(name))[2])::uuid)
      ELSE false
    END
  );
