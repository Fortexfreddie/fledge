import { createHash } from 'node:crypto';
import { learningCatalogSchema, learningCourseResponseSchema, replayAmount, type LearningCard, type LearningCourse, type LearningSource } from '@fledge/contracts';
import { ApiError } from '../../platform/errors';
import * as archive from './crypto-history-v1';
import { pinnedActivitySchema, type AuthoredQuestion, type PinnedLearningActivity } from './crypto-history-v1';
import { accounting, challenge, introduction } from './foundations';

export { courseId, pinnedActivitySchema, publicActivity, type PinnedLearningActivity } from './crypto-history-v1';
export const contentVersion = 'crypto-history-v2';
const missing = () => new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'That activity or version is not available.');

// The public IDs identify positions in a fixed, versioned permutation. Never send
// authored keys, shuffle on retry or re-issue a new award ID for a copy edit.
function publish(original: AuthoredQuestion, version: string): AuthoredQuestion {
  const item = structuredClone(original);
  const q = item.question;
  if (q.kind === 'usd') return item;
  if (q.id === 'double-spend-a') item.feedback.signed = 'Both payments use A. Signing twice gives permission twice, but it does not create a second A.';
  if (q.id === 'pool-needs-eth') item.feedback.no = 'Correct. Two tokens can form the pair directly. The network fee is a separate matter.';
  if (q.id === 'btc-usdt-budget') q.prompt = 'At 40,198.34 USDT per BTC, would a hypothetical 50 USDT budget cover 0.001 BTC before fees?';
  if (q.id === 'ray-buying-room') {
    q.prompt = 'RAY now makes up more of your portfolio. What can you do if another $5 would take it over your limit?';
    q.choices[0]!.text = 'Reduce the amount or keep the cash.';
    item.feedback['reduce-or-keep'] = 'You can keep the cash or test a smaller amount. A limit applies to new purchases. It does not predict the price.';
    item.hint = 'You are free to finish without spending anything.';
  }
  const rewrites: Record<string, [string, string, string, string]> = {
    'starts-quick': ['Could the first block exist before the public release email?', 'Yes. The block could come first.', 'The block dates to January 3; the announcement followed on January 8.', 'An announcement may describe something that has already happened.'],
    'market-quick': ['Can someone post an order before it matches a trade?', 'Yes. A posted order can wait.', 'Posting and matching are separate events.', 'A buyer can make an offer before a seller agrees.'],
    'program-quick': ['Can a ticket program check a payment without guaranteeing the concert will happen?', 'Yes. It can check payment alone.', 'A payment condition does not control an outside event.', 'Distinguish a programmed check from an outside promise.']
  };
  const rewrite = rewrites[q.id];
  if (rewrite) {
    q.prompt = rewrite[0];
    q.choices = [{ id: 'yes', text: rewrite[1] }, { id: 'no', text: 'No. Both must happen together.' }];
    item.correctChoiceId = 'yes';
    item.feedback = { yes: rewrite[2], no: rewrite[3] };
    item.hint = rewrite[3];
  }
  const rank = (id: string) => createHash('sha256').update(`${version}:${q.id}:${id}`).digest('hex');
  const ordered = [...q.choices].sort((a, b) => rank(a.id).localeCompare(rank(b.id)));
  const ids = ordered.map((_, i) => `option-${i + 1}`);
  const correctChoiceId = ids[ordered.findIndex(c => c.id === item.correctChoiceId)];
  if (!correctChoiceId || ordered.some(c => !item.feedback[c.id])) throw new Error(`Incomplete feedback for ${q.id}`);
  return { ...item, correctChoiceId, question: { ...q, choices: ordered.map((c, i) => ({ text: c.text, id: ids[i]! })) },
    feedback: Object.fromEntries(ordered.map((c, i) => [ids[i]!, item.feedback[c.id]!])) };
}

