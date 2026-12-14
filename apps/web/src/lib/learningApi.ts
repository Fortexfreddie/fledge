import {
  learningActionResponseSchema, learningAttemptActionSchema, learningAttemptResponseSchema, learningCourseResponseSchema,
  learningHomeResponseSchema, learningNotebookActionResponseSchema, learningNotebookActionSchema, learningNotebookResponseSchema,
  learningPreferencesResponseSchema, learningPreferencesSchema, learningSampleCheckSchema, learningSampleResponseSchema,
  startLearningAttemptSchema, type LearningAttemptAction, type LearningAttemptView, type LearningHome, type LearningNotebookAction,
  type LearningNotebookEntry, type StartLearningAttempt, learningCatalogSchema, guestFeedbackSchema
} from '../../../../packages/contracts/src/learning.ts';
import { comparisonLessonSchema, dailyObservationSchema } from '../../../../packages/contracts/src/market.ts';
import { ApiError, isOpaqueId, requestJson, type AccountScope } from './api.ts';

export type {
  LearningActionResult, LearningAttemptAction, LearningAttemptView, LearningCard, LearningCourse, LearningHome,
  LearningMission, LearningNotebookAction, LearningNotebookEntry, LearningQuestion, LearningSource, StartLearningAttempt
} from '../../../../packages/contracts/src/learning.ts';

const root = '/api/v1/learning';
const publicRead = { status: 200, public: true };
// A small public index is shared by Workspace, Learn and activity breadcrumbs.
// No account responses or answers are cached here.
let index: { until: number; data: ReturnType<typeof learningCatalogSchema.parse> } | undefined;
let loading: Promise<ReturnType<typeof learningCatalogSchema.parse>> | undefined;
export async function getCatalog(signal: AbortSignal) {
  signal.throwIfAborted();
  if (index && index.until > Date.now()) return index.data;
  // Do not let one unmount cancel another reader's shared public index.
  loading ??= requestJson(`${root}/catalog`, raw => learningCatalogSchema.parse(raw), publicRead).then(data => {
    index = { data, until: Date.now() + 60000 };
    return data;
  }).finally(() => { loading = undefined; });
  const data = await loading;
  signal.throwIfAborted();
  return data;
}
export type Catalog = Awaited<ReturnType<typeof getCatalog>>;
export function guestPractice(contentVersion: string, activityId: string, questionId: string, choiceId?: string) {
  const query = new URLSearchParams({ contentVersion, activityId, questionId, ...(choiceId ? { choiceId } : {}) });
  return (signal: AbortSignal) => requestJson(`${root}/practice?${query}`, raw => guestFeedbackSchema.parse(raw), { ...publicRead, signal });
}
export function poolExamples(signal: AbortSignal, amountUsd?: string) {
  return requestJson(`${root}/market/two-pools-v1${amountUsd ? `?amountUsd=${encodeURIComponent(amountUsd)}` : ''}`, raw => {
    const result = comparisonLessonSchema.parse(raw);
    check(result.amountUsd === amountUsd && result.examples.every(e => e.instrument.source.kind === 'pool-close'
      && e.opening.completed && e.comparison.completed && !!e.decision === !!amountUsd));
    return result;
  }, { ...publicRead, signal });
}
export const getDaily = (signal: AbortSignal) => requestJson(`${root}/market/daily`, raw => dailyObservationSchema.parse(raw), { ...publicRead, signal });
export function gradeDaily(ticket: string, choice: string, signal: AbortSignal) {
  return requestJson(`${root}/market/daily/check?${new URLSearchParams({ ticket, choice })}`, raw => guestFeedbackSchema.parse(raw), { ...publicRead, signal });
}
const privateRead = (scope: AccountScope, signal: AbortSignal) => ({ status: 200, scope, signal });

function check(valid: boolean) {
  if (!valid) throw new Error('Unexpected learning response.');
}

function unique(ids: string[]) {
  check(new Set(ids).size === ids.length);
}

export function getCourse(signal: AbortSignal, contentVersion?: string) {
  const query = contentVersion ? `?contentVersion=${encodeURIComponent(contentVersion)}` : '';
  return requestJson(`${root}/course${query}`, raw => {
    const course = learningCourseResponseSchema.parse(raw);
    const cards = course.missions.flatMap(m => m.cards);
    const questions = [...cards.map(c => c.question), ...course.challenges.flatMap(c => c.questions)];
    check(!contentVersion || course.contentVersion === contentVersion);
    check(cards.some(c => c.id === course.sampleCardId) && cards.reduce((sum, c) => sum + c.question.xp, 0) === course.coreXpAvailable);
    unique(course.missions.map(m => m.id));
    unique(course.challenges.map(c => c.id));
    unique(cards.flatMap(c => [c.id, ...c.discoveries.map(d => d.id)]));
    unique(questions.map(q => q.id));
    for (const q of questions) unique(q.choices.map(option => option.id));
    return course;
  }, { ...publicRead, signal });
}

export function checkSample(contentVersion: string, questionId: string, choiceId: string, signal: AbortSignal) {
  const body = learningSampleCheckSchema.parse({ contractVersion: '1', contentVersion, questionId, choiceId });
  return requestJson(`${root}/sample/check`, raw => {
    const result = learningSampleResponseSchema.parse(raw);
    check(result.contentVersion === contentVersion && result.questionId === questionId);
    return result;
  }, { ...publicRead, method: 'POST', signal, body });
}

