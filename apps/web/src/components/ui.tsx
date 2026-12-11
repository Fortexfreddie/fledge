import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Asset } from '../lib/content';
import { formatUsd } from '../lib/model';
import { Icon, type IconName } from './Icon';
import { TactileLink } from './Interactions';

export function PageHeading({ eyebrow, title, children, action }: { eyebrow: string; title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="page-intro"><div><p className="eyebrow">{eyebrow}</p><h1 tabIndex={-1}>{title}</h1><p className="intro-copy">{children}</p></div>{action}</div>;
}

export function ActionLink({ to, children, secondary = false, icon = 'arrow' }: { to: string; children: ReactNode; secondary?: boolean; icon?: IconName }) {
  return <TactileLink className={`button ${secondary ? 'button-secondary' : 'button-primary'}`} to={to}>{children}<Icon name={icon} /></TactileLink>;
}

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="text-link" to={to}>{children}<Icon name="arrow" /></Link>;
}

export function AssetAvatar({ asset }: { asset: Asset }) {
  const symbols: Record<string, IconName> = { 'tesla-xstock': 'tesla', 'nvidia-xstock': 'nvidia', 'apple-xstock': 'apple', bitcoin: 'bitcoin', ethereum: 'ethereum', solana: 'solana', 'jupiter-exchange-solana': 'jupiter', raydium: 'raydium' };
  return <span className={`asset-avatar asset-avatar-${asset.category}`} aria-hidden="true"><Icon name={symbols[asset.id] ?? 'allocation'} /></span>;
}

export function Change({ value }: { value: string | null }) {
  if (value === null) return <span className="caption">Unavailable</span>;
  const up = value.startsWith('+');
  return <span className={`change ${up ? 'change-positive' : 'change-negative'}`}><span className="visually-hidden">{up ? 'Up' : 'Down'} </span><span aria-hidden="true">{up ? '+' : '-'}</span>{value.replace(/^[+-]/, '')}%</span>;
}

export function AssetRow({ asset }: { asset: Asset }) {
  return <Link className="asset-row" to={`/explore/${asset.id}`} aria-label={`${asset.name}, ${asset.symbol}. Example price ${formatUsd(asset.price)}. View asset.`}>
    <AssetAvatar asset={asset} /><div className="asset-identity"><strong>{asset.name}</strong><span className="caption">{asset.symbol}<span className="asset-kind"> &middot; {asset.kind}</span></span></div>
    <div className="asset-quote"><div className="asset-price"><strong className="number">{formatUsd(asset.price)}</strong></div><div className="asset-change"><Change value={asset.change} /></div></div><Icon name="outward" className="row-chevron" />
  </Link>;
}

export function EmptyState({ icon = 'search', title, children, action }: { icon?: IconName; title: string; children: ReactNode; action?: ReactNode }) {
  return <div className="empty-state"><span className="icon-tile"><Icon name={icon} /></span><h2>{title}</h2><p>{children}</p>{action}</div>;
}
