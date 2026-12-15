import { financialReceiptSchema, guestFeedbackSchema, learningCardSchema, portfolioLearningSchema, practiceObservationSchema, practiceReadSchema, privateBuyContentSchema, type PrivateBuyContent } from '@fledge/contracts';
import { buildPortfolioActivity, isPortfolioTopic, studyOverview, type StudyRecords } from '@fledge/simulation-core';
import { requestJson, type AccountScope } from './api';
import { deviceStore } from './guest';

const path = '/api/v1/learning';
export async function localRecords(signal: AbortSignal, reasons?: Map<string, PrivateBuyContent['reason']>): Promise<StudyRecords | undefined> {
  const data = (await deviceStore(signal).read()).rounds.find(d => d.round.status === 'active');
  if (!data) return;
  const { round, positions } = practiceReadSchema.parse(data);
  const receipts = data.receipts.slice(-100).reverse().map(r => financialReceiptSchema.parse(r));
  if (reasons) for (const receipt of receipts) {
    const saved = privateBuyContentSchema.safeParse(data.privateContent?.[receipt.receiptId]);
    if (saved.success) reasons.set(receipt.receiptId, saved.data.reason);
  }
  const checks = data.observations.slice(-100).reverse();
  const observations = checks.flatMap(o => {
    const parsed = practiceObservationSchema.safeParse(o);
    return parsed.success ? [parsed.data] : [];
  });
  return { round, positions, receipts, observations, incompleteHistory: observations.length !== checks.length,
    latestUnsupported: observations[0]?.observationId !== checks[0]?.observationId };
}

export async function overview(scope: AccountScope | null, signal: AbortSignal) {
  if (scope) return requestJson(`${path}/portfolio`, raw => portfolioLearningSchema.parse(raw), { status: 200, scope, signal });
  const reasons = new Map<string, PrivateBuyContent['reason']>();
  return studyOverview(await localRecords(signal, reasons), new Date(), reasons);
}

export async function guestStudy(topic: string, signal: AbortSignal) {
  if (topic === 'portfolio-demo') {
    const cards = await requestJson(`${path}/market/movement`, raw => learningCardSchema.array().length(3).parse(raw), { status: 200, public: true, signal });
    return { cards, check: (index: number, choice: string | undefined, signal: AbortSignal) => {
      const params = new URLSearchParams({ activityId: topic, contentVersion: 'portfolio-learning-v1', questionId: cards[index]!.question.id, ...(choice && { choiceId: choice }) });
      return requestJson(`${path}/market/movement/check?${params}`, raw => guestFeedbackSchema.parse(raw), { status: 200, public: true, signal });
    } };
  }
  const activity = isPortfolioTopic(topic) && buildPortfolioActivity(topic, topic === 'portfolio-example' ? undefined : await localRecords(signal));
  if (!activity) throw new Error('Check your saved round.');
  return { cards: activity.cards, check: async (index: number, choice: string | undefined) => {
    const q = activity.questions[index]!;
    return { correct: choice ? choice === q.correctChoiceId : null, feedback: choice ? q.feedback[choice]! : q.hint };
  } };
}
