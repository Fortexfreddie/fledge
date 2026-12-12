import {
  learningCourseResponseSchema, learningQuestionSchema, learningCardSchema, learningResourceSchema,
  type LearningCard, type LearningChallenge, type LearningCourse, type LearningMission,
  type LearningResource, type LearningSource
} from '@fledge/contracts';
import { z } from 'zod';
import { ApiError } from '../../platform/errors';
import { rayReplaySource, rayReplayDates } from '../replay/ray-market';

export const courseId = 'crypto-from-the-beginning';
export const contentVersion = 'crypto-history-v1';
export const sampleCardId = 'paper-arrives';
const source = (label: string, url: string): LearningSource => ({ label, url });
const sources = {
  bmoney: source('Wei Dai’s b-money proposal', 'https://www.weidai.com/bmoney.txt'),
  email: source('Satoshi’s original email', 'https://www.metzdowd.com/pipermail/cryptography/2008-October/014810.html'),
  paper: source('Bitcoin white paper', 'https://bitcoin.org/bitcoin.pdf'),
  genesis: source('Bitcoin’s genesis record', 'https://github.com/bitcoin/bitcoin/blob/v29.0/src/kernel/chainparams.cpp#L75'),
  release: source('Bitcoin release email', 'https://www.metzdowd.com/pipermail/cryptography/2009-January/014994.html'),
  transaction: source('Ten BTC transaction', 'https://blockstream.info/tx/f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16'),
  finney: source('Hal Finney’s account', 'https://bitcointalk.org/index.php?topic=155054.0'),
  pizza: source('Laszlo’s pizza offer', 'https://bitcointalk.org/index.php?topic=137.0'),
  pizzaDone: source('The pizza exchange happened', 'https://bitcointalk.org/index.php?topic=137.msg1195#msg1195'),
  tether: source('Tether issuer FAQ', 'https://tether.to/en/faqs/'),
  bitstamp: source('Bitstamp’s opening schedule', 'https://blog.bitstamp.net/post/introducing-usdt-comp-and-grt-at-bitstamp-with-zero-fees-until-the-end-of-september/'),
  bitstampPrice: source('Dated Bitstamp BTC/USDT observation', 'https://www.bitstamp.net/api/v2/ohlc/btcusdt/?step=86400&limit=1&start=1623715200&end=1623801599'),
  binance: source('Binance’s first archived BTC/USDT day', 'https://data.binance.vision/data/spot/daily/klines/BTCUSDT/1d/BTCUSDT-1d-2017-08-17.zip'),
  btcVolume: source('Binance BTC/USDT, January 3, 2024', 'https://data.binance.vision/data/spot/daily/klines/BTCUSDT/1d/BTCUSDT-1d-2024-01-03.zip'),
  ethVolume: source('Binance ETH/USDT, January 3, 2024', 'https://data.binance.vision/data/spot/daily/klines/ETHUSDT/1d/ETHUSDT-1d-2024-01-03.zip'),
  solVolume: source('Binance SOL/USDT, January 3, 2024', 'https://data.binance.vision/data/spot/daily/klines/SOLUSDT/1d/SOLUSDT-1d-2024-01-03.zip'),
  ethereum: source('Ethereum Frontier launch', 'https://blog.ethereum.org/2015/07/30/ethereum-launches'),
  merge: source('Ethereum’s Merge', 'https://ethereum.org/roadmap/merge/'),
  uniswap: source('Uniswap v2 launch', 'https://blog.uniswap.org/launch-uniswap-v2'),
  ray: source('Raydium’s dated pool list', 'https://github.com/raydium-io/raydium-ui/blob/270317bcbb381a924ecef5d5308c3179aad7c36a/src/utils/pools.ts#L1831-L1839'),
  rayData: source('Recorded RAY/USDC pool evidence', rayReplaySource.evidenceUrl),
  halving: source('Bitcoin’s subsidy rule', 'https://github.com/bitcoin/bitcoin/blob/v29.0/src/validation.cpp#L1940'),
  halvingBlock: source('Bitcoin block 840,000', 'https://mempool.space/block/0000000000000000000320283a032748cef8227873ff4872689bf23f1cda83a5')
};

export const authoredQuestionSchema = z.strictObject({
  question: learningQuestionSchema, correctChoiceId: z.string(), hint: z.string().min(1), feedback: z.record(z.string(), z.string())
});
export type AuthoredQuestion = z.infer<typeof authoredQuestionSchema>;
export const pinnedActivitySchema = z.strictObject({
  courseId: z.literal(courseId), contentVersion: z.string(), activityId: z.string(), missionId: z.string().nullable(), title: z.string(),
  cards: z.array(learningCardSchema), questions: z.array(authoredQuestionSchema).min(1).max(4),
  sources: z.array(z.strictObject({ label: z.string(), url: z.url() })), resource: learningResourceSchema.nullable()
});
export type PinnedLearningActivity = z.infer<typeof pinnedActivitySchema>;

