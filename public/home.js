import { $, $$, api, cabinet, change, esc, kind, load, picture, search, state, status, toast } from './lib.js';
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
        <p class="answer" id="answer" aria-live="polite"></p>
      </div>
    </section>
    <div id="rest"></div>
    <button type="button" class="fab" data-new>+ Neues Teil</button>`;

  function answer(list) {
    if (!query.trim()) return state.parts.length ? `${state.parts.length} Sachen in ${new Set(state.parts.map(p => p.place).filter(Boolean)).size} Schubladen.` : 'Noch ist alles leer.';
    if (!list.length) return `<strong class="no">Nein.</strong> Davon steht nichts drin.`;
    const best = list.find(p => p.qty > 0) ?? list.find(p => p.onWay > 0) ?? list[0];
    const more = list.length > 1 ? ` <span>und ${list.length - 1} weitere Treffer</span>` : '';
    if (best.qty > 0) return `<strong class="yes">Ja.</strong> ${best.qty}× ${esc(best.name)}${best.place ? ` in <span class="nw">${esc(best.place)}</span>` : ''}.${more}`;
    if (best.onWay > 0) return `<strong class="way">Unterwegs.</strong> ${best.onWay}× ${esc(best.name)}.${more}`;
    return `<strong class="no">Leer.</strong> ${esc(best.name)} ist aufgebraucht.${more}`;
  }

  function draw() {
    const found = search(query);
    $('#answer', view).innerHTML = answer(found);
    const best = found.find(p => p.qty > 0) ?? found[0];
    cloud.show(!query.trim() ? 'cabinet' : best ? kind(best) : 'dust');
    const wall = `<div id="wall">${cabinet({ open: new Set(query.trim() ? found.map(p => p.place) : []) })}</div>`;
    const rest = $('#rest', view);

    if (!state.parts.length) {
      rest.innerHTML = `<div class="bento">${wall}<section class="panel start"><h2>Fang mit einer Schublade an.</h2><p>Ein Foto reicht, oder trag das erste Teil von Hand ein.</p>
        <p class="actions"><a class="btn primary" href="/scan">Foto machen</a><button type="button" class="btn" data-new>Von Hand</button><button type="button" class="btn ghost" data-samples>Mit Beispielen ausprobieren</button></p></section></div>`;
      return;
    }

    const categories = [...new Set(state.parts.map(p => p.category).filter(Boolean))].sort();
    const list = found.filter(FILTERS[filter] ?? FILTERS.alle).filter(p => !category || p.category === category);
    const coming = state.parts.filter(p => p.onWay > 0);
    const tile = (key, n, label) => `<button type="button" class="stat ${key}" data-filter="${key}" aria-pressed="${filter === key && key !== 'alle'}"><b>${n}</b><span>${label}</span></button>`;
    const samples = localStorage.getItem('samples');

    rest.innerHTML = `
      ${samples ? '<p class="note">Das sind Beispiele. <button type="button" class="link" data-unsample>Wieder entfernen</button></p>' : ''}
      <div class="bento">${wall}<section class="stats" aria-label="Überblick">
        ${tile('alle', state.parts.length, 'verschiedene Teile')}
        ${tile('unterwegs', coming.reduce((s, p) => s + p.onWay, 0), 'unterwegs')}
        ${tile('knapp', state.parts.filter(FILTERS.knapp).length, 'wird knapp')}
        ${tile('leer', state.parts.filter(FILTERS.leer).length, 'leer')}
      </section></div>
      ${coming.length && !query ? `<section class="coming" aria-label="Unterwegs"><h2>In der Post</h2><ul>${coming.map(p => `<li><button type="button" class="link" data-part="${p.id}">${p.onWay}× ${esc(p.name)}</button><button type="button" class="btn small" data-arrived="${p.id}">Ist da</button></li>`).join('')}</ul></section>` : ''}
      <div class="chips" role="group" aria-label="Kategorie">${['', ...categories].map(c => `<button type="button" class="chip" data-category="${esc(c)}" aria-pressed="${c === category}">${esc(c) || 'Alles'}</button>`).join('')}</div>
      ${list.length ? `<ul class="grid">${list.map((p, i) => { const s = status(p); return `<li style="--i:${Math.min(i, 14)}"><button type="button" class="part" data-part="${p.id}">
          <span class="pic">${picture(p)}<span class="tag ${s.key}">${s.text}</span></span>
          <span class="body"><b>${esc(p.name)}</b><small>${esc(p.info) || '&nbsp;'}</small>
          <span class="row"><span class="qty">${p.qty}×</span><span class="code">${esc(p.place) || '?'}</span></span></span></button></li>`; }).join('')}</ul>`
        : `<p class="empty">Nichts davon. ${query ? 'Dann darfst du es bestellen.' : 'In diesem Filter liegt gerade nichts.'}</p>`}
      <p class="foot"><a href="/api/export" download>Alles als JSON sichern</a></p>`;
  }

  const input = $('#q', view);
  input.oninput = () => { query = input.value; remember(); draw(); };
  $('form', view).onsubmit = e => { e.preventDefault(); input.blur(); };

  view.onclick = async e => {
    const hit = e.target.closest('button');
    if (!hit) return;
    const { part, filter: f, category: k, arrived } = hit.dataset;
    if (part) openSheet(Number(part), draw);
    else if ('new' in hit.dataset) openSheet(0, draw);
    else if (f) { filter = filter === f ? 'alle' : f; remember(); draw(); }
    else if (k !== undefined) { category = k; remember(); draw(); }
    else if (arrived) {
      const p = state.parts.find(x => x.id === Number(arrived));
      if (await change('PATCH', 'parts/' + p.id, { qty: p.qty + p.onWay, onWay: 0 }, `${p.name} ist eingeräumt`, draw)) pull(p.place);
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
  const wanted = Number(params.get('teil'));
  if (wanted) openSheet(wanted, draw);
  return draw;
}

export function pull(code) {
  cloud.pulse();
  const drawer = $$('.drawer').find(d => d.dataset.code === code);
  if (!drawer) return;
  drawer.classList.add('pulled');
  setTimeout(() => drawer.classList.remove('pulled'), 1400);
}
