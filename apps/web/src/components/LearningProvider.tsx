import { createContext, useContext, useState, type ReactNode } from 'react';
import { lessonIds } from '../lib/content';
import { emptyLearning, loadLearning, saveLearning, type LearningState } from '../lib/model';

interface LearningContextValue {
  ready: boolean;
  state: LearningState;
  storageIssue: string;
  completeLesson: (lessonId: string) => boolean;
  recordPrediction: () => boolean;
  addReflection: (text: string, instrumentId?: string) => string;
  deleteReflection: (reflectionId: string) => boolean;
}

const LearningContext = createContext<LearningContextValue | null>(null);

export function LearningProvider({ children, storageKey, ready }: { children: ReactNode; storageKey: string; ready: boolean }) {
  const [loaded] = useState(() => loadLearning(() => window.localStorage.getItem(storageKey)));
  const [state, setState] = useState(loaded.state);
  const [storageIssue, setStorageIssue] = useState(loaded.issue);

  function persist(next: LearningState): boolean {
    if (!ready) return false;
    const saved = saveLearning(next, serialized => window.localStorage.setItem(storageKey, serialized));
    if (saved) {
      setState(next);
      setStorageIssue('');
    } else {
      setStorageIssue('Your browser could not save this change. Allow local storage, then try again.');
    }
    return saved;
  }

  function completeLesson(lessonId: string): boolean {
    if (!ready) return false;
    if (!lessonIds.includes(lessonId)) return false;
    if (state.completedLessonIds.includes(lessonId)) return true;
    return persist({
      ...state,
      completedLessonIds: [...state.completedLessonIds, lessonId],
      completedAt: { ...state.completedAt, [lessonId]: new Date().toISOString() }
    });
  }

  function recordPrediction(): boolean {
    return persist({ ...state, predictionsMade: Math.min(10000, state.predictionsMade + 1) });
  }

  function addReflection(text: string, instrumentId?: string): string {
    if (!ready) return 'We couldn’t check which notebook to use. Your draft hasn’t been saved. Please try again.';
    const trimmed = text.trim();
    if (!trimmed) return 'Write a thought before saving your reflection.';
    if (trimmed.length > 1000) return 'Keep your reflection to 1,000 characters or fewer.';
    if (state.reflections.length >= 20) return 'This example holds up to 20 reflections. Delete one from Your space to make room.';
    const next = {
      ...state,
      reflections: [{ id: crypto.randomUUID(), text: trimmed, createdAt: new Date().toISOString(), ...(instrumentId ? { instrumentId } : {}) }, ...state.reflections]
    };
    return persist(next) ? '' : 'Your reflection was not saved. Your draft is still here. Please try again.';
  }

  function deleteReflection(reflectionId: string): boolean {
    return persist({ ...state, reflections: state.reflections.filter(reflection => reflection.id !== reflectionId) });
  }

  return <LearningContext value={{ ready, state: ready ? state : emptyLearning(), storageIssue: ready ? storageIssue : '', completeLesson, recordPrediction, addReflection, deleteReflection }}>{children}</LearningContext>;
}

export function useLearning(): LearningContextValue {
  const value = useContext(LearningContext);
  if (!value) throw new Error('LearningProvider is required.');
  return value;
}
