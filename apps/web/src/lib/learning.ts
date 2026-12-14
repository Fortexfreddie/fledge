/**
 * Daily-learning API client. Shapes mirror `packages/contracts/src/learning.ts`
 * (Phase 0 decision: no runtime import of workspace packages). Amounts of XP
 * and all progress come from the server; the browser never computes them.
 */
import { newIdempotencyKey } from './trading.ts';

export interface LearningSource {
  label: string;
  url: string;
}

export interface LearningQuestion {
  id: string;
  kind: 'single-choice';
  prompt: string;
  choices: { id: string; text: string }[];
  xp: 10;
}

export interface LearningDiscovery {
  id: string;
  title: string;
  note: string;
  sources: LearningSource[];
}

export interface LearningCard {
  id: string;
  title: string;
  note: string;
  sources: LearningSource[];
  story: string;
  historicalDate: string | null;
  question: LearningQuestion;
  discoveries: LearningDiscovery[];
}

export interface LearningMission {
  id: string;
  title: string;
  invitation: string;
  cards: LearningCard[];
}

export interface LearningChallenge {
  id: string;
  title: string;
  description: string;
  questions: LearningQuestion[];
  sources: LearningSource[];
  resource: { kind: 'ray-replay'; lessonPath: string; previewPath: string; attribution: LearningSource; network: 'solana'; pool: string; currency: 'USD'; dates: [string, string]; executesTrade: false } | null;
}

export interface LearningCourse {
  contractVersion: '1';
  courseId: string;
  contentVersion: string;
  title: string;
  coreXpAvailable: 120;
  sampleCardId: string;
  missions: LearningMission[];
  challenges: LearningChallenge[];
}

export interface SampleResponse {
  contractVersion: '1';
  contentVersion: string;
  questionId: string;
  correct: boolean;
  feedback: string;
  xpAwarded: 0;
  persistent: false;
  nextCardId: string | null;
}

export interface LearningHome {
  contractVersion: '1';
  courseId: string;
  contentVersion: string;
  timeZone: string;
  timeZoneLocked: boolean;
  todayLocalDate: string;
  totalXp: number;
  coreXpEarned: number;
  coreXpAvailable: 120;
  completedMissionIds: string[];
  completedChallengeIds: string[];
  correctCoreQuestionIds: string[];
  firstTry: { answered: number; correct: number; correctWithoutHint: number };
  todayStory: { missionId: string; cardId: string; invitation: string } | null;
  continueAttempt: { attemptId: string; kind: string; activityId: string; missionId: string | null; nextQuestionId: string | null } | null;
  notebookCount: number;
  dueReviews: { missionId: string; stage: 1 | 2; dueLocalDate: string }[];
  quickChallengeAvailable: boolean;
  streak: { current: number; best: number; creditedToday: boolean; week: { date: string; credited: boolean }[] };
  timeline: { missionId: string; title: string; historicalDate: string | null; unlocked: boolean; completedAt: string | null }[];
  wins: { id: string; title: string; earnedAt: string }[];
}

export interface LearningAttempt {
  contractVersion: '1';
  attemptId: string;
  kind: 'mission' | 'challenge' | 'review' | 'quick' | 'practice';
  activityId: string;
  missionId: string | null;
  courseId: string;
  contentVersion: string;
  title: string;
  version: number;
  createdAt: string;
  completedAt: string | null;
  eligibleLocalDate: string | null;
  cards: LearningCard[];
  questions: LearningQuestion[];
  sources: LearningSource[];
  resource: LearningChallenge['resource'];
  progress: {
    questionId: string;
    answers: number;
    hintUsed: boolean;
    firstTryCorrect: boolean | null;
    completedAt: string | null;
    lastChoiceId: string | null;
    feedback: string | null;
  }[];
  nextQuestionId: string | null;
  totalXp: number;
  nextReviewLocalDate: string | null;
}

export interface LearningActionResult {
  contractVersion: '1';
  type: 'answer' | 'hint';
  questionId: string;
  correct: boolean | null;
  feedback: string;
  xpAwarded: 0 | 10;
  dailyCreditAwarded: boolean;
  attempt: LearningAttempt;
}

export interface NotebookEntry {
  itemId: string;
  contentVersion: string;
  title: string;
  note: string;
  authoredNote: string;
  sources: LearningSource[];
  missionId: string;
  cardId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export class LearningApiError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const base = import.meta.env?.VITE_API_BASE_URL?.trim().replace(/\/$/, '') ?? '';
  let response: Response;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      credentials: 'include',
      headers: { accept: 'application/json', ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new TypeError('network');
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const err = (body && typeof body === 'object' ? body : {}) as { code?: unknown; message?: unknown };
    throw new LearningApiError(response.status, typeof err.code === 'string' ? err.code : 'UNKNOWN', typeof err.message === 'string' ? err.message : 'Request failed.');
  }
  return body as T;
}

const withKey = (key: string) => ({ 'idempotency-key': key });

export function getCourse(contentVersion?: string): Promise<LearningCourse> {
  const query = contentVersion ? `?contentVersion=${encodeURIComponent(contentVersion)}` : '';
  return requestJson<LearningCourse>(`/api/v1/learning/course${query}`, { method: 'GET' });
}

export function checkSample(contentVersion: string, questionId: string, choiceId: string): Promise<SampleResponse> {
  return requestJson<SampleResponse>('/api/v1/learning/sample/check', {
    method: 'POST',
    body: JSON.stringify({ contractVersion: '1', contentVersion, questionId, choiceId })
  });
}

