import { $, api, change, esc, picture, placeOptions, shrink, state, status, toast } from './lib.js';

const sheet = $('#sheet');

export function openSheet(id, redraw, preset = {}) {
  const p = state.parts.find(x => x.id === id) ?? { id: 0, name: '', info: '', category: '', qty: 1, onWay: 0, minQty: 0, place: '', photo: '', ...preset };
  if (id && !p.id) return toast('Das Teil gibt es nicht mehr');
  let photo = p.photo;
  const categories = [...new Set(state.parts.map(x => x.category).filter(Boolean))];
  const s = status(p);
  const number = (name, label, value) => `<label class="field num"><span>${label}</span><span class="stepper"><button type="button" data-step="-1" aria-label="${label}: eins weniger">−</button><input name="${name}" type="number" min="0" value="${value}" inputmode="numeric" aria-label="${label}"><button type="button" data-step="1" aria-label="${label}: eins mehr">+</button></span></label>`;

  sheet.innerHTML = `<form method="dialog" novalidate>
    <header><h2 id="sheet-title">${p.id ? esc(p.name) : 'Neues Teil'}</h2><button type="button" class="x" data-close aria-label="Schließen">✕</button></header>
    ${p.id ? `<span class="tag ${s.key}">${s.text}</span>` : ''}
    <label class="photo"><span id="preview">${picture({ ...p, photo })}</span><em>Foto ${photo ? 'ersetzen' : 'dazu'}</em><input type="file" accept="image/*" hidden></label>
    <label class="field"><span>Name</span><input name="name" value="${esc(p.name)}" required maxlength="200" autocomplete="off"></label>
    <label class="field"><span>Größe, Wert, Variante</span><input name="info" value="${esc(p.info)}" maxlength="200" autocomplete="off"></label>
    <div class="two">
      <label class="field"><span>Kategorie</span><input name="category" value="${esc(p.category)}" list="categories" autocomplete="off"><datalist id="categories">${categories.map(c => `<option value="${esc(c)}">`).join('')}</datalist></label>
      <label class="field"><span>Schublade</span><select name="place">${placeOptions(p.place)}</select></label>
    </div>
    <div class="three">${number('qty', 'Da', p.qty)}${number('onWay', 'Unterwegs', p.onWay)}${number('minQty', 'Mindestens', p.minQty)}</div>
    <footer>
      ${p.id ? '<button type="button" class="btn danger" data-delete>Löschen</button>' : ''}
      ${p.onWay ? '<button type="button" class="btn" data-arrived>Ist angekommen</button>' : ''}
      <button type="submit" class="btn primary">${p.id ? 'Speichern' : 'Anlegen'}</button>
    </footer></form>`;

  const form = $('form', sheet);
  const fields = () => ({ ...Object.fromEntries(new FormData(form)), photo });
  const close = () => sheet.close();

  $('input[type=file]', sheet).onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      photo = (await api('POST', 'photos', await shrink(file))).name;
      $('#preview', sheet).innerHTML = picture({ ...p, photo });
    } catch (error) { toast(error.message); }
  };

  sheet.onclick = async e => {
    if (e.target === sheet || e.target.closest('[data-close]')) return close();
    const step = e.target.closest('[data-step]');
    if (step) {
      const input = $('input', step.parentElement);
      input.value = Math.max(0, (Number(input.value) || 0) + Number(step.dataset.step));
    } else if (e.target.closest('[data-delete]')) {
      if (await change('DELETE', 'parts/' + p.id, undefined, `${p.name} gelöscht`, redraw)) close();
    } else if (e.target.closest('[data-arrived]')) {
      const f = fields();
      if (await change('PATCH', 'parts/' + p.id, { ...f, qty: Number(f.qty) + Number(f.onWay), onWay: 0 }, `${f.name} ist eingeräumt`, redraw)) close();
    }
  };

  form.onsubmit = async e => {
    e.preventDefault();
    if (!form.name.value.trim()) return form.name.focus();
    const known = new Set(state.parts.map(x => x.id));
    const ok = p.id
      ? await change('PATCH', 'parts/' + p.id, fields(), 'Gespeichert', redraw)
      : await change('POST', 'parts', fields(), ({ ids }) => known.has(ids[0]) ? 'Hattest du schon, ist dazugezählt' : 'Angelegt', redraw);
    if (ok) close();
  };

  sheet.showModal();
  if (!p.id) form.name.focus();
}
