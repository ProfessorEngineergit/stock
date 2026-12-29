import { $, api, change, esc, kind, load, picture, search, state, status, toast } from './lib.js';
import { openSheet } from './sheet.js';
import { cloud } from './cloud.js';

const SAMPLES = [
  { name: 'ESP32-S3 DevKit', info: 'N16R8, USB-C', category: 'Elektronik', qty: 3, place: 'A-01' },
  { name: 'Widerstände 220 Ohm', info: '1/4 W, 1 %', category: 'Elektronik', qty: 120, place: 'A-03' },
  { name: 'WS2812B LED Streifen', info: '60 LEDs/m, 5 V, ca. 2 m', category: 'Elektronik', qty: 1, place: 'B-01' },
  { name: 'USB-C Netzteil 27 W', info: '5,1 V / 5 A', category: 'Strom', onWay: 2, place: 'B-02' },
  { name: 'M3 x 8 Zylinderkopf', info: 'Edelstahl, DIN 912', category: 'Schrauben', qty: 14, minQty: 30, place: 'C-01' },
  { name: 'M3 Einschmelzmuttern', info: 'Messing, 5 mm', category: 'Schrauben', qty: 86, place: 'C-02' },
  { name: 'PLA Filament schwarz', info: '1,75 mm, 1 kg', category: '3D-Druck', qty: 2, place: 'D-01' },
  { name: 'PETG Filament orange', info: '1,75 mm, 1 kg', category: '3D-Druck', onWay: 1, place: 'D-01' },
];

const FILTERS = { alle: () => true, unterwegs: p => p.onWay > 0, knapp: p => status(p).key === 'low', leer: p => status(p).key === 'empty' };

