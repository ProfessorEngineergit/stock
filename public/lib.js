export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const state = { parts: [], places: [], ai: false };

export async function api(method, path, body) {
  const raw = body instanceof Blob;
  let res;
  try {
    res = await fetch('/api/' + path, {
      method,
      headers: { 'x-stock': '1', ...(body && { 'content-type': raw ? 'image/jpeg' : 'application/json' }) },
      body: body && (raw ? body : JSON.stringify(body)),
    });
  } catch {
    $('#offline').hidden = false;
    throw new Error('Keine Verbindung. Deine Eingabe ist noch da.');
  }
  $('#offline').hidden = true;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Fehler ${res.status}`);
  return data;
}

export async function load() { Object.assign(state, await api('GET', 'state')); }

export function toast(text, undoOp, after) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(text)}</span>${undoOp ? '<button type="button">Rückgängig</button>' : ''}`;
  // Typing fast leaves a trail of these, two are enough.
  $('#toasts').append(el);
  while ($('#toasts').children.length > 2) $('#toasts').firstElementChild.remove();
  let timer;
  const arm = ms => { clearTimeout(timer); timer = setTimeout(() => el.remove(), ms); };
  el.onpointerenter = () => clearTimeout(timer);
  el.onpointerleave = () => arm(4000);
  if (undoOp) el.lastElementChild.onclick = async () => {
    el.remove();
    try { await api('POST', 'undo/' + undoOp); await load(); after?.(); toast('Zurückgenommen'); }
    catch (error) { toast(error.message); }
  };
  arm(undoOp ? 10000 : 3500);
}

// Run a change, reload, redraw, offer to take it back.
export async function change(method, path, body, message, redraw) {
  try {
    const done = await api(method, path, body);
    await load();
    redraw?.();
    toast(typeof message === 'function' ? message(done) : message, done.op, redraw);
    return done;
  } catch (error) {
    toast(error.message);
    return false;
  }
}

export function status(p) {
  if (p.qty === 0) return p.onWay ? { key: 'way', text: `${p.onWay} unterwegs` } : { key: 'empty', text: 'leer' };
  if (p.minQty && p.qty < p.minQty) return { key: 'low', text: 'wird knapp' };
  return p.onWay ? { key: 'way', text: `+${p.onWay} unterwegs` } : { key: 'ok', text: 'da' };
}

export const fold = s => String(s).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/ω/g, 'ohm').replace(/(\d)\s*[x×]\s*(\d)/g, '$1x$2');

export function search(query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return state.parts;
  return state.parts.filter(p => { const hay = fold(`${p.name} ${p.info} ${p.category} ${p.place}`); return words.every(w => hay.includes(w)); });
}

const SHAPES = {
  board: '<rect x="12" y="16" width="40" height="32" rx="4"/><rect x="24" y="25" width="16" height="14"/><path d="M18 16V9m9 7V9m10 7V9m9 7V9M18 55v-7m9 7v-7m10 7v-7m9 7v-7"/>',
  screw: '<path d="M18 9h28v12H18zM26 21h12v30l-6 6-6-6zM26 30h12M26 38h12M26 46h12"/>',
  nut: '<path d="M32 7l22 12.500v25L32 57 10 44.500v-25z"/><circle cx="32" cy="32" r="11"/>',
  spool: '<circle cx="32" cy="32" r="25"/><circle cx="32" cy="32" r="16"/><circle cx="32" cy="32" r="6"/>',
  plug: '<path d="M22 8v14m20-14v14M14 22h36v9a18 18 0 01-36 0zM32 49v9"/>',
  light: '<rect x="5" y="23" width="54" height="18" rx="4"/><circle cx="18" cy="32" r="4"/><circle cx="32" cy="32" r="4"/><circle cx="46" cy="32" r="4"/>',
  tool: '<path d="M40 9a13 13 0 00-12 18L10 45a6 6 0 009 9l18-18a13 13 0 0018-16l-9 8-8-8 8-9a13 13 0 00-6-2z"/>',
  box: '<path d="M10 20l22-11 22 11v24L32 55 10 44zM10 20l22 11 22-11M32 31v24"/>',
};
const KINDS = [
  ['board', /esp|raspberry|arduino|board|sensor|platine|elektronik/], ['nut', /mutter|scheibe|lager/], ['screw', /schraube|zylinderkopf|senkkopf|bolzen/],
  ['spool', /filament|spule/], ['plug', /netzteil|kabel|stecker|strom|batterie|akku/], ['light', /led|lampe|licht/], ['tool', /zange|schluessel|bohrer|werkzeug|loet|saege/],
];
// The name says more than the category: a nut is often filed under screws.
export function kind(p) {
  for (const text of [fold(p.name), fold(p.category)]) for (const [key, words] of KINDS) if (words.test(text)) return key;
  return 'box';
}
export const icon = p => `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${SHAPES[kind(p)]}</svg>`;
export const picture = p => p.photo ? `<img src="/photos/${esc(p.photo)}" alt="" loading="lazy">` : icon(p);

// The cabinet is the whole app in one picture: every drawer, how full it is, and which ones hold the answer.
export function cabinet({ open = new Set(), current = '' } = {}) {
  const rows = new Map();
  for (const place of state.places) {
    const group = place.code.split('-')[0];
    rows.set(group, [...(rows.get(group) ?? []), place]);
  }
  return `<div class="cabinet">${[...rows.values()].map(row => `<div class="shelf">${row.map(({ code, name }) => {
    const n = state.parts.filter(p => p.place === code).length;
    return `<a class="drawer${open.has(code) ? ' open' : ''}" href="/orte/${encodeURIComponent(code)}" data-code="${esc(code)}"${current === code ? ' aria-current="true"' : ''} aria-label="Schublade ${esc(code)}${name ? ', ' + esc(name) : ''}, ${n} Teile">
      <span class="label"><b>${esc(code)}</b><small>${esc(name) || (n ? n + (n === 1 ? ' Teil' : ' Teile') : 'frei')}</small></span>
      <span class="fill" aria-hidden="true">${'<i></i>'.repeat(Math.min(n, 6))}</span><span class="knob" aria-hidden="true"></span></a>`;
  }).join('')}</div>`).join('')}</div>`;
}

export function placeOptions(selected) {
  return `<option value="">ohne Schublade</option>` + state.places.map(p => `<option value="${esc(p.code)}"${p.code === selected ? ' selected' : ''}>${esc(p.code)}${p.name ? ' · ' + esc(p.name) : ''}</option>`).join('');
}

// Phone photos are far bigger than needed to recognise a screw.
export async function shrink(source, max = 1600) {
  const bitmap = source instanceof Blob ? await createImageBitmap(source) : source;
  const w = bitmap.videoWidth || bitmap.width, h = bitmap.videoHeight || bitmap.height;
  const k = Math.min(1, max / Math.max(w, h));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85));
}
