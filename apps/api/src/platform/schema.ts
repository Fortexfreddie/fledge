import { sql } from 'drizzle-orm';
import { bigserial, boolean, check, foreignKey, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import type { AccountRole, GuidedTerms, GuidedRequest, Restriction, LearningNotebookEntry, PrivateBuyContent, ReferenceSnapshot, Rules, TradeCommand } from '@fledge/contracts';
import type { TradeCalculation, Valuation } from '@fledge/simulation-core';
import type { ReplayState } from '../modules/replay/replay-workflow';
import type { PinnedLearningActivity } from '../modules/learning/content';
import type { LearningQuestionProgress } from '../modules/learning/workflow';

const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });

export const accounts = pgTable('accounts', {
  // Nullable legacy identity columns preserve existing ownership during upgrade.
  // They are never used to authenticate or automatically link local accounts.
  id: uuid('id').primaryKey(), issuer: text('issuer'), subject: text('subject'), createdAt: time('created_at').notNull(),
  role: text('role').$type<AccountRole>().notNull().default('teen')
}, (t) => [
  unique('account_external_identity').on(t.issuer, t.subject),
  check('account_onboarding_role', sql`${t.role} IN ('teen', 'parent')`)
]);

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

export const replaySessions = pgTable('replay_sessions', {
  id: uuid('id').primaryKey(),
  learnerTokenHash: text('learner_token_hash').notNull(),
  guardianTokenHash: text('guardian_token_hash').notNull(),
  version: integer('version').notNull().default(0),
  state: jsonb('state').$type<ReplayState>().notNull(),
  lastCommandRole: text('last_command_role', { enum: ['learner', 'guardian'] }),
  lastCommandDigest: text('last_command_digest'),
  createdAt: time('created_at').notNull(),
  expiresAt: time('expires_at').notNull()
}, (t) => [
  index('replay_expiry_idx').on(t.expiresAt),
  check('replay_valid_tokens', sql`${t.learnerTokenHash} ~ '^[a-f0-9]{64}$' AND ${t.guardianTokenHash} ~ '^[a-f0-9]{64}$' AND ${t.learnerTokenHash} <> ${t.guardianTokenHash}`),
  check('replay_time_order', sql`${t.expiresAt} > ${t.createdAt}`),
  check('replay_last_command', sql`
    (${t.version} = 0 AND ${t.lastCommandRole} IS NULL AND ${t.lastCommandDigest} IS NULL) OR
    (${t.version} > 0 AND ${t.lastCommandRole} IS NOT NULL AND ${t.lastCommandRole} IN ('learner', 'guardian') AND ${t.lastCommandDigest} IS NOT NULL)
  `)
]);

export const learnerStates = pgTable('learner_states', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id),
  activeRoundId: uuid('active_round_id').references((): AnyPgColumn => rounds.id), version: integer('version').notNull().default(0)
});

export const familyInvitations = pgTable('family_invitations', {
  proposal: jsonb('proposal').$type<{ terms: GuidedTerms; upgradeLinkId?: string }>(),
  id: uuid('id').primaryKey(),
  guardianId: uuid('guardian_id').notNull().references(() => accounts.id),
  tokenHash: text('token_hash').notNull().unique(),
  limitPercent: numeric('limit_percent').notNull(),
  createdAt: time('created_at').notNull(), expiresAt: time('expires_at').notNull(),
  cancelledAt: time('cancelled_at'), acceptedAt: time('accepted_at')
}, (t) => [
  index('family_invitation_guardian_idx').on(t.guardianId, t.expiresAt),
  check('family_invitation_token', sql`${t.tokenHash} ~ '^[a-f0-9]{64}$'`),
  check('family_invitation_limit', sql`${t.limitPercent} BETWEEN 1 AND 100 AND ${t.limitPercent} = trunc(${t.limitPercent})`),
  check('family_invitation_lifetime', sql`${t.createdAt} < ${t.expiresAt} AND (${t.acceptedAt} IS NULL OR (${t.acceptedAt} >= ${t.createdAt} AND ${t.acceptedAt} < ${t.expiresAt}))`),
  check('family_invitation_terminal', sql`${t.acceptedAt} IS NULL OR ${t.cancelledAt} IS NULL`)
]);

