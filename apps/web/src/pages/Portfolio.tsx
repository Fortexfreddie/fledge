import { Link } from 'react-router';
import { assets, exampleHoldings } from '../lib/content';
import { formatUsd } from '../lib/model';
import { Icon } from '../components/Icon';
import { PortfolioOverview } from '../components/PortfolioOverview';
import { AssetAvatar, PageHeading, TextLink } from '../components/ui';

export function Portfolio() {
  return <>
    <PageHeading eyebrow="YOUR PORTFOLIO" title="See the whole picture.">Cash and holdings, together. Get familiar with how a practice portfolio fits together.</PageHeading>
    <div className="home-grid portfolio-grid"><PortfolioOverview showLink={false} /><section className="panel learning-panel portfolio-guide"><span className="icon-tile"><Icon name="learn" /></span><h2>Your mix tells a story.</h2><p>A portfolio includes the cash you keep and the assets you hold. The example mix helps you see how those parts add up.</p><TextLink to="/learn/portfolio-mix">Understand your allocation</TextLink><p className="caption">This is an example, not a suggested portfolio.</p></section></div>
    <section className="panel holdings-panel" aria-labelledby="holdings-heading"><div className="section-heading"><div><h2 id="holdings-heading">Inside the example</h2><p className="caption">Fictional values &middot; virtual USD</p></div><span className="badge">2 holdings + cash</span></div>
      <div className="holdings-list">{exampleHoldings.map(holding => {
        const asset = assets.find(item => item.id === holding.instrumentId);
        if (!asset) return null;
        return <Link className="holding-row" key={holding.instrumentId} to={`/explore/${holding.instrumentId}`}><AssetAvatar asset={asset} /><div className="asset-identity"><strong>{asset.name}</strong><span className="caption">{asset.symbol} &middot; {holding.allocation}% of portfolio</span></div><strong className="number">{formatUsd(holding.value)}</strong><Icon name="chevron" /></Link>;
      })}<div className="holding-row cash-row"><span className="asset-avatar asset-avatar-cash" aria-hidden="true">$</span><div className="asset-identity"><strong>Available cash</strong><span className="caption">Virtual USD &middot; 70% of portfolio</span></div><strong className="number">{formatUsd('70.00')}</strong><span className="row-icon-spacer" /></div></div>
      <p className="caption panel-footnote">The example total is {formatUsd('100.00')}: {formatUsd('70.00')} cash and {formatUsd('30.00')} holdings. These example holding values are separate from the example prices in Explore. No real trades have been placed.</p>
    </section>
    <aside className="gentle-reminder"><Icon name="leaf" /><p><strong>You can pause here.</strong> Getting to know your portfolio is a useful step on its own.</p></aside>
  </>;
}