// Answer keys and all feedback stay in server-owned content. Public projections
// are constructed explicitly; never serialize an AuthoredQuestion to a client.
function question(id: string, prompt: string, choices: [string, string, string][], correctChoiceId: string, hint: string): AuthoredQuestion {
  const result = authoredQuestionSchema.parse({
    question: { id, kind: 'single-choice', prompt, choices: choices.map(([id, text]) => ({ id, text })), xp: 10 },
    correctChoiceId, hint, feedback: Object.fromEntries(choices.map(([id, , feedback]) => [id, feedback]))
  });
  if (!result.question.choices.some(choice => choice.id === correctChoiceId) || new Set(result.question.choices.map(c => c.id)).size !== choices.length) throw new Error('Invalid authored question');
  return result;
}
interface AuthoredCard { card: LearningCard; answer: AuthoredQuestion }
function card(id: string, title: string, story: string, note: string, historicalDate: string | null, links: LearningSource[], answer: AuthoredQuestion, discoveries: LearningCard['discoveries'] = []): AuthoredCard {
  return { card: learningCardSchema.parse({ id, title, story, note, historicalDate, sources: links, question: answer.question, discoveries }), answer };
}

const cards: AuthoredCard[] = [
  card('before-bitcoin', 'Before Bitcoin',
    'In 1998, Wei Dai described b-money. One proposal had participants maintain balances for digital pseudonyms. People were already asking how money might work on a network without a central bookkeeper.',
    'A proposal and a running network are different kinds of evidence.', null, [sources.bmoney, sources.email],
    question('bmoney-before-paper', 'Which came first: b-money or Bitcoin’s paper?', [
      ['bmoney', 'b-money, in 1998.', 'Yes. Dai’s proposal predates the October 2008 Bitcoin paper. A written proposal alone does not establish a running network.'],
      ['bitcoin', 'Bitcoin’s paper, in 2008.', 'Compare the years: 1998 is earlier than 2008. Read the proposal date and try again.'],
      ['same', 'They were published on the same day.', 'The records are ten years apart. Place 1998 before 2008 on your timeline.']
    ], 'bmoney', 'Compare the years in the two source records.')),
  card('paper-arrives', 'A paper arrives by email',
    'On October 31, 2008, Satoshi Nakamoto shared a Bitcoin paper on a cryptography mailing list. Their real-world identity has never been publicly established. The proposal tackled double spending: how can a digital payment be spent once when messages can be copied?',
    'A signature authorizes a payment. It does not let the same available funds be spent twice.', '2008-10-31', [sources.email, sources.paper],
    question('double-spend-a', 'Ada signs two payments, one to Malik and one to Zee. Both spend the same earlier payment A. Can both enter the same valid Bitcoin history?', [
      ['once', 'No. A can be spent only once.', 'Correct. Both payments point to A. Signatures authorize them, but Bitcoin permits that earlier payment to be spent once. Giving the second payment separate available funds B changes the result.'],
      ['signed', 'Yes, because Ada signed twice.', 'The signatures show authorization. Check where the funds came from: both point to A. Highlight the two A labels and try again.'],
      ['names', 'Yes, because the recipients have different names.', 'Different recipients do not create more funds. Both payments try to spend the same earlier payment A.']
    ], 'once', 'Ignore the recipients for a moment. Which earlier payment funds each transfer?'), [
      { id: 'genesis-headline', title: 'A newspaper headline inside a block', note: 'Bitcoin’s first block, dated January 3, 2009, contains “Chancellor on brink of second bailout for banks.”', sources: [sources.genesis] }
    ]),
  card('headline-in-block', 'A headline in a block',
    'Bitcoin’s first block is dated January 3, 2009. The public software-release email followed on January 8. The paper, first block, and software announcement are separate events.',
    'An event’s date and the date it was announced can differ.', '2009-01-03', [sources.genesis, sources.release],
    question('genesis-before-release', 'Which came first: the headline in the first block or the software-release announcement?', [
      ['block', 'The first block, January 3.', 'Yes. January 3 precedes the January 8 software announcement.'],
      ['release', 'The announcement, January 8.', 'Read both dates: the block is January 3 and the email is January 8.'],
      ['paper', 'Neither; both were in October 2008.', 'October 2008 is the paper’s announcement. The block and release email are January 2009 events.']
    ], 'block', 'Put January 3 and January 8 in calendar order.'), [
      { id: 'halving-holdings', title: 'New supply is not your existing balance', note: 'At Bitcoin block 840,000 on April 20, 2024 UTC, the new subsidy fell from 6.25 to 3.125 BTC. If you held 0.02 BTC and did nothing, your existing holding remained 0.02 BTC. Transaction fees are separate.', sources: [sources.halvingBlock, sources.halving] }
    ]),
  card('ten-bitcoin', 'Satoshi sends ten coins',
    'Block 170 on January 12, 2009 includes a transfer with a 10 BTC output. Programmer Hal Finney later recalled that Satoshi sent him ten coins as a test. The transaction and the recollection tell different parts of the story.',
    'Use the transaction to inspect amounts and Finney’s account to learn his explanation.', '2009-01-12', [sources.transaction, sources.finney],
    question('finney-evidence', 'Which records support “10 BTC” and “sent as a test”?', [
      ['match', 'The transaction shows the amount; Finney’s account describes the test.', 'Exactly. The transaction records outputs. Finney’s recollection supplies the stated purpose.'],
      ['transaction-only', 'The transaction proves both the amount and the sender’s purpose.', 'An on-chain amount does not by itself explain why a person made the transfer. Read Finney’s account for the purpose.'],
      ['price', 'A current Bitcoin price chart proves both.', 'A price chart does not identify this transfer or explain why it was sent. Inspect the historical records.']
    ], 'match', 'Which record contains transaction outputs, and which contains someone’s recollection?'), [
      { id: 'ten-and-forty', title: 'Two outputs in the famous transfer', note: 'The transaction shows 10 BTC and 40 BTC outputs. Find the ten, then compare it with Finney’s account.', sources: [sources.transaction, sources.finney] }
    ]),
  card('two-pizzas', 'Two pizzas',
    'In May 2010, Laszlo offered 10,000 BTC for two pizzas. On May 22 he reported the exchange had happened and thanked the forum member who arranged it. This records what those people accepted on that occasion.',
    'A particular exchange is evidence of an agreed price, not a universal price or a forecast.', '2010-05-22', [sources.pizza, sources.pizzaDone],
    question('pizza-average', 'At 10,000 BTC for two pizzas, what was the average price per pizza in that exchange?', [
      ['five-thousand', '5,000 BTC.', 'Yes. Divide the agreed 10,000 BTC total by two pizzas. That describes this exchange, not today’s price.'],
      ['ten-thousand', '10,000 BTC each.', '10,000 BTC was the total for both pizzas. Divide by two.'],
      ['dollars', '5,000 US dollars.', 'The agreed amount was denominated in BTC, not US dollars. Keep the unit with the number.']
    ], 'five-thousand', 'Divide the total by the number of pizzas and keep the BTC unit.'), [
      { id: 'pizza-four-days', title: 'Four days from offer to “it worked”', note: 'Flip between the May 18 offer and May 22 confirmation. An offer and a completed exchange are different evidence.', sources: [sources.pizza, sources.pizzaDone] }
    ]),
  card('why-usdt', 'Why USDT exists',
    'Tether says it launched its platform in 2014. Its USD₮ token, written USDT on exchanges, is designed to track one US dollar. Traders can quote prices in it, but its observed market price can move away from the target.',
    'A target peg is not a guarantee that every market displays exactly that price.', null, [sources.tether],
    question('usdt-target', 'A venue shows one USDT at $0.99. What does the $1 target tell you?', [
      ['target', 'The intended peg; $0.99 is the observed price there.', 'Correct. A target describes the intended peg, while the venue observation describes that market.'],
      ['impossible', 'The $0.99 observation must be impossible.', 'A stablecoin’s market price can deviate from its target. The target does not erase an observed deviation.'],
      ['bitcoin', 'USDT is another name for Bitcoin.', 'USDT and BTC are separate assets. USDT is designed to track a dollar; Bitcoin has no such dollar peg.']
    ], 'target', 'Separate the intended target from the venue’s observed market price.')),
  card('opening-btc-usdt', 'Who opened BTC/USDT?',
    'Satoshi proposed Bitcoin. Tether issued USDT. Exchanges later opened BTC/USDT markets. Binance has an archived record from August 17, 2017; Bitstamp announced its own order book in 2021. A pair can have multiple venues. At Bitstamp’s June 15, 2021 close, one BTC was 40,198.34 USDT.',
    'BTC is the asset being priced. USDT is the quote unit. Exchanges open particular markets.', '2017-08-17', [sources.binance, sources.bitstamp, sources.bitstampPrice],
    question('btc-usdt-budget', 'At 40,198.34 USDT per BTC, would 50 practice USDT cover 0.001 BTC before fees?', [
      ['yes', 'Yes: approximately 40.20 USDT.', 'Yes. 40,198.34 × 0.001 = 40.19834 USDT, before fees. BTC is priced in USDT in this market.'],
      ['no', 'No: even 0.001 BTC costs 40,198.34 USDT.', 'That is the price of a whole BTC. Multiply by 0.001 to price the smaller amount.'],
      ['unit', 'Yes: it costs 40.20 BTC.', 'Check the units. Multiplying BTC by USDT per BTC gives a cost in USDT, not BTC.']
    ], 'yes', 'Multiply the price of one BTC by 0.001, retaining USDT as the cost unit.'), [
      { id: 'orders-before-trades', title: 'Orders could arrive before matching started', note: 'Bitstamp’s notice scheduled posting orders at 08:00 UTC and matching at 12:00 UTC. An order on a screen is not proof of a completed trade.', sources: [sources.bitstamp] }
    ]),
  card('most-traded', 'What does “most traded” mean?',
    'On Binance spot markets on January 3, 2024 UTC, BTC/USDT traded about 81,195 BTC worth 3.507 billion USDT; ETH/USDT about 798,729 ETH worth 1.798 billion USDT; SOL/USDT about 12,221,060 SOL worth 1.230 billion USDT. Values are rounded. These are three markets on one venue and day, not trader counts or ages.',
    'Compare traded values in the same quote unit, not the raw counts of differently priced assets.', '2024-01-03', [sources.btcVolume, sources.ethVolume, sources.solVolume],
    question('quote-volume-winner', 'Which of these three Binance spot markets led by value traded in USDT on that day?', [
      ['btc', 'BTC/USDT: 3.507 billion USDT.', 'Correct. BTC/USDT leads this three-market comparison by quote value, even though more SOL units changed hands.'],
      ['sol', 'SOL/USDT, because 12,221,060 is the largest unit count.', 'BTC and SOL units have different prices. Compare the USDT values: 3.507 billion exceeds 1.230 billion.'],
      ['teens', 'These totals prove the pair most popular with teens.', 'The records contain no trader ages and cannot establish teen popularity. They describe traded activity in these markets.']
    ], 'btc', 'Use the column denominated in the same USDT unit for all three markets.')),
  card('ethereum-frontier', 'Ethereum goes live',
    'On July 30, 2015, Ethereum announced Frontier, its first live release. People can deploy programs called smart contracts. Imagine a ticket program that releases a ticket only after its payment condition is met.',
    'A smart contract executes programmed rules; it does not guarantee real-world promises or profits.', '2015-07-30', [sources.ethereum],
    question('contract-job', 'Which part of the ticket example is the smart contract’s job?', [
      ['rules', 'Check the programmed payment condition and update ownership.', 'Yes. Those are programmed conditions and state changes the network can execute.'],
      ['profit', 'Guarantee the ticket will rise in price.', 'A program cannot guarantee a future market price. Separate executable rules from forecasts.'],
      ['identity', 'Know every buyer’s real-world identity automatically.', 'Network addresses are not automatic verification of real-world identities.']
    ], 'rules', 'Pick the rule software can actually check from its inputs.')),
  card('ethereum-merge', 'A network changes how it agrees',
    'On September 15, 2022, Ethereum completed the Merge. Its main network moved from proof-of-work mining to proof-of-stake validation. Someone holding ETH could keep it throughout the transition.',
    'The consensus mechanism changed; existing holders did not automatically receive a second balance.', '2022-09-15', [sources.merge],
    question('merge-consensus', 'What changed for Ethereum at the Merge?', [
      ['agreement', 'How the network agreed on blocks.', 'Correct. Consensus moved to proof of stake while the transaction history continued.'],
      ['double', 'Every holder’s balance doubled.', 'Changing consensus does not double existing ETH. The same transaction history continued.'],
      ['bitcoin', 'ETH became Bitcoin.', 'Ethereum remained its own network. The Merge changed its consensus mechanism, not its identity to Bitcoin.']
    ], 'agreement', 'Think about validation, rather than the number of coins someone already owns.'), [
      { id: 'same-eth', title: 'Keep the same ETH', note: 'Holding ETH did not require a new balance just because Ethereum changed how it agreed on blocks.', sources: [sources.merge] }
    ]),
  card('two-tokens-pool', 'Two tokens in a pool',
    'When Uniswap v2 went live on Ethereum in May 2020, a pool could pair two ERC-20 tokens directly. People supply assets to a pool, and traders exchange against that liquidity under the protocol’s pricing rules.',
    'A trading pair and the asset used to pay a network fee are separate choices.', null, [sources.uniswap],
    question('pool-needs-eth', 'Must one asset in every direct Uniswap v2 token pair be ETH?', [
      ['no', 'No. Two ERC-20 tokens can pair directly.', 'Yes. A token-token pool does not need ETH as one of the pair. Network fees are a separate issue.'],
      ['yes', 'Yes, because network fees exist.', 'The asset used for a network fee does not have to be one of the two tokens in a pool.'],
      ['bank', 'A pool is always a bank account containing dollars.', 'The described pool contains the paired tokens under protocol rules, not an ordinary dollar bank account.']
    ], 'no', 'Separate paying for network activity from choosing the two assets to exchange.')),
  card('actual-solana-market', 'Find the actual Solana market',
    `A July 28, 2021 Raydium code update listed the RAY/USDC pool used by Fledge. The exact pool is ${rayReplaySource.pool}. Its RAY and USDC token addresses identify the two assets. Similar chart labels can refer to different pools. The dated code proves listing by then, not its precise first trade.`,
    'Match the Solana network, both token addresses, and pool address before interpreting a chart.', '2021-07-28', [sources.ray, sources.rayData],
    question('identify-ray-pool', 'Two charts say RAY/USDC. What identifies which one fed the exercise?', [
      ['addresses', 'The network, both token addresses, and pool address.', 'Correct. Match those identities, then inspect the two completed dated observations.'],
      ['label', 'Only the text RAY/USDC.', 'A similar pair name can label multiple markets. Check the actual network and addresses.'],
      ['price', 'Whichever chart has the higher price.', 'The price does not identify the pool. A higher number is not evidence that it is the exercise’s source.']
    ], 'addresses', 'Names are readable labels; the network and addresses identify this market.'))
];

