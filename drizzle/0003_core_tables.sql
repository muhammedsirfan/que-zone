CREATE TYPE "public"."actor_type" AS ENUM('staff', 'system', 'ai', 'agent');--> statement-breakpoint
CREATE TYPE "public"."approval_decision" AS ENUM('approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."custom_field_type" AS ENUM('text', 'number', 'date', 'boolean', 'select');--> statement-breakpoint
CREATE TYPE "public"."history_event" AS ENUM('created', 'stage_changed', 'hold_set', 'hold_released', 'closed', 'reopened', 'assigned');--> statement-breakpoint
CREATE TYPE "public"."hold_reason" AS ENUM('waiting_parts', 'waiting_customer', 'other');--> statement-breakpoint
CREATE TYPE "public"."photo_kind" AS ENUM('intake', 'inspection', 'repair', 'handover', 'other');--> statement-breakpoint
CREATE TYPE "public"."preferred_language" AS ENUM('en', 'ar', 'hi');--> statement-breakpoint
CREATE TYPE "public"."test_outcome" AS ENUM('passed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."ticket_priority" AS ENUM('low', 'normal', 'high', 'urgent');--> statement-breakpoint
CREATE TYPE "public"."ticket_resolution" AS ENUM('repaired', 'returned_unrepaired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."transition_kind" AS ENUM('forward', 'back', 'cancel', 'reopen');--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"request_id" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"type" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_user_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dispatched_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"body" text NOT NULL,
	"is_internal" boolean DEFAULT true NOT NULL,
	"author_type" "actor_type" NOT NULL,
	"author_user_id" uuid,
	"supersedes_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notes_id_ticket_business" UNIQUE("id","ticket_id","business_id"),
	CONSTRAINT "notes_body_length" CHECK (char_length("notes"."body") between 1 and 5000)
);
--> statement-breakpoint
CREATE TABLE "notification_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"template_key" text NOT NULL,
	"recipient_customer_id" uuid,
	"status" text NOT NULL,
	"provider" text NOT NULL,
	"payload_redacted" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_log_status" CHECK ("notification_log"."status" in ('logged', 'sent', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "ticket_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"event" "history_event" NOT NULL,
	"from_stage_id" uuid,
	"to_stage_id" uuid,
	"transition_id" uuid,
	"reason" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"actor_type" "actor_type" NOT NULL,
	"actor_user_id" uuid,
	"idempotency_key" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "custom_field_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"service_type_id" uuid,
	"entity" text DEFAULT 'ticket' NOT NULL,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"type" "custom_field_type" NOT NULL,
	"options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "custom_field_definitions_key" UNIQUE NULLS NOT DISTINCT("business_id","service_type_id","entity","key")
);
--> statement-breakpoint
CREATE TABLE "label_presets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"width_mm" numeric(6, 2) NOT NULL,
	"height_mm" numeric(6, 2) NOT NULL,
	"qr_size_mm" numeric(6, 2) NOT NULL,
	"fields" text[] NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "label_presets_id_business" UNIQUE("id","business_id"),
	CONSTRAINT "label_presets_positive" CHECK ("label_presets"."width_mm" > 0 and "label_presets"."height_mm" > 0 and "label_presets"."qr_size_mm" > 0),
	CONSTRAINT "label_presets_qr_fits" CHECK ("label_presets"."qr_size_mm" <= least("label_presets"."width_mm", "label_presets"."height_mm")),
	CONSTRAINT "label_presets_known_fields" CHECK ("label_presets"."fields" <@ array['ticket_number','item_summary','item_identifier','received_date','expected_date','business_name','business_phone','customer_name']::text[])
);
--> statement-breakpoint
CREATE TABLE "service_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"item_identifier_label" text NOT NULL,
	"label_preset_id" uuid NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "service_types_business_key" UNIQUE("business_id","key"),
	CONSTRAINT "service_types_id_business" UNIQUE("id","business_id")
);
--> statement-breakpoint
CREATE TABLE "workflow_stages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"service_type_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"public_label" text NOT NULL,
	"position" integer NOT NULL,
	"is_initial" boolean DEFAULT false NOT NULL,
	"is_terminal" boolean DEFAULT false NOT NULL,
	"closes_on_enter" boolean DEFAULT false NOT NULL,
	"closable" boolean DEFAULT false NOT NULL,
	"close_guards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"allows_hold" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_stages_type_key" UNIQUE("service_type_id","key"),
	CONSTRAINT "workflow_stages_id_business" UNIQUE("id","business_id"),
	CONSTRAINT "workflow_stages_id_type" UNIQUE("id","service_type_id")
);
--> statement-breakpoint
CREATE TABLE "workflow_transitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"service_type_id" uuid NOT NULL,
	"from_stage_id" uuid NOT NULL,
	"to_stage_id" uuid NOT NULL,
	"kind" "transition_kind" NOT NULL,
	"label" text NOT NULL,
	"allowed_role_keys" text[] NOT NULL,
	"guards" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requires_reason" boolean DEFAULT false NOT NULL,
	"sets_resolution" "ticket_resolution",
	"allowed_while_on_hold" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_transitions_edge" UNIQUE("service_type_id","from_stage_id","to_stage_id"),
	CONSTRAINT "workflow_transitions_id_business" UNIQUE("id","business_id")
);
--> statement-breakpoint
CREATE TABLE "rate_limit_buckets" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"estimate_id" uuid NOT NULL,
	"decision" "approval_decision" NOT NULL,
	"decided_by_name" text NOT NULL,
	"decided_at" timestamp with time zone NOT NULL,
	"supersedes_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "approvals_id_ticket_business" UNIQUE("id","ticket_id","business_id")
);
--> statement-breakpoint
CREATE TABLE "estimates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	"notes" text,
	"supersedes_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "estimates_id_ticket_business" UNIQUE("id","ticket_id","business_id"),
	CONSTRAINT "estimates_amount_positive" CHECK ("estimates"."amount_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "handovers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"collected_by_name" text NOT NULL,
	"collected_at" timestamp with time zone NOT NULL,
	"notes" text,
	"supersedes_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "handovers_id_ticket_business" UNIQUE("id","ticket_id","business_id")
);
--> statement-breakpoint
CREATE TABLE "inspections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"findings" text NOT NULL,
	"supersedes_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "inspections_id_ticket_business" UNIQUE("id","ticket_id","business_id")
);
--> statement-breakpoint
CREATE TABLE "repair_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"notes" text NOT NULL,
	"supersedes_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "repair_entries_id_ticket_business" UNIQUE("id","ticket_id","business_id")
);
--> statement-breakpoint
CREATE TABLE "test_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"outcome" "test_outcome" NOT NULL,
	"notes" text,
	"supersedes_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "test_results_id_ticket_business" UNIQUE("id","ticket_id","business_id")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"phone_e164" text NOT NULL,
	"email" text,
	"preferred_language" "preferred_language" DEFAULT 'en' NOT NULL,
	"recording_consent" boolean DEFAULT false NOT NULL,
	"recording_consent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "customers_id_business" UNIQUE("id","business_id"),
	CONSTRAINT "customers_phone_e164" CHECK ("customers"."phone_e164" ~ '^\+[1-9][0-9]{6,14}$')
);
--> statement-breakpoint
CREATE TABLE "ticket_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"kind" "photo_kind" NOT NULL,
	"storage_path" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"caption" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "ticket_photos_storage_path_unique" UNIQUE("storage_path")
);
--> statement-breakpoint
CREATE TABLE "tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"ticket_number" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"service_type_id" uuid NOT NULL,
	"stage_id" uuid NOT NULL,
	"priority" "ticket_priority" DEFAULT 'normal' NOT NULL,
	"item_type" text NOT NULL,
	"item_brand" text,
	"item_model" text,
	"item_identifier" text,
	"item_condition_notes" text,
	"problem_description" text NOT NULL,
	"expected_date" date,
	"assigned_technician_id" uuid,
	"on_hold" boolean DEFAULT false NOT NULL,
	"hold_reason" "hold_reason",
	"hold_note" text,
	"hold_since" timestamp with time zone,
	"resolution" "ticket_resolution",
	"closed_at" timestamp with time zone,
	"qr_token_version" integer DEFAULT 1 NOT NULL,
	"qr_revoked_at" timestamp with time zone,
	"custom_fields" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "tickets_id_business" UNIQUE("id","business_id"),
	CONSTRAINT "tickets_business_number" UNIQUE("business_id","ticket_number"),
	CONSTRAINT "tickets_business_seq" UNIQUE("business_id","seq")
);
--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_supersedes_same_ticket" FOREIGN KEY ("supersedes_id","ticket_id","business_id") REFERENCES "public"."notes"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_customer_same_business" FOREIGN KEY ("recipient_customer_id","business_id") REFERENCES "public"."customers"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_history" ADD CONSTRAINT "ticket_history_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_history" ADD CONSTRAINT "ticket_history_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_history" ADD CONSTRAINT "ticket_history_from_same_business" FOREIGN KEY ("from_stage_id","business_id") REFERENCES "public"."workflow_stages"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_history" ADD CONSTRAINT "ticket_history_to_same_business" FOREIGN KEY ("to_stage_id","business_id") REFERENCES "public"."workflow_stages"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_history" ADD CONSTRAINT "ticket_history_transition_same_business" FOREIGN KEY ("transition_id","business_id") REFERENCES "public"."workflow_transitions"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_definitions" ADD CONSTRAINT "custom_field_definitions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_field_definitions" ADD CONSTRAINT "custom_field_definitions_type_same_business" FOREIGN KEY ("service_type_id","business_id") REFERENCES "public"."service_types"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "label_presets" ADD CONSTRAINT "label_presets_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "label_presets" ADD CONSTRAINT "label_presets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_types" ADD CONSTRAINT "service_types_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_types" ADD CONSTRAINT "service_types_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_types" ADD CONSTRAINT "service_types_preset_same_business" FOREIGN KEY ("label_preset_id","business_id") REFERENCES "public"."label_presets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_stages" ADD CONSTRAINT "workflow_stages_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_stages" ADD CONSTRAINT "workflow_stages_type_same_business" FOREIGN KEY ("service_type_id","business_id") REFERENCES "public"."service_types"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_type_same_business" FOREIGN KEY ("service_type_id","business_id") REFERENCES "public"."service_types"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_from_same_type" FOREIGN KEY ("from_stage_id","service_type_id") REFERENCES "public"."workflow_stages"("id","service_type_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_transitions" ADD CONSTRAINT "workflow_transitions_to_same_type" FOREIGN KEY ("to_stage_id","service_type_id") REFERENCES "public"."workflow_stages"("id","service_type_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_supersedes_same_ticket" FOREIGN KEY ("supersedes_id","ticket_id","business_id") REFERENCES "public"."approvals"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_estimate_same_ticket" FOREIGN KEY ("estimate_id","ticket_id","business_id") REFERENCES "public"."estimates"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_supersedes_same_ticket" FOREIGN KEY ("supersedes_id","ticket_id","business_id") REFERENCES "public"."estimates"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_supersedes_same_ticket" FOREIGN KEY ("supersedes_id","ticket_id","business_id") REFERENCES "public"."handovers"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_supersedes_same_ticket" FOREIGN KEY ("supersedes_id","ticket_id","business_id") REFERENCES "public"."inspections"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repair_entries" ADD CONSTRAINT "repair_entries_supersedes_same_ticket" FOREIGN KEY ("supersedes_id","ticket_id","business_id") REFERENCES "public"."repair_entries"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_results" ADD CONSTRAINT "test_results_supersedes_same_ticket" FOREIGN KEY ("supersedes_id","ticket_id","business_id") REFERENCES "public"."test_results"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_photos" ADD CONSTRAINT "ticket_photos_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_photos" ADD CONSTRAINT "ticket_photos_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_photos" ADD CONSTRAINT "ticket_photos_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_customer_same_business" FOREIGN KEY ("customer_id","business_id") REFERENCES "public"."customers"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_type_same_business" FOREIGN KEY ("service_type_id","business_id") REFERENCES "public"."service_types"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_stage_same_type" FOREIGN KEY ("stage_id","service_type_id") REFERENCES "public"."workflow_stages"("id","service_type_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_technician_same_business" FOREIGN KEY ("business_id","assigned_technician_id") REFERENCES "public"."memberships"("business_id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_entity" ON "audit_log" USING btree ("business_id","entity_type","entity_id","occurred_at");--> statement-breakpoint
CREATE INDEX "events_business" ON "events" USING btree ("business_id","occurred_at");--> statement-breakpoint
CREATE INDEX "events_pending" ON "events" USING btree ("occurred_at") WHERE dispatched_at is null;--> statement-breakpoint
CREATE INDEX "notes_ticket" ON "notes" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "notification_log_business" ON "notification_log" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_history_idempotency" ON "ticket_history" USING btree ("business_id","idempotency_key") WHERE idempotency_key is not null;--> statement-breakpoint
CREATE INDEX "ticket_history_ticket" ON "ticket_history" USING btree ("business_id","ticket_id","occurred_at");--> statement-breakpoint
CREATE INDEX "label_presets_business" ON "label_presets" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "service_types_preset" ON "service_types" USING btree ("label_preset_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_stages_one_initial" ON "workflow_stages" USING btree ("service_type_id") WHERE is_initial;--> statement-breakpoint
CREATE INDEX "workflow_stages_business" ON "workflow_stages" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "workflow_transitions_business" ON "workflow_transitions" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "workflow_transitions_from" ON "workflow_transitions" USING btree ("from_stage_id");--> statement-breakpoint
CREATE INDEX "workflow_transitions_to" ON "workflow_transitions" USING btree ("to_stage_id");--> statement-breakpoint
CREATE INDEX "approvals_ticket" ON "approvals" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "estimates_ticket" ON "estimates" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "handovers_ticket" ON "handovers" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "inspections_ticket" ON "inspections" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "repair_entries_ticket" ON "repair_entries" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "test_results_ticket" ON "test_results" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customers_business_phone" ON "customers" USING btree ("business_id","phone_e164") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "customers_business_name" ON "customers" USING btree ("business_id",lower("full_name"));--> statement-breakpoint
CREATE INDEX "ticket_photos_ticket" ON "ticket_photos" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "tickets_open_by_stage" ON "tickets" USING btree ("business_id","stage_id") WHERE closed_at is null and deleted_at is null;--> statement-breakpoint
CREATE INDEX "tickets_technician" ON "tickets" USING btree ("business_id","assigned_technician_id");--> statement-breakpoint
CREATE INDEX "tickets_customer" ON "tickets" USING btree ("business_id","customer_id");--> statement-breakpoint
CREATE INDEX "tickets_created" ON "tickets" USING btree ("business_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "tickets_open_expected" ON "tickets" USING btree ("business_id","expected_date") WHERE closed_at is null;