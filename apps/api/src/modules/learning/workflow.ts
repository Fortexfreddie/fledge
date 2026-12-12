import type { LearningAttemptAction } from '@fledge/contracts';
import { checkChoice, type PinnedLearningActivity } from './content';
import { ApiError } from '../../platform/errors';

export interface LearningQuestionProgress {
  questionId: string;
  answers: number;
  hintUsed: boolean;
  firstTryCorrect: boolean | null;
  completedAt: string | null;
  lastChoiceId: string | null;
  feedback: string | null;
}

export function initialLearningProgress(activity: PinnedLearningActivity): LearningQuestionProgress[] {
  return activity.questions.map(({ question }) => ({ questionId: question.id, answers: 0, hintUsed: false, firstTryCorrect: null, completedAt: null, lastChoiceId: null, feedback: null }));
}

export function applyLearningAction(activity: PinnedLearningActivity, progress: LearningQuestionProgress[], action: LearningAttemptAction, now: Date) {
  const next = progress.map(item => ({ ...item }));
  const current = next.find(item => item.completedAt === null);
  if (!current) throw new ApiError(409, 'LEARNING_ATTEMPT_COMPLETE', 'This attempt is complete. Reopen it to read the saved feedback.');
  if (current.questionId !== action.questionId) throw new ApiError(409, 'LEARNING_QUESTION_CHANGED', 'Answer or request a hint for the current question.');
  const answer = activity.questions.find(item => item.question.id === current.questionId);
  if (!answer) throw new Error('Pinned learning question missing');
  if (action.type === 'hint') {
    current.hintUsed = true;
    current.feedback = answer.hint;
    return { progress: next, correct: null, feedback: answer.hint, complete: false, firstAnswer: false, firstTryWithoutHint: false };
  }
  const { correct, feedback } = checkChoice(answer, action.choiceId);
  const firstAnswer = current.answers === 0;
  const firstTryWithoutHint = firstAnswer && correct && !current.hintUsed;
  if (firstAnswer) current.firstTryCorrect = correct;
  current.answers++;
  current.lastChoiceId = action.choiceId;
  current.feedback = feedback;
  if (correct) current.completedAt = now.toISOString();
  return { progress: next, correct, feedback, complete: next.every(item => item.completedAt !== null), firstAnswer, firstTryWithoutHint };
}
