import { useMemo, useState } from 'react';
import { assets, categoryLabels, type AssetCategory } from '../lib/content';
import { filterAssets } from '../lib/model';
import { Icon } from '../components/Icon';
import { AssetListMotion } from '../components/Interactions';
import { AssetRow, EmptyState, PageHeading, TextLink } from '../components/ui';

export function Explore() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<AssetCategory | 'all'>('all');
  const [sort, setSort] = useState('catalog');
  const filtered = useMemo(() => {
    const result = filterAssets(assets, query, category);
    return sort === 'name' ? result.sort((first, second) => first.name.localeCompare(second.name)) : result;
  }, [query, category, sort]);
  const categories: (AssetCategory | 'all')[] = ['all', 'equity', 'crypto', 'solana'];

  function clearFilters() { setQuery(''); setCategory('all'); }

  return <>
    <PageHeading eyebrow="THE MARKETS, WITH CONTEXT" title="Look a little closer.">Different assets. Different stories. Get to know what you are looking at.</PageHeading>
    <section className="panel explore-panel" aria-labelledby="catalog-heading">
      <div className="catalog-tools"><div className="search-field"><label htmlFor="asset-search">Find an asset</label><div className="input-with-icon"><Icon name="search" /><input id="asset-search" name="asset-search" type="search" placeholder="Search name or symbol" value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" /></div></div><div className="sort-field"><label htmlFor="asset-sort">Order by</label><select id="asset-sort" value={sort} onChange={event => setSort(event.target.value)}><option value="catalog">Asset group</option><option value="name">Name: A to Z</option></select></div></div>
      <fieldset className="filter-group"><legend className="visually-hidden">Filter assets by group</legend>{categories.map(item => <button key={item} type="button" className="filter-chip" aria-pressed={category === item} onClick={() => setCategory(item)}>{item === 'all' ? 'All assets' : categoryLabels[item]}</button>)}</fieldset>
      <div className="catalog-caption"><h2 id="catalog-heading">{category === 'all' ? 'All assets' : categoryLabels[category]}</h2><p className="caption" role="status">{filtered.length} {filtered.length === 1 ? 'asset' : 'assets'} found</p></div>
      <p className="caption">Fictional example prices in USD &middot; changes show a fictional 24h period</p>
      <div className="asset-table-head" aria-hidden="true"><span>Asset</span><span>Price (USD)</span><span>24h change</span><span /></div>
      {filtered.length ? <AssetListMotion items={filtered.map(asset => ({ id: asset.id, content: <AssetRow asset={asset} /> }))} /> : <EmptyState title="No assets found" action={<button className="button button-secondary" type="button" onClick={clearFilters}>Clear search and filters</button>}>Try a name like Bitcoin or a symbol like SOL.</EmptyState>}
      <p className="caption panel-footnote"><Icon name="info" />Prices are examples, not market quotes. Raydium shows how an unavailable price appears.</p>
    </section>
    <section className="learning-callout"><span className="icon-tile"><Icon name="learn" /></span><div><h2>A name is a starting point.</h2><p>Tokens, coins, and equity exposure work differently. Understand the difference.</p></div><TextLink to="/learn/price-and-risk">Take a closer look</TextLink></section>
  </>;
}
