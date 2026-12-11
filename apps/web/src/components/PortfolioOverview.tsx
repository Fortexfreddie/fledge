import { Link } from 'react-router';
import { formatUsd } from '../lib/model';
import { Icon } from './Icon';

export function Allocation({ detailed = false }: { detailed?: boolean }) {
  return <div className="allocation">
    <div className="allocation-heading"><h3>Your example mix</h3>{!detailed && <Link className="small-link" to="/learn/portfolio-mix">Understand your mix<Icon name="outward" /></Link>}</div>
    <div className="allocation-bar" role="img" aria-label="Example allocation: cash 70 percent, Tesla xStock exposure 20 percent, Solana 10 percent."><span className="allocation-cash" /><span className="allocation-equity" /><span className="allocation-solana" /></div>
    <ul className="allocation-legend">
      <li><span className="legend-dot allocation-cash" /><span>Cash</span><strong>70%</strong></li>
      <li><span className="legend-dot allocation-equity" /><span>Tesla xStock</span><strong>20%</strong></li>
      <li><span className="legend-dot allocation-solana" /><span>Solana</span><strong>10%</strong></li>
    </ul>
  </div>;
}

export function PortfolioOverview({ showLink = true }: { showLink?: boolean }) {
  return <section className="panel portfolio-overview" aria-labelledby="portfolio-heading">
    <div className="portfolio-card-heading">
      <div><Icon name="portfolio" /><h2 id="portfolio-heading">Practice portfolio</h2></div>
      <span className="portfolio-example">Example</span>
    </div>
    <div className="portfolio-value-row">
      <div className="portfolio-total"><p className="caption">Total value in virtual USD</p><p className="amount number">{formatUsd('100.00')}</p><span className="portfolio-currency">Practice money. All yours to understand.</span></div>
      <div className="portfolio-mosaic" role="img" aria-label="Example portfolio mix: 70 percent cash, 20 percent Tesla xStock, 10 percent Solana.">{Array.from({ length: 100 }, (_, index) => <span key={index} className={index < 70 ? 'mosaic-cash' : index < 90 ? 'mosaic-equity' : 'mosaic-solana'} />)}</div>
    </div>
    <dl className="balance-breakdown"><div><dt>Available cash</dt><dd className="number">{formatUsd('70.00')}</dd></div><div><dt>In assets</dt><dd className="number">{formatUsd('30.00')}</dd></div><div><dt>Assets held</dt><dd className="number">02</dd></div></dl>
    <div className="portfolio-card-footer"><span><span className="portfolio-holding-dot" />Fictional holdings &middot; no real money</span>{showLink ? <Link to="/portfolio" aria-label="View your example portfolio"><Icon name="outward" /></Link> : <Link to="/learn/portfolio-mix" aria-label="Understand your portfolio mix"><Icon name="allocation" /></Link>}</div>
  </section>;
}