export function getHome(): Promise<LearningHome> {
  return requestJson<LearningHome>('/api/v1/learning/home', { method: 'GET' });
}

export function setPreferences(timeZone: string, idempotencyKey = newIdempotencyKey()): Promise<{ timeZone: string; timeZoneLocked: boolean }> {
  return requestJson('/api/v1/learning/preferences', {
    method: 'PATCH',
    headers: withKey(idempotencyKey),
    body: JSON.stringify({ contractVersion: '1', timeZone })
  });
}

export type StartAttemptInput =
  | { kind: 'mission'; missionId: string }
  | { kind: 'challenge'; challengeId: string }
  | { kind: 'review'; missionId: string }
  | { kind: 'quick' }
  | { kind: 'practice'; cardId: string };

export function startAttempt(input: StartAttemptInput, idempotencyKey = newIdempotencyKey()): Promise<LearningAttempt> {
  return requestJson<LearningAttempt>('/api/v1/learning/attempts', {
    method: 'POST',
    headers: withKey(idempotencyKey),
    body: JSON.stringify({ contractVersion: '1', ...input })
  });
}

export function getAttempt(attemptId: string): Promise<LearningAttempt> {
  return requestJson<LearningAttempt>(`/api/v1/learning/attempts/${encodeURIComponent(attemptId)}`, { method: 'GET' });
}

export function answerAttempt(attemptId: string, expectedVersion: number, questionId: string, choiceId: string, idempotencyKey = newIdempotencyKey()): Promise<LearningActionResult> {
  return requestJson<LearningActionResult>(`/api/v1/learning/attempts/${encodeURIComponent(attemptId)}/actions`, {
    method: 'POST',
    headers: withKey(idempotencyKey),
    body: JSON.stringify({ contractVersion: '1', type: 'answer', expectedVersion, questionId, choiceId })
  });
}

export function hintAttempt(attemptId: string, expectedVersion: number, questionId: string, idempotencyKey = newIdempotencyKey()): Promise<LearningActionResult> {
  return requestJson<LearningActionResult>(`/api/v1/learning/attempts/${encodeURIComponent(attemptId)}/actions`, {
    method: 'POST',
    headers: withKey(idempotencyKey),
    body: JSON.stringify({ contractVersion: '1', type: 'hint', expectedVersion, questionId })
  });
}

export function getNotebook(): Promise<{ entries: NotebookEntry[]; nextCursor: string | null }> {
  return requestJson('/api/v1/learning/notebook?limit=100', { method: 'GET' });
}

export function saveNotebookNote(itemId: string, contentVersion: string, note: string, expectedVersion: number, idempotencyKey = newIdempotencyKey()): Promise<{ entry: NotebookEntry | null; version: number }> {
  return requestJson('/api/v1/learning/notebook/actions', {
    method: 'POST',
    headers: withKey(idempotencyKey),
    body: JSON.stringify({ contractVersion: '1', type: 'save', itemId, contentVersion, note, expectedVersion })
  });
}

export function removeNotebookNote(itemId: string, expectedVersion: number, idempotencyKey = newIdempotencyKey()) {
  return requestJson('/api/v1/learning/notebook/actions', {
    method: 'POST',
    headers: withKey(idempotencyKey),
    body: JSON.stringify({ contractVersion: '1', type: 'remove', itemId, expectedVersion })
  });
}

/** Calm mapping for learning API failures (no blame, next step included). */
export function mapLearningError(error: unknown): { title: string; message: string } {
  if (error instanceof LearningApiError) {
    switch (error.code) {
      case 'AUTH_REQUIRED':
        return { title: 'Sign in to continue learning.', message: 'Your saved progress needs an account. Sign in, then come back to this lesson.' };
      case 'RATE_LIMITED':
        return { title: 'Too many tries at once.', message: 'Wait a moment, then try again. Nothing has been lost.' };
      case 'LEARNING_ATTEMPT_CHANGED':
      case 'LEARNING_NOTEBOOK_CHANGED':
        return { title: 'This changed just now.', message: 'We refreshed the latest version. Please check and try again.' };
      case 'LEARNING_REVIEW_NOT_DUE':
        return { title: 'No review is due today.', message: 'Reviews appear here on their due day. Browse a story meanwhile.' };
      case 'LEARNING_NO_QUICK_CHALLENGE':
        return { title: 'No fresh quick challenge yet.', message: 'Finish a mission first, then a quick challenge opens up.' };
      case 'LEARNING_REVIEW_DUE':
        return { title: 'A review comes first.', message: 'Complete the due review, then the quick challenge opens.' };
      case 'LEARNING_QUICK_EXPIRED':
        return { title: 'That quick challenge belongs to yesterday.', message: 'Start today’s quick challenge to answer it.' };
      case 'LEARNING_TIME_ZONE_LOCKED':
        return { title: 'Time zone is fixed.', message: 'Learning days use the time zone chosen at the first credited day.' };
      case 'LEARNING_CONTENT_NOT_FOUND':
        return { title: 'That lesson piece was not found.', message: 'Try again from the course list. Nothing has been saved.' };
      case 'CSRF_REJECTED':
        return { title: 'This browser request was blocked.', message: 'Reload the page and try again.' };
      default:
        return { title: 'Learning took a breather.', message: 'We could not reach the learning service. Your device notes are still here.' };
    }
  }
  return { title: 'We could not reach the learning service.', message: 'Check your connection, then try again. Nothing has been lost.' };
}
