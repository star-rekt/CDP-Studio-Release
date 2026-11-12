const byId = id => document.getElementById(id);
window.setup.status().then(state => {
  byId('claude-status').textContent = state.claude ? `— ${state.claude}` : '— not detected';
  byId('figma-status').textContent = state.plugin ? '— ready to import' : '— plugin build missing';
  byId('browser-status').textContent = state.chrome
    ? `Browser found: ${state.chrome}` : 'Chrome or Edge not detected. Editing still works.';
});
byId('claude-guide').onclick = () => window.setup.claude();
byId('figma-guide').onclick = () => window.setup.figma();
byId('plugin-folder').onclick = () => window.setup.plugin();
byId('continue').onclick = () => window.setup.continue();

// 3. Which tokens are saved (never the tokens themselves); the Tokens window adds or changes them.
const tokens = () => window.setup.tokenStatus().then(s => {
  const said = [s.figma.saved && 'Figma', s.wrike.saved && 'Wrike'].filter(Boolean);
  byId('token-status').textContent = said.length ? `— ${said.join(' and ')} saved` : '— none saved';
});
tokens();
byId('tokens').onclick = () => window.setup.tokens();
window.addEventListener('focus', tokens);

// 4. The background remover's model and Node runtime: fetched by the studio's server (cutoutModel.ts, nodeRuntime.ts), followed here.
const mb = n => `${Math.round(n / 1e6)} MB`;
const model = state => {
  const get = byId('model-get'), said = byId('model-progress');
  if (state.ready) { byId('model-status').textContent = '— ready'; get.hidden = true; said.textContent = ''; return; }
  byId('model-status').textContent = state.downloading ? '— downloading' : '— not downloaded';
  get.hidden = state.downloading;
  said.textContent = state.downloading ? `${mb(state.received)} of ${mb(state.total)}`
    : state.error ? `Couldn't download: ${state.error}. Try again; until then products are cut out by colour.` : '';
  if (state.downloading) setTimeout(() => window.setup.modelStatus().then(model), 700);
};
window.setup.modelStatus().then(model);
byId('model-get').onclick = () => window.setup.modelGet().then(model);
