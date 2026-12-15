import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useMatch } from 'react-router';
import { Icon, type IconName } from './components/Icon';
import { LearningProvider, useLearning } from './components/LearningProvider';
import { CourseProvider, useCourse } from './components/CourseProvider';
import { useSession } from './components/SessionProvider';
import { FamilyProvider } from './components/FamilyProvider';
import { AccountControl } from './components/AccountControl';
import { PracticeProvider } from './components/PracticeProvider';
import { PipProvider, usePip } from './components/PipProvider';
import { LogoGlyph } from './components/Pip';
import { Chip, Skeleton, cx } from './components/ui';
import { Home } from './pages/Home';
import { learningStorageKey } from './lib/model';
import { takeResetToken } from './lib/auth';

const Landing = lazy(() => import('./pages/Landing'));
const Explore = lazy(() => import('./pages/Explore').then(m => ({ default: m.Explore })));
const AssetDetail = lazy(() => import('./pages/AssetDetail').then(m => ({ default: m.AssetDetail })));
const Portfolio = lazy(() => import('./pages/Portfolio').then(m => ({ default: m.Portfolio })));
const PortfolioLearning = lazy(() => import('./pages/PortfolioLearning').then(m => ({ default: m.PortfolioLearning })));
const Learn = lazy(() => import('./pages/Learn').then(m => ({ default: m.Learn })));
const Daily = lazy(() => import('./components/MarketLesson').then(m => ({ default: m.Daily })));
const YourSpace = lazy(() => import('./pages/YourSpace').then(m => ({ default: m.YourSpace })));
const NotFound = lazy(() => import('./pages/YourSpace').then(m => ({ default: m.NotFound })));
const Account = lazy(() => import('./pages/Account').then(m => ({ default: m.Account })));
const Family = lazy(() => import('./pages/Family').then(m => ({ default: m.Family })));
const Course = lazy(() => import('./pages/Course').then(m => ({ default: m.Course })));
const Activity = lazy(() => import('./pages/Activity').then(m => ({ default: m.Activity })));
const Replay = lazy(() => import('./pages/Replay').then(m => ({ default: m.Replay })));

const workspacePath = '/workspace';
const navigation: { path: string; label: string; icon: IconName }[] = [
  { path: workspacePath, label: 'Workspace', icon: 'home' },
  { path: '/explore', label: 'Markets', icon: 'markets' },
  { path: '/portfolio', label: 'Portfolio', icon: 'portfolio' },
  { path: '/learn', label: 'Learn', icon: 'learn' }
];

function BrandMark() {
  const { session } = useSession();
  const guest = session.status === 'signed-out';
  return (
    <Link to={workspacePath} className="flex items-center gap-3 min-[360px]:max-[480px]:gap-1" aria-label="Fledge home">
      <span className="inline-flex size-11 items-center justify-center rounded-control bg-brand shadow-lip-brand">
        <LogoGlyph className="size-6" />
      </span>
      <span className={cx('text-heading font-black', guest ? 'min-[360px]:max-[390px]:hidden min-[390px]:max-[480px]:text-title' : 'min-[360px]:max-[480px]:hidden')}>
        fledge
        <span className="text-brand" aria-hidden="true">
          .
        </span>
      </span>
    </Link>
  );
}

