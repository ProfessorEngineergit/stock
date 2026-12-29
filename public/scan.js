import { $, api, change, esc, placeOptions, shrink, state, toast } from './lib.js';
import { cloud } from './cloud.js';

// What was found survives a reload, a phone call or a wrong tap.
const keep = draft => draft ? sessionStorage.setItem('scan', JSON.stringify(draft)) : sessionStorage.removeItem('scan');
const kept = () => { try { return JSON.parse(sessionStorage.getItem('scan')); } catch { return null; } };

export function scan(view) {
  cloud.show('lens');
  let draft = kept(), stream = null, busy = false;

  view.innerHTML = `
    <p class="eyebrow">Neu erfassen</p><h1>Draufhalten.</h1>
    <p class="sub">${state.ai ? 'Ein Teil oder die ganze Schublade. Du hakst nur noch ab.' : 'Foto machen und daneben eintragen. Mit einem API-Schlüssel erkennt Stock die Teile selbst.'}</p>
    <div class="split">
      <section class="panel" aria-label="Kamera">
        <div class="viewfinder" id="finder">
          <video playsinline muted hidden></video><img id="shot" alt="Aufgenommenes Foto" hidden>
          <p id="hint">Kamera an, oder ein Foto wählen. Du kannst auch eins hierher ziehen.</p>
          <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span><span class="laser"></span>
        </div>
        <div class="controls">
          <button type="button" class="btn" data-camera>Kamera an</button>
          <button type="button" class="shutter" data-shoot aria-label="Foto aufnehmen" disabled></button>
          <label class="btn">Foto wählen<input type="file" accept="image/*" capture="environment" hidden></label>
        </div>
      </section>
      <section class="panel" aria-live="polite" aria-label="Erkannt"><div id="result"></div></section>
    </div>`;

  const video = $('video', view), shot = $('#shot', view), finder = $('#finder', view), result = $('#result', view);
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; video.hidden = true; $('[data-shoot]', view).disabled = true; };

  function showShot() {
    shot.hidden = !draft?.photo;
    if (draft?.photo) shot.src = '/photos/' + draft.photo;
    $('#hint', view).hidden = !!draft?.photo || !!stream;
  }

  function row(item, i) {
    const match = state.parts.find(p => p.id === item.matchId);
    return `<li data-i="${i}" style="--i:${i}">
      <input type="checkbox" name="on" ${item.on ? 'checked' : ''} aria-label="Übernehmen">
      <div class="what">
        <input name="name" value="${esc(item.name)}" placeholder="Was ist es?" aria-label="Name" ${match ? 'readonly' : ''}>
        <input name="info" class="thin" value="${esc(item.info)}" placeholder="Größe, Wert, Variante" aria-label="Details" ${match ? 'readonly' : ''}>
        ${match ? `<small>Schon ${match.qty}×${match.place ? ' in ' + esc(match.place) : ''}, wird addiert. <button type="button" class="link" data-asnew>Ist was anderes</button></small>` : ''}
        ${item.sure === false ? '<small class="unsure">Nicht sicher, bitte prüfen</small>' : ''}
      </div>
      <input type="number" name="qty" min="1" value="${item.qty}" inputmode="numeric" aria-label="Anzahl">
    </li>`;
  }

  function draw() {
    showShot();
    if (busy) return void (result.innerHTML = '<div class="thinking"><i></i><i></i><i></i><p>Ich schaue mir das an …</p></div>');
    if (!draft) return void (result.innerHTML = '<p class="empty">Noch nichts. Mach ein Foto.</p>');
    result.innerHTML = `${draft.error ? `<p class="note bad">${esc(draft.error)} <button type="button" class="link" data-again>Noch mal erkennen</button></p>` : ''}
      ${draft.items.length ? `<ul class="found">${draft.items.map(row).join('')}</ul>` : '<p class="empty">Ich habe nichts erkannt. Trag es selbst ein.</p>'}
      <button type="button" class="link" data-add>+ Zeile</button>
      <label class="field"><span>Neues kommt nach</span><select id="place">${placeOptions(draft.place)}</select></label>
      <footer><button type="button" class="btn" data-discard>Verwerfen</button><button type="button" class="btn primary" data-save>Übernehmen</button></footer>`;
  }

  const blank = () => ({ name: '', info: '', category: '', qty: 1, on: true, matchId: 0, sure: true });

  async function recognise() {
    delete draft.error;
    if (!state.ai) { draft.items = draft.items.length ? draft.items : [blank()]; return keep(draft), draw(); }
    busy = true; finder.classList.add('scanning'); draw();
    const mine = draft;
    try {
      const { items } = await api('POST', 'recognize', { photo: mine.photo });
      mine.items = items.map(f => ({ ...f, on: f.sure }));
    } catch (error) {
      mine.error = error.message;
      mine.items = mine.items.length ? mine.items : [blank()];
    }
    busy = false; finder.classList.remove('scanning');
    if (draft === mine) keep(mine);
    if (view.contains(result)) draw();
  }

  async function take(source) {
    try {
      const { name } = await api('POST', 'photos', await shrink(source));
      stop();
      draft = { photo: name, place: draft?.place ?? '', items: [] };
      keep(draft);
      await recognise();
    } catch (error) { toast(error.message); }
  }

  // Typing is saved as it happens.
  result.oninput = e => {
    const li = e.target.closest('li');
    if (e.target.id === 'place') draft.place = e.target.value;
    else if (li) draft.items[li.dataset.i][e.target.name === 'on' ? 'on' : e.target.name] = e.target.name === 'on' ? e.target.checked : e.target.value;
    keep(draft);
  };

  view.onclick = async e => {
    const hit = e.target.closest('button');
    if (!hit) return;
    const data = hit.dataset;
    if ('camera' in data) {
      if (stream) return stop(), showShot();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        video.srcObject = stream; video.hidden = false; shot.hidden = true; $('#hint', view).hidden = true;
        await video.play(); $('[data-shoot]', view).disabled = false;
      } catch { stop(); toast('Die Kamera geht hier nicht. Nimm „Foto wählen“.'); }
    } else if ('shoot' in data) take(video);
    else if ('again' in data) recognise();
    else if ('add' in data) { draft.items.push(blank()); keep(draft); draw(); }
    else if ('asnew' in data) { draft.items[hit.closest('li').dataset.i].matchId = 0; keep(draft); draw(); }
    else if ('discard' in data) { draft = null; keep(null); draw(); }
    else if ('save' in data) {
      const items = draft.items.filter(x => x.on && (x.matchId || x.name.trim())).map(x => x.matchId
        ? { id: x.matchId, add: Number(x.qty) || 1 }
        : { name: x.name, info: x.info, category: x.category, qty: Number(x.qty) || 1, place: draft.place, photo: draft.photo });
      if (!items.length) return toast('Hak etwas an und gib ihm einen Namen');
      if (await change('POST', 'batch', { items }, items.length === 1 ? '1 Teil eingeräumt' : `${items.length} Teile eingeräumt`)) { cloud.pulse(); draft = null; keep(null); draw(); }
    }
  };

  $('input[type=file]', view).onchange = e => e.target.files[0] && take(e.target.files[0]);
  finder.ondragover = e => e.preventDefault();
  finder.ondrop = e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file?.type.startsWith('image/')) take(file); };

  draw();
  return Object.assign(() => { if (!busy) draw(); }, { leave: stop });
}
