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

// Read-only v1/v2 storage vocabulary. Old records share a key with private reflections.
export const lessonIds = ['practice-money', 'portfolio-mix', 'price-and-risk', 'average-cost', 'gains-and-losses'];


export const exampleHoldings = [
  { instrumentId: 'tesla-xstock', value: '20.00', allocation: '20', units: '0.07285974' },
  { instrumentId: 'solana', value: '10.00', allocation: '10', units: '0.07012623' }
] as const;
