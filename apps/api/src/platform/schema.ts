import { sql } from 'drizzle-orm';
import { bigserial, boolean, check, foreignKey, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import type { PrivateBuyContent, ReferenceSnapshot, Rules, TradeCommand } from '@fledge/contracts';
import type { TradeCalculation, Valuation } from '@fledge/simulation-core';

const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const accounts = pgTable('accounts', {
  // Nullable legacy identity columns preserve existing ownership during upgrade.
  // They are never used to authenticate or automatically link local accounts.
  id: uuid('id').primaryKey(), issuer: text('issuer'), subject: text('subject'), createdAt: time('created_at').notNull()
}, (t) => [unique('account_external_identity').on(t.issuer, t.subject)]);

export const accountCredentials = pgTable('account_credentials', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  email: text('email').notNull().unique(), passwordHash: text('password_hash').notNull(),
  createdAt: time('created_at').notNull(), updatedAt: time('updated_at').notNull()
}, (t) => [check('credential_email_normalized', sql`${t.email} = lower(trim(${t.email}))`)]);

export const authSessions = pgTable('auth_sessions', {
  tokenHash: text('token_hash').primaryKey(), accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  createdAt: time('created_at').notNull(), expiresAt: time('expires_at').notNull()
}, (t) => [
  index('session_account_idx').on(t.accountId), index('session_expiry_idx').on(t.expiresAt),
  check('session_hash_format', sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check('session_time_order', sql`${t.expiresAt} > ${t.createdAt}`)
]);

export const passwordResets = pgTable('password_resets', {
  tokenHash: text('token_hash').primaryKey(), accountId: uuid('account_id').notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  createdAt: time('created_at').notNull(), expiresAt: time('expires_at').notNull()
}, (t) => [
  unique('reset_one_per_account').on(t.accountId), index('reset_expiry_idx').on(t.expiresAt),
  check('reset_hash_format', sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check('reset_time_order', sql`${t.expiresAt} > ${t.createdAt}`)
]);

export const authRateLimits = pgTable('auth_rate_limits', {
  bucket: text('bucket').primaryKey(), attempts: integer('attempts').notNull(), resetsAt: time('resets_at').notNull()
}, (t) => [index('auth_limit_expiry_idx').on(t.resetsAt), check('auth_limit_positive', sql`${t.attempts} > 0`)]);

export const learnerStates = pgTable('learner_states', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id),
  activeRoundId: uuid('active_round_id').references((): AnyPgColumn => rounds.id), version: integer('version').notNull().default(0)
});

export const rounds = pgTable('rounds', {
  id: uuid('id').primaryKey(), ownerId: uuid('owner_id').notNull().references(() => learnerStates.accountId),
  startingCash: numeric('starting_cash').notNull(), cash: numeric('cash').notNull(),
  status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
  paused: boolean('paused').notNull().default(false),
  pauseReason: text('pause_reason', { enum: ['manual', 'loss'] }),
  stateVersion: integer('state_version').notNull().default(0), ruleVersion: integer('rule_version').notNull().default(0),
  rules: jsonb('rules').$type<Rules>().notNull(), policyVersion: text('policy_version').notNull(),
  createdAt: time('created_at').notNull(), archivedAt: time('archived_at'),
  archiveSnapshot: jsonb('archive_snapshot').$type<Record<string, unknown>>()
}, (t) => [
  index('round_owner_idx').on(t.ownerId, t.createdAt),
  unique('round_owner_identity').on(t.id, t.ownerId),
  uniqueIndex('round_one_active_per_owner').on(t.ownerId).where(sql`${t.status} = 'active'`),
  check('round_valid_start', sql`${t.startingCash} > 0 AND ${t.startingCash} < 'Infinity'::numeric`),
  check('round_valid_cash', sql`${t.cash} >= 0 AND ${t.cash} < 'Infinity'::numeric`),
  check('round_valid_status', sql`${t.status} IN ('active', 'archived')`),
  check('round_versions', sql`${t.stateVersion} >= 0 AND ${t.ruleVersion} >= 0`),
  check('round_pause_reason', sql`${t.paused} = (${t.pauseReason} IS NOT NULL) AND (${t.pauseReason} IS NULL OR ${t.pauseReason} IN ('manual', 'loss'))`),
  check('round_archive_snapshot', sql`${t.archiveSnapshot} IS NULL OR ${t.status} = 'archived'`)
]);

export const instruments = pgTable('instruments', {
  id: text('id').primaryKey(), metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull(),
  validationStatus: text('validation_status').notNull().default('unvalidated'),
  tradeEnabled: boolean('trade_enabled').notNull().default(false)
}, (t) => [check('no_unvalidated_trading', sql`NOT ${t.tradeEnabled} OR ${t.validationStatus} = 'validated'`)]);

