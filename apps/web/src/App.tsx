import { useEffect, useRef } from 'react';
import { MotionConfig } from 'framer-motion';
import { Link, NavLink, Outlet, Route, Routes, useLocation } from 'react-router';
import { Bird, Icon, type IconName } from './components/Icon';
import { ActiveNavigation } from './components/Interactions';
import { LearningProvider, useLearning } from './components/LearningProvider';
import { Home } from './pages/Home';
import { Explore } from './pages/Explore';
import { AssetDetail } from './pages/AssetDetail';
import { Portfolio } from './pages/Portfolio';
import { Learn, LessonDetail } from './pages/Learn';
import { YourSpace, NotFound } from './pages/YourSpace';

const navigation: { path: string; label: string; icon: IconName; detail: string }[] = [
  { path: '/', label: 'Home', icon: 'home', detail: 'Overview' },
  { path: '/explore', label: 'Explore', icon: 'explore', detail: 'Explore the markets' },
  { path: '/portfolio', label: 'Portfolio', icon: 'portfolio', detail: 'Your practice portfolio' },
  { path: '/learn', label: 'Learn', icon: 'learn', detail: 'Your learning journey' }
];

function Layout() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const { state, storageIssue } = useLearning();
  const current = navigation.find(item => item.path === '/' ? pathname === '/' : pathname.startsWith(item.path));

  useEffect(() => {
    const heading = document.querySelector('main h1');
    document.title = `${heading?.textContent ?? 'Learn at your own pace'} | Fledge`;
    if (previousPath.current !== pathname) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (heading instanceof HTMLElement) heading.focus({ preventScroll: true });
    }
    previousPath.current = pathname;
  }, [pathname]);

  return <div className="app-layout">
    <a className="skip-link" href="#main-content" onClick={() => document.getElementById('main-content')?.focus()}>Skip to content</a>
    <aside className="app-sidebar" aria-label="Workspace">
      <div className="app-header">
        <Link className="wordmark" to="/" aria-label="Fledge home"><span className="brand-mark"><Bird /></span><span>fledge<span className="wordmark-period">.</span></span></Link>
        <Link className="mobile-profile" to="/your-space" aria-label="Your space and saved reflections"><span>F</span></Link>
      </div>
      <p className="navigation-label">YOUR WORKSPACE</p>
      <nav className="app-nav" aria-label="Main navigation">
        {navigation.map(item => <NavLink key={item.path} to={item.path} end={item.path === '/'}>
          {({ isActive }) => <><ActiveNavigation active={isActive} /><Icon name={item.icon} /><span>{item.label}</span>{item.path === '/learn' && <span className="nav-count" aria-label={`${state.completedLessonIds.length} of 3 lessons completed`}>{state.completedLessonIds.length}/3</span>}</>}
        </NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <Link className="sidebar-note" to="/learn"><span className="sidebar-note-icon"><Icon name="plant" /></span><strong>Grow at your own pace.</strong><span>A little understanding goes a long way.</span><span className="sidebar-note-progress"><span className="progress-track" aria-hidden="true"><span className="progress-fill" style={{ width: `${(state.completedLessonIds.length / 3) * 100}%` }} /></span><span className="caption">{state.completedLessonIds.length} of 3 ideas explored</span></span><span className="sidebar-note-link">Find your next idea<Icon name="arrow" /></span></Link>
        <NavLink className="guest-link" to="/your-space"><span className="guest-avatar" aria-hidden="true">F</span><span><strong>Your space</strong><small>Saved on this device</small></span><Icon name="chevron" /></NavLink>
      </div>
    </aside>
    <div className="app-workspace">
      <header className="workspace-header">
        <p className="workspace-breadcrumb"><span>Workspace</span><Icon name="chevron" /><strong>{current?.detail ?? 'Your space'}</strong></p>
        <div className="workspace-tools">
          <Link className="example-mode" to="/your-space" aria-label="Example mode. Prices and holdings are fictional. About this example."><span className="example-indicator" aria-hidden="true" />Example mode<Icon name="info" /></Link>
          <span className="workspace-divider" />
          <Link className="notebook-link" to="/your-space"><Icon name="note" /><span>Your notebook</span></Link>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}>
        <div className="storage-notice" role="status">{storageIssue && <p><Icon name="info" />{storageIssue}</p>}</div>
        <Outlet />
      </main>
      <footer className="app-footer"><span><Bird />A little learning goes a long way.</span><span>Practice money. Real curiosity.</span></footer>
    </div>
  </div>;
}

export function App() {
  return <MotionConfig reducedMotion="user"><LearningProvider><Routes><Route element={<Layout />}>
    <Route index element={<Home />} />
    <Route path="explore" element={<Explore />} />
    <Route path="explore/:assetId" element={<AssetDetail />} />
    <Route path="portfolio" element={<Portfolio />} />
    <Route path="learn" element={<Learn />} />
    <Route path="learn/:lessonId" element={<LessonDetail />} />
    <Route path="your-space" element={<YourSpace />} />
    <Route path="*" element={<NotFound />} />
  </Route></Routes></LearningProvider></MotionConfig>;
}
