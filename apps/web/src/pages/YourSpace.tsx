import { useState } from 'react';
import { Icon } from '../components/Icon';
import { useLearning } from '../components/LearningProvider';
import { ActionLink, EmptyState, PageHeading } from '../components/ui';

export function YourSpace() {
  const { state, deleteReflection } = useLearning();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [message, setMessage] = useState('');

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

  return <>
    <PageHeading eyebrow="YOUR SPACE" title="A place for your thoughts.">Your learning and reflections, at your own pace.</PageHeading>
    <div className="detail-grid">
      <section className="panel" aria-labelledby="saved-reflections-heading">
        <div className="section-heading"><h2 id="saved-reflections-heading" tabIndex={-1}>Your saved reflections</h2><span className="badge">{state.reflections.length} saved</span></div>
        <p className="caption">Only on this device, in this browser.</p>
        <p className="form-message" role="status">{message}</p>
        {state.reflections.length ? <ul className="reflection-list">{state.reflections.map(reflection =>
          <li key={reflection.id}>
            <time className="caption" dateTime={reflection.createdAt}>{new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(reflection.createdAt))}</time>
            <p className="reflection-text">{reflection.text}</p>
            {deleteId === reflection.id ?
              <div className="delete-confirmation">
                <p>Delete this reflection from this browser?</p>
                <div className="button-row">
                  <button className="button button-danger" type="button" onClick={() => removeReflection(reflection.id)}>Delete reflection</button>
                  <button className="button button-secondary" type="button" autoFocus onClick={() => cancelDelete(reflection.id)}>Keep it</button>
                </div>
              </div> :
              <button id={`delete-reflection-${reflection.id}`} className="quiet-button" type="button" onClick={() => { setDeleteId(reflection.id); setMessage(''); }} aria-label={`Delete reflection from ${new Date(reflection.createdAt).toLocaleDateString('en')}`}>Delete</button>
            }
          </li>
        )}</ul> :
          <EmptyState icon="note" title="A blank page, for now" action={<ActionLink to="/learn" secondary>Find a small idea</ActionLink>}>Save a thought from Home or a lesson. It will appear here.</EmptyState>
        }
      </section>
      <aside className="section-stack"><section className="panel learning-panel"><span className="icon-tile"><Icon name="info" /></span><h2>About this example</h2><p className="body-copy">This is an interactive example of Fledge. Prices, holdings, allocation, and balances are fictional.</p><p className="body-copy">You can browse eight assets, complete three lessons, and save reflections. Practice trading, accounts, guardian links, and live market data are not connected yet.</p></section><section className="panel"><span className="icon-tile"><Icon name="lock" /></span><h2>Your browser is your notebook.</h2><p className="body-copy">Lesson progress and reflections are saved in this browser. They are not sent to a server or a guardian.</p><p className="body-copy">Anyone with access to this browser may be able to read them. Clearing browser data removes them, and another device will not have a copy.</p><p className="caption panel-footnote">Prefer to keep a thought to yourself? You can leave it unsaved.</p></section></aside></div>
  </>;
}

export function NotFound() {
  return <div className="not-found"><PageHeading eyebrow="A SMALL DETOUR" title="This page flew the nest.">We could not find that page. Your next small step is still here.</PageHeading><ActionLink to="/">Back to Home</ActionLink></div>;
}