function reference(source: LearningSource, date: string | null): LearningSource {
  if (source.publisher) return source;
  const host = new URL(source.url).hostname.replace(/^www\./, '');
  const technical = /github|\.zip|\/api\//.test(source.url);
  const evidence = host === 'data.binance.vision' ? 'Daily exchange record: quantities and traded value, not the number of people.' :
    host === 'github.com' ? 'A dated software record. It establishes what was recorded, not the first time someone traded.' :
    host === 'bitstamp.net' ? 'The closing price on this exchange, not a market-wide price.' :
    host === 'api.geckoterminal.com' ? 'Daily historical USD prices for this pool only.' :
    host === 'bitcointalk.org' ? 'A participant’s account of the event, rather than independent proof of intent.' :
    `Background for this example: ${source.label}.`;
  return { ...source, publisher: host, date: date ? `Story: ${date}` : 'Consulted Dec 2026', evidence, technical };
}
function prepare(activity: PinnedLearningActivity) {
  const version = activity.contentVersion;
  const questions = activity.questions.map(a => publish(a, version));
  const cards = activity.cards.map((card, i): LearningCard => {
    let story = card.story;
    if (card.id === 'before-bitcoin') story += ' A decade later, in 2008, the Bitcoin paper described another approach.';
    if (card.id === 'why-usdt') story = 'USDT is a stablecoin: a token designed to track one US dollar. A target is not a promise. A market can still price it above or below $1.';
    if (card.id === 'actual-solana-market') story = 'A pool is a particular place to exchange tokens. Two pools can both say RAY/USDC. To tell them apart, check the network (Solana), both token addresses and the pool address. A 2021 Raydium listing shows the pool existed by then, not when the first trade happened.';
    if (card.id === 'opening-btc-usdt') story += ' Multiply the number of BTC by that price to find the cost in USDT.';
    const table = card.id === 'most-traded' ? { headings: ['Market', 'Units', 'Value (USDT)'], rows: [
      ['BTC/USDT', '81,195 BTC', '3.507 billion'], ['ETH/USDT', '798,729 ETH', '1.798 billion'], ['SOL/USDT', '12,221,060 SOL', '1.230 billion']
    ] } as LearningCard['table'] : card.table;
    if (card.id === 'most-traded') story = 'Binance spot markets, January 3, 2024 UTC. These rounded figures show quantities exchanged and their value in one common unit. They do not count people.';
    return { ...card, story, table, question: questions[i]!.question, sources: card.sources.map(s => reference(s, card.historicalDate)),
      discoveries: card.discoveries.map(d => ({ ...d, note: d.note.replace('Flip between', 'Compare'), sources: d.sources.map(s => reference(s, card.historicalDate)) })) };
  });
  return pinnedActivitySchema.parse({ ...activity, questions, cards, sources: activity.sources.map(s => reference(s, null)) });
}

