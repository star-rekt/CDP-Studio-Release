// Each token's own section: saved, checked with its service, removed -- the other one untouched.
for (const section of document.querySelectorAll('section[data-kind]')) {
  const kind = section.dataset.kind, name = kind === 'figma' ? 'Figma' : 'Wrike';
  const $ = selector => section.querySelector(selector);
  const show = (text, ok) => { const el = $('.state'); el.textContent = text; el.className = `state${ok ? ' ok' : ok === false ? ' bad' : ''}`; };
  const refresh = () => window.tokens.status().then(all => {
    const s = all[kind];
    $('.remove').disabled = !s.saved;
    show(s.saved ? `A token is saved (ending …${s.tail}).` : `No ${name} token saved.`);
  });
  $('.save').onclick = async () => {
    const value = $('input').value.trim();
    if (!value) return show('Paste a token first.', false);
    $('.save').disabled = true;
    show(`Checking with ${name}…`);
    const r = await window.tokens.save(kind, value);
    $('.save').disabled = false;
    if (!r.saved) return show(r.message, false);
    $('input').value = '';
    $('.remove').disabled = false;
    show(r.message, r.valid);
  };
  $('.remove').onclick = async () => { await window.tokens.remove(kind); refresh(); };
  $('.help').onclick = () => window.tokens.help(kind);
  refresh();
}