export const snapshots = pgTable('reference_snapshots', {
  id: uuid('id').primaryKey(), instrumentId: text('instrument_id').notNull().references(() => instruments.id),
  decimalPrice: numeric('decimal_price').notNull(), facts: jsonb('facts').$type<ReferenceSnapshot>().notNull(),
  retrievedAt: time('retrieved_at').notNull()
}, (t) => [check('snapshot_positive_price', sql`${t.decimalPrice} > 0 AND ${t.decimalPrice} < 'Infinity'::numeric`)]);

export const previews = pgTable('trade_previews', {
  id: uuid('id').primaryKey(), ownerId: uuid('owner_id').notNull().references(() => accounts.id),
  roundId: uuid('round_id').notNull().references(() => rounds.id), snapshotId: uuid('snapshot_id').notNull().references(() => snapshots.id),
  command: jsonb('command').$type<Omit<TradeCommand, 'privateContent'>>().notNull(),
  terms: jsonb('terms').$type<TradeCalculation>().notNull(),
  roundVersion: integer('round_version').notNull(), ruleVersion: integer('rule_version').notNull(),
  learnerVersion: integer('learner_version').notNull(), policyVersion: text('policy_version').notNull(),
  createdAt: time('created_at').notNull(), expiresAt: time('expires_at').notNull(), consumedAt: time('consumed_at')
}, (t) => [
  index('preview_round_idx').on(t.roundId),
  foreignKey({ name: 'preview_round_owner', columns: [t.roundId, t.ownerId], foreignColumns: [rounds.id, rounds.ownerId] }),
  check('preview_time_order', sql`${t.expiresAt} > ${t.createdAt}`)
]);

export const previewLearning = pgTable('preview_learning', {
  previewId: uuid('preview_id').primaryKey().references(() => previews.id),
  ownerId: uuid('owner_id').notNull().references(() => accounts.id),
  content: jsonb('content').$type<PrivateBuyContent>().notNull()
});

export const fills = pgTable('fills', {
  id: uuid('id').primaryKey(), sequence: bigserial('sequence', { mode: 'bigint' }).notNull().unique(),
  previewId: uuid('preview_id').notNull().unique().references(() => previews.id),
  roundId: uuid('round_id').notNull().references(() => rounds.id), ownerId: uuid('owner_id').notNull().references(() => accounts.id),
  instrumentId: text('instrument_id').notNull().references(() => instruments.id),
  snapshotId: uuid('snapshot_id').notNull().references(() => snapshots.id),
  action: text('action', { enum: ['buy', 'sell'] }).notNull(),
  amountUsd: numeric('amount_usd').notNull(), units: numeric('units').notNull(), acceptedPrice: numeric('accepted_price').notNull(),
  roundingResidualUsd: numeric('rounding_residual_usd').notNull(), basisRemovedUsd: numeric('basis_removed_usd').notNull(),
  realizedPnlUsd: numeric('realized_pnl_usd').notNull(), resultingCash: numeric('resulting_cash').notNull(),
  policyVersion: text('policy_version').notNull(), filledAt: time('filled_at').notNull()
}, (t) => [
  index('fill_history_idx').on(t.roundId, t.sequence),
  foreignKey({ name: 'fill_round_owner', columns: [t.roundId, t.ownerId], foreignColumns: [rounds.id, rounds.ownerId] }),
  check('fill_positive_inputs', sql`${t.amountUsd} > 0 AND ${t.amountUsd} < 'Infinity'::numeric AND ${t.units} > 0 AND ${t.units} < 'Infinity'::numeric AND ${t.acceptedPrice} > 0 AND ${t.acceptedPrice} < 'Infinity'::numeric`),
  check('fill_accounting_finite', sql`${t.roundingResidualUsd} > '-Infinity'::numeric AND ${t.roundingResidualUsd} < 'Infinity'::numeric AND ${t.realizedPnlUsd} > '-Infinity'::numeric AND ${t.realizedPnlUsd} < 'Infinity'::numeric AND ${t.basisRemovedUsd} >= 0 AND ${t.basisRemovedUsd} < 'Infinity'::numeric AND ${t.resultingCash} >= 0 AND ${t.resultingCash} < 'Infinity'::numeric`),
  check('fill_valid_action', sql`${t.action} IN ('buy', 'sell')`),
  check('fill_notional_reconciles', sql`${t.amountUsd} = ${t.units} * ${t.acceptedPrice} + ${t.roundingResidualUsd}`),
  check('fill_no_favorable_rounding', sql`(${t.action} = 'buy' AND ${t.roundingResidualUsd} >= 0) OR (${t.action} = 'sell' AND ${t.roundingResidualUsd} <= 0)`)
]);

