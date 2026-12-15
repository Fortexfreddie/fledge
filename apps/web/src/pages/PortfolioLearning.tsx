import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import type { LearningAttemptView, LearningCard, StudyMovement } from '@fledge/contracts';
import { BackLink, CommandError, courseLink, CourseHeading, Quiz, ReadStatus, Sources, StartButton } from '../components/CourseControls';
import { useCourse, useLearningCommand, useLearningRead } from '../components/CourseProvider';
import { SaveIdea, useNotebook, NoteEditor } from '../components/CourseNotebook';
import { ReflectionForm } from '../components/ReflectionForm';
import { useLearning } from '../components/LearningProvider';
import { Credit, usd, when } from '../components/PracticeDetails';
import { useSession } from '../components/SessionProvider';
import { PriceChart } from '../components/PriceChart';
import { AllocationBar, Button, ButtonLink, Card, Eyebrow } from '../components/ui';
import { guestStudy, overview } from '../lib/portfolioLearning';
import { attemptAction } from '../lib/learningApi';

const root = '/learn/portfolio';
const utc = (iso: string) => iso.replace('T', ' ').replace(/\.000Z$/, 'Z').replace('Z', ' UTC');

function WeeklyReflection() {
  const { scope } = useCourse();
  const book = useNotebook();
  const title = 'What surprised you, or what would you check next time?';
  if (!scope) return <ReflectionForm className="mt-3" prompt={title} />;
  return book.data ? <><p>{title}</p><p className="text-caption text-ink-soft">One private reflection in your account notebook. Edit it to add this week’s thoughts.</p>
    <NoteEditor itemId="portfolio-reflection" contentVersion="portfolio-learning-v1" title={title} book={book} /></> : <ReadStatus {...book} />;
}
function OpenTopic({ id, title }: { id: string; title: string }) {
  const { scope } = useCourse();
  return scope ? <StartButton secondary input={{ contractVersion: '1', kind: 'practice', cardId: id }}>{title}</StartButton> :
    <ButtonLink variant="secondary" to={`${root}/${id}`}>{title}</ButtonLink>;
}

