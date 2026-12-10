ALTER TYPE "public"."actor_type" ADD VALUE 'customer';--> statement-breakpoint
CREATE TABLE "callback_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"source" text NOT NULL,
	"preferred_time" text,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"done_by" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "callback_requests_source" CHECK ("callback_requests"."source" in ('voice', 'tracking')),
	CONSTRAINT "callback_requests_status" CHECK ("callback_requests"."status" in ('open', 'done'))
);
--> statement-breakpoint
ALTER TABLE "notification_log" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "approvals" ADD COLUMN "channel" text DEFAULT 'in_person' NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "tracking_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN "tracking_revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_customer_same_business" FOREIGN KEY ("customer_id","business_id") REFERENCES "public"."customers"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "callback_requests_ticket" ON "callback_requests" USING btree ("business_id","ticket_id");--> statement-breakpoint
CREATE INDEX "callback_requests_open" ON "callback_requests" USING btree ("business_id","created_at") WHERE status = 'open';--> statement-breakpoint
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_channel" CHECK ("approvals"."channel" in ('in_person', 'phone', 'tracking_link', 'voice_agent'));