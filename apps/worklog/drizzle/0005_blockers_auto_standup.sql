ALTER TABLE "entries" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "generations" ADD COLUMN "auto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "auto_standup_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "auto_standup_time" time DEFAULT '09:00:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "last_auto_standup_on" date;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "slack_webhook" text;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "slack_last_error" text;--> statement-breakpoint
CREATE INDEX "entries_open_blockers_idx" ON "entries" USING btree ("user_id","entry_date") WHERE "entries"."is_blocker" and "entries"."resolved_at" is null;