import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { useLearning } from '../components/LearningProvider';
import { useSession } from '../components/SessionProvider';
import { Button, ButtonLink, Card, EmptyOrError, Eyebrow } from '../components/ui';
import { ServerNotebook } from '../components/ServerNotebook';

const CourseNotebook = lazy(() => import('../components/CourseNotebook').then(m => ({ default: m.CourseNotebook })));

export function YourSpace() {
  const { state, deleteReflection, ready } = useLearning();
  const { session, refresh, openGuestNotebook } = useSession();
  const signedIn = session.status === 'authenticated';
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const emptySentRef = useRef(false);

  useEffect(() => {
    if (!signedIn && ready && state.reflections.length === 0 && !emptySentRef.current) {
      emptySentRef.current = true;
      window.dispatchEvent(new CustomEvent('pip:notebook-empty'));
    }
  }, [ready, signedIn, state.reflections.length]);

  function removeReflection(reflectionId: string) {
    if (deleteReflection(reflectionId)) {
      setDeleteId(null);
      setMessage('Reflection deleted from this browser.');
      document.getElementById('saved-reflections-heading')?.focus();
    } else setMessage('Your reflection could not be deleted. Please try again.');
  }

  function cancelDelete(reflectionId: string) {
    setDeleteId(null);
    requestAnimationFrame(() => document.getElementById(`delete-reflection-${reflectionId}`)?.focus());
  }

  return (
    <>
      <header>
        <Eyebrow>Your space</Eyebrow>
        <h1 className="mt-2 text-display">A place for your thoughts.</h1>
        <p className="mt-4 max-w-2xl text-body text-ink-soft">Your learning and reflections, at your own pace.</p>
      </header>

      <ServerNotebook />

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
        {signedIn && (
          <Suspense fallback={<p role="status" className="mb-6 text-caption">Opening course notes…</p>}>
            <CourseNotebook />
          </Suspense>
        )}
        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="saved-reflections-heading" tabIndex={-1} className="text-title">
              Your saved reflections
            </h2>
            {ready && <span className="chip chip-neutral num">{state.reflections.length} saved</span>}
          </div>
          <p className="mt-1 text-caption text-ink-muted">Only on this device, in this browser.</p>
          <p className="mt-2 text-caption font-extrabold text-learn-text" role="status">
            {message}
          </p>

          {session.status === 'unavailable' && ready && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <p role="status" className="text-caption text-ink-soft">Showing this browser’s guest notebook while we can’t check your sign-in.</p>
              <Button variant="secondary" size="sm" onClick={() => void refresh()}>Try again</Button>
            </div>
          )}

          {session.status === 'restoring' ? (
            <p role="status" className="text-caption text-ink-soft">Checking your sign-in…</p>
          ) : session.status === 'unavailable' && !ready ? (
            <EmptyOrError
              title="We couldn’t check which notebook to open."
              message={session.message}
              retry={refresh}
              action={<Button variant="secondary" size="sm" onClick={openGuestNotebook}>Open guest notebook</Button>}
            />
          ) : state.reflections.length ? (
            <ul className="mt-2 border-t-2 border-line">
              {state.reflections.map(reflection => (
                <li key={reflection.id} className="border-b-2 border-line py-4">
                  <time className="text-caption font-bold text-ink-muted" dateTime={reflection.createdAt}>
                    {new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(
                      new Date(reflection.createdAt)
                    )}
                  </time>
                  <p className="mt-1 text-body text-ink">{reflection.text}</p>
                  {deleteId === reflection.id ? (
                    <div className="mt-3 rounded-control border-2 border-loss bg-loss-tint p-4">
                      <p className="text-caption font-extrabold text-loss">Delete this reflection from this browser?</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button variant="danger" size="sm" onClick={() => removeReflection(reflection.id)}>
                          Delete reflection
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          autoFocus
                          onClick={() => cancelDelete(reflection.id)}
                        >
                          Keep it
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button
                      id={`delete-reflection-${reflection.id}`}
                      type="button"
                      className="mt-2 inline-flex items-center gap-1 text-caption font-extrabold text-ink-soft underline underline-offset-2 hover:text-loss"
                      onClick={() => {
                        setDeleteId(reflection.id);
                        setMessage('');
                      }}
                      aria-label={`Delete reflection from ${new Date(reflection.createdAt).toLocaleDateString('en')}`}
                    >
                      <Icon name="trash" size={14} />
                      Delete
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-4">
              <EmptyOrError
                title="A blank page, for now"
                message="Save a thought from Workspace or a lesson. It will appear here."
                action={
                  <ButtonLink to="/learn" variant="secondary" size="sm">
                    Find a small idea
                  </ButtonLink>
                }
              />
            </div>
          )}
        </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-6">
            <Icon name="info" size={22} className="text-learn-text" />
            <h2 className="mt-2 text-title">About your workspace</h2>
            <p className="mt-2 text-caption font-bold text-ink-soft">
              Markets use the API’s public catalog, quotes, and price history. Source details appear with the chart. The
              practice portfolio uses virtual USD and your simulated transactions.
            </p>
            <p className="mt-2 text-caption font-bold text-ink-soft">
              {signedIn ? 'Practice rounds are saved to your account. Guest rounds stay separate.' :
                'Guest rounds stay in this browser. Clearing its data can remove them.'}
            </p>
          </Card>
          <Card className="p-6">
            <Icon name="lock" size={22} className="text-brand-text" />
            <h2 className="mt-2 text-title">Where things are saved</h2>
            <p className="mt-2 text-caption font-bold text-ink-soft">
              Reflections stay in this browser. Clearing site data removes them. {signedIn ? 'Course notes and answers are private to your account.' : 'Guest answers are not saved. Sign in before starting to save progress.'}
            </p>
            <p className="mt-2 text-caption font-bold text-ink-soft">
              Anyone with access to this browser may be able to read them. Clearing browser data removes them, and
              another device will not have a copy.
            </p>
            <p className="mt-2 text-caption text-ink-muted">
              Prefer to keep a thought to yourself? You can leave it unsaved.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

export function NotFound() {
  return (
    <div className="py-8">
      <Eyebrow>A small detour</Eyebrow>
      <h1 className="mt-2 text-display">This page flew the nest.</h1>
      <p className="mt-4 max-w-xl text-body text-ink-soft">
        We could not find that page. Your next small step is still here.
      </p>
      <ButtonLink to="/workspace" className="mt-6">
        Back to Workspace
      </ButtonLink>
    </div>
  );
}
