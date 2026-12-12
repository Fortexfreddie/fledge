CREATE TABLE "learning_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"activity_id" text NOT NULL,
	"mission_id" text,
	"content_version" text NOT NULL,
	"activity" jsonb NOT NULL,
	"progress" jsonb NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"eligible_local_date" text,
	"review_stage" integer,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "learning_attempt_owner" UNIQUE("id","account_id"),
	CONSTRAINT "learning_attempt_kind" CHECK ("learning_attempts"."kind" IN ('mission', 'challenge', 'review', 'quick', 'practice')),
	CONSTRAINT "learning_attempt_version" CHECK ("learning_attempts"."version" >= 0),
	CONSTRAINT "learning_review_stage" CHECK (("learning_attempts"."kind" = 'review' AND "learning_attempts"."review_stage" IS NOT NULL AND "learning_attempts"."review_stage" IN (1, 2)) OR ("learning_attempts"."kind" <> 'review' AND "learning_attempts"."review_stage" IS NULL)),
	CONSTRAINT "learning_attempt_dates" CHECK ("learning_attempts"."updated_at" >= "learning_attempts"."created_at" AND ("learning_attempts"."completed_at" IS NULL OR "learning_attempts"."completed_at" >= "learning_attempts"."created_at"))
);
--> statement-breakpoint
CREATE TABLE "learning_awards" (
	"account_id" uuid NOT NULL,
	"question_id" text NOT NULL,
	"attempt_id" uuid NOT NULL,
	"xp" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "learning_awards_account_id_question_id_pk" PRIMARY KEY("account_id","question_id"),
	CONSTRAINT "learning_award_ten" CHECK ("learning_awards"."xp" = 10)
);
--> statement-breakpoint
CREATE TABLE "learning_commands" (
	"account_id" uuid NOT NULL,
	"operation" text NOT NULL,
	"key" text NOT NULL,
	"digest" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "learning_commands_account_id_operation_key_pk" PRIMARY KEY("account_id","operation","key")
);
--> statement-breakpoint
CREATE TABLE "learning_days" (
	"account_id" uuid NOT NULL,
	"local_date" text NOT NULL,
	"time_zone" text NOT NULL,
	"attempt_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "learning_days_account_id_local_date_pk" PRIMARY KEY("account_id","local_date"),
	CONSTRAINT "learning_day_format" CHECK ("learning_days"."local_date" ~ '^\d{4}-\d{2}-\d{2}$')
);
--> statement-breakpoint
CREATE TABLE "learning_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sequence" bigserial NOT NULL,
	"account_id" uuid NOT NULL,
	"attempt_id" uuid NOT NULL,
	"question_id" text NOT NULL,
	"type" text NOT NULL,
	"choice_id" text,
	"correct" boolean,
	"first_answer" boolean NOT NULL,
	"without_hint" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "learning_events_sequence_unique" UNIQUE("sequence"),
	CONSTRAINT "learning_event_type" CHECK (("learning_events"."type" = 'answer' AND "learning_events"."choice_id" IS NOT NULL AND "learning_events"."correct" IS NOT NULL) OR ("learning_events"."type" = 'hint' AND "learning_events"."choice_id" IS NULL AND "learning_events"."correct" IS NULL AND NOT "learning_events"."first_answer"))
);
--> statement-breakpoint
CREATE TABLE "learning_notebook" (
	"account_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"entry" jsonb NOT NULL,
	"version" integer NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "learning_notebook_account_id_item_id_pk" PRIMARY KEY("account_id","item_id"),
	CONSTRAINT "learning_notebook_version" CHECK ("learning_notebook"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "learning_profiles" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"time_zone" text DEFAULT 'UTC' NOT NULL,
	"time_zone_locked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_reviews" (
	"account_id" uuid NOT NULL,
	"mission_id" text NOT NULL,
	"stage" integer NOT NULL,
	"due_local_date" text,
	"completed_at" timestamp with time zone,
	CONSTRAINT "learning_reviews_account_id_mission_id_pk" PRIMARY KEY("account_id","mission_id"),
	CONSTRAINT "learning_review_progress" CHECK (("learning_reviews"."stage" IN (1,2) AND "learning_reviews"."due_local_date" IS NOT NULL AND "learning_reviews"."completed_at" IS NULL) OR ("learning_reviews"."stage" = 3 AND "learning_reviews"."due_local_date" IS NULL AND "learning_reviews"."completed_at" IS NOT NULL))
);
--> statement-breakpoint
-- Search-path-relative references keep this exact additive migration usable in
-- isolated test schemas as well as the normal application schema.
ALTER TABLE "learning_attempts" ADD CONSTRAINT "learning_attempts_account_id_learning_profiles_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "learning_profiles"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_awards" ADD CONSTRAINT "learning_awards_account_id_learning_profiles_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "learning_profiles"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_awards" ADD CONSTRAINT "learning_award_owned_attempt" FOREIGN KEY ("attempt_id","account_id") REFERENCES "learning_attempts"("id","account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_commands" ADD CONSTRAINT "learning_commands_account_id_learning_profiles_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "learning_profiles"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_days" ADD CONSTRAINT "learning_days_account_id_learning_profiles_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "learning_profiles"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_days" ADD CONSTRAINT "learning_day_owned_attempt" FOREIGN KEY ("attempt_id","account_id") REFERENCES "learning_attempts"("id","account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_events" ADD CONSTRAINT "learning_events_account_id_learning_profiles_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "learning_profiles"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_events" ADD CONSTRAINT "learning_event_owned_attempt" FOREIGN KEY ("attempt_id","account_id") REFERENCES "learning_attempts"("id","account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_notebook" ADD CONSTRAINT "learning_notebook_account_id_learning_profiles_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "learning_profiles"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_profiles" ADD CONSTRAINT "learning_profiles_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_reviews" ADD CONSTRAINT "learning_reviews_account_id_learning_profiles_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "learning_profiles"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_one_open_activity" ON "learning_attempts" USING btree ("account_id","kind","activity_id") WHERE "learning_attempts"."completed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "learning_attempt_resume" ON "learning_attempts" USING btree ("account_id","updated_at");--> statement-breakpoint
CREATE INDEX "learning_event_account_question" ON "learning_events" USING btree ("account_id","question_id","created_at");