export function PortfolioLearning() {
  const { topic } = useParams();
  const { session } = useSession();
  const { scope } = useCourse();
  const { state } = useLearning();
  const [reflect, setReflect] = useState(false);
  const load = useCallback((signal: AbortSignal) => overview(scope, signal), [scope]);
  const read = useLearningRead(!topic && (scope || session.status === 'signed-out') ? load : null);
  const { opportunities = [], recap } = read.data ?? {};
  const localIdeas = recap && !scope ? state.reflections.filter(item => item.createdAt >= recap.from && item.createdAt <= recap.to).length : 0;
  if (topic && (session.status === 'signed-out' || topic === 'portfolio-demo' || topic === 'portfolio-example')) return <GuestStudy key={topic} topic={topic} />;
  if (topic) return <BackLink to={root}>Open my portfolio lessons</BackLink>;
  const entries = opportunities.map(item => <div key={item.id} className="py-2">
    <p className="mb-2 text-caption text-ink-soft">{item.personal ? scope ? 'Your saved round' : 'Your round in this browser' : 'Worked example'}</p>
    <OpenTopic {...item} />
  </div>);
  return <div className="mx-auto max-w-3xl [overflow-wrap:anywhere]">
    <BackLink to="/portfolio">Back to Portfolio</BackLink>
    <CourseHeading>Learn from your portfolio</CourseHeading>
    <p className="my-4 text-body text-ink-soft">Explore a saved check or use an example. Nothing here spends practice money or earns XP.</p>
    <Card className="space-y-3 p-5 sm:p-7">
      {opportunities[0]?.personal && entries[0]}
      <div className="space-y-3 rounded-control bg-learn-tint p-4">
        <Eyebrow tone="learn">Recorded Solana prices · 2 minutes</Eyebrow>
        <h2 className="text-title">Why did $100 move less than RAY?</h2>
        <p>Follow two prices, then change how much stays in cash. No account or trades needed.</p>
        <OpenTopic id="portfolio-demo" title="Try the chart example" />
      </div>
      {!opportunities[0]?.personal && entries[0]}
      {entries.length > 1 && <details><summary className="min-h-11 cursor-pointer py-3 font-extrabold text-brand-text">More questions to explore</summary>{entries.slice(1)}</details>}
      <Link className={courseLink} to="/explore/solana">Explore a SOL chart</Link>
      {session.status === 'expired' || session.status === 'unavailable' ? <p role="status">We can’t open private records right now. <Link to="/sign-in" className={courseLink}>Check sign-in</Link></p> : !recap && <ReadStatus {...read} />}
    </Card>
    {recap && <Card className="mt-5 space-y-3 p-5 sm:p-7">
      <h2 className="text-title">Your weekly look back</h2>
      <p className="text-caption text-ink-soft">Last seven days · {utc(recap.from)} to {utc(recap.to)}. Virtual USD. Saved checks only, with gaps. {scope ? 'Private to your account.' : 'Only records saved in this browser.'}</p>
      {recap.facts.map((fact, i) => <p className="text-caption text-ink-soft" key={i}>{fact}</p>)}
      {!!recap.trades.length && <details className="text-caption"><summary className="min-h-11 cursor-pointer py-3 font-extrabold text-brand-text">Trades and my private reasons ({recap.trades.length})</summary>
        <ul>{recap.trades.map((trade, i) => <li key={i} className="border-t-2 border-line py-3"><p className="num font-bold">{trade.description}</p><time dateTime={trade.at}>{utc(trade.at)}</time>
          {trade.reason && <p>My reason: {trade.reason}</p>}</li>)}</ul>
      </details>}
      {(!!recap.trades.length || opportunities.some(o => o.personal)) && <Credit />}
      {!!recap.recent.length && <div className="border-t-2 border-line pt-3"><h3 className="font-extrabold">Recent learning</h3>
        {recap.recent.map(item => <div key={item.attemptId}><Link className={courseLink} to={`/learn/attempts/${item.attemptId}`}>{item.completed ? 'Review' : 'Continue'}: {item.title}</Link></div>)}</div>}
      {!!localIdeas && <p>Ideas and reflections saved in this browser this week: {localIdeas}.</p>}
      <p>Which could change without a trade: the number of units or what they’re worth?</p>
      <OpenTopic id={recap.review} title={opportunities.find(o => o.id === recap.review)?.personal ? 'Review my saved numbers' : 'Review with an example'} />
      <details onToggle={e => { if (e.currentTarget.open) setReflect(true); }}><summary className="min-h-11 cursor-pointer py-3 font-extrabold text-brand-text">Reflect privately (optional)</summary>{reflect && <WeeklyReflection />}</details>
      <div><Link className={courseLink} to="/your-space">Revisit my notebook</Link></div>
    </Card>}
    <Link to="/learn" className={courseLink}>Return to Learn</Link>
  </div>;
}

function Experiment({ movement }: { movement: StudyMovement }) {
  const [index, setIndex] = useState(1);
  const result = movement.alternatives[index]!;
  return <div className="my-4 space-y-3 rounded-control bg-learn-tint p-4">
    <p className="font-extrabold">What if? · Separate $100 example</p>
    <p className="text-caption">Same two prices. Change the amount in {movement.symbol}. This leaves your practice round alone.</p>
    <div className="flex flex-wrap gap-2" role="group" aria-label="Hypothetical amount">{movement.alternatives.map((a, i) => <button key={a.spent} type="button" className={`pill min-h-11 ${i === index ? 'pill-active' : ''}`} aria-pressed={index === i} onClick={() => setIndex(i)}>${a.spent}</button>)}</div>
    <p role="status" className="num font-bold">{usd(result.cash)} cash + {usd(result.value)} in {movement.symbol} = {usd(result.total)}</p>
    <Credit />
  </div>;
}