export const familyLinks = pgTable('family_links', {
  guidedRevision: integer('guided_revision'), historical: boolean('historical').notNull().default(true),
  id: uuid('id').primaryKey(),
  invitationId: uuid('invitation_id').notNull().unique().references(() => familyInvitations.id),
  guardianId: uuid('guardian_id').notNull().references(() => accounts.id),
  learnerId: uuid('learner_id').notNull().references(() => learnerStates.accountId),
  limitPercent: numeric('limit_percent').notNull(),
  createdAt: time('created_at').notNull(), endedAt: time('ended_at'),
  lessonState: jsonb('lesson_state').$type<ReplayState>().notNull().default({ request: null, outcome: null, privateContent: null }),
  lessonVersion: integer('lesson_version').notNull().default(0),
  lessonLastCommandRole: text('lesson_last_command_role', { enum: ['learner', 'guardian'] }),
  lessonLastCommandDigest: text('lesson_last_command_digest')
}, (t) => [
  uniqueIndex('family_one_active_guardian').on(t.learnerId).where(sql`${t.endedAt} IS NULL`),
  index('family_link_learner_idx').on(t.learnerId, t.createdAt),
  index('family_link_guardian_idx').on(t.guardianId, t.createdAt).where(sql`${t.endedAt} IS NULL`),
  check('family_different_people', sql`${t.guardianId} <> ${t.learnerId}`),
  check('family_link_limit', sql`${t.limitPercent} BETWEEN 1 AND 100 AND ${t.limitPercent} = trunc(${t.limitPercent})`),
  check('family_link_lifetime', sql`${t.endedAt} IS NULL OR ${t.endedAt} >= ${t.createdAt}`),
  check('family_lesson_version', sql`${t.lessonVersion} >= 0`),
  check('family_lesson_last_command', sql`(${t.lessonLastCommandRole} IS NULL) = (${t.lessonLastCommandDigest} IS NULL)
    AND (${t.lessonLastCommandRole} IS NULL OR ${t.lessonLastCommandRole} IN ('learner', 'guardian'))
    AND (${t.lessonLastCommandDigest} IS NULL OR ${t.lessonLastCommandDigest} ~ '^[a-f0-9]{64}$')`)
]);