export function getLearningHome(scope: AccountScope, signal: AbortSignal): Promise<LearningHome> {
  return requestJson(`${root}/home`, raw => {
    const home = learningHomeResponseSchema.parse(raw);
    unique(home.completedMissionIds);
    unique(home.completedChallengeIds);
    unique(home.correctCoreQuestionIds);
    unique(home.streak.week.map(d => d.date));
    check(home.totalXp >= home.coreXpEarned && home.streak.week.at(-1)?.date === home.todayLocalDate);
    return home;
  }, privateRead(scope, signal));
}

function parseAttempt(raw: unknown) {
  const attempt = learningAttemptResponseSchema.parse(raw);
  const { questions, progress, nextQuestionId, cards, kind } = attempt;
  unique(questions.map(q => q.id));
  check(progress.length === questions.length);
  const withStories = kind === 'mission' || kind === 'practice';
  check(!withStories || cards.length === questions.length);
  questions.forEach((q, index) => {
    const item = progress[index]!;
    unique(q.choices.map(option => option.id));
    check(item.questionId === q.id && (!item.lastChoiceId || (q.kind === 'usd' ? /^\d+(\.\d{1,2})?$/.test(item.lastChoiceId) : q.choices.some(o => o.id === item.lastChoiceId))));
    check(!withStories || cards[index]?.question.id === q.id);
  });
  check((progress.find(item => !item.completedAt)?.questionId ?? null) === nextQuestionId);
  check((attempt.completedAt === null) === (nextQuestionId !== null));
  return attempt;
}

function attemptPath(id: string) {
  if (!isOpaqueId(id)) throw new ApiError(404, 'LEARNING_ATTEMPT_NOT_FOUND', 'Unknown activity.');
  return `${root}/attempts/${id}`;
}

export function getAttempt(id: string, scope: AccountScope, signal: AbortSignal) {
  return requestJson(attemptPath(id), raw => {
    const attempt = parseAttempt(raw);
    check(attempt.attemptId === id);
    return attempt;
  }, privateRead(scope, signal));
}

// Validate and copy the exact input once. A retry calls the same closure with the same key.
function write<T>(scope: AccountScope, path: string, body: object, parse: (raw: unknown) => T, method: 'POST' | 'PATCH' = 'POST') {
  const idempotencyKey = crypto.randomUUID();
  return (signal: AbortSignal) => requestJson(path, parse, { status: 200, method, body, scope, signal, idempotencyKey });
}

export function startAttempt(scope: AccountScope, input: StartLearningAttempt) {
  const body = startLearningAttemptSchema.parse(input);
  return write(scope, `${root}/attempts`, body, raw => {
    const attempt = parseAttempt(raw);
    check(attempt.kind === body.kind);
    if ('missionId' in body) check(attempt.missionId === body.missionId);
    if (body.kind === 'challenge') check(attempt.activityId === body.challengeId);
    if (body.kind === 'practice') check(attempt.cards.some(c => c.id === body.cardId || c.discoveries.some(d => d.id === body.cardId)));
    return attempt;
  });
}

export function attemptAction(scope: AccountScope, attempt: LearningAttemptView, input: LearningAttemptAction) {
  const body = learningAttemptActionSchema.parse(input);
  check(body.expectedVersion === attempt.version && attempt.nextQuestionId === body.questionId);
  return write(scope, `${attemptPath(attempt.attemptId)}/actions`, body, raw => {
    const result = learningActionResponseSchema.parse(raw);
    const next = parseAttempt(result.attempt);
    check(result.questionId === body.questionId && result.type === body.type && next.attemptId === attempt.attemptId);
    check(next.contentVersion === attempt.contentVersion && next.version === attempt.version + 1);
    check((body.type === 'hint') === (result.correct === null));
    check(result.correct === true || (!result.xpAwarded && !result.dailyCreditAwarded));
    check((next.nextQuestionId !== body.questionId) === (result.correct === true));
    return result;
  });
}

export function changeTimeZone(scope: AccountScope, timeZone: string) {
  const body = learningPreferencesSchema.parse({ contractVersion: '1', timeZone });
  return write(scope, `${root}/preferences`, body, raw => learningPreferencesResponseSchema.parse(raw), 'PATCH');
}

export async function getNotebook(scope: AccountScope, signal: AbortSignal) {
  const entries = new Map<string, LearningNotebookEntry>();
  let cursor: string | null = null;
  // The whole published course fits on one page. Never treat a partial list as empty.
  for (let page = 0; page < 10; page++) {
    const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
    const result = await requestJson(`${root}/notebook?limit=100${query}`, raw => {
      const data = learningNotebookResponseSchema.parse(raw);
      check(!data.nextCursor || data.nextCursor === data.entries.at(-1)?.itemId);
      for (const entry of data.entries) {
        check(!entries.has(entry.itemId));
        entries.set(entry.itemId, entry);
      }
      return data;
    }, privateRead(scope, signal));
    cursor = result.nextCursor;
    if (!cursor) return entries;
  }
  throw new ApiError(200, 'INVALID_RESPONSE', 'Notebook page limit reached.');
}

export function notebookAction(scope: AccountScope, input: LearningNotebookAction) {
  const body = learningNotebookActionSchema.parse(input);
  return write(scope, `${root}/notebook/actions`, body, raw => {
    const result = learningNotebookActionResponseSchema.parse(raw);
    check(result.itemId === body.itemId && result.type === body.type && result.version > body.expectedVersion);
    if (result.entry) check(result.entry.itemId === body.itemId && result.entry.version === result.version);
    if (result.version === body.expectedVersion + 1) {
      check(body.type === 'save' ? result.entry?.note === body.note && result.entry.contentVersion === body.contentVersion : !result.entry);
    }
    return result;
  });
}
