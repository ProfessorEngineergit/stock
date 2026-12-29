import { $, api, cabinet, esc, load, picture, state, status, toast } from './lib.js';
import { cloud } from './cloud.js';

export function places(view, code) {
  cloud.show('cabinet');
  let current = code || state.places[0]?.code;

  view.innerHTML = `<p class="eyebrow">Schubladen</p><h1>Wo <em>liegt's?</em></h1>
    <p class="sub">Jede Schublade bekommt einen Aufkleber. Wer ihn scannt, landet hier.</p>
    <div class="split"><div><div id="wall"></div>
      <form id="add" class="row"><input name="code" placeholder="Neue Schublade, z. B. E-01" aria-label="Kürzel der neuen Schublade" maxlength="12" required><button class="btn">Anlegen</button></form>
      <button type="button" class="link" data-print>Alle Aufkleber drucken</button></div>
      <section class="panel" id="side" aria-live="polite"></section></div>
    <div id="labels" aria-hidden="true"></div>`;

  function draw() {
    const place = state.places.find(p => p.code === current);
    $('#wall', view).innerHTML = cabinet({ current, open: new Set([current]) });
    $('#labels', view).innerHTML = state.places.map(p => `<figure><img src="/api/qr/${encodeURIComponent(p.code)}" alt=""><figcaption><b>${esc(p.code)}</b>${esc(p.name)}</figcaption></figure>`).join('');
    const side = $('#side', view);
    if (!place) return void (side.innerHTML = `<p class="empty">Die Schublade ${esc(current)} gibt es nicht.</p>`);
    const inside = state.parts.filter(p => p.place === current);
    side.innerHTML = `<p class="eyebrow">Schublade</p><h2 class="big">${esc(place.code)}</h2>
      <form id="name" class="row"><input name="name" value="${esc(place.name)}" placeholder="Name, z. B. Kleinteile" aria-label="Name der Schublade" maxlength="60"><button class="btn small">Speichern</button></form>
      ${inside.length ? inside.map(p => { const s = status(p); return `<a class="match" href="/?teil=${p.id}"><span class="thumb">${picture(p)}</span><span class="name"><b>${p.qty}× ${esc(p.name)}</b><small>${esc(p.info)}</small></span><span class="tag ${s.key}">${s.text}</span></a>`; }).join('') : '<p class="empty">Hier liegt noch nichts.</p>'}
      <p><a class="btn primary" href="/scan?ort=${encodeURIComponent(place.code)}">Hier einräumen</a></p>
      <div class="sticker"><img src="/api/qr/${encodeURIComponent(place.code)}" alt="QR-Code für Schublade ${esc(place.code)}">${inside.length ? '' : '<button type="button" class="btn small danger" data-remove>Schublade entfernen</button>'}</div>`;
  }

  async function run(method, path, body, done) {
    try { await api(method, path, body); await load(); done?.(); draw(); }
    catch (error) { toast(error.message); }
  }

  view.onsubmit = e => {
    e.preventDefault();
    if (e.target.id === 'add') {
      const next = e.target.code.value.trim().toUpperCase();
      if (state.places.some(p => p.code === next)) return toast(`${next} gibt es schon`);
      run('PATCH', 'places/' + encodeURIComponent(next), { name: '' }, () => { current = next; e.target.reset(); });
    } else run('PATCH', 'places/' + encodeURIComponent(current), { name: e.target.elements.namedItem('name').value }, () => toast('Gespeichert'));
  };

  view.onclick = e => {
    const drawer = e.target.closest('.drawer');
    if (drawer) {
      e.preventDefault(); e.stopPropagation();
      current = drawer.dataset.code;
      history.replaceState(null, '', '/orte/' + encodeURIComponent(current));
      draw();
      if (matchMedia('(max-width: 860px)').matches) $('#side', view).scrollIntoView({ behavior: 'smooth' });
    } else if (e.target.closest('[data-print]')) window.print();
    else if (e.target.closest('[data-remove]')) run('DELETE', 'places/' + encodeURIComponent(current), undefined, () => { current = state.places.find(p => p.code !== current)?.code; });
  };

  draw();
  return draw;
}
