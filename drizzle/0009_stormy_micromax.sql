ALTER TYPE "public"."photo_kind" ADD VALUE 'signature';--> statement-breakpoint
CREATE TABLE "ticket_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"item_type" text NOT NULL,
	"brand" text,
	"model" text,
	"identifier" text,
	"accessories" text[] DEFAULT '{}'::text[] NOT NULL,
	"condition_notes" text,
	"problem" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "ticket_items_id_business" UNIQUE("id","business_id")
);
--> statement-breakpoint
ALTER TABLE "ticket_items" ADD CONSTRAINT "ticket_items_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_items" ADD CONSTRAINT "ticket_items_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ticket_items" ADD CONSTRAINT "ticket_items_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_items_ticket" ON "ticket_items" USING btree ("business_id","ticket_id","position");--> statement-breakpoint
CREATE INDEX "ticket_items_identifier" ON "ticket_items" USING btree ("business_id",upper("identifier"));