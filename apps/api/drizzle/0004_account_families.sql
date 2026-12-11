CREATE TABLE "family_invitations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"guardian_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"limit_percent" numeric NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"cancelled_at" timestamp with time zone,
	"accepted_at" timestamp with time zone,
	CONSTRAINT "family_invitations_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "family_invitation_token" CHECK ("family_invitations"."token_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "family_invitation_limit" CHECK ("family_invitations"."limit_percent" BETWEEN 1 AND 100 AND "family_invitations"."limit_percent" = trunc("family_invitations"."limit_percent")),
	CONSTRAINT "family_invitation_lifetime" CHECK ("family_invitations"."created_at" < "family_invitations"."expires_at" AND ("family_invitations"."accepted_at" IS NULL OR ("family_invitations"."accepted_at" >= "family_invitations"."created_at" AND "family_invitations"."accepted_at" < "family_invitations"."expires_at"))),
	CONSTRAINT "family_invitation_terminal" CHECK ("family_invitations"."accepted_at" IS NULL OR "family_invitations"."cancelled_at" IS NULL)
);
--> statement-breakpoint
CREATE TABLE "family_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"invitation_id" uuid NOT NULL,
	"guardian_id" uuid NOT NULL,
	"learner_id" uuid NOT NULL,
	"limit_percent" numeric NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"lesson_state" jsonb DEFAULT '{"request":null,"outcome":null,"privateContent":null}'::jsonb NOT NULL,
	"lesson_version" integer DEFAULT 0 NOT NULL,
	"lesson_last_command_role" text,
	"lesson_last_command_digest" text,
	CONSTRAINT "family_links_invitation_id_unique" UNIQUE("invitation_id"),
	CONSTRAINT "family_different_people" CHECK ("family_links"."guardian_id" <> "family_links"."learner_id"),
	CONSTRAINT "family_link_limit" CHECK ("family_links"."limit_percent" BETWEEN 1 AND 100 AND "family_links"."limit_percent" = trunc("family_links"."limit_percent")),
	CONSTRAINT "family_link_lifetime" CHECK ("family_links"."ended_at" IS NULL OR "family_links"."ended_at" >= "family_links"."created_at"),
	CONSTRAINT "family_lesson_version" CHECK ("family_links"."lesson_version" >= 0),
	CONSTRAINT "family_lesson_last_command" CHECK (("family_links"."lesson_last_command_role" IS NULL) = ("family_links"."lesson_last_command_digest" IS NULL)
    AND ("family_links"."lesson_last_command_role" IS NULL OR "family_links"."lesson_last_command_role" IN ('learner', 'guardian'))
    AND ("family_links"."lesson_last_command_digest" IS NULL OR "family_links"."lesson_last_command_digest" ~ '^[a-f0-9]{64}$'))
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "role" text DEFAULT 'teen' NOT NULL;--> statement-breakpoint
ALTER TABLE "family_invitations" ADD CONSTRAINT "family_invitations_guardian_id_accounts_id_fk" FOREIGN KEY ("guardian_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_invitation_id_family_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "family_invitations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_guardian_id_accounts_id_fk" FOREIGN KEY ("guardian_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "family_links" ADD CONSTRAINT "family_links_learner_id_learner_states_account_id_fk" FOREIGN KEY ("learner_id") REFERENCES "learner_states"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "family_invitation_guardian_idx" ON "family_invitations" USING btree ("guardian_id","expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "family_one_active_guardian" ON "family_links" USING btree ("learner_id") WHERE "family_links"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "family_link_learner_idx" ON "family_links" USING btree ("learner_id","created_at");--> statement-breakpoint
CREATE INDEX "family_link_guardian_idx" ON "family_links" USING btree ("guardian_id","created_at") WHERE "family_links"."ended_at" IS NULL;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "account_onboarding_role" CHECK ("accounts"."role" IN ('teen', 'parent'));