export function home(view) {
  const params = new URLSearchParams(location.search);
  let query = params.get('q') ?? '', filter = params.get('f') ?? 'alle', category = params.get('k') ?? '';

  const remember = () => {
    const next = new URLSearchParams();
    if (query) next.set('q', query);
    if (filter !== 'alle') next.set('f', filter);
    if (category) next.set('k', category);
    history.replaceState(null, '', '/' + (next.size ? '?' + next : ''));
  };

  view.innerHTML = `
    <section class="hero">
      <div class="ask">
        <p class="eyebrow">Bevor du bestellst</p>
        <h1>Hab ich das <em>schon?</em></h1>
        <form role="search" class="search"><input id="q" type="search" value="${esc(query)}" placeholder="ESP32, M3, Filament …" aria-label="Bestand durchsuchen" autocomplete="off" enterkeyhint="search"><kbd aria-hidden="true">/</kbd></form>
        <div class="answer" id="answer" aria-live="polite"></div>
      </div>
      <div id="stage" aria-hidden="true"></div>
    </section>
    <div id="rest"></div>
    <button type="button" class="fab" data-new aria-label="Neues Teil">+<span> Neues Teil</span></button>`;

  // The answer comes with the next step, so nobody has to go looking for it.
  function answer(list, best) {
    const name = query.trim();
    if (!name) return state.parts.length ? `<p>${state.parts.length} Sachen in ${new Set(state.parts.map(p => p.place).filter(Boolean)).size} Schubladen.</p>` : '<p>Noch ist alles leer.</p>';
    if (!best) return `<p><strong class="no">Nein.</strong> Hast du nicht.</p><p class="next"><button type="button" class="btn primary" data-ordered>Ist bestellt</button><button type="button" class="btn" data-create>Liegt hier, eintragen</button></p>`;
    const more = list.length > 1 ? ` <button type="button" class="link" data-more>${list.length - 1} weitere</button>` : '';
    const open = `<button type="button" class="btn" data-part="${best.id}">Ansehen</button>`;
    if (best.qty > 0) return `<p><strong class="yes">Ja.</strong> ${best.qty}× ${esc(best.name)}${best.place ? ` in <a class="nw" href="/orte/${encodeURIComponent(best.place)}">${esc(best.place)}</a>` : ''}.${more}</p><p class="next"><button type="button" class="btn primary" data-take="${best.id}">1 rausgenommen</button>${open}</p>`;
    if (best.onWay > 0) return `<p><strong class="way">Unterwegs.</strong> ${best.onWay}× ${esc(best.name)}.${more}</p><p class="next"><button type="button" class="btn primary" data-arrived="${best.id}">Ist da</button>${open}</p>`;
    return `<p><strong class="no">Leer.</strong> ${esc(best.name)} ist aufgebraucht.${more}</p><p class="next"><button type="button" class="btn primary" data-reorder="${best.id}">Ist bestellt</button>${open}</p>`;
  }

  function draw() {
    const found = search(query);
    const best = found.find(p => p.qty > 0) ?? found.find(p => p.onWay > 0) ?? found[0];
    $('#answer', view).innerHTML = answer(found, best);
    cloud.show(!query.trim() ? 'cabinet' : best ? kind(best) : 'dust');
    const rest = $('#rest', view);

    if (!state.parts.length) {
      rest.innerHTML = `<section class="panel start"><h2>Fang mit einer Schublade an.</h2><p>Ein Foto reicht, oder trag das erste Teil von Hand ein.</p>
        <p class="actions"><a class="btn primary" href="/scan">Foto machen</a><button type="button" class="btn" data-new>Von Hand</button><button type="button" class="btn ghost" data-samples>Mit Beispielen ausprobieren</button></p></section>`;
      return;
    }

    const categories = [...new Set(state.parts.map(p => p.category).filter(Boolean))].sort();
    const list = found.filter(FILTERS[filter] ?? FILTERS.alle).filter(p => !category || p.category === category);
    const coming = state.parts.filter(p => p.onWay > 0);
    const tile = (key, n, label) => `<button type="button" class="stat ${key}" data-filter="${key}" aria-pressed="${filter === key && key !== 'alle'}"><b>${n}</b><span>${label}</span></button>`;
    const samples = localStorage.getItem('samples');

    rest.innerHTML = `
      ${samples ? '<p class="note">Das sind Beispiele. <button type="button" class="link" data-unsample>Wieder entfernen</button></p>' : ''}
      ${query.trim() ? '' : `<section class="stats" aria-label="Überblick">
        ${tile('alle', state.parts.length, 'verschiedene Teile')}
        ${tile('unterwegs', coming.reduce((s, p) => s + p.onWay, 0), 'unterwegs')}
        ${tile('knapp', state.parts.filter(FILTERS.knapp).length, 'wird knapp')}
        ${tile('leer', state.parts.filter(FILTERS.leer).length, 'leer')}
      </section>`}
      ${coming.length && !query ? `<section class="coming" aria-label="Unterwegs"><h2>In der Post</h2><ul>${coming.map(p => `<li><button type="button" class="link" data-part="${p.id}">${p.onWay}× ${esc(p.name)}</button><button type="button" class="btn small" data-arrived="${p.id}">Ist da</button></li>`).join('')}</ul></section>` : ''}
      ${!found.length ? '' : `<div class="chips" role="group" aria-label="Kategorie">${['', ...categories].map(c => `<button type="button" class="chip" data-category="${esc(c)}" aria-pressed="${c === category}">${esc(c) || 'Alles'}</button>`).join('')}</div>`}
      ${!found.length ? '' : list.length ? `<ul class="grid">${list.map((p, i) => { const s = status(p); return `<li style="--i:${Math.min(i, 14)}"><button type="button" class="part" data-part="${p.id}">
          <span class="pic">${picture(p)}<span class="tag ${s.key}">${s.text}</span></span>
          <span class="body"><b>${esc(p.name)}</b><small>${esc(p.info) || '&nbsp;'}</small>
          <span class="row"><span class="qty">${p.qty}×</span><span class="code">${esc(p.place) || '?'}</span></span></span></button></li>`; }).join('')}</ul>`
        : `<p class="empty">Nichts davon. ${filter !== 'alle' || category ? '<button type="button" class="link" data-reset>Filter weg</button>' : 'Dann darfst du es bestellen.'}</p>`}
      <p class="foot"><a href="/api/export" download>Alles als JSON sichern</a></p>`;
  }

  const input = $('#q', view);
  input.oninput = () => { query = input.value; remember(); draw(); };
  $('form', view).onsubmit = e => { e.preventDefault(); input.blur(); };

  const find = id => state.parts.find(p => p.id === Number(id));

  view.onclick = async e => {
    const hit = e.target.closest('button');
    if (!hit) return;
    const { take, reorder } = hit.dataset;
    if (take) { const p = find(take); if (await change('PATCH', 'parts/' + take, { qty: p.qty - 1 }, `1× ${p.name} rausgenommen`, draw)) cloud.pulse(); return; }
    if (reorder) return void change('PATCH', 'parts/' + reorder, { onWay: 1 }, `${find(reorder).name} ist unterwegs`, draw);
    if ('ordered' in hit.dataset) return void change('POST', 'parts', { name: query.trim(), onWay: 1 }, `${query.trim()} ist unterwegs`, draw);
    if ('create' in hit.dataset) return openSheet(0, draw, { name: query.trim() });
    if ('reset' in hit.dataset) { filter = 'alle'; category = ''; remember(); return draw(); }
    if ('more' in hit.dataset) return $('#rest', view).scrollIntoView({ behavior: 'smooth' });
    const { part, filter: f, category: k, arrived } = hit.dataset;
    if (part) openSheet(Number(part), draw);
    else if ('new' in hit.dataset) openSheet(0, draw);
    else if (f) { filter = filter === f ? 'alle' : f; remember(); draw(); }
    else if (k !== undefined) { category = k; remember(); draw(); }
    else if (arrived) {
      const p = find(arrived);
      if (await change('PATCH', 'parts/' + p.id, { qty: p.qty + p.onWay, onWay: 0 }, `${p.name} ist eingeräumt`, draw)) cloud.pulse();
    } else if ('samples' in hit.dataset) {
      try {
        const { op } = await api('POST', 'batch', { items: SAMPLES });
        localStorage.setItem('samples', op);
        await load(); draw();
      } catch (error) { toast(error.message); }
    } else if ('unsample' in hit.dataset) {
      try { await api('POST', 'undo/' + localStorage.getItem('samples')); toast('Beispiele entfernt'); }
      catch (error) { toast(error.message + '. Die Beispiele bleiben als normale Teile.'); }
      localStorage.removeItem('samples');
      await load(); draw();
    }
  };

  draw();
  if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  const wanted = Number(params.get('teil'));
  if (wanted) openSheet(wanted, draw);
  return draw;
}