const missionMeta = [
  ['satoshi', 'Who was Satoshi?', 'How could a digital payment be spent only once?'],
  ['bitcoin-starts', 'Bitcoin starts running', 'Why is there a newspaper headline hidden in Bitcoin?'],
  ['coin-prices', 'What gives a coin a price?', 'What can two pizzas tell us about an agreed price?'],
  ['btc-usdt', 'Who created BTC/USDT?', 'Who opens a market, and what do its units mean?'],
  ['blockchain-programs', 'What can a blockchain do?', 'Which promises can a program actually check?'],
  ['solana-pools', 'Where do swaps happen?', 'Can you identify the actual Solana market behind a chart?']
] as const;
const missions: LearningMission[] = missionMeta.map(([id, title, invitation], index) => ({ id, title, invitation, cards: cards.slice(index * 2, index * 2 + 2).map(item => item.card) }));

const rayResource: LearningResource = {
  kind: 'ray-replay', lessonPath: '/api/v1/replay/lesson', previewPath: '/api/v1/replay/preview',
  attribution: rayReplaySource.attribution, network: 'solana', pool: rayReplaySource.pool, currency: 'USD', dates: [...rayReplayDates], executesTrade: false
};
const challengeAnswers: Record<string, AuthoredQuestion[]> = {
  'market-detective': [
    question('detective-quote-unit', 'In BTC/USDT, a price of 40,198.34 means what?', [
      ['usdt-per-btc', '40,198.34 USDT for one BTC.', 'Correct. BTC is the priced asset and USDT is the quote unit.'],
      ['btc-per-usdt', '40,198.34 BTC for one USDT.', 'Reverse the units: the displayed number is USDT per BTC.'],
      ['people', '40,198.34 distinct people traded.', 'A price is not a count of people. Read it in the quote unit per base asset.']
    ], 'usdt-per-btc', 'The asset after the slash supplies the price unit.'),
    question('detective-volume-unit', 'BTC/USDT traded 3.507 billion USDT and SOL/USDT traded 1.230 billion USDT on Binance spot, January 3, 2024 UTC. Which comparison is valid?', [
      ['btc-value', 'BTC/USDT led these two markets by USDT traded value.', 'Correct. A common quote unit supports this venue-and-day value comparison.'],
      ['sol-count', 'SOL must lead because its count of token units was larger.', 'Different token units have different prices. Use the common USDT values to compare value.'],
      ['everyone', 'This proves BTC led every exchange for every age group.', 'These records cover selected markets on one venue and day and contain no ages.']
    ], 'btc-value', 'State the venue, date, comparison set, and common unit.')
  ],
  'ray-paper-lab': [
    question('ray-existing-holding', 'You keep $80 virtual cash and the same RAY units. RAY’s completed close rises between December 5 and 6. What changes first?', [
      ['holding', 'The holding’s USD value rises; cash remains $80.', 'Correct. A price change revalues existing RAY. It does not spend your practice cash.'],
      ['cash', 'Cash rises just because RAY’s price rises.', 'Cash changes when a ledger action changes it, not just because an existing holding is marked at a new price.'],
      ['units', 'The number of RAY units automatically doubles.', 'A higher reference price changes value, not the number of units already held.']
    ], 'holding', 'Separate cash, asset units, and the USD value of those units.'),
    question('ray-buying-room', 'The December 6 replay preview says a $5 buy reaches 27.4039%, above the example’s 25% cap; the largest fitting whole-cent buy is $2.51. Which statement follows?', [
      ['reduce-or-keep', 'A $2.51 buy fits this example; keeping cash is also a valid choice.', 'Correct. The preview explains the buying room. You can understand and finish without placing a trade or asking a parent.'],
      ['approval-spends', 'A parent’s approval automatically spends $5.', 'Approval does not execute a buy. Only the learner can confirm a permitted paper decision in the separate family flow.'],
      ['forecast', 'This proves RAY will keep rising tomorrow.', 'Two historical closes and a limit calculation do not forecast a future price.']
    ], 'reduce-or-keep', 'Use the server preview’s maximum and distinguish learning from executing a trade.')
  ]
};
const challenges: LearningChallenge[] = [
  { id: 'market-detective', title: 'Which pair was busiest?', description: 'Identify a quote unit and compare dated Binance spot value. Figures are rounded: BTC/USDT 3.507 billion, ETH/USDT 1.798 billion, SOL/USDT 1.230 billion USDT on January 3, 2024 UTC. No trader ages are available.', questions: challengeAnswers['market-detective']!.map(item => item.question), sources: [sources.bitstampPrice, sources.btcVolume, sources.ethVolume, sources.solVolume], resource: null },
  { id: 'ray-paper-lab', title: 'Try the Solana market you identified', description: 'Open the attributed RAY lesson and vary the server preview amount across its two recorded closes. Knowledge checks earn learning points; trades and approvals earn none. No wallet, transaction, or family link is required.', questions: challengeAnswers['ray-paper-lab']!.map(item => item.question), sources: [sources.rayData], resource: rayResource }
];

