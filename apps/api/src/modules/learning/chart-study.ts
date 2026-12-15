import { createHash, randomUUID } from 'node:crypto';
import Decimal from 'decimal.js';
import { chartConcepts, chartLessonSchema, chartTask, type ChartCheck, type ChartFeedback, type ChartLesson, type ChartTask } from '@fledge/contracts';
import { chartExtrema, observedPercentageChange } from '@fledge/simulation-core';
import { ApiError } from '../../platform/errors';
import type { MarketHistory } from '../market/adapters';

const invalid = () => new ApiError(400, 'LEARNING_CHOICE_INVALID', 'Choose an observation or answer from this activity.');
type Lesson = { history: MarketHistory; candles: boolean; lesson: ChartLesson; until: number; gap: number; fingerprint: string };
const timeLabel = (seconds: number) => seconds % 86400 === 0 ? `${seconds / 86400}d` : seconds % 3600 === 0 ? `${seconds / 3600}h` : `${seconds / 60} min`;
const reduced = (v: string) => new Decimal(v).toSignificantDigits(6).toFixed();

export function chartNotebookItem(itemId: string, contentVersion: string) {
  if (contentVersion !== 'chart-learning-v1' || !itemId.startsWith('chart-')) return null;
  const task = chartTask.safeParse(itemId.slice(6));
  if (!task.success) return null;
  return { itemId, contentVersion, title: `Reading charts · ${task.data}`, authoredNote: chartConcepts[task.data],
    sources: [{ label: 'CoinGecko market data documentation', url: 'https://docs.coingecko.com/' }], missionId: 'chart-learning', cardId: itemId };
}

// The history response itself issues a handle. Grading never fetches a second window or accepts caller-supplied prices.
export class ChartStudies {
  private readonly issued = new Map<string, Lesson>();
  constructor(private readonly now = Date.now) {}

  open(history: MarketHistory, candles: boolean) {
    const { window, points } = history;
    if (!window || !points.length || points.length > 1000 || (candles && window.basis === 'sample') || history.instrumentId.endsWith('-xstock')) return;
    const step = window.intervalSeconds * 1000;
    if (points.some((p, i) => {
      const at = Date.parse(p.at), delta = i ? at - Date.parse(points[i - 1]!.at) : step;
      return !Number.isFinite(at) || delta <= 0 || at > Date.parse(history.retrievedAt) || (window.basis !== 'sample' &&
        (delta % step !== 0 || !p.open || !p.high || !p.low));
    })) return;
    // The cache returns isolated copies. Match the complete window, including all
    // decimals, source metadata, retrieval time and the requested rendering.
    const fingerprint = createHash('sha256').update(JSON.stringify([candles, history])).digest('hex');
    const now = this.now();
    for (const [key, item] of this.issued) {
      if (item.until <= now) this.issued.delete(key);
      else if (item.fingerprint === fingerprint) return structuredClone(item.lesson);
    }
    const count = points.filter(p => Date.parse(p.at) + (window.basis === 'candle-start' ? step : 0) <= Date.parse(history.retrievedAt)).length;
    if (!count) return;
    const eligible = points.slice(0, count);
    const gap = eligible.findIndex((p, i) => i > 0 && Date.parse(p.at) - Date.parse(eligible[i - 1]!.at) > step * (window.basis === 'sample' ? 1.5 : 1));
    const tasks: ChartLesson['tasks'] = [];
    const add = (id: ChartTask, title: string, prompt: string, hint: string, picks = 0, options: string[] = []) => tasks.push({ id, title, prompt, hint, picks, options });
    const price = window.basis === 'sample' ? 'sampled price' : 'closing price';
    if (count >= 2) add('peak', 'Find the high', `Which observation has the highest ${candles ? 'candle high' : price} shown?`,
      candles ? 'Compare the upper tips of the candles, including the thin lines.' : 'Look near the top of the line. Compare exact prices if they look equal.', 1);
    if (count >= 2) add('low', 'Find the low', `Which observation has the lowest ${candles ? 'candle low' : price} shown?`,
      candles ? 'Compare the lower tips, including any thin lines.' : 'Look at the lowest part of the line. Compare exact prices for close calls.', 1);
    if (eligible.some((p, i) => i && new Decimal(p.price).lt(eligible[i - 1]!.price))) add('decline', 'Find a decline', `Choose an earlier ${price}, then a later one that is lower.`, 'Compare the two USD values in time order. You can use any two points.', 2);
    if (candles) add('candle', 'Read a candle', `Select a completed candle. Which part joins the opening and closing prices?`,
      'The thick part shows where the interval began and ended. Thin lines reach the extremes.', 1, ['The top wick', 'The body', 'The bottom wick']);
    if (candles && window.basis === 'candle-start' && count >= 2 && eligible.every(p => p.volume !== undefined)) {
      add('volume', 'Compare volume', 'Which completed interval had the most trading by USD value?', 'Compare the short bars at the bottom. A taller bar represents more dollar value exchanged.', 1);
    }
    add('gap', 'Spot a gap', gap === -1 ? 'Teaching example: a price was observed at 10:00 and 12:00. No reading was saved at 11:00. What can we say about 11:00?' : `Look between observations ${gap} and ${gap + 1}. What does the gap tell us?`,
      'What did the provider actually report?', 0, ['The price fell to zero.', 'The price stayed at the previous reading.', 'The missing price is unknown.']);
    const interval = timeLabel(window.intervalSeconds);
    const period = ['1', '7', '30', '90', '365'].includes(window.range) ? `${window.range}d` : window.range;
    add('period', 'Read the timeframe', `The requested view is ${period}. ${window.basis === 'sample' ? 'Samples are roughly' : 'Each candle covers'} ${interval}${window.basis === 'sample' ? ' apart' : ''}. What does the range button control?`,
      'The lookback tells you how far back to look. Resolution describes each interval.', 0, ['How far back the chart looks', 'How long one observation lasts', 'How long the price will hold']);
    if (count >= 3) add('reveal', 'Look, then reveal', 'Only the earlier part is visible. What can it establish about the next price?', 'Evidence about the past is different from a guarantee.', 0,
      ['The last direction must continue.', 'The next price is uncertain.', 'The next move must reverse.']);
    const lesson = chartLessonSchema.parse({ ticket: randomUUID(), count, tasks });
    while (this.issued.size >= 96) this.issued.delete(this.issued.keys().next().value!);
    this.issued.set(lesson.ticket, { lesson: structuredClone(lesson), history: structuredClone(history), candles, gap, fingerprint, until: now + 1800000 });
    return lesson;
  }

