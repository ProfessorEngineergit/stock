import { $, api, change, esc, kind, picture, placeOptions, shrink, state, toast } from './lib.js';
import { cloud } from './cloud.js';
import { kinPlace, parse, split, suggest } from './quick.js';
import { openSheet } from './sheet.js';

const CATEGORY = { board: 'Elektronik', light: 'Elektronik', screw: 'Schrauben', nut: 'Schrauben', spool: '3D-Druck', plug: 'Strom', tool: 'Werkzeug', box: '' };

// Photo, drawer and the list survive a reload or a phone call.
const kept = () => { try { return JSON.parse(sessionStorage.getItem('putaway')) ?? {}; } catch { return {}; } };

export function scan(view) {
  const now = { photo: '', place: '', found: [], ids: [], ...kept() };
  const asked = new URLSearchParams(location.search).get('ort');
  if (asked && state.places.some(p => p.code === asked)) now.place = asked;
  if (!state.places.some(p => p.code === now.place)) now.place = '';
  const keep = () => sessionStorage.setItem('putaway', JSON.stringify(now));
  let stream = null, looking = 0, options = [], at = 0, queue = Promise.resolve();
  cloud.show('lens');

  view.innerHTML = `
    <p class="eyebrow">Einräumen</p><h1>Rein <em>damit.</em></h1>
    <div class="split">
      <section class="panel" aria-label="Foto">
        <div class="viewfinder" id="finder">
          <video playsinline muted hidden></video><img id="shot" alt="Aufgenommenes Foto" hidden>
          <p id="hint">Ein Foto, wenn du magst. Es hängt dann an dem, was du eintippst.</p>
          <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span><span class="laser"></span>
          <button type="button" class="btn drop" data-drop hidden>Foto weg</button>
        </div>
        <div class="controls">
          <button type="button" class="btn" data-camera>Kamera an</button>
          <button type="button" class="shutter" data-shoot aria-label="Foto aufnehmen" disabled></button>
          <label class="btn">Foto wählen<input type="file" accept="image/*" hidden></label>
        </div>
      </section>
      <section class="put">
        <form autocomplete="off">
          <label for="what">Was ist es?</label>
          <div class="combo">
            <input id="what" role="combobox" aria-expanded="false" aria-controls="options" aria-autocomplete="list" placeholder="30 M3x8" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done">
            <ul id="options" role="listbox" aria-label="Vorschläge" hidden></ul>
          </div>
          <label class="where"><span>Neues kommt in</span><select id="place"></select></label>
        </form>
        <div id="found" aria-live="polite"></div>
        <ul class="tray" id="tray" aria-label="Gerade eingeräumt"></ul>
      </section>
    </div>`;

  const video = $('video', view), shot = $('#shot', view), finder = $('#finder', view), input = $('#what', view), list = $('#options', view);

  function stop() {
    stream?.getTracks().forEach(t => t.stop());
    stream = null; video.hidden = true;
    $('[data-shoot]', view).disabled = true; $('[data-camera]', view).textContent = now.photo ? 'Neues Foto' : 'Kamera an';
  }

  function draw() {
    shot.hidden = !now.photo || !!stream;
    if (now.photo) shot.src = '/photos/' + now.photo;
    $('#hint', view).hidden = !!now.photo || !!stream;
    $('[data-drop]', view).hidden = !now.photo || !!stream;
    $('#place', view).innerHTML = placeOptions(now.place);
    finder.classList.toggle('scanning', looking > 0);
    $('#found', view).innerHTML = looking ? '<p class="seen">Ich schaue mir das Foto an, du kannst schon tippen …</p>'
      : now.error ? `<p class="note bad">${esc(now.error)} <button type="button" class="link" data-again>Noch mal</button></p>`
      : now.found.length ? `<p class="seen">Auf dem Foto:</p><div class="chips">${now.found.map((f, i) => `<button type="button" class="chip" data-found="${i}">+ ${f.qty}× ${esc(f.name)}${f.info ? ' ' + esc(f.info) : ''}${f.sure ? '' : ' ?'}</button>`).join('')}</div>` : '';
    const rows = now.ids.map(id => state.parts.find(p => p.id === id)).filter(Boolean);
    $('#tray', view).innerHTML = rows.map(p => {
      const kin = p.place ? '' : kinPlace(p, state.parts, kind);
      return `<li><button type="button" class="thumb" data-open="${p.id}" aria-label="${esc(p.name)} bearbeiten">${picture(p)}</button>
        <span class="name"><b>${esc(p.name)}</b><small>${esc([p.info, p.place].filter(Boolean).join(' · ')) || 'noch keine Schublade'}</small>${kin ? `<button type="button" class="link" data-kin="${p.id}" data-code="${esc(kin)}">Zu den anderen in ${esc(kin)}</button>` : ''}</span>
        <span class="stepper"><button type="button" data-less="${p.id}" aria-label="Eins weniger" ${p.qty ? '' : 'disabled'}>−</button><b>${p.qty}</b><button type="button" data-plus="${p.id}" aria-label="Eins mehr">+</button></span></li>`;
    }).join('') || '<li class="empty">Tippen, Enter, nächstes. „5 ESP32“ zählt gleich mit.</li>';
  }

  // One after the other, so typing fast never overtakes itself.
  function save(items, message) {
    queue = queue.then(async () => {
      const done = await change('POST', 'batch', { items }, message, draw);
      if (!done) return false;
      now.ids = [...new Set([...done.ids.reverse(), ...now.ids])].slice(0, 30);
      keep(); draw(); cloud.pulse();
      return true;
    });
    return queue;
  }

  const fresh = ({ name, qty, info = '', category }) => ({ name, info, qty, category: category || CATEGORY[kind({ name, category: '' })], place: now.place, photo: now.photo });
  const more = (part, qty) => ({ id: part.id, add: qty, ...(!part.photo && now.photo && { photo: now.photo }), ...(!part.place && now.place && { place: now.place }) });
  const total = ({ ids }) => { const p = state.parts.find(x => x.id === ids[0]); return p ? `${p.name}: jetzt ${p.qty}×` : 'Eingeräumt'; };

  function offer() {
    const { name, qty } = parse(input.value);
    options = name ? [...suggest(name, state.parts).map(part => ({ part, qty })), { name, qty }] : [];
    // An exact twin makes a second entry of the same name pointless.
    if (options.length > 1 && options[0].part.name.toLowerCase() === name.toLowerCase()) options.pop();
    at = 0;
    showOptions();
  }
  function showOptions() {
    list.hidden = !options.length;
    input.setAttribute('aria-expanded', String(!!options.length));
    if (options.length) input.setAttribute('aria-activedescendant', 'option-' + at); else input.removeAttribute('aria-activedescendant');
    list.innerHTML = options.map((o, i) => `<li role="option" id="option-${i}" data-option="${i}" aria-selected="${i === at}">${o.part
      ? `<span class="thumb">${picture(o.part)}</span><span class="name"><b>${esc(o.part.name)}</b><small>${esc([o.part.info, o.part.place].filter(Boolean).join(' · '))}</small></span><em>${o.part.qty} + ${o.qty}</em>`
      : `<span class="thumb new">+</span><span class="name"><b>${esc(o.name)}</b><small>neu anlegen</small></span><em>${o.qty}×</em>`}</li>`).join('');
  }

  async function pick(option) {
    const typed = input.value;
    input.value = ''; offer(); input.focus();
    const ok = await save([option.part ? more(option.part, option.qty) : fresh(option)], total);
    if (!ok && !input.value) { input.value = typed; offer(); }
  }
  async function several(lines, typed) {
    input.value = ''; offer();
    const ok = await save(lines.map(line => fresh(parse(line))), `${lines.length} Sachen eingeräumt`);
    if (!ok && !input.value) input.value = typed;
  }

  async function recognise() {
    delete now.error; now.found = []; keep();
    if (!state.ai) return draw();
    const photo = now.photo;
    looking++; draw();
    try {
      const { items } = await api('POST', 'recognize', { photo });
      if (now.photo === photo) now.found = items;
    } catch (error) { if (now.photo === photo) now.error = error.message; }
    looking--; keep();
    if (view.contains(finder)) draw();
  }
  async function take(source) {
    try {
      now.photo = (await api('POST', 'photos', await shrink(source))).name;
      stop(); keep(); input.focus();
      await recognise();
    } catch (error) { toast(error.message); }
  }

  input.oninput = offer;
  input.onkeydown = e => {
    if (e.isComposing) return;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && options.length) {
      e.preventDefault();
      at = (at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      showOptions();
    } else if (e.key === 'Escape') { options = []; showOptions(); }
  };
  input.onpaste = e => {
    const text = e.clipboardData.getData('text'), lines = split(text);
    if (lines.length > 1) { e.preventDefault(); several(lines.slice(0, 100), text); }
  };
  view.onsubmit = e => {
    e.preventDefault();
    const lines = split(input.value);
    if (lines.length > 1) several(lines.slice(0, 100), input.value);
    else if (lines.length) { if (!options.length) offer(); pick(options[at]); }
  };
  $('#place', view).onchange = e => { now.place = e.target.value; keep(); };
  list.onpointerdown = e => e.preventDefault(); // keeps the keyboard open
  list.onclick = e => { const li = e.target.closest('[data-option]'); if (li) pick(options[li.dataset.option]); };

  view.onclick = async e => {
    const hit = e.target.closest('button');
    if (!hit) return;
    const data = hit.dataset, part = id => state.parts.find(p => p.id === Number(id));
    if ('camera' in data) {
      if (stream) { stop(); return draw(); }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!view.contains(video)) return stop();
        video.srcObject = stream; video.hidden = false; hit.textContent = 'Kamera aus'; draw();
        await video.play(); $('[data-shoot]', view).disabled = false;
      } catch { stop(); draw(); toast('Die Kamera geht hier nicht. Nimm „Foto wählen“.'); }
    } else if ('shoot' in data) take(video);
    else if ('drop' in data) { now.photo = ''; now.found = []; delete now.error; keep(); stop(); draw(); input.focus(); }
    else if ('again' in data) recognise();
    else if (data.found) {
      const [f] = now.found.splice(Number(data.found), 1), known = part(f.matchId);
      draw();
      if (!await save([known ? more(known, f.qty) : fresh(f)], total)) { now.found.push(f); draw(); }
      keep();
    } else if (data.plus) change('POST', 'batch', { items: [{ id: Number(data.plus), add: 1 }] }, total, draw);
    else if (data.less) change('PATCH', 'parts/' + data.less, { qty: part(data.less).qty - 1 }, total, draw);
    else if (data.kin) change('PATCH', 'parts/' + data.kin, { place: data.code }, `Liegt jetzt in ${data.code}`, draw);
    else if (data.open) openSheet(Number(data.open), draw);
  };

  $('input[type=file]', view).onchange = e => { if (e.target.files[0]) take(e.target.files[0]); e.target.value = ''; };
  finder.ondragover = e => e.preventDefault();
  finder.ondrop = e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file?.type.startsWith('image/')) take(file); };

  keep(); stop(); draw();
  if (matchMedia('(pointer: fine)').matches) input.focus({ preventScroll: true });
  return Object.assign(draw, { leave: stop });
}
