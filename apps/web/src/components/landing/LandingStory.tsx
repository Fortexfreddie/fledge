import { Link } from 'react-router';
import { Icon } from '../Icon';
import { PipMark } from '../Pip';
import { ButtonLink } from '../ui';
import wallet from '../../assets/landing/wallet.svg';
import replay from '../../assets/landing/replay.svg';
import notebook from '../../assets/landing/notebook.svg';
import planes from '../../assets/landing/planes.svg';

const steps = [
  {
    art: wallet, title: 'Try a small amount', to: '/portfolio', link: 'Set up a practice portfolio',
    copy: 'Choose $100 in virtual USD. Try putting $20 into one asset at an eligible price. You can own a fraction of a unit and keep $80 in practice cash.'
  },
  {
    art: replay, title: 'Rewind the market', to: '/replay', link: 'Open Market Replay Lab',
    copy: 'What if you’d kept the $20 instead? Pick two past dates and compare a practice investment with holding cash.'
  },
  {
    art: notebook, title: 'Keep what clicks', to: '/learn', link: 'Explore short missions',
    copy: 'Explore a question like “Where did my $10 go?” in a short mission. Save an idea to your notebook or write down what surprised you.'
  }
];

const questions = [
  ['Could I lose real money?', 'No. Your practice portfolio can change value, but the dollars are virtual. You can’t deposit money or cash out.'],
  ['Do I need to buy crypto or connect a wallet?', 'Neither. You can study real prices without owning anything. Every purchase in Fledge is simulated.'],
  ['Can I start without an account?', 'Yes. Try a lesson, explore markets or start a practice portfolio as a guest. Two separate accounts are needed only if you want to link up for family guidance.'],
  ['Where do the prices come from?', 'CoinGecko provides market data. The $3 challenge uses historical closing prices from two Solana markets. Practice purchases in your own portfolio need a fresh, eligible price. Some assets are for browsing only.'],
  ['What happens to my progress?', 'Guest answers are temporary. Guest portfolios, saved ideas and reflections stay in this browser. Clearing site data can erase them. Signing in keeps guest work separate. Account lessons, course notes and practice rounds can sync, but standalone reflections stay in the browser.'],
  ['Will Fledge tell me what to buy?', 'No. Fledge helps you understand choices, not pick investments. Practice results don’t predict real returns. Keeping your cash is a valid choice, too.']
];

export function LandingStory() {
  return <>
    <section className="fl-wrap fl-how" id="how" tabIndex={-1} aria-labelledby="how-title">
      <p className="fl-kicker">How it works</p>
      <h2 id="how-title">Follow your first $20.</h2>
      <ol>
        {steps.map(({ art, title, copy, to, link }) => <li key={to}>
          <img src={art} loading="lazy" width="220" height="160" alt="" />
          <h3>{title}</h3><p>{copy}</p>
          <Link to={to}>{link}<Icon name="arrow" size={18} /></Link>
        </li>)}
      </ol>
    </section>
    <section className="fl-family" id="families" tabIndex={-1} aria-labelledby="family-title">
      <div className="fl-wrap">
        <img src={planes} loading="lazy" width="560" height="400" alt="" />
        <div>
          <p className="fl-kicker">For families</p>
          <h2 id="family-title">A little guidance. <br />Still your call.</h2>
          <p>Practise solo or link accounts with a parent or guardian. Agree on limits together, like how much to spend at once or when a loss should pause new purchases.</p>
          <p>A linked parent can see the agreed portfolio and review requests to go over a limit. Even if they say yes, <strong>only you can confirm a purchase.</strong> Your reasons and reflections stay private.</p>
          <ButtonLink to="/family" variant="secondary">Family &amp; invitations <Icon name="arrow" size={18} /></ButtonLink>
        </div>
      </div>
    </section>
    <section className="fl-wrap fl-faq" id="faq" tabIndex={-1} aria-labelledby="faq-title">
      <div>
        <p className="fl-kicker">FAQ</p>
        <h2 id="faq-title">Before you start.</h2>
        <PipMark size={120} mood="curious" />
      </div>
      <div>{questions.map(([question, answer]) => <details key={question}>
        <summary>{question}<Icon name="plus" size={22} /></summary>
        <p>{answer}</p>
      </details>)}</div>
    </section>
  </>;
}
