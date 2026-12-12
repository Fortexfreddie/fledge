import { readFileSync, writeFileSync } from 'node:fs';

const path = 'apps/web/src/lib/content.ts';
let t = readFileSync(path, 'utf8');
const start = t.indexOf('export const lessons');
const endMarker = 'export const exampleHoldings';
const endIdx = t.indexOf(endMarker);
const end = endIdx < 0 ? -1 : t.lastIndexOf('];', endIdx);
if (start < 0 || end < 0) throw new Error('lessons block not found');
const lessonsBlock = t.slice(start, end + 2); // include closing ];
const summaries = `
/** Lightweight lesson metadata for the initial route (full bodies live in lib/lessons.ts, loaded by the lazy Learn route). */
export interface LessonSummary {
  id: string;
  title: string;
  topic: string;
  minutes: string;
  description: string;
}

export const lessonSummaries: LessonSummary[] = [
  { id: 'practice-money', title: 'Meet your practice money', topic: 'The basics', minutes: '2 min', description: 'Understand the numbers before you explore an asset. A short lesson to find your feet.' },
  { id: 'portfolio-mix', title: 'Get to know your mix', topic: 'Your portfolio', minutes: '3 min', description: 'See how cash and holdings make up a portfolio.' },
  { id: 'price-and-risk', title: 'Pause before the price', topic: 'Making a decision', minutes: '3 min', description: 'Look beyond a price move and make room for uncertainty.' },
  { id: 'average-cost', title: 'One price from two buys', topic: 'Your portfolio', minutes: '3 min', description: 'Average cost blends two buys into one fair comparison price. (Drafted by agent — needs human review.)' },
  { id: 'gains-and-losses', title: 'Gains, losses and what they mean', topic: 'Making a decision', minutes: '3 min', description: 'Unrealised vs realised, in plain words. (Drafted by agent — needs human review.)' }
];

export const lessonIds: string[] = lessonSummaries.map(lesson => lesson.id);
`;
t = t.slice(0, start) + summaries.trimStart() + t.slice(end + 2);
writeFileSync(path, t);
writeFileSync(
  'apps/web/src/lib/lessons.ts',
  `import type { Lesson } from './content.ts';\n\n/** Full lesson bodies. Loaded only by the lazy Learn route so the initial\n *  Workspace bundle carries just lib/content summaries + ids. */\n${lessonsBlock}\n`
);
console.log('split done; summaries block inserted, lessons moved:', lessonsBlock.length, 'chars');
