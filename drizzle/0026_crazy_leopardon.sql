CREATE TABLE "chat_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"language" text NOT NULL,
	"included" boolean NOT NULL,
	"cost_minor" bigint DEFAULT 0 NOT NULL,
	"ledger_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chat_sessions_id_business" UNIQUE("id","business_id"),
	CONSTRAINT "chat_sessions_language" CHECK (language in ('en', 'ar', 'hi')),
	CONSTRAINT "chat_sessions_cost" CHECK ("chat_sessions"."cost_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "wallet_ledger" DROP CONSTRAINT "wallet_ledger_kind";--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "included_chats" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "included_voice_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "chat_price_minor" integer DEFAULT 25 NOT NULL;--> statement-breakpoint
ALTER TABLE "chat_sessions" ADD CONSTRAINT "chat_sessions_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_sessions" ADD CONSTRAINT "chat_sessions_ticket_same_business" FOREIGN KEY ("ticket_id","business_id") REFERENCES "public"."tickets"("id","business_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_sessions_business" ON "chat_sessions" USING btree ("business_id","created_at");--> statement-breakpoint
ALTER TABLE "wallet_ledger" ADD CONSTRAINT "wallet_ledger_kind" CHECK (kind in ('topup', 'call_charge', 'chat_charge', 'usage_charge', 'adjustment', 'refund'));