export const positions = pgTable('positions', {
  roundId: uuid('round_id').notNull().references(() => rounds.id),
  instrumentId: text('instrument_id').$type<ReferenceSnapshot['instrumentId']>().notNull().references(() => instruments.id),
  unitBasisVersion: text('unit_basis_version').notNull(), units: numeric('units').notNull(),
  remainingBasisUsd: numeric('remaining_basis_usd').notNull(), realizedPnlUsd: numeric('realized_pnl_usd').notNull()
}, (t) => [
  primaryKey({ columns: [t.roundId, t.instrumentId] }),
  check('position_nonnegative_finite', sql`${t.units} >= 0 AND ${t.units} < 'Infinity'::numeric AND ${t.remainingBasisUsd} >= 0 AND ${t.remainingBasisUsd} < 'Infinity'::numeric AND ${t.realizedPnlUsd} > '-Infinity'::numeric AND ${t.realizedPnlUsd} < 'Infinity'::numeric`),
  check('position_closed_basis', sql`${t.units} <> 0 OR ${t.remainingBasisUsd} = 0`)
]);

export const cashJournal = pgTable('cash_journal', {
  id: uuid('id').primaryKey(), roundId: uuid('round_id').notNull().references(() => rounds.id),
  fillId: uuid('fill_id').unique().references(() => fills.id),
  kind: text('kind', { enum: ['opening', 'buy', 'sell'] }).notNull(),
  deltaUsd: numeric('delta_usd').notNull(), createdAt: time('created_at').notNull()
}, (t) => [
  index('journal_round_idx').on(t.roundId),
  uniqueIndex('journal_one_opening').on(t.roundId).where(sql`${t.kind} = 'opening'`),
  check('journal_finite', sql`${t.deltaUsd} > '-Infinity'::numeric AND ${t.deltaUsd} < 'Infinity'::numeric`),
  check('journal_cause', sql`(${t.kind} = 'opening' AND ${t.fillId} IS NULL AND ${t.deltaUsd} > 0) OR (${t.kind} = 'buy' AND ${t.fillId} IS NOT NULL AND ${t.deltaUsd} < 0) OR (${t.kind} = 'sell' AND ${t.fillId} IS NOT NULL AND ${t.deltaUsd} > 0)`)
]);

export const learningContent = pgTable('learning_content', {
  fillId: uuid('fill_id').primaryKey().references(() => fills.id),
  ownerId: uuid('owner_id').notNull().references(() => accounts.id),
  content: jsonb('content').$type<PrivateBuyContent>().notNull()
});

export const idempotency = pgTable('idempotency', {
  actorId: uuid('actor_id').notNull().references(() => accounts.id),
  operation: text('operation').notNull(), key: text('key').notNull(), digest: text('digest').notNull(),
  resultFillId: uuid('result_fill_id').notNull().references(() => fills.id), createdAt: time('created_at').notNull()
}, (t) => [primaryKey({ columns: [t.actorId, t.operation, t.key] })]);

export const ruleRevisions = pgTable('rule_revisions', {
  roundId: uuid('round_id').notNull().references(() => rounds.id),
  version: integer('version').notNull(), rules: jsonb('rules').$type<Rules>().notNull(),
  changedByAccountId: uuid('changed_by_account_id').notNull().references(() => accounts.id), createdAt: time('created_at').notNull()
}, (t) => [primaryKey({ columns: [t.roundId, t.version] }), check('rule_revision_version', sql`${t.version} >= 0`)]);

export const observations = pgTable('valuation_observations', {
  id: uuid('id').primaryKey(), sequence: bigserial('sequence', { mode: 'bigint' }).notNull().unique(),
  roundId: uuid('round_id').notNull().references(() => rounds.id), ownerId: uuid('owner_id').notNull().references(() => accounts.id),
  roundVersion: integer('round_version').notNull(), policyVersion: text('policy_version').notNull(),
  valuation: jsonb('valuation').$type<Valuation>().notNull(),
  snapshotFacts: jsonb('snapshot_facts').$type<ReferenceSnapshot[]>().notNull(), observedAt: time('observed_at').notNull()
}, (t) => [
  index('observation_history_idx').on(t.roundId, t.sequence),
  foreignKey({ name: 'observation_round_owner', columns: [t.roundId, t.ownerId], foreignColumns: [rounds.id, rounds.ownerId] }),
  check('observation_round_version', sql`${t.roundVersion} >= 0`),
  check('observation_status', sql`${t.valuation}->>'status' IN ('complete', 'incomplete')`)
]);

export const roundCommands = pgTable('round_commands', {
  id: uuid('id').primaryKey(), actorId: uuid('actor_id').notNull().references(() => accounts.id),
  roundId: uuid('round_id').notNull().references(() => rounds.id),
  operation: text('operation').notNull(), key: text('key').notNull(), digest: text('digest').notNull(),
  result: jsonb('result').$type<Record<string, unknown>>().notNull(), committedAt: time('committed_at').notNull()
}, (t) => [
  unique('round_command_idempotency').on(t.actorId, t.operation, t.key),
  foreignKey({ name: 'command_round_owner', columns: [t.roundId, t.actorId], foreignColumns: [rounds.id, rounds.ownerId] })
]);
