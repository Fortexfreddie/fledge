import { instrumentId, marketIdentity, type InstrumentId } from '@fledge/contracts';
import { practiceSource, practicePolicy } from '@fledge/simulation-core';
import { replayInstrument } from './replay-source';

export interface CandidateInstrument {
  id: InstrumentId;
  symbol: string;
  name: string;
  classification: 'tokenized-equity-exposure' | 'crypto-market-reference' | 'native-solana' | 'solana-protocol-token';
  mint: string | null;
  network: 'solana' | null;
  sourcePattern: 'coin-reference' | 'solana-token';
  unitBasis: 'coin' | 'raw-token' | 'native-SOL';
  caveat: string;
}
const equityCaveat = 'Simulated tokenized equity exposure, not ownership of underlying shares. Issuer, eligibility and corporate-action/unit handling require review. No actual purchases are available through Fledge.';
const protocolCaveat = 'Solana ecosystem protocol token, not stock. Simulated exposure only.';
const caveats: Record<InstrumentId, string> = {
  'tesla-xstock': equityCaveat, 'nvidia-xstock': equityCaveat, 'apple-xstock': equityCaveat, 'amazon-xstock': equityCaveat,
  bitcoin: 'Coin-wide BTC market reference, not a selected Solana-wrapped token.',
  ethereum: 'Coin-wide ETH market reference, not a selected Solana-wrapped token.',
  solana: 'Native SOL coin-wide reference; no SPL mint or wrapped-SOL source is selected.',
  'jupiter-exchange-solana': protocolCaveat, raydium: protocolCaveat,
  'jito-governance-token': 'JTO is the Jito governance token on Solana. It is distinct from JitoSOL, the liquid staking token.',
  orca: 'ORCA is a governance token for the Orca exchange. Its price is different from the value of assets in an Orca pool.',
  kamino: 'KMNO is the Kamino governance token. The chart tracks one token, not a lending rate or a deposit balance.',
  'pyth-network': 'Pyth publishes price data. This chart tracks its PYTH governance token on Solana, not the prices it publishes.',
  'render-token': 'Render connects people who need computing power with GPU operators. This is RENDER on Solana, separate from the older RNDR token.',
  helium: 'HNT is a token of the Helium wireless network. A token price does not measure network coverage.',
  wormhole: 'Wormhole connects blockchain networks. This view tracks its W governance token on Solana, not assets sent across networks.',
  grass: 'GRASS is a token for the Grass data network. The price of one token is not a rate of payment for sharing bandwidth.',
  io: 'IO is a token of the io.net computing network. This price is per token, not per hour of computing time.',
  meteora: 'MET is the Meteora protocol token. Holding the token is different from supplying assets to a trading pool.',
  'pump-fun': 'PUMP is the platform token for Pump.fun. Its price does not track the collection of tokens launched on that platform.',
  debridge: 'DBR is the governance token of deBridge. This is its Solana market, not the value transferred between networks.',
  metaplex: 'MPLX is a token of the Metaplex protocol. It is separate from the digital collectibles created with its tools.',
  nosana: 'NOS is a token of the Nosana computing marketplace. Its price is distinct from the cost of running a particular job.',
  tensor: 'TNSR is the Tensor governance token. Its price does not represent the prices of collectibles traded on Tensor.',
  marinade: 'MNDE is the Marinade governance token. It is different from mSOL, a token representing staked SOL.',
  'magic-eden': 'ME is a token used in the Magic Eden ecosystem. It does not represent shares in the marketplace.',
  'star-atlas': 'ATLAS is used in the Star Atlas game economy. POLIS, the governance token, has a separate price history.',
  'star-atlas-dao': 'POLIS is the Star Atlas governance token. It is distinct from the game’s ATLAS token.',
  parcl: 'PRCL is the Parcl governance token. It does not represent property ownership or track a housing price index.',
  'access-protocol': 'ACS is a token for Access Protocol, a publishing network. The chart shows one token, not a subscription price.',
  audius: 'AUDIO is a token of the Audius music network. This view uses the Solana mint and does not represent rights to music.',
  chainlink: 'Coin-wide LINK price for the Chainlink oracle network. No particular blockchain or wrapped version is selected.',
  dogecoin: 'Coin-wide DOGE market reference. Dogecoin has its own network; this is not a Solana token.'
};
export const candidates = instrumentId.options.map((id): CandidateInstrument => {
  const [name, symbol, mint] = marketIdentity[id];
  const info = { id, symbol, name, caveat: caveats[id] };
  if (mint) return { ...info, mint, network: 'solana', sourcePattern: 'solana-token', unitBasis: 'raw-token',
    classification: id.endsWith('-xstock') ? 'tokenized-equity-exposure' : 'solana-protocol-token' };
  return { ...info, mint: null, sourcePattern: 'coin-reference', network: id === 'solana' ? 'solana' : null,
    unitBasis: id === 'solana' ? 'native-SOL' : 'coin', classification: id === 'solana' ? 'native-solana' : 'crypto-market-reference' };
});
export function approval(c: CandidateInstrument) {
  const basis = practiceSource(c.id);
  if (!basis || basis.mint !== c.mint || basis.network !== c.network || basis.unitBasis !== c.unitBasis || basis.sourceKind !== c.sourcePattern) return null;
  return { ...c, ...basis, policyVersion: practicePolicy.freshness.version, numericVersion: practicePolicy.numeric.version };
}

type Stored = { id: string; metadata: Record<string, unknown>; validationStatus: string; tradeEnabled: boolean };
export function catalog(stored: Stored[] = [], configured = false) {
  return candidates.map(c => {
    const expected = approval(c), row = stored.find(r => r.id === c.id);
    const verified = !!expected && row?.validationStatus === 'validated' && Object.entries(expected).every(([k, v]) => row.metadata[k] === v);
    const valuationEnabled = verified && configured;
    const tradeEnabled = valuationEnabled && row?.tradeEnabled === true;
    const disabledReasons = !expected ? [c.classification === 'tokenized-equity-exposure' ? 'OPEN-02_UNIT_VALIDATION' : 'PRACTICE_NOT_APPROVED']
      : !configured ? ['PROVIDER_NOT_CONFIGURED'] : !tradeEnabled ? ['SOURCE_NOT_VALIDATED'] : [];
    return { ...c, validationStatus: verified ? 'validated' : 'unvalidated', tradeEnabled, valuationEnabled,
      replayEnabled: replayInstrument(c).eligible, browseEnabled: true, disabledReasons };
  });
}
