import { readFileSync, writeFileSync } from 'node:fs';

const files = [
  'apps/web/src/components/MarketView.tsx',
  'apps/web/src/components/TradeTicket.tsx',
  'apps/web/src/components/DailyLearning.tsx',
  'apps/web/src/components/ServerCourse.tsx',
  'apps/web/src/components/PracticePortfolio.tsx',
  'apps/web/src/components/AuthPages.tsx',
  'apps/web/src/components/LearningFeatures.tsx',
  'apps/web/src/components/ReplayGuess.tsx',
  'apps/web/src/pages/Home.tsx',
  'apps/web/src/pages/Portfolio.tsx',
  'apps/web/src/pages/Explore.tsx',
  'apps/web/src/pages/YourSpace.tsx',
  'apps/web/src/pages/Learn.tsx',
  'apps/web/src/pages/AssetDetail.tsx'
];
for (const f of files) {
  let t = readFileSync(f, 'utf8');
  const before = t;
  // Card paddings: p-7 -> p-5 on mobile, p-6 -> p-5 on mobile (word-boundary, not preceded by sm:/:/-)
  t = t.replace(/(?<![\w:-])p-7(?![\w-])/g, 'p-5 sm:p-7');
  t = t.replace(/(?<![\w:-])p-6(?![\w-])/g, 'p-5 sm:p-6');
  if (t !== before) {
    writeFileSync(f, t);
    console.log('padded', f);
  }
}
console.log('done');