export const rounds = pgTable('rounds', {
  // Drizzle detects missing left-joined rows from the first column. Keep the
  // non-null identity first so independent rounds survive list projections.
  id: uuid('id').primaryKey(), ownerId: uuid('owner_id').notNull().references(() => learnerStates.accountId),
  guidedLinkId: uuid('guided_link_id').references(() => familyLinks.id),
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

export const agreements = pgTable('guided_agreements', {
  linkId: uuid('link_id').notNull().references(() => familyLinks.id), revision: integer('revision').notNull(),
  invitationId: uuid('invitation_id').notNull().references(() => familyInvitations.id),
  roundId: uuid('round_id').notNull(), learnerId: uuid('learner_id').notNull(),
  ruleVersion: integer('rule_version').notNull(), terms: jsonb('terms').$type<GuidedTerms>().notNull(),
  consent: text('consent').notNull(), changedAt: time('changed_at').notNull()
}, t => [
  primaryKey({ columns: [t.linkId, t.revision] }),
  unique('guided_scope').on(t.linkId, t.revision, t.roundId, t.learnerId),
  foreignKey({ name: 'guided_owner', columns: [t.roundId, t.learnerId], foreignColumns: [rounds.id, rounds.ownerId] }),
  check('guided_version', sql`${t.revision} > 0 AND ${t.ruleVersion} >= 0 AND ${t.terms}->>'mode' = 'guided-v1'`)
]);

export const exceptions = pgTable('guided_requests', {
  id: uuid('id').primaryKey(), linkId: uuid('link_id').notNull(), revision: integer('revision').notNull(),
  learnerId: uuid('learner_id').notNull(), roundId: uuid('round_id').notNull(),
  instrumentId: text('instrument_id').notNull().references(() => instruments.id),
  impact: jsonb('impact').$type<Restriction>().notNull(), status: text('status').$type<GuidedRequest['status']>().notNull(),
  sharedMessage: text('shared_message'), guardianMessage: text('guardian_message'),
  createdAt: time('created_at').notNull(), expiresAt: time('expires_at').notNull(), decidedAt: time('decided_at')
}, t => [
  foreignKey({ name: 'guided_request_scope', columns: [t.linkId, t.revision, t.roundId, t.learnerId],
    foreignColumns: [agreements.linkId, agreements.revision, agreements.roundId, agreements.learnerId] }),
  uniqueIndex('guided_open_asset').on(t.linkId, t.instrumentId).where(sql`${t.status} IN ('pending','approved')`),
  index('guided_activity').on(t.linkId, t.createdAt),
  check('guided_status', sql`${t.status} IN ('pending','approved','declined','expired','cancelled','invalidated','used') AND ${t.expiresAt} > ${t.createdAt}`)
]);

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
  approvalId: uuid('approval_id').unique().references(() => exceptions.id),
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

// Course learning is independent from trade-linked learning_content and family
// visibility. No guardian foreign key grants access to these owner-only rows.
export const learningProfiles = pgTable('learning_profiles', {
  accountId: uuid('account_id').primaryKey().references(() => accounts.id),
  timeZone: text('time_zone').notNull().default('UTC'),
  timeZoneLocked: boolean('time_zone_locked').notNull().default(false),
  createdAt: time('created_at').notNull()
});

export const learningAttempts = pgTable('learning_attempts', {
  id: uuid('id').primaryKey(), accountId: uuid('account_id').notNull().references(() => learningProfiles.accountId),
  kind: text('kind').$type<'mission' | 'challenge' | 'review' | 'quick' | 'practice'>().notNull(),
  activityId: text('activity_id').notNull(), missionId: text('mission_id'), contentVersion: text('content_version').notNull(),
  activity: jsonb('activity').$type<PinnedLearningActivity>().notNull(),
  progress: jsonb('progress').$type<LearningQuestionProgress[]>().notNull(),
  version: integer('version').notNull().default(0),
  eligibleLocalDate: text('eligible_local_date'), reviewStage: integer('review_stage'),
  createdAt: time('created_at').notNull(), updatedAt: time('updated_at').notNull(), completedAt: time('completed_at')
}, (t) => [
  unique('learning_attempt_owner').on(t.id, t.accountId),
  uniqueIndex('learning_one_open_activity').on(t.accountId, t.kind, t.activityId).where(sql`${t.completedAt} IS NULL`),
  index('learning_attempt_resume').on(t.accountId, t.updatedAt),
  check('learning_attempt_kind', sql`${t.kind} IN ('mission', 'challenge', 'review', 'quick', 'practice')`),
  check('learning_attempt_version', sql`${t.version} >= 0`),
  check('learning_review_stage', sql`(${t.kind} = 'review' AND ${t.reviewStage} IS NOT NULL AND ${t.reviewStage} IN (1, 2)) OR (${t.kind} <> 'review' AND ${t.reviewStage} IS NULL)`),
  check('learning_attempt_dates', sql`${t.updatedAt} >= ${t.createdAt} AND (${t.completedAt} IS NULL OR ${t.completedAt} >= ${t.createdAt})`)
]);

export const learningEvents = pgTable('learning_events', {
  id: uuid('id').primaryKey(), sequence: bigserial('sequence', { mode: 'bigint' }).notNull().unique(),
  accountId: uuid('account_id').notNull().references(() => learningProfiles.accountId),
  attemptId: uuid('attempt_id').notNull(), questionId: text('question_id').notNull(),
  type: text('type').$type<'answer' | 'hint'>().notNull(), choiceId: text('choice_id'), correct: boolean('correct'),
  firstAnswer: boolean('first_answer').notNull(), withoutHint: boolean('without_hint').notNull(), createdAt: time('created_at').notNull()
}, (t) => [
  uniqueIndex('learning_first_answer_once').on(t.accountId, t.questionId).where(sql`${t.type} = 'answer' AND ${t.firstAnswer}`),
  foreignKey({ name: 'learning_event_owned_attempt', columns: [t.attemptId, t.accountId], foreignColumns: [learningAttempts.id, learningAttempts.accountId] }),
  index('learning_event_account_question').on(t.accountId, t.questionId, t.createdAt),
  check('learning_event_type', sql`(${t.type} = 'answer' AND ${t.choiceId} IS NOT NULL AND ${t.correct} IS NOT NULL) OR (${t.type} = 'hint' AND ${t.choiceId} IS NULL AND ${t.correct} IS NULL AND NOT ${t.firstAnswer})`)
]);

export const learningAwards = pgTable('learning_awards', {
  accountId: uuid('account_id').notNull().references(() => learningProfiles.accountId), questionId: text('question_id').notNull(),
  attemptId: uuid('attempt_id').notNull(), xp: integer('xp').notNull(), createdAt: time('created_at').notNull()
}, (t) => [
  primaryKey({ columns: [t.accountId, t.questionId] }),
  foreignKey({ name: 'learning_award_owned_attempt', columns: [t.attemptId, t.accountId], foreignColumns: [learningAttempts.id, learningAttempts.accountId] }),
  check('learning_award_ten', sql`${t.xp} = 10`)
]);

export const learningDays = pgTable('learning_days', {
  accountId: uuid('account_id').notNull().references(() => learningProfiles.accountId), localDate: text('local_date').notNull(),
  timeZone: text('time_zone').notNull(), attemptId: uuid('attempt_id').notNull(), createdAt: time('created_at').notNull()
}, (t) => [
  primaryKey({ columns: [t.accountId, t.localDate] }),
  foreignKey({ name: 'learning_day_owned_attempt', columns: [t.attemptId, t.accountId], foreignColumns: [learningAttempts.id, learningAttempts.accountId] }),
  check('learning_day_format', sql`${t.localDate} ~ '^\\d{4}-\\d{2}-\\d{2}$'`)
]);

export const learningReviews = pgTable('learning_reviews', {
  accountId: uuid('account_id').notNull().references(() => learningProfiles.accountId), missionId: text('mission_id').notNull(),
  stage: integer('stage').notNull(), dueLocalDate: text('due_local_date'), completedAt: time('completed_at')
}, (t) => [
  primaryKey({ columns: [t.accountId, t.missionId] }),
  check('learning_review_progress', sql`(${t.stage} IN (1,2) AND ${t.dueLocalDate} IS NOT NULL AND ${t.completedAt} IS NULL) OR (${t.stage} = 3 AND ${t.dueLocalDate} IS NULL AND ${t.completedAt} IS NOT NULL)`)
]);

export const learningNotebook = pgTable('learning_notebook', {
  accountId: uuid('account_id').notNull().references(() => learningProfiles.accountId), itemId: text('item_id').notNull(),
  entry: jsonb('entry').$type<LearningNotebookEntry>().notNull(), version: integer('version').notNull(),
  removedAt: time('removed_at')
}, (t) => [primaryKey({ columns: [t.accountId, t.itemId] }), check('learning_notebook_version', sql`${t.version} > 0`)]);

export const learningCommands = pgTable('learning_commands', {
  accountId: uuid('account_id').notNull().references(() => learningProfiles.accountId), operation: text('operation').notNull(),
  key: text('key').notNull(), digest: text('digest').notNull(), result: jsonb('result').$type<Record<string, unknown>>().notNull(),
  createdAt: time('created_at').notNull()
}, (t) => [primaryKey({ columns: [t.accountId, t.operation, t.key] })]);
