CREATE TABLE "valuation_observations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sequence" bigserial NOT NULL,
	"round_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"round_version" integer NOT NULL,
	"policy_version" text NOT NULL,
	"valuation" jsonb NOT NULL,
	"snapshot_facts" jsonb NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "valuation_observations_sequence_unique" UNIQUE("sequence"),
	CONSTRAINT "observation_round_version" CHECK ("valuation_observations"."round_version" >= 0),
	CONSTRAINT "observation_status" CHECK ("valuation_observations"."valuation"->>'status' IN ('complete', 'incomplete'))
);
--> statement-breakpoint
CREATE TABLE "round_commands" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"operation" text NOT NULL,
	"key" text NOT NULL,
	"digest" text NOT NULL,
	"result" jsonb NOT NULL,
	"committed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "round_command_idempotency" UNIQUE("actor_id","operation","key")
);
--> statement-breakpoint
CREATE TABLE "rule_revisions" (
	"round_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"rules" jsonb NOT NULL,
	"changed_by_account_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "rule_revisions_round_id_version_pk" PRIMARY KEY("round_id","version"),
	CONSTRAINT "rule_revision_version" CHECK ("rule_revisions"."version" >= 0)
);
--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "pause_reason" text;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "archive_snapshot" jsonb;--> statement-breakpoint
-- Reviewed: keep all FKs search-path relative for isolated PostgreSQL tests.
ALTER TABLE "valuation_observations" ADD CONSTRAINT "valuation_observations_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "valuation_observations" ADD CONSTRAINT "valuation_observations_owner_id_accounts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "valuation_observations" ADD CONSTRAINT "observation_round_owner" FOREIGN KEY ("round_id","owner_id") REFERENCES "rounds"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_commands" ADD CONSTRAINT "round_commands_actor_id_accounts_id_fk" FOREIGN KEY ("actor_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_commands" ADD CONSTRAINT "round_commands_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "round_commands" ADD CONSTRAINT "command_round_owner" FOREIGN KEY ("round_id","actor_id") REFERENCES "rounds"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_revisions" ADD CONSTRAINT "rule_revisions_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rule_revisions" ADD CONSTRAINT "rule_revisions_changed_by_account_id_accounts_id_fk" FOREIGN KEY ("changed_by_account_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "observation_history_idx" ON "valuation_observations" USING btree ("round_id","sequence");--> statement-breakpoint
CREATE UNIQUE INDEX "round_one_active_per_owner" ON "rounds" USING btree ("owner_id") WHERE "rounds"."status" = 'active';--> statement-breakpoint
-- Phase 1 could latch only a loss pause; preserve that state, not clear it.
UPDATE "rounds" SET "pause_reason" = 'loss' WHERE "paused" = true;--> statement-breakpoint
-- Do not reconstruct missing pre-Phase-2 rule history from current rules.
ALTER TABLE "rounds" ADD CONSTRAINT "round_pause_reason" CHECK ("rounds"."paused" = ("rounds"."pause_reason" IS NOT NULL) AND ("rounds"."pause_reason" IS NULL OR "rounds"."pause_reason" IN ('manual', 'loss')));--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "round_archive_snapshot" CHECK ("rounds"."archive_snapshot" IS NULL OR "rounds"."status" = 'archived');
