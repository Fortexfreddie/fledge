import { exampleHoldings } from './content.ts';
import type { LearningState } from './model.ts';

/**
 * Learning credit is earned by finishing a lesson or saving a reflection.
 * Nothing here counts trades, speed or returns.
 */
export const xpPerLesson = 10;
export const xpPerReflection = 5;
export const xpPerPredictionFinish = 5;
/** Prediction XP is capped so replaying cannot farm unlimited credit. */
export const maxPredictionXpFinishes = 5;

export function earnedXp(state: LearningState): number {
  const predictionFinishes = Math.min(state.predictionsMade ?? 0, maxPredictionXpFinishes);
  return state.completedLessonIds.length * xpPerLesson + state.reflections.length * xpPerReflection + predictionFinishes * xpPerPredictionFinish;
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
