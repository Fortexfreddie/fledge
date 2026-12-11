CREATE TABLE "replay_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"learner_token_hash" text NOT NULL,
	"guardian_token_hash" text NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"state" jsonb NOT NULL,
	"last_command_role" text,
	"last_command_digest" text,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "replay_valid_tokens" CHECK ("replay_sessions"."learner_token_hash" ~ '^[a-f0-9]{64}$' AND "replay_sessions"."guardian_token_hash" ~ '^[a-f0-9]{64}$' AND "replay_sessions"."learner_token_hash" <> "replay_sessions"."guardian_token_hash"),
	CONSTRAINT "replay_time_order" CHECK ("replay_sessions"."expires_at" > "replay_sessions"."created_at"),
	CONSTRAINT "replay_last_command" CHECK (
    ("replay_sessions"."version" = 0 AND "replay_sessions"."last_command_role" IS NULL AND "replay_sessions"."last_command_digest" IS NULL) OR
    ("replay_sessions"."version" > 0 AND "replay_sessions"."last_command_role" IS NOT NULL AND "replay_sessions"."last_command_role" IN ('learner', 'guardian') AND "replay_sessions"."last_command_digest" IS NOT NULL)
  )
);
--> statement-breakpoint
CREATE INDEX "replay_expiry_idx" ON "replay_sessions" USING btree ("expires_at");