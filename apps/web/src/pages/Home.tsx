import { Link } from 'react-router';
import { assets, lessons } from '../lib/content';
import { useLearning } from '../components/LearningProvider';
import { Icon } from '../components/Icon';
import { LearningIllustration } from '../components/Interactions';
import { LearningPath } from '../components/LearningPath';
import { PortfolioOverview } from '../components/PortfolioOverview';
import { ReflectionForm } from '../components/ReflectionForm';
import { ActionLink, AssetRow, PageHeading, TextLink } from '../components/ui';

export function Home() {
  const { state } = useLearning();
  const nextLesson = lessons.find(lesson => !state.completedLessonIds.includes(lesson.id));
  const featured = assets.filter(asset => ['tesla-xstock', 'nvidia-xstock', 'bitcoin', 'solana'].includes(asset.id));

  return <>
    <PageHeading eyebrow="A LITTLE PRACTICE. A NEW PERSPECTIVE." title="Your space to figure it out." action={<Link className="heading-link" to="/learn"><Icon name="graduation" /><span>Learn at your own pace</span><Icon name="outward" /></Link>}>Explore the markets. Ask better questions. Find your own footing.</PageHeading>
    <div className="home-feature-grid">
      <PortfolioOverview />
      <section className="panel learning-panel next-step" aria-labelledby="next-step-heading">
        <div className="next-step-top"><span className="eyebrow">{nextLesson ? 'A GOOD PLACE TO START' : 'LOOK AT YOU GROW'}</span><span className="lesson-bookmark"><Icon name="bookmark" /></span></div>
        <LearningIllustration />
        <span className="lesson-meta"><Icon name="clock" />{nextLesson?.minutes ?? 'At your pace'}<span className="lesson-meta-dot" />{nextLesson ? 'One small idea' : 'Three ideas explored'}</span>
        <h2 id="next-step-heading">{nextLesson?.title ?? 'Keep that curiosity going.'}</h2>
        <p>{nextLesson?.description ?? 'Revisit an idea or keep a question for later. Your learning belongs to you.'}</p>
        <div className="next-step-footer"><ActionLink to={nextLesson ? `/learn/${nextLesson.id}` : '/learn'}>{nextLesson ? 'Start this lesson' : 'Revisit your learning'}</ActionLink><span className="next-step-caption">Little steps add up.</span></div>
      </section>
    </div>
    <div className="home-content-grid">
      <section className="market-preview" aria-labelledby="discover-heading">
        <div className="section-heading market-section-heading"><div><span className="eyebrow">GET TO KNOW THE MARKET</span><h2 id="discover-heading">A few names. Different stories.</h2></div><TextLink to="/explore">Explore all</TextLink></div>
        <div className="market-surface">
          <div className="market-data-label"><span className="example-indicator" /><span>Example quotes</span><span>Fictional data</span></div>
          <div className="asset-table-head" aria-hidden="true"><span>Asset</span><span>Price (USD)</span><span>24h change</span><span /></div>
          <div className="asset-list">{featured.map(asset => <AssetRow key={asset.id} asset={asset} />)}</div>
          <Link className="market-learning-link" to="/learn/price-and-risk"><Icon name="info" /><span>A price is only part of the picture. Learn what else matters.</span><Icon name="arrow" /></Link>
        </div>
      </section>
      <aside className="home-learning-column">
        <LearningPath />
        <section className="reflection-panel" aria-labelledby="reflection-heading"><div className="section-heading"><h2 id="reflection-heading">Leave yourself a note.</h2><Icon name="note" /></div><ReflectionForm prompt="What caught your curiosity today?" /></section>
      </aside>
    </div>
    <aside className="gentle-reminder"><Icon name="plant" /><p>Your next step can be a question. You do not have to make a trade to make progress.</p></aside>
  </>;
}