function Layout({ accountPage = false }: { accountPage?: boolean }) {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const greetedRef = useRef(false);
  const { state, storageIssue, ready } = useLearning();
  const pip = usePip();
  const { home, scope } = useCourse();

  useEffect(() => {
    if (accountPage || pathname.startsWith('/learn') || pathname.startsWith('/replay') || !ready || greetedRef.current) return;
    greetedRef.current = true;
    if (state.reflections.length === 0) {
      pip.emit('first-visit');
    }
    // Runs once on mount; greeting preference is persisted by PipProvider.
  }, [accountPage, ready]);

  useEffect(() => {
    if (storageIssue) window.dispatchEvent(new CustomEvent('pip:storage-unavailable'));
  }, [storageIssue]);

  useEffect(() => {
    const heading = document.querySelector('main h1');
    document.title = `${heading?.textContent ?? 'Your workspace'} | Fledge`;
    if (previousPath.current !== pathname) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (heading instanceof HTMLElement) heading.focus({ preventScroll: true });
    }
    previousPath.current = pathname;
  }, [pathname]);

  return (
    <div className="min-h-screen bg-surface text-ink">
      <a className="skip-link" href="#main-content" onClick={() => document.getElementById('main-content')?.focus()}>
        Skip to content
      </a>

      <header className="border-b-2 border-line bg-white">
        <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-2 gap-y-2 px-4 py-3 sm:gap-x-4 sm:px-6 xl:gap-x-5 xl:px-8">
          <BrandMark />
<<<<<<< HEAD
          <div className="order-2 ml-auto flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1 min-[360px]:gap-2 xl:order-3">
            {scope && <Chip tone="reward">
=======
          <div className="order-2 ml-auto flex min-w-0 max-w-full shrink-0 flex-wrap items-center justify-end gap-1 min-[360px]:gap-2 lg:order-3">
            <Chip tone="reward">
>>>>>>> 61b57a8 (fix: fixes)
              <Icon name="bolt" size={16} className="text-reward-text" />
              <span className="num" title="Points for knowledge checks">{home?.totalXp ?? '—'} XP<span className="sr-only"> in your account</span></span>
            </Chip>}
            <Link
              to="/your-space"
              className="btn btn-secondary btn-sm"
              aria-label={ready ? `Your notebook, ${state.reflections.length} saved ${state.reflections.length === 1 ? 'reflection' : 'reflections'} in this browser` : 'Your notebook'}
            >
              <Icon name="pencil" size={16} />
              <span className="hidden sm:inline">Your notebook</span>
            </Link>
            <AccountControl />
          </div>
          <nav
            aria-label="Main navigation"
            className="order-3 hidden w-full flex-wrap items-center gap-1 min-[640px]:flex lg:order-2 lg:w-auto lg:flex-nowrap"
          >
            {navigation.map(item => (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === workspacePath}
                className={({ isActive }) => cx('tab', isActive && 'tab-active')}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-page px-4 pb-32 pt-4 sm:px-8 sm:pb-24 sm:pt-10 lg:pt-12">
        {storageIssue && (
          <div className="mb-6 flex items-start gap-3 rounded-control border-2 border-learn bg-learn-tint px-4 py-3 text-caption font-bold text-learn-text" role="status">
            <Icon name="info" size={18} className="mt-0.5" />
            <p>{storageIssue}</p>
          </div>
        )}
        <Suspense
          fallback={
            <div className="min-h-[480px]" aria-busy="true">
              <span className="sr-only">Loading page…</span>
              <Skeleton className="h-64 w-full" />
              <Skeleton className="mt-4 h-40 w-full" />
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      <footer className="border-t-2 border-line bg-white">
        <div className="mx-auto flex max-w-page flex-wrap items-center justify-between gap-2 px-4 py-6 text-caption font-bold text-ink-soft sm:px-8">
          <span>Fledge is a space to learn, not financial advice.</span>
          <span>Practice balances use virtual USD. No real money.</span>
        </div>
      </footer>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-line bg-white min-[640px]:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex">
          {navigation.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === workspacePath}
              className={({ isActive }) =>
                cx(
                  'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-caption font-extrabold',
                  isActive ? 'bg-brand-tint text-brand-text' : 'text-ink-soft'
                )
              }
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export function App({ resetLink }: { resetLink: { token: string | null } }) {
  const { session } = useSession();
  const { pathname, search, hash } = useLocation();
  const welcome = useMatch('/welcome');
  const [resetToken, setResetToken] = useState(resetLink.token);
  useEffect(() => {
    resetLink.token = null;
    // Opening a new link while on the reset page is a same-document navigation.
    const onPop = () => { if (window.location.hash) setResetToken(takeResetToken()); };
    window.addEventListener('popstate', onPop, true);
    return () => window.removeEventListener('popstate', onPop, true);
  }, [resetLink]);
  useEffect(() => {
    if (!/^\/reset(?:-password)?\/?$/.test(pathname)) setResetToken(null);
  }, [pathname]);

  // Replace old market bookmarks so Back never returns to a redirect.
  if (pathname === '/' && new URLSearchParams(search).get('asset')) {
    return <Navigate replace to={{ pathname: workspacePath, search, hash }} />;
  }
  // Both public entries share session restoration, without workspace readers or Pip's tour.
  if (pathname === '/' || welcome) {
    return <Suspense fallback={<p role="status" className="sr-only">Loading Fledge…</p>}><Landing /></Suspense>;
  }

  // Existing browser lessons are not account XP. Keep the original guest key intact,
  // and unmount drafts, Pip messages and private ticket state on identity changes.
  const storageKey = session.status === 'authenticated' ? `${learningStorageKey}.${session.account.accountId}` : learningStorageKey;
  const ready = session.status !== 'restoring' && (session.status !== 'unavailable' || session.guestStorage);
  return (
    <>
    <span role="status" className="sr-only">{session.status === 'authenticated' ? `Signed in. ${session.account.role} starting view.` :
      session.status === 'signed-out' ? 'Signed out. Guest browsing.' : session.status === 'expired' ? 'Your session ended.' :
        session.status === 'unavailable' ? 'Sign-in status unavailable.' : 'Checking sign-in.'}</span>
    <LearningProvider key={storageKey} storageKey={storageKey} ready={ready}>
      <FamilyProvider>
      <CourseProvider>
      <PipProvider reading={pathname.startsWith('/learn') || pathname.startsWith('/replay')}>
      <PracticeProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route path={workspacePath} element={<Home />} />
            <Route path="explore" element={<Explore />} />
            <Route path="explore/:assetId" element={<AssetDetail />} />
            <Route path="replay/:assetId?" element={<Replay />} />
            <Route path="replay/guided/raydium" element={<Replay guided />} />
            <Route path="portfolio" element={<Portfolio />} />
            <Route path="learn" element={<Learn />} />
            <Route path="learn/crypto" element={<Learn crypto />} />
            <Route path="learn/crypto/sample" element={<Course sample />} />
            <Route path="learn/crypto/missions/:missionId" element={<Course />} />
            <Route path="learn/crypto/attempts/:attemptId" element={<Activity />} />
            <Route path="learn/attempts/:attemptId" element={<Activity />} />
            <Route path="learn/daily" element={<Daily />} />
            <Route path="learn/portfolio" element={<PortfolioLearning />} />
            <Route path="learn/portfolio/:topic" element={<PortfolioLearning />} />
            <Route path="learn/:missionId" element={<Course />} />
            <Route path="your-space" element={<YourSpace />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route element={<Layout accountPage />}>
            <Route path="account" element={<Account page="account" />} />
            <Route path="family" element={<Family key="family" />} />
            <Route path="parent" element={<Family key="parent" parent />} />
            <Route path="sign-in" element={<Account page="sign-in" />} />
            <Route path="sign-up" element={<Account page="sign-up" />} />
            <Route path="forgot-password" element={<Account page="forgot-password" />} />
            <Route path="reset-password" element={<Account page="reset-password" resetToken={resetToken} />} />
            <Route path="reset" element={<Account page="reset-password" resetToken={resetToken} />} />
          </Route>
        </Routes>
      </PracticeProvider>
      </PipProvider>
      </CourseProvider>
      </FamilyProvider>
    </LearningProvider>
    </>
  );
}
