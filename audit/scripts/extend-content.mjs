import { readFileSync, writeFileSync } from 'node:fs';

const path = 'apps/web/src/lib/content.ts';
let t = readFileSync(path, 'utf8');

const repl = [
  ["{ title: 'Practice money gives you room to learn.', text:", "{ id: 'practice-money-1', title: 'Practice money gives you room to learn.', simpler: 'Practice money is pretend money for learning. You cannot take it out or spend it for real.', text:"],
  ["{ title: 'An example helps you look around.', text:", "{ id: 'practice-money-2', title: 'An example helps you look around.', simpler: 'The portfolio here is an example with made-up amounts. Reading it is a safe way to learn.', text:"],
  ["{ title: 'A small question is a useful first step.', text:", "{ id: 'practice-money-3', title: 'A small question is a useful first step.', simpler: 'Asking what an asset is, and why its price moves, teaches you even without trading.', text:"],
  ["{ title: 'Your portfolio includes cash.', text:", "{ id: 'portfolio-mix-1', title: 'Your portfolio includes cash.', simpler: 'Cash is money kept aside. Together with holdings it makes the whole practice total.', text:"],
  ["{ title: 'Allocation means your mix.', text:", "{ id: 'portfolio-mix-2', title: 'Allocation means your mix.', simpler: 'Allocation is just the shares: how much is cash, and how much is in each asset.', text:"],
  ["{ title: 'A mix does not remove risk.', text:", "{ id: 'portfolio-mix-3', title: 'A mix does not remove risk.', simpler: 'Spreading out can help a little, but different assets can still fall together.', text:"],
  ["{ title: 'A price move is one piece of information.', text:", "{ id: 'price-and-risk-1', title: 'A price move is one piece of information.', simpler: 'One price move does not tell you what happens next. It is one clue, not the whole story.', text:"],
  ["{ title: 'Missing information is a reason to pause.', text:", "{ id: 'price-and-risk-2', title: 'Missing information is a reason to pause.', simpler: 'If a price is missing or old, pause. Guessing fills the gap with fiction.', text:"],
  ["{ title: 'Write down a reason you can revisit.', text:", "{ id: 'price-and-risk-3', title: 'Write down a reason you can revisit.', simpler: 'Writing why you are curious helps you learn later, whatever the price does.', text:"],
];

const why = [
  ["{ id: 'spend', text: 'Withdraw it as real money.' }", "{ id: 'spend', text: 'Withdraw it as real money.', whyNot: 'Virtual USD has no cash value — it cannot be withdrawn. Its job is learning, safely.' }"],
  ["{ id: 'learn', text: 'Use it to understand a practice portfolio.' }", "{ id: 'learn', text: 'Use it to understand a practice portfolio.', whyNot: '' }"],
  ["{ id: 'guarantee', text: 'Guarantee a future profit.' }", "{ id: 'guarantee', text: 'Guarantee a future profit.', whyNot: 'Practice money teaches, but no price move is guaranteed — up or down.' }"],
  ["{ id: 'holdings', text: 'Only the 30 virtual USD held in assets.' }", "{ id: 'holdings', text: 'Only the 30 virtual USD held in assets.', whyNot: 'Holdings count, but cash counts too. The total includes both parts.' }"],
  ["{ id: 'cash', text: 'Only the 70 virtual USD held in cash.' }", "{ id: 'cash', text: 'Only the 70 virtual USD held in cash.', whyNot: 'Cash counts, but holdings count as well. Add them together for the total.' }"],
  ["{ id: 'both', text: 'Both cash and holdings: 100 virtual USD.' }", "{ id: 'both', text: 'Both cash and holdings: 100 virtual USD.', whyNot: '' }"],
  ["{ id: 'zero', text: 'Assume its value is zero.' }", "{ id: 'zero', text: 'Assume its value is zero.', whyNot: 'Missing is not the same as zero. Unavailable just means we do not know yet.' }"],
  ["{ id: 'pause', text: 'Pause and look for reliable information.' }", "{ id: 'pause', text: 'Pause and look for reliable information.', whyNot: '' }"],
  ["{ id: 'rush', text: 'Rush to buy before the price comes back.' }", "{ id: 'rush', text: 'Rush to buy before the price comes back.', whyNot: 'Rushing skips the understanding step, and nobody can promise a price will come back.' }"],
];

const fields = [
  ["reflection: 'What would you like to understand before your first practice decision?'", "reflection: 'What would you like to understand before your first practice decision?', answerSectionId: 'practice-money-1', recap: 'Virtual USD is for learning — it has no cash value.', starters: ['I noticed…', 'I am still unsure about…', 'I wonder why…'], tryIt: { label: 'See the practice portfolio', path: '/portfolio' }"],
  ["reflection: 'What do you notice about the cash and holdings in the example?'", "reflection: 'What do you notice about the cash and holdings in the example?', answerSectionId: 'portfolio-mix-1', recap: 'The total is cash plus holdings: 70 + 30 = 100.', starters: ['I noticed the cash is…', 'I am still unsure about allocation because…', 'I wonder what would change if…'], tryIt: { label: 'Look at the example portfolio', path: '/portfolio' }"],
  ["reflection: 'What information would help you feel ready to evaluate an asset?'", "reflection: 'What information would help you feel ready to evaluate an asset?', answerSectionId: 'price-and-risk-2', recap: 'Missing data is a reason to pause, not a price of zero.', starters: ['I noticed the price…', 'I still need to find out…', 'I wonder why…'], tryIt: { label: 'Explore an asset chart', path: '/explore' }"],
];

for (const [a, b] of [...repl, ...why, ...fields]) {
  if (!t.includes(a)) console.log('MISS:', a.slice(0, 70));
  t = t.split(a).join(b);
}
writeFileSync(path, t);
console.log('extended lessons in', path);
