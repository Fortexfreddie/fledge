import type { LearningCard, LearningSource } from '@fledge/contracts';
import { question, type AuthoredQuestion, type PinnedLearningActivity } from './crypto-history-v1';
import { comparePools, proposedUsd } from './market-missions';

const risk: LearningSource = { publisher: 'SEC · Investor.gov', label: 'What is risk?', date: 'Consulted 14 Dec 2026',
  evidence: 'Investing involves uncertainty and possible loss. The dollar examples here are fictional.',
  url: 'https://www.investor.gov/introduction-investing/investing-basics/what-risk' };
const allocation: LearningSource = { publisher: 'SEC · Investor.gov', label: 'Asset allocation', date: 'Consulted 14 Dec 2026',
  evidence: 'How money is divided between investments and cash. The percentage rules here are examples, not recommendations.',
  url: 'https://www.investor.gov/introduction-investing/investing-basics/glossary/asset-allocation' };
const pools = comparePools(proposedUsd);
const poolSources = pools.examples.map(({ instrument }) => ({ publisher: 'GeckoTerminal by CoinGecko', label: `${instrument.symbol}/USDC on Solana`,
  date: '5–6 Dec 2026 UTC', evidence: 'Identifies the market used for both daily closes. Its current price may differ.',
  url: `https://www.geckoterminal.com/solana/pools/${instrument.source.pool}` }));

function dollars(id: string, prompt: string, correctChoiceId: string, hint: string, explanation: string, retry: string): AuthoredQuestion {
  return { question: { id, prompt, kind: 'usd', xp: 10, choices: [] }, correctChoiceId, hint, feedback: { correct: explanation, retry } };
}
function step(id: string, title: string, story: string, note: string, answer: AuthoredQuestion,
  extras: Partial<LearningCard> = {}) {
  const card: LearningCard = { id, title, story, note, question: answer.question, sources: [allocation], historicalDate: null, discoveries: [], ...extras };
  return { card, answer };
}
function mission(courseId: string, contentVersion: string, activityId: string, title: string, invitation: string, steps: ReturnType<typeof step>[], recall: [AuthoredQuestion, AuthoredQuestion, AuthoredQuestion]) {
  const cards = steps.map(s => s.card);
  const activity: PinnedLearningActivity = { courseId, contentVersion, activityId, title, missionId: activityId, cards, questions: steps.map(s => s.answer),
    sources: [...new Map(cards.flatMap(c => c.sources).map(s => [s.url, s])).values()], resource: null };
  return { invitation, activity, recall };
}

export const introduction = mission('money', 'money-v1', 'practice-money', 'Where did my $10 go?',
  'Follow $50 of practice money. Find out what you can spend and what you still own.', [
    step('cash-and-holdings', 'Cash is only part of the picture',
      'You have $50 in virtual USD. These are practice dollars with no real cash value. You put $10 into an imaginary asset — something you own that can change in value. The part you own is called a holding. Your portfolio is your cash plus all your holdings.',
      'Buying moves value from cash into a holding. At the same price, with no fees, you still have $50 in total.',
      question('cash-left', 'The price hasn’t changed. How much can you spend without selling anything?', [
        ['a', '$50 in cash', 'That is the whole portfolio. The $10 holding is still yours, but you would have to sell it to spend that part.'],
        ['b', '$40 in cash', 'You spent $10 of the $50. The $40 left is cash. The other $10 is invested, not lost.'],
        ['c', '$10 in cash', 'That is the amount you put into the asset. Subtract it from the original cash to find what is left.']
      ], 'b', 'Which part could you spend straight away?'), { table: { headings: ['When', 'Cash', 'Holding'], rows: [['Before', '$50', '$0'], ['After', '$40', '$10']] } }),
    step('changing-value', 'Same amount owned, different value',
      'At $20 for one unit, $10 buys half a unit. If the price falls to $16, your half is worth $8. You still have $40 cash, so the portfolio is worth $48. An investment can lose value even when you do nothing. Keeping cash for a near-term goal can make sense.',
      'Value the units you own at the new price, then add your cash. Cash does not rise or fall with the market price.',
      dollars('portfolio-total', 'Try a different price. Your half unit is now worth $15. With $40 cash, what is the whole portfolio worth?', '55',
        'Use the new value of the holding, not the original $10 cost.', '$40 cash + $15 invested = $55. The extra $5 is in the holding. It hasn’t been paid into your cash.',
        'Count both parts once. The $15 already describes your half unit. Add that to the unchanged $40.'), { sources: [risk, allocation] })
  ], [
    dollars('cash-review-one', 'You put $12 of $40 into a holding. It falls to $9. How much cash is left without selling?', '28', 'Only the purchase used cash.', '$40 − $12 leaves $28 in cash.', 'The price fall changes the holding, not the cash. Subtract the amount spent.'),
    dollars('cash-review-two', 'You have $60 in cash and two units worth $7 each. What is the total?', '74', 'Count both units.', '$60 plus two lots of $7 makes $74.', 'Multiply the unit value by two before adding the cash.'),
    question('cash-quick', 'A holding rises from $12 to $14. Nothing was sold. Where is the extra $2?', [['a','In the holding’s value','The units are worth more. Cash has not moved.'],['b','In available cash','A price change does not pay money into cash.']], 'a', 'Was there a sale?')
  ]);

