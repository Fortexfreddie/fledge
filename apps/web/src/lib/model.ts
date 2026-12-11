import { lessons, type Asset, type AssetCategory } from './content.ts';

export const learningStorageKey = 'fledge.example-learning.v1';

export interface Reflection {
  id: string;
  text: string;
  createdAt: string;
  instrumentId?: string;
}

export interface LearningState {
  version: 1;
  completedLessonIds: string[];
  reflections: Reflection[];
}

export function emptyLearning(): LearningState {
  return { version: 1, completedLessonIds: [], reflections: [] };
}

export function parseLearning(serialized: string | null): LearningState {
  if (serialized === null) return emptyLearning();
  const value: unknown = JSON.parse(serialized);
  if (!value || typeof value !== 'object') throw new Error('Invalid saved learning.');
  const state = value as Record<string, unknown>;
  if (state.version !== 1 || !Array.isArray(state.completedLessonIds) || !Array.isArray(state.reflections)) {
    throw new Error('Unsupported saved learning.');
  }
  const validIds = new Set(lessons.map(lesson => lesson.id));
  if (state.completedLessonIds.length > lessons.length || state.reflections.length > 20) {
    throw new Error('Saved learning exceeds its limits.');
  }
  const completedLessonIds: string[] = [];
  for (const lessonId of state.completedLessonIds) {
    if (typeof lessonId !== 'string' || !validIds.has(lessonId) || completedLessonIds.includes(lessonId)) {
      throw new Error('Invalid saved lesson.');
    }
    completedLessonIds.push(lessonId);
  }
  const reflections: Reflection[] = [];
  for (const item of state.reflections) {
    if (!item || typeof item !== 'object') throw new Error('Invalid saved reflection.');
    const reflection = item as Record<string, unknown>;
    if (
      typeof reflection.id !== 'string' || reflection.id.length > 100 || !reflection.id ||
      typeof reflection.text !== 'string' || !reflection.text.trim() || reflection.text.length > 1000 ||
      typeof reflection.createdAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(reflection.createdAt) ||
      !Number.isFinite(Date.parse(reflection.createdAt)) ||
      reflections.some(saved => saved.id === reflection.id)
    ) throw new Error('Invalid saved reflection.');
    reflections.push({
      id: reflection.id, text: reflection.text, createdAt: reflection.createdAt,
      ...(typeof reflection.instrumentId === 'string' && reflection.instrumentId.length <= 64 ? { instrumentId: reflection.instrumentId } : {})
    });
  }
  return { version: 1, completedLessonIds, reflections };
}

export function loadLearning(read: () => string | null): { state: LearningState; issue: string } {
  try {
    return { state: parseLearning(read()), issue: '' };
  } catch {
    return {
      state: emptyLearning(),
      issue: 'Saved learning could not be loaded. Your browser may block storage, or the saved data may be unreadable. No stored data has been changed.'
    };
  }
}

export function saveLearning(state: LearningState, write: (serialized: string) => void): boolean {
  try {
    write(JSON.stringify(parseLearning(JSON.stringify(state))));
    return true;
  } catch {
    return false;
  }
}

export function formatUsd(amount: string | null): string {
  if (amount === null || !/^\d+(?:\.\d{1,2})?$/.test(amount)) return 'Unavailable';
  const [whole = '', fraction = ''] = amount.split('.');
  return `$${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.padEnd(2, '0')}`;
}

export function filterAssets(catalog: Asset[], query: string, category: AssetCategory | 'all'): Asset[] {
  const search = query.trim().toLocaleLowerCase();
  return catalog.filter(asset =>
    (category === 'all' || asset.category === category) &&
    `${asset.name} ${asset.symbol} ${asset.kind}`.toLocaleLowerCase().includes(search)
  );
}
