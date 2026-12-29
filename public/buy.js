import { $, api, change, esc, picture, shrink, state, status, toast } from './lib.js';
import { cloud } from './cloud.js';

const HEAD = {
  have: ['Hast du schon.', 'yes'], way: ['Ist schon unterwegs.', 'way'], empty: ['Ist leer.', 'no'],
  similar: ['Du hast was Ähnliches.', 'way'], missing: ['Hast du nicht.', 'no'],
};

export function buy(view) {
  cloud.show('parcel');
  let results = JSON.parse(sessionStorage.getItem('checked') ?? 'null'), shotName = '';
  const ordered = new Set();

  view.innerHTML = `<div class="narrow">
    <p class="eyebrow">Vor dem Kauf</p><h1>Warte <em>kurz.</em></h1>
    <p class="sub">Warenkorb oder Stichworte rein, eine Zeile pro Teil.${state.ai ? ' Ein Screenshot geht auch, einfach einfügen.' : ''}</p>
    <form class="panel">
      <textarea aria-label="Was willst du kaufen?" placeholder="ESP32 S3 Board&#10;PETG orange&#10;Heißklebepistole">${esc(localStorage.getItem('cart') ?? '')}</textarea>
      <div class="row">
        ${state.ai ? '<label class="btn">Screenshot<input type="file" accept="image/*" hidden></label>' : '<small>Ohne API-Schlüssel vergleicht Stock nur Wörter.</small>'}
        <span id="attached"></span>
        <button type="submit" class="btn primary">Prüfen</button>
      </div>
    </form>
    <div id="out" aria-live="polite"></div></div>`;

  const out = $('#out', view), text = $('textarea', view), form = $('form', view);

  function draw() {
    if (!results) return void (out.innerHTML = '');
    if (!results.length) return void (out.innerHTML = '<p class="empty">Darin habe ich nichts zum Kaufen gefunden.</p>');
    const fresh = results.filter(r => r.verdict === 'missing' || r.verdict === 'empty').length;
    out.innerHTML = `<p class="summary">${fresh === results.length ? 'Alles davon darfst du bestellen.' : fresh ? `${fresh} von ${results.length} musst du wirklich bestellen.` : 'Davon musst du gerade nichts bestellen.'}</p>` +
      results.map((r, i) => {
        const [head, tone] = HEAD[r.verdict];
        const hits = r.ids.map(id => state.parts.find(p => p.id === id)).filter(Boolean);
        return `<article class="verdict ${tone}" style="--i:${i}"><p class="eyebrow">${esc(r.wanted)}</p><h2>${head}</h2>
          ${hits.map(p => { const s = status(p); return `<a class="match" href="/?teil=${p.id}"><span class="thumb">${picture(p)}</span><span class="name"><b>${p.qty}× ${esc(p.name)}</b><small>${esc(p.info)}</small></span><span class="tag ${s.key}">${s.text}</span><span class="code">${esc(p.place) || '?'}</span></a>`; }).join('')}
          <button type="button" class="btn small" data-order="${i}" ${ordered.has(i) ? 'disabled' : ''}>${ordered.has(i) ? 'Steht als unterwegs drin' : r.verdict === 'missing' || r.verdict === 'empty' ? 'Ist bestellt' : 'Trotzdem bestellt'}</button></article>`;
      }).join('');
  }

  async function attach(file) {
    try {
      shotName = (await api('POST', 'photos', await shrink(file))).name;
      $('#attached', view).textContent = 'Screenshot dabei';
    } catch (error) { toast(error.message); }
  }

  text.oninput = () => localStorage.setItem('cart', text.value);
  if (state.ai) {
    $('input[type=file]', view).onchange = e => e.target.files[0] && attach(e.target.files[0]);
    form.onpaste = e => { const file = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (file) { e.preventDefault(); attach(file); } };
  }

  form.onsubmit = async e => {
    e.preventDefault();
    if (!text.value.trim() && !shotName) return text.focus();
    const button = $('[type=submit]', form);
    button.disabled = true;
    out.innerHTML = '<div class="thinking"><i></i><i></i><i></i><p>Ich gehe die Schubladen durch …</p></div>';
    try {
      ({ results } = await api('POST', 'check', { text: text.value, photo: shotName || undefined }));
      ordered.clear();
      sessionStorage.setItem('checked', JSON.stringify(results));
    } catch (error) { results = null; toast(error.message); }
    button.disabled = false;
    if (results?.length) cloud.show(results.some(r => r.verdict === 'missing') ? 'parcel' : 'cabinet');
    cloud.pulse();
    draw();
  };

  out.onclick = async e => {
    const hit = e.target.closest('[data-order]');
    if (!hit) return;
    const i = Number(hit.dataset.order), r = results[i];
    // Something similar is not the same thing, so it gets its own entry.
    const p = r.verdict !== 'similar' && state.parts.find(x => x.id === r.ids[0]);
    ordered.add(i);
    const ok = p
      ? await change('PATCH', 'parts/' + p.id, { onWay: p.onWay + 1 }, `${p.name} ist unterwegs`, draw)
      : await change('POST', 'parts', { name: r.wanted, onWay: 1 }, `${r.wanted} ist unterwegs`, draw);
    if (!ok) { ordered.delete(i); draw(); }
  };

  draw();
  return draw;
}
