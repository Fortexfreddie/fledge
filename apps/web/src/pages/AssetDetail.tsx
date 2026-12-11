import { Link, useParams } from 'react-router';
import { assets } from '../lib/content';
import { formatUsd } from '../lib/model';
import { Icon } from '../components/Icon';
import { AssetAvatar, Change, EmptyState, PageHeading, TextLink } from '../components/ui';
import { NotFound } from './YourSpace';

export function AssetDetail() {
  const { assetId } = useParams();
  const asset = assets.find(item => item.id === assetId);
  if (!asset) return <NotFound />;

  return <>
    <Link className="back-link" to="/explore"><Icon name="back" />Back to Explore</Link>
    <div className="asset-detail-heading"><AssetAvatar asset={asset} /><PageHeading eyebrow={`${asset.symbol} / ${asset.kind}`} title={asset.name}>Understand the asset before you make a decision.</PageHeading></div>
    <div className="detail-grid">
      <div className="section-stack">
        <section className="panel" aria-labelledby="price-heading"><div className="section-heading"><h2 id="price-heading">Example price</h2><span className="badge">Fictional data</span></div><p className={`amount number${asset.price === null ? ' amount-unavailable' : ''}`}>{formatUsd(asset.price)}</p><div className="price-detail-caption"><span className="caption">USD per asset unit</span><span><Change value={asset.change} /><span className="caption"> example 24h change</span></span></div><p className="caption panel-footnote">No provider update time. This example is not a current market quote.</p></section>
        <section className="panel" aria-labelledby="about-asset-heading"><h2 id="about-asset-heading">What are you looking at?</h2><p className="body-copy">{asset.description}</p><div className="information-note"><Icon name="info" /><p>{asset.caveat}</p></div></section>
        <section className="panel" aria-label="Price history"><EmptyState icon="portfolio" title="No price history in this example">A chart needs reliable historical data. There is no example curve to mistake for a market trend.</EmptyState></section>
      </div>
      <aside className="section-stack">
        <section className="panel trading-panel" aria-labelledby="trade-heading"><span className="icon-tile"><Icon name="lock" /></span><h2 id="trade-heading">Practice comes with a pause.</h2><p>Practice trading is not available in this version. You can explore the example and build your understanding.</p><button className="button button-disabled" type="button" disabled aria-describedby="trade-availability">Practice trading unavailable</button><p className="caption" id="trade-availability">An example price cannot be used to place a trade.</p><TextLink to="/learn/price-and-risk">Learn about prices and risk</TextLink></section>
        <section className="panel learning-panel"><span className="eyebrow">A QUESTION TO SIT WITH</span><h2 className="question-heading">What would you want to know first?</h2><p className="body-copy">Think about what this asset represents, what could affect it, and what you are unsure about.</p><TextLink to="/learn">Explore the short lessons</TextLink></section>
      </aside>
    </div>
  </>;
}
