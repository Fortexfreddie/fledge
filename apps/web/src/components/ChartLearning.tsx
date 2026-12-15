import { useEffect, useMemo, useRef, useState } from 'react';
import { chartConcepts, chartFeedbackSchema, type ChartLesson, type ChartFeedback } from '@fledge/contracts';
import { requestJson } from '../lib/api';
import { formatMarketDate, type CatalogInstrument, type MarketHistory } from '../lib/market';
import { intervalName } from '../lib/marketView';
import { useLearningCommand } from './CourseProvider';
import { CommandError } from './CourseControls';
import { PriceChart } from './PriceChart';
import { Button, ButtonLink, Eyebrow, cx } from './ui';
import { Credit } from './PracticeDetails';
import { SaveIdea, useNotebook } from './CourseNotebook';
import { HistoryTable } from './HistoryTable';

type Props = { history: MarketHistory; instrument: CatalogInstrument; candles: boolean; lesson: ChartLesson; close: () => void; refresh: () => void };
export function ChartLearning(props: Props) {
  const { lesson, close } = props;
  const [index, setIndex] = useState(0);
  const menu = useRef<HTMLSelectElement>(null);
  useEffect(() => { menu.current?.focus(); }, []);
  return <section className="mt-3 min-w-0 border-t-2 border-line pt-3" aria-label="Chart learning" onKeyDown={e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
  }}>
    <div className="flex flex-wrap items-center justify-between gap-2"><Eyebrow tone="learn">Explore · No XP</Eyebrow><Button variant="ghost" size="sm" onClick={close}>Exit learning mode</Button></div>
    <label className="block text-caption font-extrabold">Chart question
      <select className="field mt-1 w-full min-w-0" ref={menu} value={index} onChange={e => setIndex(Number(e.target.value))}>
        {lesson.tasks.map((t, i) => <option key={t.id} value={i}>{t.title}</option>)}
      </select>
    </label>
    <Task key={index} {...props} task={lesson.tasks[index]!} next={index < lesson.tasks.length - 1 ? () => { setIndex(index + 1); menu.current?.focus(); } : close} />
  </section>;
}

