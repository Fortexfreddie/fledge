import type { InstrumentId } from '@fledge/contracts';
import { practiceSource, practicePolicy } from '@fledge/simulation-core';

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
export const candidates: readonly CandidateInstrument[] = [
  { id: 'tesla-xstock', symbol: 'TSLAX', name: 'Tesla xStock', classification: 'tokenized-equity-exposure', mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', network: 'solana', sourcePattern: 'solana-token', unitBasis: 'raw-token', caveat: equityCaveat },
  { id: 'nvidia-xstock', symbol: 'NVDAX', name: 'NVIDIA xStock', classification: 'tokenized-equity-exposure', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', network: 'solana', sourcePattern: 'solana-token', unitBasis: 'raw-token', caveat: equityCaveat },
  { id: 'apple-xstock', symbol: 'AAPLX', name: 'Apple xStock', classification: 'tokenized-equity-exposure', mint: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp', network: 'solana', sourcePattern: 'solana-token', unitBasis: 'raw-token', caveat: equityCaveat },
  { id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', classification: 'crypto-market-reference', mint: null, network: null, sourcePattern: 'coin-reference', unitBasis: 'coin', caveat: 'Coin-wide BTC market reference, not a selected Solana-wrapped token.' },
  { id: 'ethereum', symbol: 'ETH', name: 'Ethereum', classification: 'crypto-market-reference', mint: null, network: null, sourcePattern: 'coin-reference', unitBasis: 'coin', caveat: 'Coin-wide ETH market reference, not a selected Solana-wrapped token.' },
  { id: 'solana', symbol: 'SOL', name: 'Solana', classification: 'native-solana', mint: null, network: 'solana', sourcePattern: 'coin-reference', unitBasis: 'native-SOL', caveat: 'Native SOL coin-wide reference; no SPL mint or wrapped-SOL source is selected.' },
  { id: 'jupiter-exchange-solana', symbol: 'JUP', name: 'Jupiter', classification: 'solana-protocol-token', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', network: 'solana', sourcePattern: 'solana-token', unitBasis: 'raw-token', caveat: 'Solana ecosystem protocol token, not stock. Simulated exposure only.' },
  { id: 'raydium', symbol: 'RAY', name: 'Raydium', classification: 'solana-protocol-token', mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', network: 'solana', sourcePattern: 'solana-token', unitBasis: 'raw-token', caveat: 'Solana ecosystem protocol token, not stock. Simulated exposure only.' }
];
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
    const disabledReasons = !expected ? ['OPEN-02_UNIT_VALIDATION'] : !configured ? ['PROVIDER_NOT_CONFIGURED'] : !tradeEnabled ? ['SOURCE_NOT_VALIDATED'] : [];
    return { ...c, validationStatus: verified ? 'validated' : 'unvalidated', tradeEnabled, valuationEnabled,
      replayEnabled: c.classification !== 'tokenized-equity-exposure', browseEnabled: true, disabledReasons };
  });
}
