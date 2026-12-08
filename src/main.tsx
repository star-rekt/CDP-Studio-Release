import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// The shared styles first: the app's own (studio.css) build on them.
import './styles.css';
import { Studio } from './studio/Studio';
import Shot from './Shot';
import ModelPage from './render/figma-model/ModelPage';
import { FlowOn } from './render/figma/FigmaLayers';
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

logPageErrors();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Auto layout as flow: off until its gate passes (scripts/check-flow.mjs); `?flow=1` for the gate. */}
    <FlowOn.Provider value={q.get('flow') === '1'}>
      {model ? <ModelPage slug={model} run={q.get('run')} edit={q.get('edit') === '1'} /> : shot && session ? <Shot id={shot} session={session} /> : <Guard where="app"><Studio /></Guard>}
    </FlowOn.Provider>
  </StrictMode>);
