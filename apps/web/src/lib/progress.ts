import { exampleHoldings } from './content';
import type { LearningState } from './model';

/**
 * Learning credit is earned by finishing a lesson or saving a reflection.
 * Nothing here counts trades, speed or returns.
 */
export const xpPerLesson = 10;
export const xpPerReflection = 5;

export function earnedXp(state: LearningState): number {
  return state.completedLessonIds.length * xpPerLesson + state.reflections.length * xpPerReflection;
}

export const practiceTotal = '100.00';
export const practiceCash = '70.00';
export const practiceAssetTotal = '30.00';

export interface PracticeHolding {
  instrumentId: string;
  value: string;
  percentOfAssets: string;
}

/** The fictional example portfolio, with each holding's share of invested assets. */
export const practiceHoldings: PracticeHolding[] = exampleHoldings.map(holding => ({
  instrumentId: holding.instrumentId,
  value: holding.value,
  percentOfAssets: ((Number(holding.value) / Number(practiceAssetTotal)) * 100).toFixed(0)
}));
