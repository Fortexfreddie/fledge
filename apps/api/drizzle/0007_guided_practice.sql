CREATE TABLE "guided_agreements" (
	"link_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"invitation_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"learner_id" uuid NOT NULL,
	"rule_version" integer NOT NULL,
	"terms" jsonb NOT NULL,
	"consent" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "guided_agreements_link_id_revision_pk" PRIMARY KEY("link_id","revision"),
	CONSTRAINT "guided_scope" UNIQUE("link_id","revision","round_id","learner_id"),
	CONSTRAINT "guided_version" CHECK ("guided_agreements"."revision" > 0 AND "guided_agreements"."rule_version" >= 0 AND "guided_agreements"."terms"->>'mode' = 'guided-v1')
);
--> statement-breakpoint
CREATE TABLE "guided_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"link_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"learner_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"instrument_id" text NOT NULL,
	"impact" jsonb NOT NULL,
	"status" text NOT NULL,
	"shared_message" text,
	"guardian_message" text,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	CONSTRAINT "guided_status" CHECK ("guided_requests"."status" IN ('pending','approved','declined','expired','cancelled','invalidated','used') AND "guided_requests"."expires_at" > "guided_requests"."created_at")
);
--> statement-breakpoint
ALTER TABLE "family_invitations" ADD COLUMN "proposal" jsonb;--> statement-breakpoint
ALTER TABLE "family_links" ADD COLUMN "guided_revision" integer;--> statement-breakpoint
ALTER TABLE "family_links" ADD COLUMN "historical" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "fills" ADD COLUMN "approval_id" uuid;--> statement-breakpoint
ALTER TABLE "rounds" ADD COLUMN "guided_link_id" uuid;--> statement-breakpoint
-- Search-path relative, including inside isolated migration tests.
ALTER TABLE "guided_agreements" ADD CONSTRAINT "guided_agreements_link_id_family_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "family_links"("id");--> statement-breakpoint
ALTER TABLE "guided_agreements" ADD CONSTRAINT "guided_agreements_invitation_id_family_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "family_invitations"("id");--> statement-breakpoint
ALTER TABLE "guided_agreements" ADD CONSTRAINT "guided_owner" FOREIGN KEY ("round_id","learner_id") REFERENCES "rounds"("id","owner_id");--> statement-breakpoint
ALTER TABLE "guided_requests" ADD CONSTRAINT "guided_requests_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "instruments"("id");--> statement-breakpoint
ALTER TABLE "guided_requests" ADD CONSTRAINT "guided_request_scope" FOREIGN KEY ("link_id","revision","round_id","learner_id") REFERENCES "guided_agreements"("link_id","revision","round_id","learner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "guided_open_asset" ON "guided_requests" USING btree ("link_id","instrument_id") WHERE "guided_requests"."status" IN ('pending','approved');--> statement-breakpoint
CREATE INDEX "guided_activity" ON "guided_requests" USING btree ("link_id","created_at");--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_approval_id_guided_requests_id_fk" FOREIGN KEY ("approval_id") REFERENCES "guided_requests"("id");--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_guided_link_id_family_links_id_fk" FOREIGN KEY ("guided_link_id") REFERENCES "family_links"("id");--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_approval_id_unique" UNIQUE("approval_id");
