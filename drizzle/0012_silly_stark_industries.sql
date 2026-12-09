CREATE TABLE "estimate_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"estimate_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(10, 2) NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "estimate_lines_kind" CHECK ("estimate_lines"."kind" in ('part', 'labour', 'other')),
	CONSTRAINT "estimate_lines_quantity_positive" CHECK ("estimate_lines"."quantity" > 0),
	CONSTRAINT "estimate_lines_price_not_negative" CHECK ("estimate_lines"."unit_price_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "handover_item_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"method" text NOT NULL,
	"checked" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "handover_item_checks_method" CHECK ("handover_item_checks"."method" in ('scan', 'manual'))
);
--> statement-breakpoint
ALTER TABLE "estimates" ADD COLUMN "subtotal_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "estimates" ADD COLUMN "tax_rate_bp" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "estimates" ADD COLUMN "tax_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ticket_items" ADD CONSTRAINT "ticket_items_id_ticket_business" UNIQUE("id","ticket_id","business_id");--> statement-breakpoint
ALTER TABLE "estimate_lines" ADD CONSTRAINT "estimate_lines_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "estimate_lines" ADD CONSTRAINT "estimate_lines_estimate_same_ticket" FOREIGN KEY ("estimate_id","ticket_id","business_id") REFERENCES "public"."estimates"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_item_checks" ADD CONSTRAINT "handover_item_checks_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_item_checks" ADD CONSTRAINT "handover_item_checks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_item_checks" ADD CONSTRAINT "handover_item_checks_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "handover_item_checks" ADD CONSTRAINT "handover_item_checks_item_same_ticket" FOREIGN KEY ("item_id","ticket_id","business_id") REFERENCES "public"."ticket_items"("id","ticket_id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "estimate_lines_estimate" ON "estimate_lines" USING btree ("business_id","estimate_id","position");--> statement-breakpoint
CREATE INDEX "handover_item_checks_ticket" ON "handover_item_checks" USING btree ("business_id","ticket_id","created_at");--> statement-breakpoint
-- Older estimates have one total and no lines: the subtotal is that total and no tax was added. Estimates
-- are append-only, so the trigger is off for this one backfill.
ALTER TABLE "estimates" DISABLE TRIGGER estimates_append_only;--> statement-breakpoint
UPDATE "estimates" SET "subtotal_minor" = "amount_minor";--> statement-breakpoint
ALTER TABLE "estimates" ENABLE TRIGGER estimates_append_only;--> statement-breakpoint
ALTER TABLE "estimates" ADD CONSTRAINT "estimates_total_adds_up" CHECK ("estimates"."amount_minor" = "estimates"."subtotal_minor" + "estimates"."tax_minor");