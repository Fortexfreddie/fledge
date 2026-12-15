import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { MarketHistoryPoint } from '../lib/market';
import { historyGeometry, timeTicks } from '../lib/chart';
import { observedChange, readablePrice, scaledPrice } from '../lib/marketNumbers';
import { formatPercent, intervalName } from '../lib/marketView';
import { Icon } from './Icon';

type Plot = NonNullable<ReturnType<typeof historyGeometry>>;
const when = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/** Static layers have no dependency on the cursor. All coordinates are CSS pixels. */
const Series = memo(function Series({ plot, points, candles, volume, marker }: {
  plot: Plot; points: MarketHistoryPoint[]; candles: boolean; volume: boolean; marker?: string;
}) {
  const { x, y, left, right, bottom, height, width, candleWidth: bar, vertical } = plot;
  const down = scaledPrice(points.at(-1)!.price) < scaledPrice(points[0]!.price);
  const maxVolume = volume ? Math.max(...points.map(p => Number(p.volume ?? 0))) : 0;
  const ticks = timeTicks(plot);
  return <>
    {plot.levels.map(level => <g key={level.y}>
      <line x1={left} x2={right} y1={level.y} y2={level.y} strokeDasharray="4 5" className="stroke-line-strong" />
      <text className="fill-ink-soft" x={width - 1} y={level.y + 4} textAnchor="end">{level.label}</text>
    </g>)}
    {ticks.map(({ x: px, label }, i) => <text key={px} x={px} y={height - 5} textAnchor={ticks.length === 1 ? 'middle' : !i ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'} className="fill-ink-soft">{label}</text>)}
    <text x={width - 1} y={height - 5} textAnchor="end" className="fill-ink-muted">UTC</text>
    {candles ? points.map((p, i) => {
      const px = x[i]!, close = y[i]!, open = vertical(p.open!);
      const difference = scaledPrice(p.price) - scaledPrice(p.open!);
      const up = difference > 0n;
      const body = Math.abs(open - close);
      const weight = Math.min(1.2, bar * .5);
      return <g key={p.at} className={`price-candle ${up ? 'text-gain' : difference === 0n ? 'text-ink-soft' : 'text-loss'}`} stroke="currentColor" strokeWidth={weight}>
        <line x1={px} x2={px} y1={vertical(p.high!)} y2={vertical(p.low!)} />
        {body < 1 ? <line x1={px - bar / 2} x2={px + bar / 2} y1={(open + close) / 2} y2={(open + close) / 2} strokeWidth={1.5} />
          : <rect x={px - bar / 2} y={Math.min(open, close)} width={bar} height={body} fill={up ? 'white' : 'currentColor'} />}
        {volume && p.volume !== undefined && maxVolume > 0 && <rect x={px - bar / 2} y={bottom + 48 - Number(p.volume) / maxVolume * 36}
          width={bar} height={Number(p.volume) / maxVolume * 36} className="fill-ink-muted" opacity={.65} stroke="none" />}
      </g>;
    }) : plot.segments.map(run => {
      const first = plot.horizontal(run[0]!.at), last = plot.horizontal(run.at(-1)!.at);
      const d = run.map((p, i) => `${i ? 'L' : 'M'}${plot.horizontal(p.at).toFixed(2)},${vertical(p.price).toFixed(2)}`).join(' ');
      return <g key={run[0]!.at}>
        {run.length > 1 && <>
          <path d={`${d} L${last},${bottom} H${first}Z`} className={down ? 'fill-loss-tint' : 'fill-brand-tint'} opacity=".65" />
          <path d={d} fill="none" className={down ? 'stroke-loss' : 'stroke-gain'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>}
        {(run.length === 1 || run.at(-1) === points.at(-1)) && <circle cx={last} cy={vertical(run.at(-1)!.price)} r={4} stroke="white" strokeWidth="1.5" className={down ? 'fill-loss' : 'fill-gain'} />}
      </g>;
    })}
    {volume && <text x={width - 1} y={bottom + 36} textAnchor="end" className="fill-ink-soft">Vol $</text>}
    {marker && <circle cx={plot.horizontal(marker)} cy={vertical(points.find(p => p.at === marker)!.price)} r="5" fill="white" strokeWidth="2" className="stroke-learn-text" />}
  </>;
});

interface ChartProps {
  onSelectPoint?: (index: number) => void;
  highlight?: { indices: number[]; field: 'high' | 'low' | 'price' | 'volume' };
  points: MarketHistoryPoint[]; symbol: string; intervalMs?: number; className?: string; guide?: boolean;
  variant?: 'line' | 'candles'; expanded?: boolean; marker?: string; compact?: boolean; retrievedAt?: string;
}

export const PriceChart = memo(function PriceChart({ points, symbol, intervalMs, className = '', guide, variant, expanded, marker, compact, retrievedAt, onSelectPoint, highlight }: ChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; initial: number | null } | null>(null);
  const [width, setWidth] = useState(320);
  const [pin, setPin] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const described = useId();
  const inspected = useRef(false);
  useLayoutEffect(() => {
    const element = wrap.current!;
    const resize = () => setWidth(Math.max(1, Math.floor(element.getBoundingClientRect().width)));
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const candles = variant === 'candles';
  const volume = useMemo(() => candles && points.some(p => p.volume !== undefined), [candles, points]);
  const height = Math.round(expanded ? Math.min(530, Math.max(310, width * .48)) : compact ? 198 : Math.min(288, Math.max(210, width * .38)));
  const plot = useMemo(() => historyGeometry(points, candles, {
    width, height, left: 10, right: width - (width < 300 ? 88 : 102), top: 10, bottom: height - (volume ? 76 : 28)
  }, intervalMs), [points, candles, width, height, volume, intervalMs]);
  const index = Math.min(pin ?? hover ?? points.length - 1, points.length - 1);
  const point = points[index];
  const active = pin !== null || hover !== null;
  const clear = () => { gesture.current = null; setPin(null); setHover(null); };
  const inspect = (i: number, lock = true) => {
    if (!inspected.current) {
      inspected.current = true;
      window.dispatchEvent(new CustomEvent('chart-scrubbed'));
    }
    if (lock) { setPin(i); setHover(null); } else setHover(i);
  };
  const locate = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return plot!.nearest((e.clientX - rect.left) * width / rect.width);
  };
  function keyDown(e: KeyboardEvent) {
    if (onSelectPoint && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelectPoint(index); inspect(index); return; }
    const stride = e.shiftKey ? 10 : 1;
    const positions: Record<string, number> = { Home: 0, End: points.length - 1, ArrowLeft: index - stride, ArrowRight: index + stride,
      ArrowUp: index + stride, ArrowDown: index - stride, PageDown: index - 10, PageUp: index + 10 };
    if (e.key === 'Escape' && active) { e.preventDefault(); clear(); }
    if (Object.hasOwn(positions, e.key)) { e.preventDefault(); inspect(Math.max(0, Math.min(points.length - 1, positions[e.key]!))); }
  }
  const bar = point?.open !== undefined;
  const interval = `${intervalName((intervalMs ?? 86400000) / 1000)} ${retrievedAt ? 'from' : 'ending'}`;
  function description(p: MarketHistoryPoint) {
    const stamp = `${when.format(Date.parse(p.at))} UTC`;
    return p.open === undefined ? `${stamp}, ${p.price} USD` : `${interval} ${stamp}. Open ${p.open}, high ${p.high}, low ${p.low}, close ${p.price} USD. Volume ${p.volume ?? 'unavailable'} USD.`;
  }
  const partial = !!(bar && retrievedAt && intervalMs && Date.parse(point.at) + intervalMs > Date.parse(retrievedAt));
  const change = point && bar ? observedChange(point.open!, point.price) : null;
  const controls = 'grid min-h-[44px] min-w-[44px] place-items-center rounded-chip border-2 border-line bg-white text-brand-text transition-colors hover:bg-brand-tint disabled:text-ink-muted';
  return <div ref={wrap} className={`min-w-0 text-caption [overflow-wrap:anywhere] ${className}`}>
    {!plot || !point ? <p role="status" className="rounded-control bg-surface p-5 text-ink-soft">{points.length ? 'This series cannot be plotted accurately.' : 'No observations in this period. Try another period.'}</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1" data-readout>
        <div className="text-ink-soft">
          <strong className="num mr-2 text-num-table text-ink">{readablePrice(point.price)}</strong>
          {pin !== null ? 'Pinned' : active ? 'Inspecting' : 'Last observed'} · {symbol} {bar && (partial ? 'partial close' : 'close')}
          <p className="num">{bar && `${interval} `}{when.format(Date.parse(point.at))} UTC</p>
        </div>
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Inspect history">
          <button type="button" className={controls} aria-label="Previous observation" disabled={!index} onClick={() => inspect(index - 1)}><Icon name="back" size={16} /></button>
          <button type="button" className={controls} aria-label="Next observation" disabled={index === points.length - 1} onClick={() => inspect(index + 1)}><Icon name="arrow" size={16} /></button>
          <button type="button" className={`${controls} px-2`} disabled={!active} onClick={clear}>Clear</button>
        </div>
      </div>
      {bar && <div className="num mt-2 grid grid-cols-2 gap-x-2 text-ink-soft @lg:grid-cols-3">
        <span>Open {readablePrice(point.open)}</span><span>High {readablePrice(point.high)}</span><span>Low {readablePrice(point.low)}</span>
        <span>Close {readablePrice(point.price)}</span>{retrievedAt && <span>Vol {readablePrice(point.volume)}</span>}
        {change !== null && <span>{change > 0 ? 'Up' : change < 0 ? 'Down' : 'Flat'} {formatPercent(change)} from open</span>}
      </div>}
      <div data-plot tabIndex={0} role="slider" aria-label={`${symbol} historical ${candles ? 'candles' : 'prices'} in USD`}
        aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={(pin ?? points.length - 1) + 1}
        aria-valuetext={description(points[pin ?? points.length - 1] ?? point)} aria-describedby={described}
        className="relative my-2 cursor-crosshair select-none rounded-chip" style={{ touchAction: 'pan-y pinch-zoom' }} onKeyDown={keyDown}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) { gesture.current = null; return; }
          gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, initial: pin };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          const start = gesture.current;
          if (start?.id === e.pointerId) {
            if (Math.abs(e.clientX - start.x) > Math.max(4, Math.abs(e.clientY - start.y))) inspect(locate(e));
          } else if (pin === null && e.pointerType === 'mouse' && !e.buttons) inspect(locate(e), false);
        }}
        onPointerUp={e => {
          const start = gesture.current;
          if (start?.id !== e.pointerId) return;
          gesture.current = null;
          const i = locate(e);
          if (Math.abs(e.clientY - start.y) > Math.max(8, Math.abs(e.clientX - start.x))) setPin(start.initial);
          else if (onSelectPoint) { inspect(i); onSelectPoint(i); }
          else if (i === start.initial && Math.abs(e.clientX - start.x) < 4) clear(); else inspect(i);
        }}
        onLostPointerCapture={() => { gesture.current = null; }}
        onPointerCancel={() => { if (gesture.current) setPin(gesture.current.initial); gesture.current = null; setHover(null); }}
        onPointerLeave={() => setHover(null)}>
        <svg aria-hidden="true" width="100%" height={height} className="num pointer-events-none block text-[12px]">
          <Series plot={plot} points={points} candles={candles} volume={volume} marker={marker} />
          {highlight?.indices.map(i => points[i] && <circle key={i} r="7" strokeWidth="2" className="stroke-learn-text" fill="none" cx={plot.x[i]}
            cy={highlight.field === 'volume' ? plot.bottom + 42 : plot.vertical(points[i]![highlight.field]!)} />)}
          {active && <g className="stroke-learn-text" data-cursor>
            <path d={`M${plot.x[index]} ${plot.top}V${height - 24} M${plot.left} ${plot.y[index]}H${plot.right}`} strokeDasharray="4 4" />
            <circle cx={plot.x[index]} cy={plot.y[index]} r="4.5" strokeWidth="2" fill="white" />
          </g>}
        </svg>
      </div>
      <p id={described} className="text-ink-muted">{onSelectPoint ? 'Tap or click to select. Use arrows, Home or End to inspect, then Enter to select. Check your answer below.' : 'Tap or click to pin. Use arrows to step, Shift for ten, Home or End to skip and Escape to clear.'}</p>
      <span role="status" className="sr-only">{pin !== null && !gesture.current && description(point)}</span>
      {plot.fineScale && <p>Prices are very close. Check exact values for small differences.</p>}
      {plot.segments.length > 1 && <p>{bar ? 'Some candle intervals are missing.' : 'Breaks mark longer intervals between samples. Coverage may be incomplete.'}</p>}
      {guide && <div className="mt-2 space-y-1 rounded-control border-2 border-line bg-surface p-4 text-ink-soft">
        <p>{candles ? 'Wicks show highs and lows. Hollow bodies rise, solid bodies fall. A dash marks a flat or very small change.' : 'The line joins observed prices from left to right. The dot marks the last observation.'}</p>
        <p>Dashed lines are USD reference levels. Inspecting history never changes a practice price.</p>
        {volume && <p>Bars show USD volume in each candle interval. A missing value is not zero.</p>}
      </div>}
    </>}
  </div>;
});
