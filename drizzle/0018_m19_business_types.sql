-- M19: business types as platform data (spec §17). Global tables (D6): staff may read the catalog, nobody
-- but the platform service (withSystem) writes it. The platform audit log is readable by no app role (Q96).
ALTER TABLE public.business_types ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.business_types FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.business_types FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.business_types TO authenticated;
--> statement-breakpoint
CREATE POLICY business_types_select ON public.business_types FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
CREATE TRIGGER business_types_touch BEFORE UPDATE ON public.business_types FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
ALTER TABLE public.business_type_fields ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.business_type_fields FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.business_type_fields FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON public.business_type_fields TO authenticated;
--> statement-breakpoint
CREATE POLICY business_type_fields_select ON public.business_type_fields FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
CREATE TRIGGER business_type_fields_touch BEFORE UPDATE ON public.business_type_fields FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
--> statement-breakpoint
ALTER TABLE public.platform_audit_log ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE public.platform_audit_log FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.platform_audit_log FROM anon, authenticated;
--> statement-breakpoint
-- Built-in business types: the four M11 templates plus mobile phones and laptops. Product data, like the
-- permission catalog; the platform owner may change or add to them afterwards.
INSERT INTO public.business_types
  (key, name, description, vocabulary, item_identifier_label, service_key, service_name, label_width_mm, label_height_mm, position)
VALUES
  ('electronics', 'Electronics & devices', 'Laptops, phones, tablets and other devices.',
   '{"item": {"one": "device", "many": "devices"}}', 'Serial number', 'electronics', 'Laptop & electronics repair', 50, 25, 1),
  ('laptops', 'Laptops', 'Laptop and computer repair.',
   '{"item": {"one": "laptop", "many": "laptops"}}', 'Serial number', 'laptop', 'Laptop repair', 50, 50, 2),
  ('mobile', 'Mobile phones', 'Phone and tablet repair.',
   '{"item": {"one": "phone", "many": "phones"}}', 'IMEI', 'phone', 'Phone repair', 40, 30, 3),
  ('vehicles', 'Vehicles', 'Car service and repair.',
   '{"item": {"one": "vehicle", "many": "vehicles"}, "technician": {"one": "mechanic", "many": "mechanics"}, "repair": {"one": "service", "many": "services"}}',
   'Plate number', 'car', 'Car service', 100, 75, 4),
  ('appliances', 'Home appliances', 'Washing machines, fridges, air conditioners and more.',
   '{"item": {"one": "appliance", "many": "appliances"}, "technician": {"one": "engineer", "many": "engineers"}}',
   'Serial number', 'appliance', 'Appliance repair', 50, 25, 5),
  ('other', 'Other repairs', 'Anything else.', '{}', 'Reference number', 'general', 'General repair', 50, 25, 6);
--> statement-breakpoint
INSERT INTO public.business_type_fields (business_type_id, key, label, type, options, position)
SELECT t.id, f.key, f.label, f.type::custom_field_type, f.options::jsonb, f.position
FROM (VALUES
  ('electronics', 'data_backup', 'Data backup needed', 'boolean', '[]', 1),
  ('laptops', 'data_backup', 'Data backup needed', 'boolean', '[]', 1),
  ('laptops', 'charger_included', 'Charger included', 'boolean', '[]', 2),
  ('mobile', 'passcode_given', 'Screen passcode given', 'boolean', '[]', 1),
  ('mobile', 'data_backup', 'Data backup needed', 'boolean', '[]', 2),
  ('vehicles', 'odometer_km', 'Odometer (km)', 'number', '[]', 1),
  ('vehicles', 'fuel_level', 'Fuel level', 'select', '["Empty", "Quarter", "Half", "Three quarters", "Full"]', 2),
  ('vehicles', 'keys_handed_over', 'Keys handed over', 'boolean', '[]', 3),
  ('appliances', 'purchase_date', 'Purchase date', 'date', '[]', 1),
  ('appliances', 'under_warranty', 'Under warranty', 'boolean', '[]', 2),
  ('appliances', 'service_location', 'Pickup or on-site', 'select', '["Brought in", "Home visit", "Pickup"]', 3)
) AS f(type_key, key, label, type, options, position)
JOIN public.business_types t ON t.key = f.type_key;
