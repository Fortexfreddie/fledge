import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { lessonSummaries } from '../lib/content';
import { useMarketCatalog } from '../lib/useMarketData';
import { Icon } from '../components/Icon';
import { useLearning } from '../components/LearningProvider';
import { LessonCard } from '../components/LessonCard';
import { ChartSkeleton, MarketView } from '../components/MarketView';
import { MarketWatch } from '../components/MarketWatch';
import { PracticePortfolio } from '../components/PracticePortfolio';
import { ReflectionForm } from '../components/ReflectionForm';
import { ButtonLink, Card, EmptyOrError, Eyebrow, Skeleton } from '../components/ui';

function NotebookCard({
  prefillToken,
  prefillText
}: {
  prefillToken: number;
  prefillText: string;
}) {
  return (
    <div id="tour-notebook">
    <Card className="p-7 sm:p-8">
      <div className="flex flex-wrap items-start gap-6">
        <div className="min-w-0 flex-1 basis-48">
          <Eyebrow>Notice something?</Eyebrow>
          <h2 className="mt-1 text-heading">Keep a thought for later.</h2>
          <p className="mt-2 max-w-xs text-caption font-bold text-ink-soft">
            Your questions are part of the learning. Saved only in this browser.
          </p>
        </div>
        <div className="min-w-[min(100%,16rem)] flex-[1.4]">
          <ReflectionForm
            prompt="What would you like to understand about this asset?"
            prefillToken={prefillToken}
            prefillText={prefillText}
          />
        </div>
      </div>
    </Card>
    </div>
  );
}

function MarketViewSkeleton() {
  return (
    <Card className="p-4 [container-type:inline-size] sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-title">Your market view</h2>
        <Skeleton className="h-9 w-60 max-w-full" />
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Skeleton className="size-13 shrink-0 rounded-full" />
        <Skeleton className="h-5 w-24" />
        <Skeleton className="ml-auto h-9 w-44" />
      </div>
      <Skeleton className="mt-3 h-4 w-2/3" />
      <Skeleton className="mt-3 h-9 w-36" />
      <ChartSkeleton />
    </Card>
  );
}

export function Home() {
  const catalog = useMarketCatalog();
  const { state } = useLearning();
  const [search, setSearch] = useSearchParams();
  const selectedId = search.get('asset') ?? 'bitcoin';
  const chart = useRef<HTMLDivElement>(null);
  const [prefill, setPrefill] = useState({ token: 0, text: '' });
  const sidebar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sidebar.current!;
    const measure = () => el.toggleAttribute('data-fits', el.offsetHeight + 48 <= window.innerHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, []);

  const instruments = catalog.data?.instruments ?? [];
  const selected = instruments.find(instrument => instrument.id === selectedId) ?? instruments[0];
  const nextLesson = lessonSummaries.find(lesson => !state.completedLessonIds.includes(lesson.id)) ?? lessonSummaries[0];
  const completed = state.completedLessonIds.length;

  function askWhy(question: string) {
    setPrefill(current => ({ token: current.token + 1, text: question }));
  }

  useEffect(() => {
    const focusNotebook = () => {
      const area = document.querySelector('#tour-notebook textarea');
      area?.scrollIntoView({ block: 'center' });
      if (area instanceof HTMLTextAreaElement) area.focus();
    };
    window.addEventListener('pip:focus-notebook', focusNotebook);
    return () => window.removeEventListener('pip:focus-notebook', focusNotebook);
  }, []);

  return (
    <>
      <section className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-80">
          <Eyebrow>Your workspace</Eyebrow>
          <h1 className="mt-1 text-4xl leading-10 min-[640px]:text-hero" style={{ textWrap: 'balance' }}>
            Markets, <span className="text-brand-text">with context.</span>
          </h1>
          <p
            className="mt-1 text-body text-ink-soft"
            style={{ maxWidth: '52ch', textWrap: 'balance' }}
          >
            Explore the market. Understand the numbers. Make room for your own questions.
          </p>
        </div>
        <ButtonLink to="/learn" className="mb-1 shrink-0">
          Explore the lessons
          <Icon name="arrow" size={18} />
        </ButtonLink>
      </section>

      <div className="mt-4 grid items-start gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <div ref={chart} tabIndex={-1} aria-label={selected ? `${selected.name} market view` : 'Market view'} role="region">
          {selected && catalog.error && <p role="status">Previous catalog · refresh failed. <button type="button" className="btn btn-secondary btn-sm" onClick={catalog.retry}>Retry</button></p>}
          {selected ? (
            <MarketView key={selected.id} instrument={selected} onAskWhy={askWhy} />
          ) : catalog.status === 'error' ? (
            <Card className="p-6">
              <EmptyOrError
                title="Markets are taking a breather."
                message="We couldn’t reach the market service. Your practice portfolio is safe."
                retry={catalog.retry}
              />
            </Card>
          ) : catalog.status === 'ready' ? (
            <Card className="p-6"><h2 className="text-title">No assets are available</h2><p className="mt-2 text-body text-ink-soft">The market service returned an empty catalog. Your notebook and lessons are still available.</p></Card>
          ) : (
            <MarketViewSkeleton />
          )}
          </div>
          <NotebookCard prefillToken={prefill.token} prefillText={prefill.text} />
        </div>

        <div ref={sidebar} className="min-w-0 space-y-6 lg:data-[fits]:sticky lg:data-[fits]:top-[20px]" id="tour-portfolio">
          <PracticePortfolio />
          {nextLesson && <LessonCard lesson={nextLesson} completed={completed} total={lessonSummaries.length} />}
        </div>
      </div>

      {catalog.status === 'ready' && (
        <MarketWatch
          instruments={instruments}
          attribution={catalog.data!.attribution}
          selectedId={selected?.id ?? ''}
          onSelect={id => {
            if (selected?.id !== id) setSearch({ asset: id });
            chart.current?.focus({ preventScroll: true });
            chart.current?.scrollIntoView({ block: 'start' });
            const target = instruments.find(item => item.id === id);
            if (target) window.dispatchEvent(new CustomEvent('pip:asset-selected', { detail: { asset: target.name } }));
          }}
          className="mt-8"
        />
      )}
      {catalog.status === 'loading' && (
        <Card className="mt-8 p-6" aria-hidden="true">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="mt-4 h-16 w-full" />
          <Skeleton className="mt-2 h-16 w-full" />
        </Card>
      )}
      {catalog.status === 'error' && (
        <Card className="mt-8 p-6">
          <EmptyOrError
            title="Market watch needs a moment."
            message="The asset list didn’t arrive. You can still explore your notebook and lessons."
            retry={catalog.retry}
          />
        </Card>
      )}
    </>
  );
}
