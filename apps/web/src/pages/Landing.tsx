import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { List, PlayCircle, ShieldCheck } from '@phosphor-icons/react';
import { LogoGlyph } from '../components/Pip';
import { Icon } from '../components/Icon';
import { ButtonLink, buttonClass } from '../components/ui';
import { useSession } from '../components/SessionProvider';
import { LandingDemo } from '../components/landing/LandingDemo';
import { LandingStory } from '../components/landing/LandingStory';
import pipNote from '../assets/landing/pip-note.svg';
import '../styles/landing.css';

const start = '/workspace';

function Brand() {
  return <Link className="fl-brand" to="/" aria-label="Fledge home">
    <span className="rounded-control bg-brand shadow-lip-brand"><LogoGlyph /></span>
    <span>fledge<span className="text-brand" aria-hidden="true">.</span></span>
  </Link>;
}

function Header() {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return <header className="fl-header" onKeyDown={event => {
    if (open && event.key === 'Escape') {
      setOpen(false);
      toggle.current?.focus();
    }
  }}>
    <div className="fl-wrap fl-bar">
      <Brand />
      <Link to={start} className={buttonClass('primary', 'md', 'fl-compact-start')}>Get started</Link>
      <button ref={toggle} type="button" className="fl-menu" aria-expanded={open} aria-controls="welcome-nav"
        aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
        {open ? <Icon name="close" size={26} /> : <List aria-hidden="true" weight="bold" size={26} />}
      </button>
      <nav id="welcome-nav" aria-label="Welcome" data-open={open} onClick={() => setOpen(false)}>
        <a href="#challenge">The $3 challenge</a>
        <a href="#how">How it works</a>
        <a href="#families">For families</a>
        <a href="#faq">FAQ</a>
        {session.status === 'authenticated' ? <Link to="/account">My account</Link> : <Link to="/sign-in">Sign in</Link>}
      </nav>
      <Link to={start} className={buttonClass('primary', 'md', 'fl-wide-start')}>Get started</Link>
    </div>
  </header>;
}

function Start() {
  return <ButtonLink size="lg" to={start}>Start practising <Icon name="arrow" /></ButtonLink>;
}

function Hero() {
  return <section className="fl-wrap fl-hero" aria-labelledby="promise">
    <div>
      <h1 id="promise">Learn to invest <br />without risking <br /><span>a dollar.<svg viewBox="0 0 290 21" aria-hidden="true" preserveAspectRatio="none">
        <path fill="currentColor" d="M4 14C64 0 191-6 282 10c10 2 9 8 0 7C173 7 100 11 8 21c-9 .5-10-5-4-7Z" />
      </svg></span></h1>
      <p>New to investing? Try it with virtual money and see what happens as real market prices change.</p>
      <div className="fl-actions">
        <Start />
        <a className="fl-preview-link" href="#challenge"><PlayCircle size={26} weight="fill" aria-hidden="true" />Try the $3 challenge</a>
      </div>
      <small><ShieldCheck size={20} weight="bold" aria-hidden="true" />No account needed. No real money.</small>
    </div>
    <img fetchPriority="high" width="660" height="548" src={pipNote} alt="Pip looks through a magnifying glass at a three-dollar virtual practice note." />
  </section>;
}

export default function Landing() {
  const { key, hash } = useLocation();
  useLayoutEffect(() => {
    document.title = 'Fledge | Learn to invest with virtual money';
    // A direct fragment visit can arrive before this lazy route has mounted.
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
    return () => window.scrollTo(0, 0);
  }, [key, hash]);

  return <div className="landing" id="welcome">
    <a className="skip-link" href="#welcome-main">Skip to content</a>
    <Header />
    <main id="welcome-main" tabIndex={-1}>
      <Hero />
      <LandingDemo />
      <LandingStory />
      <section className="fl-invite">
        <div className="fl-wrap">
          <h2>Room to learn. <br />Freedom to grow.</h2>
          <svg width="320" height="128" viewBox="0 0 320 128" aria-hidden="true">
            <path d="M8 86c64-121 153 21 77 15C10 94 118-33 242 55" stroke="#a6dfcb" strokeWidth="3" strokeLinecap="round" strokeDasharray="5 10" fill="none" />
            <g transform="rotate(18 260 62)" strokeLinejoin="round" strokeWidth="4">
              <path d="m207 66 98-54-62 93-6-32Z" fill="#1cb0f6" stroke="#1cb0f6" />
              <path d="m243 104 62-92-42 72Z" fill="#1899d6" stroke="#1899d6" />
              <path d="m237 74 68-62-53 66-9 24Z" fill="#ddf4ff" />
              <path d="m253 78 52-66-17 85Z" fill="#73d7ff" stroke="#73d7ff" />
            </g>
          </svg>
          <Start />
        </div>
      </section>
    </main>
    <footer className="fl-wrap fl-footer">
      <Brand />
      <nav aria-label="Explore Fledge">
        <Link to={start}>Workspace</Link><Link to="/explore">Markets</Link><Link to="/portfolio">Portfolio</Link>
        <Link to="/learn">Learn</Link><Link to="/replay">Market Replay</Link><Link to="/family">Family</Link>
      </nav>
      <div><p>For education only. No financial advice. Virtual USD has no cash value.</p>
        <a href="https://www.coingecko.com/en/api">Data provided by CoinGecko</a></div>
    </footer>
  </div>;
}
