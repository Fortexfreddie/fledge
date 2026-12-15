import { Suspense, createContext, lazy, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { glossaryByKey } from '../lib/glossary';
import { Pip, type PipMood } from './Pip';
import { Icon } from './Icon';
import { cx } from './ui';

const PipTourPanel = lazy(() => import('./PipTourPanel').then(m => ({ default: m.PipTourPanel })));

export interface PipAction {
  label: string;
  onClick: () => void;
}

export interface PipEmitPayload {
  mood?: PipMood;
  text?: string;
  actions?: PipAction[];
  /** User-triggered messages bypass the speaking budget. */
  force?: boolean;
  asset?: string;
  day?: string;
  avg?: string;
  key?: string;
  /** Anchor key: Pip flies to that section and peeks while speaking. */
  anchor?: string;
}

/** Named perches Pip can fly to (resolved against the live DOM). */
const ANCHORS: Record<string, () => HTMLElement | null> = {
  chart: () => document.querySelector('[aria-label^="Price chart"]')?.closest('section') as HTMLElement | null,
  portfolio: () => document.getElementById('tour-portfolio'),
  notebook: () => document.getElementById('tour-notebook'),
  trade: () => document.getElementById('tour-trade'),
  daily: () => document.querySelector('[aria-labelledby="daily-learning-heading"]'),
  course: () => document.getElementById('server-course-heading')?.closest('section') as HTMLElement | null
};

interface PipMessage {
  id: number;
  mood: PipMood;
  text: string;
  actions: PipAction[];
}

interface PipContextValue {
  emit: (event: string, payload?: PipEmitPayload) => void;
  look: (x: number, y: number) => void;
  clearLook: () => void;
}

const PipContext = createContext<PipContextValue | null>(null);

export function usePip(): PipContextValue {
  const ctx = useContext(PipContext);
  if (!ctx) return { emit: () => undefined, look: () => undefined, clearLook: () => undefined };
  return ctx;
}

interface PipPersisted {
  muted: boolean;
  tourDone: boolean;
  seen: string[];
}

const STORAGE_KEY = 'fledge.pip.v1';
const REFLECTION_LINES = ['Saved. Good question.', 'Nice noticing.', "That's now in your notebook."];

function loadPersisted(): { state: PipPersisted; broken: boolean } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: { muted: false, tourDone: false, seen: [] }, broken: false };
    const parsed = JSON.parse(raw) as Partial<PipPersisted>;
    return {
      state: {
        muted: parsed.muted === true,
        tourDone: parsed.tourDone === true,
        seen: Array.isArray(parsed.seen) ? parsed.seen.filter(v => typeof v === 'string') : []
      },
      broken: false
    };
  } catch {
    return { state: { muted: false, tourDone: false, seen: [] }, broken: true };
  }
}

function savePersisted(state: PipPersisted): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

interface TourStep {
  text: string;
  resolve: () => HTMLElement | null;
}