const fits = pools.examples.map(e => e.decision!.purchase.allowed);
const answer = (fits[0] ? 1 : 0) + (fits[1] ? 2 : 0);
const result = pools.examples.map(e => `${e.instrument.symbol}: up to $${e.decision!.maxAllowedBuyUsd}`).join(' · ');
export const challenge = mission('market-missions', 'two-pools-v1', 'three-dollars', 'Why does $3 fit here, but not there?',
  'Compare two Solana markets. See why the same cash balance can leave different room to invest.', [
    step('buying-room', 'Two separate $100 portfolios',
      'In each example you invested $20 and kept $80 in virtual cash. RAY and JUP are tokens traded on Solana. Each example uses just one token. Your rule: after another purchase, that holding can be at most 25% (one quarter) of the whole portfolio. This share is called its allocation.',
      'Cash tells you what you could pay. Allocation tells you how much of today’s total would be in one holding. A higher price can leave less room under the same rule.',
      question('compare-room', `You still have $80 cash in each example. Where can you add $${proposedUsd} and stay within 25%?`,
        ['Neither portfolio', 'RAY only', 'JUP only', 'Both portfolios'].map((text, i) => [`p${i}`, text, i === answer ? `${result}. The holding that grew more took up more of its portfolio. The cash stayed the same.` : 'The limit uses the new total. Compare the holding plus $3 with a quarter of that total. Look at each example separately.']),
        `p${answer}`, 'A purchase moves cash to the holding. It does not add $3 to the whole portfolio.'),
      { exercise: 'two-pools-v1', sources: [allocation, ...poolSources], historicalDate: '2026-12-06' }),
    step('room-transfer', 'Try it without the market names',
      'Here’s how to find room. With $120 in total and a 25% limit, one holding can be worth up to $30. If it is worth $28, only $2 more fits, even with $92 in cash. You can also keep the cash.',
      'Find the allowed share of the current total, subtract the holding’s current value and check you have enough cash.',
      dollars('transfer-room', 'A different portfolio has $64 cash and a $16 holding. With a 25% limit, how many more dollars fit?', '4',
        'A quarter of the $80 total is $20. Some of that room is already used.', '$80 ÷ 4 = $20 allowed. Subtract $16 already invested: $4 fits. The $64 cash balance answers a different question.', 'The limit covers the whole holding, not just the new purchase. Find a quarter of $80, then subtract $16.'))
  ], [
    dollars('room-day-one', 'Your portfolio is worth $60 including $9 in one asset. How much more fits under a 25% limit?', '6', 'Divide the total by four.', '$15 allowed minus $9 held leaves $6.', 'Do not forget the $9 already held.'),
    dollars('room-day-four', 'A $100 portfolio has $22 invested. The example rule is 20%. How many dollars can you add to that holding?', '0', 'A price move can take you over the rule.', 'Nothing fits. The rule does not force you to sell.', 'The holding is already above the $20 limit. Enter zero if nothing fits.'),
    question('room-quick', 'A holding falls while cash stays still. Can its share of the total fall too?', [['a','Yes','The same cash now accounts for a larger share.'],['b','No','The number of units can stay the same while their value falls.']], 'a', 'Compare the holding with cash.')
  ]);

export const accounting = mission('money', 'money-v1', 'average-cost', 'What did each unit cost?',
  'Compare two practice purchases, then see what changes when you sell part of a holding.', [
    step('cost-per-unit', 'Count units, not purchases', 'You bought one unit for $6 and two more for $12 each. You spent $30 on three units. Average cost is the total cost divided by all the units you still hold: $10 per unit.',
      'A purchase of more units carries more weight. Average cost is not the latest price.',
      dollars('weighted-units', 'Instead, one unit costs $6 and three more cost $10 each. What is the average cost per unit?', '9', 'Divide $36 by four units.', 'You spent $36 on four units, so each cost $9 on average.', 'The second purchase adds three units, not one. Count all four.')),
    step('sale-and-value', 'Selling just one part', 'Suppose you hold three units with a $10 average cost. At $12 each you are up $6 on paper. Selling one for $12 locks in (realizes) $2. The remaining $4 gain can still change. We leave out fees.',
      'Sale proceeds are not all gain. Subtract the average cost of the units sold. This practice method is not a tax calculation.',
      dollars('one-sale', 'At an average cost of $10, you sell one unit for $13. How much gain did that sale realize?', '3', 'Subtract what the unit cost.', 'Of the $13 received, $10 covers cost. The other $3 is realized gain.', 'Use only the unit sold. Subtract its cost from the amount received.'), { sources: [risk] })
  ], [
    dollars('cost-review', 'Four units cost $24 altogether. What is the average cost?', '6', 'Divide by four.', '$24 divided by 4 gives $6.', 'Use the total paid and the number of units.'),
    dollars('sale-review', 'A unit cost $12. You sell it for $8. How many dollars did you lose?', '4', 'Subtract the proceeds from the cost.', 'You recovered $8 of the $12 cost.', 'Compare $12 paid with $8 received.'),
    question('cost-quick', 'The market price changed without a purchase or sale. Which changed?', [['a','The average cost','The amount originally paid did not change.'],['b','The holding’s market value','The same units are priced differently.']], 'b', 'Think about what you originally paid.')
  ]);
