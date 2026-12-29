import { $, $$, load } from './lib.js';
import { home } from './home.js';
import { scan } from './scan.js';
import { buy } from './buy.js';
import { places } from './places.js';
import { cloud } from './cloud.js';

const view = $('#view');
let current = null;

function route() {
  current?.leave?.();
  view.onclick = view.onsubmit = view.oninput = null;
  if ($('#sheet').open) $('#sheet').close();
  const [, first = '', second] = location.pathname.split('/');
  current = first === 'scan' ? scan(view) : first === 'kaufen' ? buy(view) : first === 'orte' ? places(view, second && decodeURIComponent(second)) : home(view);
  cloud.stage(first ? 'side' : 'hero');
  for (const a of $$('nav a')) a.toggleAttribute('aria-current', a.pathname === '/' + first);
}

async function start() {
  try { await load(); route(); }
  catch (error) { view.innerHTML = ''; view.insertAdjacentHTML('beforeend', '<p class="empty">Stock antwortet nicht.</p>'); console.error(error); }
}

document.addEventListener('click', e => {
  if (e.target.closest('[data-act=reload]')) return void // The light on the edge of a pane follows the pointer.
addEventListener('pointermove', e => {
  for (const pane of $$('.panel, .stat, .part, .cabinet, .verdict, .coming')) {
    const box = pane.getBoundingClientRect();
    if (box.bottom < -200 || box.top > innerHeight + 200) continue;
    pane.style.setProperty('--x', `${e.clientX - box.left}px`);
    pane.style.setProperty('--y', `${e.clientY - box.top}px`);
  }
}, { passive: true });

start();
  const a = e.target.closest('a[href^="/"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.hasAttribute('download')) return;
  e.preventDefault();
  history.pushState(null, '', a.getAttribute('href'));
  route();
  scrollTo(0, 0);
});
addEventListener('popstate', route);

document.addEventListener('keydown', e => {
  if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName) && $('#q')) { e.preventDefault(); $('#q').focus(); }
});

// Someone else, or the same person on another device, may have changed things meanwhile.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || !current || $('#sheet').open || /input|textarea|select/i.test(document.activeElement.tagName)) return;
  try { await load(); current(); } catch { /* the offline bar already says so */ }
});

// The light on the edge of a pane follows the pointer.
addEventListener('pointermove', e => {
  for (const pane of $$('.panel, .stat, .part, .cabinet, .verdict, .coming')) {
    const box = pane.getBoundingClientRect();
    if (box.bottom < -200 || box.top > innerHeight + 200) continue;
    pane.style.setProperty('--x', `${e.clientX - box.left}px`);
    pane.style.setProperty('--y', `${e.clientY - box.top}px`);
  }
}, { passive: true });

start();