const pilots = [introduction, accounting, challenge];
const archiveCourse = archive.getLearningCourse();
const definitions = [
  { title: 'Understanding money', description: 'Separate cash from investments, then follow a purchase and a sale.', groups: [introduction, accounting] },
  { title: 'Market missions', description: 'Use real historical prices to try a decision with virtual dollars.', groups: [challenge] },
  { title: archiveCourse.title, description: 'From the first Bitcoin email to identifying a real Solana market.',
    groups: archiveCourse.missions.map(m => ({ invitation: m.invitation, activity: { ...archive.missionActivity(m.id), contentVersion } })) }
];
const activities = new Map<string, PinnedLearningActivity>();
const courses = definitions.map(({ title, groups }) => {
  const { courseId, contentVersion: version } = groups[0]!.activity;
  const missions = groups.map(group => {
    const activity = prepare(group.activity);
    if (activities.has(activity.activityId)) throw new Error('Duplicate activity');
    activities.set(activity.activityId, activity);
    return { id: activity.activityId, title: activity.title, invitation: group.invitation, cards: activity.cards };
  });
  const challenges = version === contentVersion ? archiveCourse.challenges.map(c => {
    const activity = prepare({ ...archive.challengeActivity(c.id), contentVersion });
    activities.set(c.id, activity);
    return { ...c, description: c.resource ? 'Find out how a price change affects an existing holding.' : 'Compare two markets using the same unit of value.',
      questions: activity.questions.map(a => a.question), sources: activity.sources };
  }) : [];
  return learningCourseResponseSchema.parse({ contractVersion: '1', title, courseId, contentVersion: version, missions, challenges,
    coreXpAvailable: missions.flatMap(m => m.cards).reduce((sum, c) => sum + c.question.xp, 0),
    sampleCardId: version === contentVersion ? archive.sampleCardId : missions[0]!.cards[0]!.id });
});
export const catalog = learningCatalogSchema.parse({ contractVersion: '1', courses: courses.map((course, i) => ({
  courseId: course.courseId, title: course.title, contentVersion: course.contentVersion,
  coreXpAvailable: course.coreXpAvailable, description: definitions[i]!.description,
  missions: course.missions.map(({ cards, ...m }) => ({ ...m, checks: cards.length })),
  challenges: course.challenges.map(({ id, title, description }) => ({ id, title, description }))
})) });
export const publishedMissions = courses.flatMap(c => c.missions);
export function getLearningCourse(version = contentVersion): LearningCourse {
  if (version === archive.contentVersion) return archive.getLearningCourse();
  const course = courses.find(c => c.contentVersion === version);
  if (!course) throw missing();
  return structuredClone(course);
}
export function missionActivity(id: string) {
  const activity = activities.get(id);
  if (!activity?.missionId) throw missing();
  return structuredClone(activity);
}
export function challengeActivity(id: string) {
  const activity = activities.get(id);
  if (!activity || activity.missionId) throw missing();
  return structuredClone(activity);
}
export function recallActivity(id: string, kind: 'review' | 'quick', stage: 1 | 2 = 1) {
  const activity = missionActivity(id);
  const pilot = pilots.find(p => p.activity.activityId === id);
  const answer = pilot ? pilot.recall[kind === 'quick' ? 2 : stage - 1]! : archive.recallActivity(id, kind, stage).questions[0]!;
  return { ...activity, activityId: `${id}-${kind}${kind === 'review' ? `-${stage}` : ''}`, cards: [],
    title: activity.title, questions: [publish(answer, activity.contentVersion)] };
}
export function notebookItem(itemId: string, requestedVersion: string) {
  for (const mission of getLearningCourse(requestedVersion).missions) for (const card of mission.cards) {
    const item = itemId === card.id ? card : card.discoveries.find(d => d.id === itemId);
    if (item) return { itemId, contentVersion: requestedVersion, title: item.title, authoredNote: item.note, sources: item.sources, missionId: mission.id, cardId: card.id };
  }
  throw missing();
}
export function practiceActivity(id: string) {
  for (const m of publishedMissions) {
    const card = m.cards.find(c => c.id === id || c.discoveries.some(d => d.id === id));
    if (!card) continue;
    const activity = missionActivity(m.id);
    return { ...activity, activityId: card.id, cards: [card], questions: activity.questions.filter(a => a.question.id === card.question.id), sources: card.sources };
  }
  throw missing();
}
export function checkChoice(answer: AuthoredQuestion, choiceId: string) {
  if (answer.question.kind !== 'usd') return archive.checkChoice(answer, choiceId);
  if (!replayAmount.safeParse(choiceId).success && !/^0(?:\.0{1,2})?$/.test(choiceId)) throw new ApiError(400, 'VALIDATION_ERROR', 'Enter a dollar amount in whole cents.');
  const correct = choiceId.replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1') === answer.correctChoiceId;
  return { correct, feedback: answer.feedback[correct ? 'correct' : 'retry']! };
}
export function guestCheck(version: string, id: string, questionId: string, choiceId?: string) {
  const activity = activities.get(id);
  const item = activity?.questions.find(a => a.question.id === questionId);
  if (activity?.contentVersion !== version || !item) throw missing();
  const result = choiceId ? checkChoice(item, choiceId) : { correct: null, feedback: item.hint };
  return { ...result, persistent: false, xpAwarded: 0 };
}
export function checkSample(version: string, questionId: string, choiceId: string) {
  if (version === archive.contentVersion) return archive.checkSample(version, questionId, choiceId);
  if (version !== contentVersion || questionId !== 'double-spend-a') throw missing();
  const checked = guestCheck(version, 'satoshi', questionId, choiceId);
  return { contractVersion: '1', contentVersion: version, questionId, ...checked, nextCardId: checked.correct ? 'headline-in-block' : 'paper-arrives' };
}
export function quickQuestionId(id: string) { return recallActivity(id, 'quick').questions[0]!.question.id; }
export function coreQuestionIds() { return publishedMissions.flatMap(m => m.cards.map(c => c.question.id)); }
export function coreMissionIds() { return publishedMissions.map(m => m.id); }