  check(input: ChartCheck): ChartFeedback {
    const item = this.issued.get(input.ticket);
    if (!item || item.until <= this.now()) {
      this.issued.delete(input.ticket);
      throw new ApiError(409, 'CHART_EXPIRED', 'Refresh history to open a new question.');
    }
    const { history, lesson, candles, gap } = item;
    const task = lesson.tasks.find(t => t.id === input.task);
    const points = history.points.slice(0, lesson.count), first = Number(input.first), second = Number(input.second), choice = Number(input.choice);
    if (!task || (task.picks > 0) !== (input.first !== undefined) || (task.picks > 1) !== (input.second !== undefined) ||
      (!!task.options.length !== (input.choice !== undefined)) || first >= points.length || second >= points.length || choice >= task.options.length) throw invalid();
    const a = points[first]!, b = points[second]!;
    const result = (correct: boolean, feedback: string, ...highlights: number[]): ChartFeedback => ({ correct, feedback, highlights, xpAwarded: 0 });
    switch (task.id) {
      case 'peak': case 'low': case 'volume': {
        const volume = task.id === 'volume';
        const low = task.id === 'low';
        const field = volume ? 'volume' : candles ? low ? 'low' : 'high' : 'price';
        const extremes = field === 'volume' ? chartExtrema(points.map(p => ({ ...p, price: p.volume! }))) : chartExtrema(points, field);
        const matches = low ? extremes.low : extremes.high;
        const correct = matches.includes(first), index = correct ? first : matches[0]!;
        const unit = volume ? 'USD traded' : 'USD per unit';
        const note = volume ? 'This is traded value for one interval, not token count, unique traders, rolling 24-hour volume or liquidity. Liquidity concerns how easily a trade can happen without moving the price much.' : candles ? `The ${low ? 'bottom' : 'top'} of the candle marks the ${low ? 'low' : 'high'}. The close can differ.` : 'This compares only the displayed observations. It cannot establish an unseen price between them.';
        return result(correct, `${correct ? 'That matches.' : `You chose ${a[field]} ${unit}.`} Observation ${index + 1} reached ${points[index]![field]} ${unit}. ${matches.length > 1 ? 'All exact ties count. ' : ''}${note}`, index);
      }
      case 'decline': {
        if (second <= first) return result(false, 'Choose a later time for the second price. A decline needs a start and an end.');
        const move = observedPercentageChange(a.price, b.price);
        const decline = new Decimal(move.absoluteUsd).lt(0);
        return result(decline, `${decline ? 'You found a decline.' : 'The later price isn’t lower.'} $${a.price} → $${b.price}. Change: ${move.absoluteUsd} USD, or about ${reduced(move.percent)}%. Divide the difference by the starting price and multiply by 100. This alone predicts neither recovery nor a further fall.`, first, second);
      }
      case 'candle': {
        const step = history.window!.intervalSeconds * 1000, start = Date.parse(a.at) - (history.window!.basis === 'candle-end' ? step : 0);
        return result(choice === 1, `The body connects the open ($${a.open}) and close ($${a.price}). Wicks extend to the high ($${a.high}) and low ($${a.low}); either wick may have no length. Circle: close. Interval ${new Date(start).toISOString()} to ${new Date(start + step).toISOString()}.`, first);
      }
      case 'gap': return result(choice === 2, 'Missing means unknown. A line break is not evidence of zero, a flat price or what caused the gap.', ...(gap === -1 ? [] : [gap - 1, gap]));
      case 'period': {
        const samples = history.window!.basis === 'sample';
        const price = samples ? 'sample' : 'close';
        const windows = [1, 7, 30].flatMap(days => {
          const start = points.find(p => Date.parse(p.at) >= Date.parse(points.at(-1)!.at) - days * 86400000);
          if (!start || start === points.at(-1) || Date.parse(points.at(-1)!.at) - Date.parse(start.at) < days * 86400000 - history.window!.intervalSeconds * 1000) return [];
          return [`${days}d (from observation ${points.indexOf(start) + 1}): ${reduced(observedPercentageChange(start.price, points.at(-1)!.price).percent)}%`];
        });
        return result(choice === 0, `Range is the lookback. Resolution is ${samples ? 'approximate sample spacing' : 'candle duration'}. ${windows.length ? `Using only this chart, first to last ${price} within each available window: ${windows.join('; ')}.` : 'Try a longer range to see more of the past.'} A different starting point can change the comparison. None is a current practice quote.`);
      }
      case 'reveal': {
        const cut = Math.ceil(points.length / 2);
        return result(choice === 1, `The next observation was $${points[cut]!.price}, after $${points[cut - 1]!.price}. Seeing the earlier part could not guarantee either direction. A correct guess would not demonstrate investing skill.`, cut);
      }
    }
  }
}
