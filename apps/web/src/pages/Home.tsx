import { useState } from 'react';
import { lessons } from '../lib/content';
import { useMarketCatalog } from '../lib/useMarketData';
import { Icon } from '../components/Icon';
import { useLearning } from '../components/LearningProvider';
import { LessonCard } from '../components/LessonCard';
import { MarketView } from '../components/MarketView';
import { MarketWatch } from '../components/MarketWatch';
import { Pip } from '../components/Pip';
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
    <Card className="p-7 sm:p-8">
      <div className="flex flex-wrap items-start gap-6">
        <div className="min-w-48 flex-1">
          <Eyebrow>Notice something?</Eyebrow>
          <h2 className="mt-1 text-heading">Keep a thought for later.</h2>
          <p className="mt-2 max-w-xs text-caption font-bold text-ink-soft">
            Your questions are part of the learning. Saved only in this browser.
          </p>
        </div>
        <div className="min-w-64 flex-[1.4]">
          <ReflectionForm
            prompt="What would you like to understand about this asset?"
            prefillToken={prefillToken}
            prefillText={prefillText}
          />
        </div>
      </div>
    </Card>
  );
}

function MarketViewSkeleton() {
  return (
    <Card className="p-7 sm:p-8" aria-hidden="true">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-9 w-56" />
      </div>
      <div className="mt-5 flex items-center gap-3">
        <Skeleton className="size-13 rounded-full" />
        <div className="flex-1">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="mt-2 h-3 w-16" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      <Skeleton className="mt-6 h-64 w-full" />
    </Card>
  );
}

export function Home() {
  const catalog = useMarketCatalog();
  const { state } = useLearning();
  const [selectedId, setSelectedId] = useState('bitcoin');
  const [prefill, setPrefill] = useState({ token: 0, text: '' });

  const instruments = catalog.data?.instruments ?? [];
  const selected = instruments.find(instrument => instrument.id === selectedId) ?? instruments[0];
  const nextLesson = lessons.find(lesson => !state.completedLessonIds.includes(lesson.id)) ?? lessons[0];
  const completed = state.completedLessonIds.length;

  function askWhy(question: string) {
    setPrefill(current => ({ token: current.token + 1, text: question }));
  }

  return (
    <>
      <section className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex-1">
          <Eyebrow>Your workspace</Eyebrow>
          <h1 className="mt-2 text-display">
            Markets, <span className="text-brand-text">with context.</span>
          </h1>
          <p className="mt-4 max-w-xl text-body text-ink-soft">
            Explore the market. Understand the numbers. Make room for your own questions.
          </p>
          <ButtonLink to="/learn" className="mt-8">
            Explore the lessons
            <Icon name="arrow" size={18} />
          </ButtonLink>
        </div>
        <div className="flex items-end gap-3">
          <Pip size={132} className="hidden shrink-0 sm:block" />
          <Pip size={76} className="shrink-0 sm:hidden" />
          <div className="card relative max-w-68 px-5 py-4">
            <span
              className="absolute -left-2 bottom-6 size-4 rotate-45 border-b-2 border-l-2 border-line bg-white"
              aria-hidden="true"
            />
            <p className="text-caption font-extrabold leading-relaxed">
              Pick an asset, then ask what you wonder. There are no wrong questions.
            </p>
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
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
          ) : (
            <MarketViewSkeleton />
          )}
          <NotebookCard prefillToken={prefill.token} prefillText={prefill.text} />
        </div>

        <div className="space-y-6">
          <PracticePortfolio />
          {nextLesson && <LessonCard lesson={nextLesson} completed={completed} total={lessons.length} />}
        </div>
      </div>

      {catalog.status === 'ready' && (
        <MarketWatch
          instruments={instruments}
          selectedId={selected?.id ?? ''}
          onSelect={setSelectedId}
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
