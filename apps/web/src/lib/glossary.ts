export interface GlossaryEntry {
  key: string;
  term: string;
  oneLiner: string;
  more?: string;
  lessonId?: string;
}

/**
 * Plain-language definitions. Deliberately NO market-cap term: the API
 * contract carries no market-cap field, so there is nothing honest to
 * define it against (Phase 0, gap M4). Wording is calm and causal-free.
 */
export const glossary: GlossaryEntry[] = [
  {
    key: 'volume-24h',
    term: '24h volume',
    oneLiner: 'How much of this asset traded in the last day, in dollars.',
    more: 'Volume measures how much was traded in a period. It cannot tell you how many different people traded or what the price will do next.'
  },
  {
    key: 'range-24h',
    term: '24h range',
    oneLiner: 'The lowest and highest prices observed over the last 24 hours.',
    more: 'It is built from the price observations Fledge received in the last 24 hours. Missing observations are not filled in.'
  },
  {
    key: 'price-change',
    term: 'Price change',
    oneLiner: 'How much the price moved over the period you picked.',
    more: 'The arrow and sign say the direction. A change describes the past — it is not a prediction.'
  },
  {
    key: 'allocation',
    term: 'Allocation',
    oneLiner: 'Your mix: how much of a portfolio is cash, and how much is in each asset.',
    lessonId: 'portfolio-mix'
  },
  {
    key: 'available-cash',
    term: 'Available cash',
    oneLiner: 'Practice money kept ready to use, not invested in an asset yet.'
  },
  {
    key: 'holdings',
    term: 'Holdings',
    oneLiner: 'The assets a practice portfolio currently owns.',
    lessonId: 'portfolio-mix'
  },
  {
    key: 'units',
    term: 'Units and fractional units',
    oneLiner: 'You can own a small piece of an asset — that piece is measured in units.',
    more: 'Ten dollars might buy a whole unit of one asset, or a tiny fraction of another. The fraction is still yours in the practice portfolio.'
  },
  {
    key: 'average-cost',
    term: 'Average cost',
    oneLiner: 'The blended price you paid per unit across all your buys.',
    more: 'If you bought at two different prices, average cost mixes them into one number, so you can compare it with today’s price.',
    lessonId: 'average-cost'
  },
  {
    key: 'gain-loss',
    term: 'Gain and loss',
    oneLiner: 'How a holding’s value changed since you bought it.',
    more: 'Unrealised means the asset is still held, so the change is only on paper. Realised means you sold, so the change is settled in cash.'
  },
  {
    key: 'virtual-usd',
    term: 'Virtual USD',
    oneLiner: 'Practice money for learning. It cannot be withdrawn or spent for real.',
    lessonId: 'practice-money'
  }
];

export const glossaryByKey = new Map(glossary.map(entry => [entry.key, entry]));

/** Map the stat-tile labels used in the UI to glossary keys. */
export const glossaryKeyForLabel: Record<string, string> = {
  '24h range': 'range-24h',
  '24h volume': 'volume-24h',
  'Observed 24h range': 'range-24h',
  'Latest daily volume': 'volume-24h'
};