function PickPrice({ card, answer, hint, locked, feedback, solved, previous }: { card: LearningCard; answer: (id: string) => void; hint: () => void; locked: boolean; feedback?: string | null; solved: boolean; previous?: string | null }) {
  const movement = card.study!.movement!;
  const [selected, setSelected] = useState<number | undefined>(() => {
    const index = movement.points.findIndex(p => p.at === card.question.choices.find(c => c.id === previous)?.text);
    return index < 0 ? undefined : index;
  });
  const option = card.question.choices.find(c => c.text === movement.points[selected ?? -1]?.at);
  return <div className="space-y-3">
    <h2 className="text-title">{card.question.prompt}</h2>
    <p className="text-caption text-ink-soft">{card.study?.kind === 'recorded' ? 'Dec 5 and 6, 2026 · Daily closes, stamped at midnight UTC the next day.' : 'Two saved price updates.'} The line joins the two readings only. It isn’t a practice quote.</p>
    <PriceChart points={movement.points} symbol={movement.symbol} compact onSelectPoint={solved || locked ? undefined : setSelected} marker={selected !== undefined ? movement.points[selected]?.at : undefined} />
    <fieldset disabled={locked || solved}><legend className="font-bold">Select a price · USD per {movement.symbol}</legend>
      {movement.points.map((p, i) => <label key={p.at} className="flex min-h-11 cursor-pointer items-center gap-2 py-2 text-caption"><input type="radio" name="price" checked={selected === i} onChange={() => setSelected(i)} /><span>{utc(p.at)} · <b className="num">${p.price}</b></span></label>)}
    </fieldset>
    {!solved && <><p role="status">{feedback}</p><Button disabled={!option || locked} onClick={() => option && answer(option.id)}>Check answer</Button> <Button variant="ghost" disabled={locked} onClick={hint}>Hint</Button></>}
  </div>;
}

type Guest = Awaited<ReturnType<typeof guestStudy>>;
function GuestStudy({ topic }: { topic: string }) {
  const load = useCallback((signal: AbortSignal) => guestStudy(topic, signal), [topic]);
  const read = useLearningRead(load);
  return read.data ? <Study guest={read.data} /> : <><BackLink to={root}>Portfolio lessons</BackLink><ReadStatus {...read} /></>;
}