// Each review stage and each quick challenge is an authored, stable question,
// not an invented ID used to award the same answer repeatedly.
const recall: Record<string, [AuthoredQuestion, AuthoredQuestion, AuthoredQuestion]> = {
  satoshi: [
    question('satoshi-review-one', 'Bo signs two transfers spending the same earlier output C. What prevents both being valid together?', [['once', 'C can be spent once.', 'Correct. Authorization and available unspent funds are separate checks.'], ['sign', 'A second signature creates more funds.', 'A signature authorizes; it does not create another copy of C.']], 'once', 'Trace the input of each transfer.'),
    question('satoshi-review-two', 'One transfer spends available funds C and another spends separate available funds D. Could both be valid?', [['yes', 'Yes, if everything else is valid.', 'Correct. They no longer compete for the same earlier funds.'], ['no', 'No person can authorize two transfers.', 'The one-spend rule applies to each earlier output, not to a lifetime count of transfers.']], 'yes', 'Compare the earlier funds, not the number of signatures.'),
    question('satoshi-quick', 'Does knowing the name Satoshi establish their real-world identity?', [['no', 'No; that identity has not been publicly established.', 'Correct. A published name and verified real-world identity are different evidence.'], ['yes', 'Yes, a name proves an identity.', 'A name used in correspondence does not by itself verify the person behind it.']], 'no', 'Separate a name used in records from identity verification.')
  ],
  'bitcoin-starts': [
    question('starts-review-one', 'Put the earliest event first: the October 2008 paper email or the January 2009 first block?', [['email', 'The paper email.', 'Correct. The design was announced before the first block.'], ['block', 'The first block.', 'October 2008 precedes January 2009.']], 'email', 'Compare the years and months.'),
    question('starts-review-two', 'A transaction records 10 BTC. Does that alone establish why it was sent?', [['no', 'No; purpose needs other evidence.', 'Correct. An amount is not a statement of someone’s intention.'], ['yes', 'Yes; amounts prove intention.', 'A transfer record is evidence of amounts, not by itself the sender’s intention.']], 'no', 'Which source contains a personal recollection?'),
    question('starts-quick', 'A block was created before a software announcement. Must the block’s date equal the announcement date?', [['no', 'No. They are separate events.', 'Correct. An event and its public announcement need not share a date.'], ['yes', 'Yes. All related events share one date.', 'Related historical records can describe distinct dates.']], 'no', 'Keep the block and announcement as separate timeline entries.')
  ],
  'coin-prices': [
    question('prices-review-one', 'Six items exchange for 12 tokens in total. What is the average agreed price per item?', [['two', '2 tokens.', 'Correct. Divide total tokens by the number of items.'], ['twelve', '12 tokens each.', '12 tokens is the total, not the per-item amount.']], 'two', 'Divide 12 by 6 and retain the token unit.'),
    question('prices-review-two', 'A dollar-targeted token trades at $1.02 on one venue. Which is observed there?', [['observed', '$1.02 is the observed price; $1 is the target.', 'Correct. Market observation and target are distinct.'], ['target', 'The target makes $1.02 impossible.', 'A target does not prevent market deviations.']], 'observed', 'Separate the design target from the recorded quote.'),
    question('prices-quick', 'Does a historical pizza exchange establish today’s Bitcoin price?', [['no', 'No; it records one past agreement.', 'Correct. A dated agreement is not a current quote.'], ['yes', 'Yes; one past trade fixes every future price.', 'Different venues and dates can have different prices.']], 'no', 'Check the date and scope of the evidence.')
  ],
  'btc-usdt': [
    question('market-review-one', 'At 20,000 USDT per BTC, what does 0.002 BTC cost before fees?', [['forty', '40 USDT.', 'Correct. 20,000 × 0.002 = 40 USDT.'], ['forty-btc', '40 BTC.', 'The cost unit is USDT; multiply BTC by USDT per BTC.']], 'forty', 'Keep track of the unit that remains after multiplication.'),
    question('market-review-two', 'Market A trades 2 units worth 200 USDT, B trades 100 units worth 50 USDT. Which leads by value?', [['a', 'A, with 200 USDT.', 'Correct. Common quote value lets differently priced units be compared.'], ['b', 'B, with 100 units.', 'A larger count of units does not necessarily represent more value.']], 'a', 'Compare the USDT column.'),
    question('market-quick', 'Does an exchange’s open order prove that it matched a trade?', [['no', 'No. Posting and matching are separate.', 'Correct. Bitstamp’s schedule explicitly distinguished them.'], ['yes', 'Yes. Every posted order is already a trade.', 'An unmatched order can exist without a completed exchange.']], 'no', 'Recall the separate order-posting and matching times.')
  ],
  'blockchain-programs': [
    question('program-review-one', 'Can a ticket contract check a programmed payment condition?', [['yes', 'Yes, from the inputs and rules it can execute.', 'Correct. This is a programmed condition, not a promise of profit.'], ['profit', 'Only if it guarantees a rising ticket price.', 'A payment rule does not require or guarantee a future market price.']], 'yes', 'Choose the executable condition.'),
    question('program-review-two', 'If you did nothing while Ethereum changed consensus, did that change alone double your ETH?', [['no', 'No.', 'Correct. Existing holdings were not doubled by the Merge.'], ['yes', 'Yes.', 'Consensus changes do not automatically double account balances.']], 'no', 'The transaction history continued across the Merge.'),
    question('program-quick', 'Can a smart contract guarantee an off-chain event happens just because code exists?', [['no', 'No. Code executes its rules, not every real-world promise.', 'Correct. Program behavior and real-world guarantees are different.'], ['yes', 'Yes. Code makes all outside promises certain.', 'Outside events and truthful inputs are not guaranteed by the existence of code.']], 'no', 'Distinguish the program’s inputs and state from the outside world.')
  ],
  'solana-pools': [
    question('pool-review-one', 'Two pools share a pair label. Is that enough to establish that they are the same market?', [['no', 'No. Match network and token/pool addresses.', 'Correct. Labels alone do not identify a pool.'], ['yes', 'Yes. The label is a unique identifier.', 'Multiple pools can share readable pair names.']], 'no', 'Use addresses, not just names.'),
    question('pool-review-two', 'A RAY/USDC pool candle is reported as USD per RAY. Is virtual USD automatically an on-chain USDC balance?', [['no', 'No. Quote token, reported currency, and practice cash are distinct.', 'Correct. The paper ledger is virtual USD, not a wallet holding USDC.'], ['yes', 'Yes. Every USD number is redeemable USDC.', 'USD pricing does not create an on-chain token balance or redeemable funds.']], 'no', 'Separate pool identity, display currency, and simulation bookkeeping.'),
    question('pool-quick', 'The recorded pool list includes a market on a date. Does that prove the exact time of its first trade?', [['no', 'No. A precise first trade needs a trade record.', 'Correct. Listing by a date is the narrower supported conclusion.'], ['yes', 'Yes. A code listing proves the first trade timestamp.', 'A listing record is not a first-trade record.']], 'no', 'Match each claim to the evidence that actually supports it.')
  ]
};