export function PipProvider({ children, reading = false }: { children: ReactNode; reading?: boolean }) {
  const [persisted, setPersisted] = useState<PipPersisted>(() => loadPersisted().state);
  const [storageBroken] = useState(() => loadPersisted().broken);
  const [message, setMessage] = useState<PipMessage | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  useEffect(() => {
    if (reading) {
      setMessage(null);
      setMenuOpen(false);
      setTourStep(null);
    }
  }, [reading]);
  const [lookAt, setLookAt] = useState<{ x: number; y: number } | null>(null);
  const [fly, setFly] = useState<{ dx: number; dy: number } | null>(null);
  const [flipped, setFlipped] = useState(false);
  const flyTargetRef = useRef<HTMLElement | null>(null);
  const dockButtonRef = useRef<HTMLButtonElement>(null);
  const sessionCountRef = useRef(0);
  const lastUnpromptedRef = useRef(0);
  const sessionSeenRef = useRef<Set<string>>(new Set());
  const reflectionIndexRef = useRef(0);
  const messageIdRef = useRef(0);
  const persistedRef = useRef(persisted);
  persistedRef.current = persisted;

  const updatePersisted = useCallback((next: PipPersisted) => {
    persistedRef.current = next;
    setPersisted(next);
    savePersisted(next);
  }, []);

  const markSeen = useCallback(
    (key: string) => {
      const current = persistedRef.current;
      if (!current.seen.includes(key)) updatePersisted({ ...current, seen: [...current.seen, key] });
    },
    [updatePersisted]
  );

  const startTour = useCallback(() => {
    setMenuOpen(false);
    setMessage(null);
    setTourStep(0);
  }, []);

  const prefersReducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Fly Pip to the top-right corner of a target section (transform-only). */
  const flyToElement = useCallback((target: HTMLElement | null) => {
    flyTargetRef.current = target;
    if (!target || prefersReducedMotion() || !dockButtonRef.current) {
      setFly(null);
      setFlipped(false);
      return;
    }
    const dock = dockButtonRef.current.getBoundingClientRect();
    const baseLeft = dock.left - (fly?.dx ?? 0);
    const baseTop = dock.top - (fly?.dy ?? 0);
    const rect = target.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rawY = rect.top - dock.height - 8;
    const flip = rawY < 24;
    setFlipped(flip);
    const desiredX = Math.min(vw - dock.width - 8, Math.max(8, rect.right - dock.width - 8));
    const desiredY = flip
      ? Math.min(vh - dock.height - 8, Math.max(8, rect.top + 8))
      : Math.min(vh - dock.height - 8, Math.max(8, rawY));
    setFly({ dx: desiredX - baseLeft, dy: desiredY - baseTop });
  }, [fly]);

  const flyToAnchor = useCallback(
    (anchor: string | undefined) => {
      if (!anchor) return;
      const resolve = ANCHORS[anchor];
      const el = resolve?.() ?? null;
      if (!el) return;
      // Passive flights never scroll the page (that would hijack the user);
      // the tour scrolls to its target itself before flying.
      flyTargetRef.current = el;
      window.setTimeout(() => flyToElement(el), 60);
    },
    [flyToElement]
  );

  const returnToDock = useCallback(() => {
    flyTargetRef.current = null;
    setFly(null);
    setFlipped(false);
  }, []);

  const closeMessage = useCallback(() => {
    setMessage(null);
    returnToDock();
  }, [returnToDock]);

  // Keep the perch glued to its section while scrolling/resizing.
  useEffect(() => {
    if (!fly) return;
    let frame = 0;
    const reposition = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        if (flyTargetRef.current && dockButtonRef.current) {
          const dock = dockButtonRef.current.getBoundingClientRect();
          const rect = flyTargetRef.current.getBoundingClientRect();
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const desiredX = Math.min(vw - dock.width - 8, Math.max(8, rect.right - dock.width - 8));
          const rawY = rect.top - dock.height - 8;
          const flip = rawY < 24;
          setFlipped(flip);
          const desiredY = flip
            ? Math.min(vh - dock.height - 8, Math.max(8, rect.top + 8))
            : Math.min(vh - dock.height - 8, Math.max(8, rawY));
          setFly({ dx: desiredX - (dock.left - (fly?.dx ?? 0)), dy: desiredY - (dock.top - (fly?.dy ?? 0)) });
        }
      });
    };
    window.addEventListener('scroll', reposition, { passive: true });
    window.addEventListener('resize', reposition);
    return () => {
      window.removeEventListener('scroll', reposition);
      window.removeEventListener('resize', reposition);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [fly]);

  // Pointer-follow pupils: one rAF-throttled listener sets CSS variables.
  useEffect(() => {
    let frame = 0;
    let queued: { x: number; y: number } | null = null;
    const onMove = (event: PointerEvent) => {
      queued = { x: (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1, y: (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1 };
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          if (!queued) return;
          document.documentElement.style.setProperty('--pip-px', `${(queued.x * 3).toFixed(2)}px`);
          document.documentElement.style.setProperty('--pip-py', `${(queued.y * 3).toFixed(2)}px`);
        });
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const emit = useCallback(
    (event: string, payload: PipEmitPayload = {}) => {
      const force = payload.force === true;
      if (!force && persistedRef.current.muted) return;

      let mood: PipMood = payload.mood ?? 'idle';
      let text = payload.text ?? '';
      let actions: PipAction[] = payload.actions ?? [];
      let seenKey = event;
      let anchor = payload.anchor;

      switch (event) {
        case 'first-visit': {
          if (persistedRef.current.seen.includes('first-visit')) return;
          mood = 'happy';
          text = "Hi, I'm Pip. This is practice money, so you can't break anything. Want a quick look around?";
          actions = [
            { label: 'Show me', onClick: startTour },
            { label: "I'll explore", onClick: () => closeMessage() }
          ];
          seenKey = 'first-visit';
          break;
        }
        case 'asset-selected': {
          if (sessionSeenRef.current.has('asset-selected')) return;
          sessionSeenRef.current.add('asset-selected');
          mood = 'curious';
          text = `${payload.asset ?? 'That asset'}. Tap any ? to ask what a number means.`;
          anchor = anchor ?? 'chart';
          break;
        }
        case 'big-move': {
          const key = `big-move:${payload.asset ?? ''}`;
          if (sessionSeenRef.current.has(key)) return;
          sessionSeenRef.current.add(key);
          mood = 'curious';
          text = `Something moved on ${payload.day ?? 'a recent day'}. I can't see the news, but you can write down what you think.`;
          anchor = anchor ?? 'chart';
          actions = [{ label: 'Add a thought', onClick: () => window.dispatchEvent(new CustomEvent('pip:focus-notebook')) }];
          break;
        }
        case 'reflection-saved': {
          mood = 'happy';
          text = REFLECTION_LINES[reflectionIndexRef.current % REFLECTION_LINES.length]!;
          reflectionIndexRef.current += 1;
          anchor = anchor ?? 'notebook';
          break;
        }
        case 'api-error': {
          mood = 'sleepy';
          text = 'Markets are taking a breather. Your practice portfolio is safe.';
          actions = [{ label: 'Try again', onClick: () => window.dispatchEvent(new CustomEvent('pip:retry-requested')) }];
          break;
        }
        case 'storage-unavailable': {
          mood = 'sleepy';
          text = "I can't save anything in this browser right now, so notes will vanish when you close the tab.";
          break;
        }
        case 'notebook-empty': {
          if (sessionSeenRef.current.has('notebook-empty')) return;
          sessionSeenRef.current.add('notebook-empty');
          mood = 'curious';
          text = "Nothing here yet. A thought can be as small as “I wonder why…”";
          anchor = anchor ?? 'notebook';
          break;
        }
        case 'idle-chart': {
          mood = 'thinking';
          text = 'Tip: drag across the chart to inspect recorded prices.';
          anchor = anchor ?? 'chart';
          break;
        }
        case 'help-term': {
          const entry = payload.key ? glossaryByKey.get(payload.key) : undefined;
          if (!entry) return;
          mood = 'explain';
          text = `${entry.term}: ${entry.oneLiner}`;
          break;
        }
        case 'trade-first-preview': {
          mood = 'explain';
          text = 'You can buy a small piece of something. That’s called a fractional unit.';
          anchor = anchor ?? 'trade';
          break;
        }
        case 'trade-first-buy': {
          mood = 'happy';
          text = "Your first practice buy. I'll keep track of your average cost.";
          actions = [
            {
              label: "What's average cost?",
              onClick: () => window.dispatchEvent(new CustomEvent('pip:help-term', { detail: { key: 'average-cost', term: 'average cost' } }))
            }
          ];
          break;
        }
        case 'trade-second-buy-same-asset': {
          mood = 'explain';
          text = payload.avg ? `Your average cost is now ${payload.avg}, a blend of both buys.` : 'Your average cost blends both buys together.';
          break;
        }
        case 'trade-blocked': {
          mood = 'curious';
          text = payload.text ?? 'Practice trading is not available for this asset yet.';
          break;
        }
        default:
          break;
      }

      if (!text) return;
      if (!force) {
        const now = Date.now();
        if (sessionCountRef.current >= 4) return;
        if (now - lastUnpromptedRef.current < 20000) return;
        sessionCountRef.current += 1;
        lastUnpromptedRef.current = now;
      }
      if (event === 'first-visit') markSeen(seenKey);
      messageIdRef.current += 1;
      setTourStep(null);
      setMenuOpen(false);
      setMessage({ id: messageIdRef.current, mood, text, actions });
      if (anchor) flyToAnchor(anchor);
      else returnToDock();
    },
    [markSeen, startTour, flyToAnchor, returnToDock]
  );

  // Window-event bridge (Glossary, chart, ticket, pages dispatch these).
  useEffect(() => {
    const on = (type: string, handler: (detail: Record<string, unknown>) => void) => {
      const listener = (event: Event) => handler(((event as CustomEvent).detail ?? {}) as Record<string, unknown>);
      window.addEventListener(type, listener);
      return () => window.removeEventListener(type, listener);
    };
    const cleanups = [
      on('pip:help-term', d => emit('help-term', { key: String(d.key ?? ''), force: true })),
      on('pip:reflection-saved', () => emit('reflection-saved', {})),
      on('pip:trade-preview', () => emit('trade-first-preview', { force: true })),
      on('pip:trade-confirmed', d => {
        const instrumentId = String(d.instrumentId ?? 'unknown');
        const key = `buy:${instrumentId}`;
        const previous = persistedRef.current.seen.filter(v => v === key).length;
        markSeen(key);
        if (previous === 0) emit('trade-first-buy', { force: true });
        else emit('trade-second-buy-same-asset', { force: true, avg: typeof d.avg === 'string' ? d.avg : undefined });
      }),
      on('pip:api-error', () => emit('api-error', {})),
      on('pip:asset-selected', d => emit('asset-selected', { asset: String(d.asset ?? '') })),
      on('pip:big-move', d => emit('big-move', { day: String(d.day ?? ''), asset: String(d.asset ?? '') })),
      on('pip:idle-chart', () => emit('idle-chart', {})),
      on('pip:notebook-empty', () => emit('notebook-empty', {})),
      on('pip:storage-unavailable', () => emit('storage-unavailable', { force: true }))
    ];
    if (storageBroken) emit('storage-unavailable', { force: true });
    return () => cleanups.forEach(fn => fn());
  }, []);

  // 12s auto-dismiss.
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => closeMessage(), 12000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const tourSteps: TourStep[] = [
    {
      text: 'This is the chart. Tap “How to read this” for a guided look, or drag across it.',
      resolve: () => document.querySelector<HTMLElement>('[data-plot]')
    },
    {
      text: 'This is your practice portfolio. A round starts with virtual dollars you choose.',
      resolve: () => document.getElementById('tour-portfolio')
    },
    {
      text: 'Your notebook lives here. Questions are learning, saved only in this browser.',
      resolve: () => document.getElementById('tour-notebook')
    },
    {
      text: 'You can review a practice trade here. You always choose whether to confirm it.',
      resolve: () => document.getElementById('tour-trade')
    }
  ];

  useEffect(() => {
    if (tourStep === null) return;
    let outlined: HTMLElement | null = null;
    let index = tourStep;
    const steps = tourSteps;
    while (index < steps.length && !steps[index]!.resolve()) index += 1;
    if (index >= steps.length) {
      setTourStep(null);
      updatePersisted({ ...persistedRef.current, tourDone: true });
      return;
    }
    if (index !== tourStep) {
      setTourStep(index);
      return;
    }
    outlined = steps[index]!.resolve();
    outlined?.classList.add('pip-tour-outline');
    outlined?.scrollIntoView({ block: 'center', behavior: 'auto' });
    const flyTimer = window.setTimeout(() => flyToElement(outlined), 380);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTourStep(null);
        updatePersisted({ ...persistedRef.current, tourDone: true });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      outlined?.classList.remove('pip-tour-outline');
      window.clearTimeout(flyTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, [tourStep]);

  // Tour finished/skipped: fly home.
  useEffect(() => {
    if (tourStep === null) returnToDock();
  }, [tourStep, returnToDock]);

  const look = useCallback((x: number, y: number) => setLookAt({ x, y }), []);
  const clearLook = useCallback(() => setLookAt(null), []);

  const openMenu = () => {
    setTourStep(null);
    closeMessage();
    setMenuOpen(current => !current);
  };

  const whatAmI = () => {
    const chart = document.querySelector('[data-plot]');
    const chartText = chart?.getAttribute('aria-label');
    emit('explain-current', {
      force: true,
      mood: 'explain',
      text: chartText
        ? `You're looking at the chart. ${chartText}`
        : "You're looking at this page. The chart, the practice portfolio and your notebook are the three things to explore."
    });
  };

  const toggleMute = () => {
    const next = { ...persistedRef.current, muted: !persistedRef.current.muted };
    updatePersisted(next);
    setMenuOpen(false);
    if (next.muted) closeMessage();
  };

  const endTour = () => {
    setTourStep(null);
    updatePersisted({ ...persistedRef.current, tourDone: true });
  };

  const tour = tourStep !== null ? tourSteps[tourStep] : undefined;
  const bubbleText = tour ? tour.text : message?.text;
  const bubbleActions: PipAction[] = message?.actions ?? [];

  return (
    <PipContext.Provider value={{ emit, look, clearLook }}>
      {children}
      <div className="pointer-events-none fixed bottom-0 right-0 z-40 p-4 pb-[calc(1rem_+_env(safe-area-inset-bottom))] max-[639px]:p-[8px] max-[639px]:pb-[calc(8px_+_env(safe-area-inset-bottom))]">
        <div
          className="pointer-events-auto relative flex flex-col items-end gap-2 transition-transform duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
          style={fly ? { transform: `translate(${fly.dx}px, ${fly.dy}px)` } : undefined}
        >
          <div
            aria-live="polite"
            className={cx(
              'absolute right-0 w-[calc(100vw-2rem)] max-w-sm transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] origin-bottom-right',
              flipped ? 'top-[calc(100%+8px)] origin-top-right' : 'bottom-[calc(100%+8px)]',
              message || tourStep !== null || menuOpen ? 'pointer-events-auto visible scale-100 opacity-100' : 'invisible pointer-events-none scale-95 opacity-0'
            )}
          >
              <div className="card max-h-80 overflow-y-auto p-4" role="status">
                {menuOpen && !message && tourStep === null ? (
                  <>
                    <p className="text-body font-extrabold text-ink">Hi, I’m Pip.</p>
                    <div className="mt-3 flex flex-col gap-2">
                      <button type="button" className="btn btn-secondary btn-sm justify-start" onClick={whatAmI}>
                        What am I looking at?
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm justify-start" onClick={startTour}>
                        Take the tour
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm justify-start" onClick={toggleMute}>
                        {persisted.muted ? 'Unmute Pip' : 'Quiet Pip'}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm justify-start" onClick={() => setMenuOpen(false)}>
                        Close
                      </button>
                    </div>
                  </>
                ) : tourStep !== null && tour ? (
                  <Suspense fallback={<p className="min-h-6 text-caption font-bold text-ink">Starting the tour…</p>}>
                    <PipTourPanel text={tour.text} onNext={() => setTourStep(tourStep + 1)} onSkip={endTour} />
                  </Suspense>
                ) : (
                  <>
                    <div className="flex items-start gap-2">
                      <p className="flex-1 text-caption font-bold text-ink">{bubbleText}</p>
                      <button
                        type="button"
                        className="-m-2 grid size-11 shrink-0 place-items-center rounded-chip text-ink-soft"
                        aria-label="Dismiss Pip message"
                        onClick={() => {
                          closeMessage();
                          setMenuOpen(false);
                          if (tourStep !== null) {
                            setTourStep(null);
                            updatePersisted({ ...persistedRef.current, tourDone: true });
                          }
                        }}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>
                    {bubbleActions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {bubbleActions.map(action => (
                          <button
                            key={action.label}
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              action.onClick();
                              if (!tour) closeMessage();
                            }}
                          >
                            {action.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
          </div>
          <button
            ref={dockButtonRef}
            type="button"
            className="grid size-[44px] place-items-center rounded-full border-2 border-line bg-white shadow-lip min-[640px]:size-14 lg:size-[72px]"
            aria-label="Pip, your guide"
            aria-expanded={menuOpen || message !== null || tourStep !== null}
            onClick={() => {
              if (message || tourStep !== null) {
                closeMessage();
                if (tourStep !== null) {
                  setTourStep(null);
                  updatePersisted({ ...persistedRef.current, tourDone: true });
                }
              } else {
                openMenu();
              }
            }}
          >
            <span className="block w-full">
              <Pip size={66} mood={tourStep !== null ? 'curious' : (message?.mood ?? 'idle')} lookAt={lookAt} className="h-auto w-full" />
            </span>
          </button>
        </div>
      </div>
    </PipContext.Provider>
  );
}