export function Study({ initial, guest, restore }: { initial?: LearningAttemptView; guest?: Guest; restore?: () => void }) {
  const { scope } = useCourse();
  const { run, failure, locked, busy } = useLearningCommand(initial ? 'attempt' : 'public');
  const [attempt, setAttempt] = useState(initial);
  const cards = guest?.cards ?? attempt!.cards;
  const [index, setIndex] = useState(() => initial && !initial.completedAt ? initial.progress.filter(q => q.completedAt).length : 0);
  const [result, setResult] = useState<{ feedback: string; correct: boolean | null }>();
  const card = cards[index]!, study = card.study!, first = cards[0]!;
  const progress = attempt?.progress[index];
  const solved = !!progress?.completedAt || result?.correct === true;
  const last = index === cards.length - 1;
  const book = useNotebook(solved && last);
  const feedback = busy ? 'Checking…' : result?.feedback ?? progress?.feedback;
  const outcome = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = `${card.title} | Fledge`; heading.current?.focus({ preventScroll: true }); }, [card.title]);
  useEffect(() => { if (solved && result) outcome.current?.focus(); }, [result, solved]);
  function check(choiceId?: string) {
    if (locked || solved) return;
    if (guest) return void run(signal => guest.check(index, choiceId, signal), setResult);
    if (!scope || !attempt) return;
    const common = { contractVersion: '1', expectedVersion: attempt.version, questionId: card.question.id } as const;
    void run(attemptAction(scope, attempt, choiceId ? { ...common, type: 'answer', choiceId } : { ...common, type: 'hint' }), (value, replay) => {
      if (replay) return restore?.();
      setAttempt(value.attempt); setResult(value);
    });
  }
  return <div className="mx-auto max-w-3xl [overflow-wrap:anywhere]">
    <BackLink to={root}>Portfolio lessons</BackLink>
    <h1 ref={heading} tabIndex={-1} className="mt-2 text-heading">{card.title}</h1>
    <p className="my-3 text-caption text-ink-soft">{index + 1} of {cards.length} · Virtual USD · {attempt ? `Private activity saved ${when(attempt.createdAt)}. Earlier evidence stays fixed.` : 'Temporary exploration.'} No XP.</p>
    <Card className="min-w-0 space-y-4 p-4 sm:p-7">
      <Eyebrow tone="learn">{study.kind === 'personal' ? attempt ? 'Your saved practice records' : 'This browser’s practice records' : study.kind === 'recorded' ? 'Recorded market · Example portfolio' : 'Hypothetical example'}</Eyebrow>
      <p>{card.story}</p>
      {study.facts.map((fact, i) => <p key={i} className="num font-bold">{fact}</p>)}
      {study.mix && <AllocationBar label={`Cash ${usd(study.mix.cash)}, holdings ${usd(study.mix.holdings)}`} segments={[
        { key: 'cash', label: 'Cash', value: Number(study.mix.cash), className: 'bg-learn' }, { key: 'held', label: 'Holdings', value: Number(study.mix.holdings), className: 'bg-brand' }].filter(s => s.value > 0)} />}
      {study.kind !== 'example' && <div className="text-caption text-ink-soft">{study.observedAt && `Saved observation · ${when(study.observedAt)} · `}<Credit />
        <details><summary className={courseLink}>Evidence and rounding</summary><p>Amounts rounded for display · {study.policy}. No fees or slippage.</p>
          {study.detail.map(line => <p key={line}>{line}</p>)}<p>{study.movement?.identity}</p>{study.movement?.points.map(p => <p key={p.at}>{p.at} · retrieved {p.retrievedAt}</p>)}</details></div>}
      {study.stage === 'transfer' && first.study?.movement && <Experiment movement={first.study.movement} />}
      {study.stage === 'chart' ? <PickPrice card={card} answer={check} hint={() => check()} feedback={feedback} solved={solved} locked={locked} previous={progress?.lastChoiceId} /> : !solved ? <Quiz key={card.id} question={card.question} answer={check} hint={() => check()} feedback={feedback} locked={locked} lastChoice={progress?.lastChoiceId} /> : <p className="font-bold">{card.question.prompt}</p>}
      <CommandError failure={failure} />
      {failure && restore && <Button variant="secondary" onClick={restore}>Reopen saved activity</Button>}
      {solved && <div ref={outcome} tabIndex={-1} className="scroll-mb-32 space-y-3 border-t-2 border-line pt-4">
        <h2 className="text-title">{last ? 'One thing to remember' : 'That’s right'}</h2><p role="status">{feedback}</p>
        {last ? <><p>{card.note}</p><Sources sources={card.sources} />
          <SaveIdea card={first} version="portfolio-learning-v1" book={book} />
          {first.id === 'portfolio-example' && <OpenTopic id="portfolio-demo" title="Try the chart example" />}
          {['portfolio-concentration', 'portfolio-rules'].includes(first.id) && <ButtonLink to="/learn/three-dollars" variant="secondary">Try the $3 challenge</ButtonLink>}
          <div><ButtonLink to="/portfolio">Return to Portfolio</ButtonLink></div><Link className={courseLink} to={root}>Explore another question</Link></> :
          <Button onClick={() => { setIndex(index + 1); setResult(undefined); requestAnimationFrame(() => heading.current?.focus()); }}>{index ? 'Try a different mix' : 'Follow the cash'}</Button>}
      </div>}
    </Card>
    <Link to="/learn" className={courseLink}>Return to Learn</Link>
  </div>;
}
