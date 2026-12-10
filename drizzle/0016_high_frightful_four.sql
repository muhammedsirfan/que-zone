ALTER TABLE "notification_log" ADD COLUMN "event_id" uuid;--> statement-breakpoint
CREATE INDEX "notification_log_event" ON "notification_log" USING btree ("event_id");