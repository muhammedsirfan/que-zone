CREATE TABLE "agent_api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key_prefix" text NOT NULL,
	"key_hash" text NOT NULL,
	"created_by" uuid,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_api_keys_id_business" UNIQUE("id","business_id"),
	CONSTRAINT "agent_api_keys_name_length" CHECK (char_length("agent_api_keys"."name") between 1 and 60)
);
--> statement-breakpoint
CREATE TABLE "call_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_id" text,
	"channel" text NOT NULL,
	"language" text NOT NULL,
	"caller_last4" text,
	"customer_id" uuid,
	"ticket_id" uuid,
	"verified" boolean DEFAULT false NOT NULL,
	"api_key_id" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"duration_seconds" integer,
	"outcome" text,
	"summary" text,
	"cost_minor" bigint,
	"ledger_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "call_sessions_id_business" UNIQUE("id","business_id"),
	CONSTRAINT "call_sessions_channel" CHECK (channel in ('phone', 'web')),
	CONSTRAINT "call_sessions_language" CHECK (language in ('en', 'ar', 'hi')),
	CONSTRAINT "call_sessions_outcome" CHECK (outcome is null or outcome in ('status_given', 'note_added', 'callback_requested', 'not_verified', 'handed_to_staff', 'failed')),
	CONSTRAINT "call_sessions_last4" CHECK ("call_sessions"."caller_last4" is null or "call_sessions"."caller_last4" ~ '^[0-9]{4}$'),
	CONSTRAINT "call_sessions_duration" CHECK ("call_sessions"."duration_seconds" is null or "call_sessions"."duration_seconds" >= 0),
	CONSTRAINT "call_sessions_summary_length" CHECK (char_length("call_sessions"."summary") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "agent_api_keys" ADD CONSTRAINT "agent_api_keys_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_api_keys" ADD CONSTRAINT "agent_api_keys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_key_same_business" FOREIGN KEY ("api_key_id","business_id") REFERENCES "public"."agent_api_keys"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_customer_same_business" FOREIGN KEY ("customer_id","business_id") REFERENCES "public"."customers"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agent_api_keys_hash" ON "agent_api_keys" USING btree ("key_hash");--> statement-breakpoint
CREATE INDEX "agent_api_keys_business" ON "agent_api_keys" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "call_sessions_business" ON "call_sessions" USING btree ("business_id","started_at");--> statement-breakpoint
CREATE INDEX "call_sessions_ticket" ON "call_sessions" USING btree ("business_id","ticket_id");--> statement-breakpoint
ALTER TABLE "wallet_ledger" ADD CONSTRAINT "wallet_ledger_call_same_business" FOREIGN KEY ("call_session_id","business_id") REFERENCES "public"."call_sessions"("id","business_id") ON DELETE no action ON UPDATE no action;