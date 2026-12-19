import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
// The shared styles first: the app's own (studio.css) build on them.
import './styles.css';
import { Studio } from './studio/Studio';
import Shot from './Shot';
import ModelPage from './render/figma-model/ModelPage';
import { Guard, logPageErrors } from './studio/Guard';

// `?shot=<assetId>&s=<sessionId>` is the connector's camera angle: one asset
// out of one campaign, no chrome, so a headless screenshot is of the
// deliverable and nothing else.
const q = new URLSearchParams(location.search);
const shot = q.get('shot'), session = q.get('s'), model = q.get('model');
if (shot || model) document.body.classList.add('shot');

// The board fonts the Adobe kit lacks (public/fonts/): Quiet Sans 600 and 800,
// Tiempos Headline, the org's fonts -- shipped with the app, which is internal.
document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/fonts/fonts.css' }));

/** The shot page, which can be asked for another asset without loading again (the colour check keeps one open: a page takes
 *  seconds to load and well under one to draw). */
function ShotHost({ id, session }: { id: string; session: string }) {
  const [cur, setCur] = useState({ id, session, n: 0 });
  useEffect(() => {
    (window as unknown as { __shotAgain: (i: string, s: string) => void }).__shotAgain = (i, s) => {
      delete document.documentElement.dataset.shot;
      document.querySelectorAll('style[data-contrast]').forEach(e => e.remove());
      setCur(c => ({ id: i, session: s, n: c.n + 1 }));
    };
  }, []);
  return <Shot key={cur.n} id={cur.id} session={cur.session} />;
}

logPageErrors();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {model ? <ModelPage slug={model} run={q.get('run')} edit={q.get('edit') === '1'} /> : shot && session ? <ShotHost id={shot} session={session} /> : <Guard where="app"><Studio /></Guard>}
  </StrictMode>);