export function getLearningCourse(requestedVersion = contentVersion): LearningCourse {
  if (requestedVersion !== contentVersion) throw new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'This course version is not available.');
  return learningCourseResponseSchema.parse({ contractVersion: '1', courseId, contentVersion, title: 'Crypto, from the beginning', coreXpAvailable: 120, sampleCardId, missions, challenges });
}
export function missionActivity(missionId: string): PinnedLearningActivity {
  const mission = missions.find(item => item.id === missionId);
  if (!mission) throw new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'Mission not found.');
  return pinnedActivitySchema.parse({ courseId, contentVersion, activityId: mission.id, missionId, title: mission.title, cards: mission.cards, questions: mission.cards.map(card => cards.find(item => item.card.id === card.id)!.answer), sources: mission.cards.flatMap(card => card.sources), resource: null });
}
export function challengeActivity(id: string): PinnedLearningActivity {
  const challenge = challenges.find(item => item.id === id);
  if (!challenge) throw new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'Challenge not found.');
  return pinnedActivitySchema.parse({ courseId, contentVersion, activityId: id, missionId: null, title: challenge.title, cards: [], questions: challengeAnswers[id], sources: challenge.sources, resource: challenge.resource });
}
export function recallActivity(missionId: string, kind: 'review' | 'quick', stage: 1 | 2 = 1): PinnedLearningActivity {
  const mission = missionActivity(missionId);
  const answer = recall[missionId]?.[kind === 'quick' ? 2 : stage - 1];
  if (!answer) throw new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'Review not found.');
  return { ...mission, activityId: `${missionId}-${kind}${kind === 'review' ? `-${stage}` : ''}`, title: `${kind === 'quick' ? 'Quick challenge' : 'Recall'}: ${mission.title}`, cards: [], questions: [answer] };
}
export function notebookItem(itemId: string, requestedVersion: string) {
  getLearningCourse(requestedVersion);
  for (const mission of missions) for (const card of mission.cards) {
    const item = itemId === card.id ? card : card.discoveries.find(item => item.id === itemId);
    if (item) return { itemId, contentVersion: requestedVersion, title: item.title, authoredNote: item.note, sources: item.sources, missionId: mission.id, cardId: card.id };
  }
  throw new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'Notebook discovery not found.');
}
export function practiceActivity(cardId: string): PinnedLearningActivity {
  const item = notebookItem(cardId, contentVersion);
  const mission = missionActivity(item.missionId);
  const card = mission.cards.find(card => card.id === item.cardId)!;
  return { ...mission, activityId: item.cardId, cards: [card], questions: mission.questions.filter(item => item.question.id === card.question.id), sources: card.sources };
}
export function checkSample(version: string, questionId: string, choiceId: string) {
  getLearningCourse(version);
  const index = cards.findIndex(item => item.card.id === sampleCardId);
  const sample = cards[index]!;
  if (questionId !== sample.answer.question.id) throw new ApiError(404, 'LEARNING_CONTENT_NOT_FOUND', 'This question is not the public sample.');
  const checked = checkChoice(sample.answer, choiceId);
  return { contractVersion: '1' as const, contentVersion: version, questionId, ...checked, xpAwarded: 0 as const, persistent: false as const, nextCardId: checked.correct ? cards[index + 1]?.card.id ?? null : sampleCardId };
}
export function checkChoice(answer: AuthoredQuestion, choiceId: string) {
  if (!answer.question.choices.some(choice => choice.id === choiceId)) throw new ApiError(400, 'LEARNING_CHOICE_INVALID', 'Choose an option belonging to this question.');
  return { correct: answer.correctChoiceId === choiceId, feedback: answer.feedback[choiceId]! };
}
export function publicActivity(activity: PinnedLearningActivity) {
  return { cards: activity.cards, questions: activity.questions.map(item => item.question), sources: activity.sources, resource: activity.resource };
}
export function quickQuestionId(missionId: string) { return recallActivity(missionId, 'quick').questions[0]!.question.id; }
export function coreQuestionIds() { return cards.map(item => item.answer.question.id); }
export function coreMissionIds() { return missions.map(item => item.id); }