function Task({ history, instrument, candles, lesson, task, next, refresh }: Props & { task: ChartLesson['tasks'][number]; next: () => void }) {
  const { symbol } = instrument;
  const [picks, setPicks] = useState<number[]>([]);
  const [choice, setChoice] = useState<number>();
  const [result, setResult] = useState<ChartFeedback>();
  const [hint, setHint] = useState(false);
  const book = useNotebook(!!result);
  const { run, busy, locked, failure, clear } = useLearningCommand('public');
  const message = useRef<HTMLDivElement>(null);
  const chart = useRef<HTMLDivElement>(null);
  useEffect(() => { if (result) message.current?.focus(); }, [result]);
  const window = history.window!, token = window.basis === 'candle-start';
  const count = task.id === 'reveal' && !result ? Math.ceil(lesson.count / 2) : lesson.count;
  const points = useMemo(() => history.points.slice(0, count), [history, count]);
  const selected = picks.at(-1), index = result?.highlights[0];
  function select(i: number, slot?: number) {
    if (locked || result || !task.picks) return;
    const current = slot ?? (picks.length < task.picks ? picks.length : task.picks - 1);
    const updated = [...picks]; updated[current] = i; setPicks(updated);
  }
  function submit() {
    const params = new URLSearchParams({ task: task.id, ticket: lesson.ticket });
    if (picks[0] != null) params.set('first', String(picks[0]));
    if (picks[1] != null) params.set('second', String(picks[1]));
    if (choice != null) params.set('choice', String(choice));
    void run(signal => requestJson(`/api/v1/learning/market/chart/check?${params}`, raw => chartFeedbackSchema.parse(raw), { public: true, signal, status: 200 }), setResult);
  }
  const value = (i: number) => {
    const p = points[i]!;
    return `${i + 1}. ${p.at.replace('T', ' ').replace('Z', ' UTC')} · ${task.id === 'volume' ? `Volume $${p.volume}` : candles && task.id === 'peak' ? `High $${p.high}` : candles && task.id === 'low' ? `Low $${p.low}` : `$${p.price}`}`;
  };
  return <div className="space-y-3 text-caption text-ink-soft">
    <h3 className="mt-4 text-body font-extrabold text-ink">{task.prompt}</h3>
    <p>{symbol} · USD · {points.length} {window.basis === 'sample' ? 'historical samples' : 'completed intervals'} · {intervalName(window.intervalSeconds)} {window.basis === 'sample' ? 'approx. spacing' : token ? 'from each timestamp' : 'ending at each timestamp'}. {lesson.count < history.points.length && 'Forming candle omitted.'}</p>
    <p>{formatMarketDate(points[0]!.at)} – {formatMarketDate(points.at(-1)!.at)}. {token ? 'Most-liquid Solana pool history. The pool can change.' : 'Coin-wide history.'} This question uses fixed history, separate from the practice price.</p>
    <div ref={chart}>
      <PriceChart points={points} symbol={symbol} variant={candles ? 'candles' : 'line'} intervalMs={window.intervalSeconds * 1000} retrievedAt={token ? history.retrievedAt : undefined}
        onSelectPoint={task.picks && !result ? select : undefined} marker={selected !== undefined ? points[selected]?.at : undefined}
        highlight={!result ? undefined : { indices: result.highlights, field: task.id === 'volume' ? 'volume' : task.id === 'peak' && candles ? 'high' : task.id === 'low' && candles ? 'low' : 'price' }} />
    </div>
    <Credit />
    <HistoryTable key={count} instrument={instrument} period="Question window" history={{ ...history, points, coverage: { ...history.coverage, from: points[0]!.at, to: points.at(-1)!.at } }} />
    <fieldset disabled={locked || !!result} className="min-w-0 space-y-2">
      {Array.from({ length: task.picks }, (_, slot) => <label className="block font-extrabold" key={slot}>
        {task.picks === 1 ? 'Selected observation' : slot ? 'Ending observation' : 'Starting observation'}
        <select className="field mt-1 block w-full min-w-0" value={picks[slot] ?? ''} disabled={slot > 0 && !picks.length} onChange={e => select(Number(e.target.value), slot)}>
          <option value="" disabled>Choose here or on the chart</option>{points.map((p, i) => <option key={p.at} value={i}>{value(i)}</option>)}
        </select>
        {picks[slot] !== undefined && <span className="num mt-2 block">{value(picks[slot]!)}</span>}
      </label>)}
      {task.options.map((text, i) => <label key={text} className={cx('flex min-h-11 items-center gap-3 rounded-control border-2 px-3 py-2 font-bold', choice === i ? 'border-learn bg-learn-tint' : 'border-line')}>
        <input type="radio" name="chart-answer" checked={choice === i} onChange={() => setChoice(i)} />{text}
      </label>)}
    </fieldset>
    <div className="scroll-mb-32 space-y-2" tabIndex={-1} ref={message}>
      <div role="status" className="font-bold">{busy ? 'Checking…' : result ? <><p className="text-body text-ink">{result.correct ? 'That’s right' : 'Look again'}</p>{result.feedback}
        {index !== undefined && <p className="mt-2">Circled: {result.highlights.map(i => `observation ${i + 1}`).join(' and ')}.</p>}</> : hint ? task.hint : ''}</div>
      <CommandError failure={failure} />
      {failure?.code === 'CHART_EXPIRED' ? <Button onClick={refresh}>Reload chart history</Button> : !result ? <div className="flex flex-wrap gap-2">
        <Button disabled={locked || picks.length !== task.picks || (!!task.options.length && choice === undefined)} onClick={submit}>Check answer</Button>
        <Button variant="ghost" onClick={() => setHint(true)}>Hint</Button>
        {!!picks.length && <Button disabled={locked} variant="ghost" onClick={() => setPicks([])}>Clear selection</Button>}
      </div> : <div className="flex flex-wrap gap-2">
        {!result.correct && <Button variant="secondary" onClick={() => { setResult(undefined); setChoice(undefined); setPicks([]); clear(); chart.current?.querySelector<HTMLElement>('[data-plot]')?.focus(); }}>Try again</Button>}
        <Button onClick={next}>Continue</Button>
        <ButtonLink variant="ghost" to="/learn/portfolio">Compare with a portfolio</ButtonLink>
      </div>}
      {result && <SaveIdea card={{ id: `chart-${task.id}`, title: task.title, note: chartConcepts[task.id] }} version="chart-learning-v1" book={book} />}
    </div>
  </div>;
}
