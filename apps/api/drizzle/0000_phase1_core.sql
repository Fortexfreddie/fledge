CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"issuer" text NOT NULL,
	"subject" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "account_external_identity" UNIQUE("issuer","subject")
);
--> statement-breakpoint
CREATE TABLE "cash_journal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"round_id" uuid NOT NULL,
	"fill_id" uuid,
	"kind" text NOT NULL,
	"delta_usd" numeric NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cash_journal_fill_id_unique" UNIQUE("fill_id"),
	CONSTRAINT "journal_finite" CHECK ("cash_journal"."delta_usd" > '-Infinity'::numeric AND "cash_journal"."delta_usd" < 'Infinity'::numeric),
	CONSTRAINT "journal_cause" CHECK (("cash_journal"."kind" = 'opening' AND "cash_journal"."fill_id" IS NULL AND "cash_journal"."delta_usd" > 0) OR ("cash_journal"."kind" = 'buy' AND "cash_journal"."fill_id" IS NOT NULL AND "cash_journal"."delta_usd" < 0) OR ("cash_journal"."kind" = 'sell' AND "cash_journal"."fill_id" IS NOT NULL AND "cash_journal"."delta_usd" > 0))
);
--> statement-breakpoint
CREATE TABLE "fills" (
	"id" uuid PRIMARY KEY NOT NULL,
	"sequence" bigserial NOT NULL,
	"preview_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"instrument_id" text NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"action" text NOT NULL,
	"amount_usd" numeric NOT NULL,
	"units" numeric NOT NULL,
	"accepted_price" numeric NOT NULL,
	"rounding_residual_usd" numeric NOT NULL,
	"basis_removed_usd" numeric NOT NULL,
	"realized_pnl_usd" numeric NOT NULL,
	"resulting_cash" numeric NOT NULL,
	"policy_version" text NOT NULL,
	"filled_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fills_sequence_unique" UNIQUE("sequence"),
	CONSTRAINT "fills_preview_id_unique" UNIQUE("preview_id"),
	CONSTRAINT "fill_positive_inputs" CHECK ("fills"."amount_usd" > 0 AND "fills"."amount_usd" < 'Infinity'::numeric AND "fills"."units" > 0 AND "fills"."units" < 'Infinity'::numeric AND "fills"."accepted_price" > 0 AND "fills"."accepted_price" < 'Infinity'::numeric),
	CONSTRAINT "fill_accounting_finite" CHECK ("fills"."rounding_residual_usd" > '-Infinity'::numeric AND "fills"."rounding_residual_usd" < 'Infinity'::numeric AND "fills"."realized_pnl_usd" > '-Infinity'::numeric AND "fills"."realized_pnl_usd" < 'Infinity'::numeric AND "fills"."basis_removed_usd" >= 0 AND "fills"."basis_removed_usd" < 'Infinity'::numeric AND "fills"."resulting_cash" >= 0 AND "fills"."resulting_cash" < 'Infinity'::numeric),
	CONSTRAINT "fill_valid_action" CHECK ("fills"."action" IN ('buy', 'sell')),
	CONSTRAINT "fill_notional_reconciles" CHECK ("fills"."amount_usd" = "fills"."units" * "fills"."accepted_price" + "fills"."rounding_residual_usd"),
	CONSTRAINT "fill_no_favorable_rounding" CHECK (("fills"."action" = 'buy' AND "fills"."rounding_residual_usd" >= 0) OR ("fills"."action" = 'sell' AND "fills"."rounding_residual_usd" <= 0))
);
--> statement-breakpoint
CREATE TABLE "idempotency" (
	"actor_id" uuid NOT NULL,
	"operation" text NOT NULL,
	"key" text NOT NULL,
	"digest" text NOT NULL,
	"result_fill_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_actor_id_operation_key_pk" PRIMARY KEY("actor_id","operation","key")
);
--> statement-breakpoint
CREATE TABLE "instruments" (
	"id" text PRIMARY KEY NOT NULL,
	"metadata" jsonb NOT NULL,
	"validation_status" text DEFAULT 'unvalidated' NOT NULL,
	"trade_enabled" boolean DEFAULT false NOT NULL,
	CONSTRAINT "no_unvalidated_trading" CHECK (NOT "instruments"."trade_enabled" OR "instruments"."validation_status" = 'validated')
);
--> statement-breakpoint
CREATE TABLE "learner_states" (
	"account_id" uuid PRIMARY KEY NOT NULL,
	"active_round_id" uuid,
	"version" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "learning_content" (
	"fill_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"content" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"round_id" uuid NOT NULL,
	"instrument_id" text NOT NULL,
	"unit_basis_version" text NOT NULL,
	"units" numeric NOT NULL,
	"remaining_basis_usd" numeric NOT NULL,
	"realized_pnl_usd" numeric NOT NULL,
	CONSTRAINT "positions_round_id_instrument_id_pk" PRIMARY KEY("round_id","instrument_id"),
	CONSTRAINT "position_nonnegative_finite" CHECK ("positions"."units" >= 0 AND "positions"."units" < 'Infinity'::numeric AND "positions"."remaining_basis_usd" >= 0 AND "positions"."remaining_basis_usd" < 'Infinity'::numeric AND "positions"."realized_pnl_usd" > '-Infinity'::numeric AND "positions"."realized_pnl_usd" < 'Infinity'::numeric),
	CONSTRAINT "position_closed_basis" CHECK ("positions"."units" <> 0 OR "positions"."remaining_basis_usd" = 0)
);
--> statement-breakpoint
CREATE TABLE "preview_learning" (
	"preview_id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"content" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trade_previews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"command" jsonb NOT NULL,
	"terms" jsonb NOT NULL,
	"round_version" integer NOT NULL,
	"rule_version" integer NOT NULL,
	"learner_version" integer NOT NULL,
	"policy_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	CONSTRAINT "preview_time_order" CHECK ("trade_previews"."expires_at" > "trade_previews"."created_at")
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_id" uuid NOT NULL,
	"starting_cash" numeric NOT NULL,
	"cash" numeric NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"state_version" integer DEFAULT 0 NOT NULL,
	"rule_version" integer DEFAULT 0 NOT NULL,
	"rules" jsonb NOT NULL,
	"policy_version" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "round_owner_identity" UNIQUE("id","owner_id"),
	CONSTRAINT "round_valid_start" CHECK ("rounds"."starting_cash" > 0 AND "rounds"."starting_cash" < 'Infinity'::numeric),
	CONSTRAINT "round_valid_cash" CHECK ("rounds"."cash" >= 0 AND "rounds"."cash" < 'Infinity'::numeric),
	CONSTRAINT "round_valid_status" CHECK ("rounds"."status" IN ('active', 'archived')),
	CONSTRAINT "round_versions" CHECK ("rounds"."state_version" >= 0 AND "rounds"."rule_version" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reference_snapshots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"instrument_id" text NOT NULL,
	"decimal_price" numeric NOT NULL,
	"facts" jsonb NOT NULL,
	"retrieved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "snapshot_positive_price" CHECK ("reference_snapshots"."decimal_price" > 0 AND "reference_snapshots"."decimal_price" < 'Infinity'::numeric)
);
--> statement-breakpoint
-- Reviewed: FKs intentionally use the selected search_path, not hard-coded
-- public. The exact migration can therefore run in an isolated test schema.
ALTER TABLE "cash_journal" ADD CONSTRAINT "cash_journal_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cash_journal" ADD CONSTRAINT "cash_journal_fill_id_fills_id_fk" FOREIGN KEY ("fill_id") REFERENCES "fills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_preview_id_trade_previews_id_fk" FOREIGN KEY ("preview_id") REFERENCES "trade_previews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_owner_id_accounts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "instruments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fills_snapshot_id_reference_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "reference_snapshots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fills" ADD CONSTRAINT "fill_round_owner" FOREIGN KEY ("round_id","owner_id") REFERENCES "rounds"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency" ADD CONSTRAINT "idempotency_actor_id_accounts_id_fk" FOREIGN KEY ("actor_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency" ADD CONSTRAINT "idempotency_result_fill_id_fills_id_fk" FOREIGN KEY ("result_fill_id") REFERENCES "fills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_states" ADD CONSTRAINT "learner_states_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learner_states" ADD CONSTRAINT "learner_states_active_round_id_rounds_id_fk" FOREIGN KEY ("active_round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_content" ADD CONSTRAINT "learning_content_fill_id_fills_id_fk" FOREIGN KEY ("fill_id") REFERENCES "fills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_content" ADD CONSTRAINT "learning_content_owner_id_accounts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "instruments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preview_learning" ADD CONSTRAINT "preview_learning_preview_id_trade_previews_id_fk" FOREIGN KEY ("preview_id") REFERENCES "trade_previews"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preview_learning" ADD CONSTRAINT "preview_learning_owner_id_accounts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_previews" ADD CONSTRAINT "trade_previews_owner_id_accounts_id_fk" FOREIGN KEY ("owner_id") REFERENCES "accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_previews" ADD CONSTRAINT "trade_previews_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "rounds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_previews" ADD CONSTRAINT "trade_previews_snapshot_id_reference_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "reference_snapshots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trade_previews" ADD CONSTRAINT "preview_round_owner" FOREIGN KEY ("round_id","owner_id") REFERENCES "rounds"("id","owner_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_owner_id_learner_states_account_id_fk" FOREIGN KEY ("owner_id") REFERENCES "learner_states"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reference_snapshots" ADD CONSTRAINT "reference_snapshots_instrument_id_instruments_id_fk" FOREIGN KEY ("instrument_id") REFERENCES "instruments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "journal_round_idx" ON "cash_journal" USING btree ("round_id");--> statement-breakpoint
CREATE UNIQUE INDEX "journal_one_opening" ON "cash_journal" USING btree ("round_id") WHERE "cash_journal"."kind" = 'opening';--> statement-breakpoint
CREATE INDEX "fill_history_idx" ON "fills" USING btree ("round_id","sequence");--> statement-breakpoint
CREATE INDEX "preview_round_idx" ON "trade_previews" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "round_owner_idx" ON "rounds" USING btree ("owner_id","created_at");
