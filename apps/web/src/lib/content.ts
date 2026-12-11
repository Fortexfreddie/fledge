export type AssetCategory = 'equity' | 'crypto' | 'solana';

export interface Asset {
  id: string;
  symbol: string;
  name: string;
  monogram: string;
  category: AssetCategory;
  kind: string;
  price: string | null;
  change: string | null;
  description: string;
  caveat: string;
}

export const categoryLabels: Record<AssetCategory, string> = {
  equity: 'Equity exposure',
  crypto: 'Crypto references',
  solana: 'Solana ecosystem'
};

export const assets: Asset[] = [
  {
    id: 'tesla-xstock', symbol: 'TSLAX', name: 'Tesla xStock', monogram: 'T',
    category: 'equity', kind: 'Tokenized equity exposure', price: '274.50', change: '+1.24',
    description: 'An example of tokenized exposure to a business that makes electric vehicles and energy products.',
    caveat: 'Tokenized exposure is not ownership of Tesla shares. The token issuer, eligibility rules, and corporate actions can affect how it works.'
  },
  {
    id: 'nvidia-xstock', symbol: 'NVDAX', name: 'NVIDIA xStock', monogram: 'N',
    category: 'equity', kind: 'Tokenized equity exposure', price: '138.20', change: '-0.65',
    description: 'An example of tokenized exposure to a business that develops graphics processors and computing technology.',
    caveat: 'Tokenized exposure is not ownership of NVIDIA shares. The token issuer, eligibility rules, and corporate actions can affect how it works.'
  },
  {
    id: 'apple-xstock', symbol: 'AAPLX', name: 'Apple xStock', monogram: 'A',
    category: 'equity', kind: 'Tokenized equity exposure', price: '228.10', change: '+0.32',
    description: 'An example of tokenized exposure to a business that makes consumer devices, software, and services.',
    caveat: 'Tokenized exposure is not ownership of Apple shares. The token issuer, eligibility rules, and corporate actions can affect how it works.'
  },
  {
    id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', monogram: 'B',
    category: 'crypto', kind: 'Crypto market reference', price: '64123.50', change: '+0.84',
    description: 'A digital asset on the Bitcoin network. Its market price can move as supply, demand, and expectations change.',
    caveat: 'This is a reference to Bitcoin as a coin. It is not a Solana token or a wrapped version of Bitcoin.'
  },
  {
    id: 'ethereum', symbol: 'ETH', name: 'Ethereum', monogram: 'E',
    category: 'crypto', kind: 'Crypto market reference', price: '3420.80', change: '-1.12',
    description: 'Ether is the native asset of Ethereum, a network that supports applications and smart contracts.',
    caveat: 'This is a reference to Ether as a coin. It is not a Solana token or a wrapped version of Ether.'
  },
  {
    id: 'solana', symbol: 'SOL', name: 'Solana', monogram: 'S',
    category: 'solana', kind: 'Native Solana asset', price: '142.60', change: '+2.10',
    description: 'SOL is the native asset of the Solana network. It is used for network fees and other network activities.',
    caveat: 'Native SOL is different from tokens issued on Solana. A network and its applications can have different risks.'
  },
  {
    id: 'jupiter-exchange-solana', symbol: 'JUP', name: 'Jupiter', monogram: 'J',
    category: 'solana', kind: 'Solana protocol token', price: '0.86', change: '-0.46',
    description: 'JUP is a token associated with Jupiter, a protocol in the Solana ecosystem.',
    caveat: 'A protocol token is different from owning a business or the native SOL asset. Its role and risks depend on the protocol.'
  },
  {
    id: 'raydium', symbol: 'RAY', name: 'Raydium', monogram: 'R',
    category: 'solana', kind: 'Solana protocol token', price: null, change: null,
    description: 'RAY is a token associated with Raydium, a protocol in the Solana ecosystem.',
    caveat: 'A missing price is unavailable, not zero. You need usable price information before making a practice decision.'
  }
];

export interface Lesson {
  id: string;
  title: string;
  topic: string;
  minutes: string;
  description: string;
  sections: { id: string; title: string; text: string; simpler: string }[];
  question: string;
  answers: { id: string; text: string; whyNot: string }[];
  correctAnswer: string;
  explanation: string;
  reflection: string;
  answerSectionId: string;
  recap: string;
  starters: string[];
  tryIt: { label: string; path: string };
}

