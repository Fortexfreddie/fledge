import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from '../lib/api';
import type { LearningHome } from '../lib/learningApi';
import { useSession } from './SessionProvider';

type Read<T> = (signal: AbortSignal) => Promise<T>;

/** A route or identity change invalidates both the old value and any pending read. */
export function useLearningRead<T>(load: Read<T> | null) {
  const [state, setState] = useState<{ load: Read<T>; data?: T; error?: string }>();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(v => v + 1), []);
  const restore = useCallback(() => { setState(undefined); reload(); }, [reload]);
  useEffect(() => {
    if (!load) return;
    const controller = new AbortController();
    const { signal } = controller;
    // Share the first render's request across StrictMode setup/cleanup.
    queueMicrotask(async () => {
      if (signal.aborted) return;
      setState(previous => previous?.load === load && previous.data ? previous : undefined);
      try {
        const data = await load(signal);
        if (!signal.aborted) setState({ load, data });
      } catch (error) {
        if (!signal.aborted) setState({ load, error: learningMessage(error) });
      }
    });
    return () => controller.abort();
  }, [load, revision]);
  return { data: state?.load === load ? state?.data : undefined, error: state?.load === load ? state?.error : undefined, reload, restore };
}

function learningMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'That was a lot at once. Wait a minute, then try again.';
    switch (error.code) {
      case 'LEARNING_CONTENT_NOT_FOUND': return 'That version of the course isn’t available.';
      case 'LEARNING_ATTEMPT_NOT_FOUND': return 'This activity isn’t available in your account. Open the course to find your work.';
      case 'LEARNING_NOTEBOOK_CHANGED': return 'This note changed elsewhere. Check the latest version before saving.';
      case 'LEARNING_QUESTION_CHANGED':
      case 'LEARNING_ATTEMPT_COMPLETE':
      case 'LEARNING_ATTEMPT_CHANGED': return 'Your progress changed elsewhere. Reopen the activity to see your latest answer.';
      case 'LEARNING_REVIEW_NOT_DUE':
      case 'LEARNING_REVIEW_CHANGED':
      case 'LEARNING_REVIEW_DUE': return 'Your reviews have changed. Check the course for the latest list.';
      case 'LEARNING_NO_QUICK_CHALLENGE':
      case 'LEARNING_QUICK_EXPIRED': return 'This question is no longer available. Check the course for today’s activities.';
      case 'LEARNING_TIME_ZONE_LOCKED': return 'Your first learning day has fixed your time zone.';
      case 'VALIDATION_ERROR': return 'Check your entry and try again.';
      case 'LEARNING_CHOICE_INVALID': return 'Choose one of the listed answers.';
      case 'MISSION_EXPIRED': return 'That market example expired. Reopen it to see the latest available dates.';
      case 'CHART_EXPIRED': return 'This chart question expired. Reload the history to start a new one.';
      case 'STUDY_CHANGED': return 'These records are no longer available for a new question. Reopen portfolio lessons to see what you can explore.';
      case 'IDEMPOTENCY_CONFLICT': return 'This request doesn’t match the saved one. Reopen the activity to check your progress.';
    }
    if (error.uncertain) return 'We couldn’t confirm the result. Try the same request again.';
    if (error.code === 'INVALID_RESPONSE') return 'We couldn’t read the learning data. Please try again.';
  }
  return 'We couldn’t reach your learning right now. Check your connection and try again.';
}

interface CourseContextValue {
  home?: LearningHome;
  error?: string;
  reload: () => void;
  changed: () => void;
}

const CourseContext = createContext<CourseContextValue | null>(null);

/** Lives inside the identity-keyed provider. No course records enter browser storage. */
export function CourseProvider({ children }: { children: ReactNode }) {
  const { session, refresh } = useSession();
  const scope = session.status === 'authenticated' ? session.scope : null;
  const load = useCallback(async (signal: AbortSignal) => {
    if (!scope) return;
    const { getLearningHome } = await import('../lib/learningApi');
    return getLearningHome(scope, signal);
  }, [scope]);
  const { data: home, error, reload } = useLearningRead(scope ? load : null);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (!scope) return;
    const update = async () => {
      await refresh();
      if (!scope.signal.aborted) reload();
    };
    const visibility = () => { if (!document.hidden) void update(); };
    const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel('fledge.learning') : null;
    channel.current = bus;
    if (bus) bus.onmessage = update;
    document.addEventListener('visibilitychange', visibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      channel.current = null;
      bus?.close();
    };
  }, [scope, refresh, reload]);
  function changed() {
    reload();
    channel.current?.postMessage('changed');
  }
  return <CourseContext value={{ home, error, reload, changed }}>{children}</CourseContext>;
}

export function useCourse() {
  const value = useContext(CourseContext);
  if (!value) throw new Error('CourseProvider is required.');
  const { session } = useSession();
  return { ...value, scope: session.status === 'authenticated' ? session.scope : null };
}

interface CommandFailure {
  message: string;
  code?: string;
  currentVersion?: number;
  retry?: () => void;
}

/** Single-flight per form. A lost response may already be committed; only replay the original command. */
export function useLearningCommand(target: 'account' | 'attempt' | 'public' = 'account') {
  const { scope, changed, reload } = useCourse();
  const { refresh, pending: accountPending } = useSession();
  const [failure, setFailure] = useState<CommandFailure>();
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => { active.current?.abort(); }, []);

  async function run<T>(send: Read<T>, accept: (value: T, replay: boolean) => void, replay = false) {
    if (active.current || accountPending || (!replay && failure?.retry)) return;
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    setBusy(true);
    setFailure(undefined);
    try {
      // An attempt URL already binds the action to one owner's unique record. For
      // shared item IDs (notes, preferences, starts), recheck the cookie first.
      if (scope && target === 'account') await refresh();
      if (scope?.signal.aborted || signal.aborted) return;
      const result = await send(signal);
      if (scope?.signal.aborted || signal.aborted) return;
      // Attempt-local hints and misses do not change awards, reviews or completion.
      if (scope && target !== 'public' && !(target === 'attempt' && result && typeof result === 'object' && 'correct' in result && result.correct !== true)) changed();
      accept(result, replay);
    } catch (err) {
      if (scope?.signal.aborted || signal.aborted) return;
      const api = err instanceof ApiError ? err : undefined;
      const retryable = api?.uncertain || api?.status === 429 || api?.code === 'RETRY_REQUIRED' || api?.status === 503;
      if (scope && api?.status === 409 && !retryable) reload();
      setFailure({ message: learningMessage(err), code: api?.code, currentVersion: api?.currentVersion,
        retry: retryable ? () => void run(send, accept, true) : undefined });
    } finally {
      active.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  return { run, failure, clear: () => setFailure(undefined), busy, locked: busy || !!accountPending || !!failure?.retry };
}