export const lessons: Lesson[] = [
  {
    id: 'practice-money', title: 'Meet your practice money', topic: 'The basics', minutes: '2 min',
    description: 'Understand the numbers before you explore an asset. A short lesson to find your feet.',
    sections: [
      { id: 'practice-money-1', title: 'Practice money gives you room to learn.', simpler: 'Practice money is pretend money for learning. You cannot take it out or spend it for real.', text: 'A practice portfolio uses virtual USD. You can use it to understand how a portfolio works. It cannot be withdrawn, redeemed, or spent.' },
      { id: 'practice-money-2', title: 'An example helps you look around.', simpler: 'The portfolio here is an example with made-up amounts. Reading it is a safe way to learn.', text: 'The portfolio in this version of Fledge is an example. Its prices and holdings are fictional, and practice trades are unavailable. Your learning answers and reflections can be saved on this device.' },
      { id: 'practice-money-3', title: 'A small question is a useful first step.', simpler: 'Asking what an asset is, and why its price moves, teaches you even without trading.', text: 'Before choosing an asset, ask what it represents, why its price might change, and what you still need to understand. You do not need to make a trade to learn something.' }
    ],
    question: 'What can you do with virtual USD?',
    answers: [
      { id: 'spend', text: 'Withdraw it as real money.', whyNot: 'Virtual USD has no cash value — it cannot be withdrawn. Its job is learning, safely.' },
      { id: 'learn', text: 'Use it to understand a practice portfolio.', whyNot: '' },
      { id: 'guarantee', text: 'Guarantee a future profit.', whyNot: 'Practice money teaches, but no price move is guaranteed — up or down.' }
    ],
    correctAnswer: 'learn', explanation: 'Virtual USD is for learning. It has no cash value and does not predict future results.',
    reflection: 'What would you like to understand before your first practice decision?', answerSectionId: 'practice-money-1', recap: 'Virtual USD is for learning — it has no cash value.', starters: ['I noticed…', 'I am still unsure about…', 'I wonder why…'], tryIt: { label: 'See the practice portfolio', path: '/portfolio' }
  },
  {
    id: 'portfolio-mix', title: 'Get to know your mix', topic: 'Your portfolio', minutes: '3 min',
    description: 'See how cash and holdings make up a portfolio.',
    sections: [
      { id: 'portfolio-mix-1', title: 'Your portfolio includes cash.', simpler: 'Cash is money kept aside. Together with holdings it makes the whole practice total.', text: 'The example portfolio holds 70 virtual USD in cash and 30 virtual USD in assets. Together, they make up its 100 virtual USD total value.' },
      { id: 'portfolio-mix-2', title: 'Allocation means your mix.', simpler: 'Allocation is just the shares: how much is cash, and how much is in each asset.', text: 'Allocation describes how much of a portfolio is in each asset or in cash. Here, cash is 70%, Tesla xStock exposure is 20%, and SOL is 10%. These are example amounts, not a suggested mix.' },
      { id: 'portfolio-mix-3', title: 'A mix does not remove risk.', simpler: 'Spreading out can help a little, but different assets can still fall together.', text: 'Holding different assets can spread some risks. Several assets can still fall together. Keeping cash also has trade-offs. First understand each part of the portfolio and what it represents.' }
    ],
    question: 'In the example, which amount belongs in the portfolio total?',
    answers: [
      { id: 'holdings', text: 'Only the 30 virtual USD held in assets.', whyNot: 'Holdings count, but cash counts too. The total includes both parts.' },
      { id: 'cash', text: 'Only the 70 virtual USD held in cash.', whyNot: 'Cash counts, but holdings count as well. Add them together for the total.' },
      { id: 'both', text: 'Both cash and holdings: 100 virtual USD.', whyNot: '' }
    ],
    correctAnswer: 'both', explanation: 'A portfolio total includes the value of both cash and holdings. Allocation shows how that total is divided.',
    reflection: 'What do you notice about the cash and holdings in the example?', answerSectionId: 'portfolio-mix-1', recap: 'The total is cash plus holdings: 70 + 30 = 100.', starters: ['I noticed the cash is…', 'I am still unsure about allocation because…', 'I wonder what would change if…'], tryIt: { label: 'Look at the example portfolio', path: '/portfolio' }
  },
  {
    id: 'price-and-risk', title: 'Pause before the price', topic: 'Making a decision', minutes: '3 min',
    description: 'Look beyond a price move and make room for uncertainty.',
    sections: [
      { id: 'price-and-risk-1', title: 'A price move is one piece of information.', simpler: 'One price move does not tell you what happens next. It is one clue, not the whole story.', text: 'A rising price does not tell you what will happen next. A falling price does not automatically make something a bargain. The time period, source, and reliability of the data matter.' },
      { id: 'price-and-risk-2', title: 'Missing information is a reason to pause.', simpler: 'If a price is missing or old, pause. Guessing fills the gap with fiction.', text: 'If the latest price is missing or its update time is unknown, you cannot assume it is current. Fledge keeps trading unavailable until the required data and trading policies are ready.' },
      { id: 'price-and-risk-3', title: 'Write down a reason you can revisit.', simpler: 'Writing why you are curious helps you learn later, whatever the price does.', text: 'Describe what you want to learn, what you understand about an asset, and what could go differently from what you expect. A useful reflection is about your thinking, not whether a price went up.' }
    ],
    question: 'An asset has no usable price. What is a useful next step?',
    answers: [
      { id: 'zero', text: 'Assume its value is zero.', whyNot: 'Missing is not the same as zero. Unavailable just means we do not know yet.' },
      { id: 'pause', text: 'Pause and look for reliable information.', whyNot: '' },
      { id: 'rush', text: 'Rush to buy before the price comes back.', whyNot: 'Rushing skips the understanding step, and nobody can promise a price will come back.' }
    ],
    correctAnswer: 'pause', explanation: 'Missing data is not a price of zero. Waiting for reliable information is part of making a considered decision.',
    reflection: 'What information would help you feel ready to evaluate an asset?', answerSectionId: 'price-and-risk-2', recap: 'Missing data is a reason to pause, not a price of zero.', starters: ['I noticed the price…', 'I still need to find out…', 'I wonder why…'], tryIt: { label: 'Explore an asset chart', path: '/explore' }
  },
  {
    id: 'average-cost', title: 'One price from two buys', topic: 'Your portfolio', minutes: '3 min',
    description: 'Average cost blends two buys into one fair comparison price. (Drafted by agent — needs human review.)',
    sections: [
      { id: 'average-cost-1', title: 'Two buys, two prices.', simpler: 'Buy the same asset twice at different prices, and you paid two different prices. Average cost blends them into one.', text: 'Suppose you practice-buy $10 of an asset at $100 per unit, then another $10 at $50 per unit. You paid two different prices for the same kind of unit.' },
      { id: 'average-cost-2', title: 'The blend is weighted by units.', simpler: 'The cheaper buy got you more units, so it counts more in the average. That is the blend.', text: 'The first buy got 0.1 units; the second got 0.2 units. You hold 0.3 units for $20 in total, so the average cost is $20 divided by 0.3 — about $66.67 per unit.' },
      { id: 'average-cost-3', title: 'Compare today with the blend.', simpler: 'Average cost is a ruler for “am I up or down since I bought?” — not a prediction.', text: 'If today’s price is above your average cost, the holding is worth more than you paid for it. Below it, less. That comparison is a description of the past, never a promise about tomorrow.' }
    ],
    question: 'You paid $20 in total and hold 0.3 units. What is the average cost per unit?',
    answers: [
      { id: '75', text: '$75.00 per unit.', whyNot: 'That would be the simple midpoint of $100 and $50 — but the cheaper buy gave you more units, so it weighs more. Use total paid divided by total units.' },
      { id: 'blend', text: 'About $66.67 per unit.', whyNot: '' },
      { id: '150', text: '$150.00 per unit.', whyNot: 'Averages blend prices; they never add them up. Total paid ($20) divided by total units (0.3) is the way.' }
    ],
    correctAnswer: 'blend', explanation: 'Average cost is total paid divided by total units held: $20 ÷ 0.3 ≈ $66.67. The cheaper buy counts more because it bought more units.',
    reflection: 'What would average cost help you notice about a practice holding?', answerSectionId: 'average-cost-2', recap: 'Average cost = total paid ÷ total units.', starters: ['I noticed the cheaper buy…', 'I am still unsure about…', 'I wonder why…'], tryIt: { label: 'Try the “what if $10” card', path: '/' }
  },
  {
    id: 'gains-and-losses', title: 'Gains, losses and what they mean', topic: 'Making a decision', minutes: '3 min',
    description: 'Unrealised vs realised, in plain words. (Drafted by agent — needs human review.)',
    sections: [
      { id: 'gains-1', title: 'Still holding means “unrealised”.', simpler: 'If you still own it, the gain or loss is only on paper until you sell.', text: 'A gain you have not sold yet is unrealised: the price could move back before you ever sell. The same goes for an unrealised loss.' },
      { id: 'gains-2', title: 'Selling settles the number.', simpler: 'When you sell, the difference between what you paid and what you got becomes real in your practice cash.', text: 'Selling turns the paper difference into settled practice cash. After a sale it is called realised, and it stays in your record even though the holding is gone.' },
      { id: 'gains-3', title: 'A number is not a grade.', simpler: 'A loss is information, not a failing grade. The learning is in writing down what you noticed.', text: 'Prices fall for many reasons, and nobody — including experts — predicts them reliably. Fledge never rewards profit or punishes a loss; it rewards noticing and reasoning.' }
    ],
    question: 'You bought practice units and their price fell, but you have not sold. Your loss is…',
    answers: [
      { id: 'realised', text: 'Realised — it is settled.', whyNot: 'Realised means sold and settled. You still hold the units, so it is unrealised for now.' },
      { id: 'unrealised', text: 'Unrealised — still on paper.', whyNot: '' },
      { id: 'grade', text: 'A failing grade.', whyNot: 'Fledge does not grade money outcomes. Noticing what happened and why is the learning.' }
    ],
    correctAnswer: 'unrealised', explanation: 'Still holding means the change is unrealised — on paper. Selling is what settles it into realised practice cash.',
    reflection: 'What would you want to understand before selling a practice holding?', answerSectionId: 'gains-1', recap: 'Unrealised = still holding. Realised = sold and settled.', starters: ['I noticed the price…', 'I am still unsure whether…', 'I wonder why…'], tryIt: { label: 'Try the “what if $10” card', path: '/' }
  }
];

export const exampleHoldings = [
  { instrumentId: 'tesla-xstock', value: '20.00', allocation: '20', units: '0.07285974' },
  { instrumentId: 'solana', value: '10.00', allocation: '10', units: '0.07012623' }
] as const;
