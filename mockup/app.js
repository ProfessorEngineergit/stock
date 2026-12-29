// Beispieldaten. Im Mockup liegt alles im localStorage, später in SQLite.
const SEED = [
  { id: 1, name: "ESP32-S3 DevKit", info: "N16R8, USB-C", cat: "Elektronik", icon: "board", qty: 3, loc: "A-01", added: "12.11.2026" },
  { id: 2, name: "Raspberry Pi 3B", info: "im Sprachassistenten", cat: "Elektronik", icon: "board", qty: 1, loc: "A-02", added: "28.12.2026" },
  { id: 3, name: "WS2812B LED Streifen", info: "60 LEDs/m, 5 V, ca. 2 m", cat: "Elektronik", icon: "led", qty: 1, loc: "B-01", added: "03.10.2026" },
  { id: 4, name: "M3 x 8 Zylinderkopf", info: "Edelstahl, DIN 912", cat: "Schrauben", icon: "screw", qty: 14, min: 30, loc: "C-01", added: "21.09.2026" },
  { id: 5, name: "M3 Einschmelzmuttern", info: "Messing, 5 mm", cat: "Schrauben", icon: "nut", qty: 86, loc: "C-02", added: "21.09.2026" },
  { id: 6, name: "PLA Filament schwarz", info: "1,75 mm, 1 kg", cat: "3D-Druck", icon: "spool", qty: 2, loc: "D-01", added: "02.12.2026" },
  { id: 7, name: "PETG Filament orange", info: "1,75 mm, 1 kg", cat: "3D-Druck", icon: "spool", qty: 0, way: 1, loc: "D-01", added: "27.12.2026" },
  { id: 8, name: "USB-C Netzteil 27 W", info: "5,1 V / 5 A", cat: "Strom", icon: "plug", qty: 0, way: 2, loc: "B-02", added: "28.12.2026" },
  { id: 9, name: "Widerstände 220 Ω", info: "1/4 W, 1 %", cat: "Elektronik", icon: "res", qty: 120, loc: "A-03", added: "14.08.2026" },
  { id: 10, name: "NEMA 17 Schrittmotor", info: "1,7 A, 40 mm", cat: "Mechanik", icon: "motor", qty: 2, loc: "B-03", added: "05.11.2026" },
  { id: 11, name: "Dupont Kabel", info: "20 cm, gemischt", cat: "Strom", icon: "plug", qty: 3, loc: "A-04", added: "14.08.2026" },
  { id: 12, name: "Kugellager 608ZZ", info: "8 x 22 x 7 mm", cat: "Mechanik", icon: "nut", qty: 8, loc: "B-03", added: "05.11.2026" }
];

const PLACES = ["A-01","A-02","A-03","A-04","B-01","B-02","B-03","B-04","C-01","C-02","C-03","C-04","D-01","D-02","D-03","D-04"];

const Store = {
  all() { try { return JSON.parse(localStorage.getItem("stock")) || structuredClone(SEED); } catch { return structuredClone(SEED); } },
  save(items) { localStorage.setItem("stock", JSON.stringify(items)); },
  add(part) { const items = this.all(); items.unshift({ id: Date.now(), added: new Date().toLocaleDateString("de-DE"), qty: 0, ...part }); this.save(items); },
  patch(id, fn) { const items = this.all(); const p = items.find(i => i.id === id); if (p) fn(p); this.save(items); },
  reset() { localStorage.removeItem("stock"); }
};

const ICONS = {
  board: '<rect x="10" y="14" width="44" height="36" rx="4"/><rect x="22" y="24" width="18" height="16"/><path d="M14 14V8m8 6V8m8 6V8m8 6V8m8 6V8M14 56v-6m8 6v-6m8 6v-6m8 6v-6m8 6v-6"/>',
  led: '<rect x="4" y="24" width="56" height="16" rx="3"/><circle cx="17" cy="32" r="4" fill="var(--accent)"/><circle cx="32" cy="32" r="4"/><circle cx="47" cy="32" r="4"/><path d="M17 18v-6m15 6v-6m15 6v-6"/>',
  screw: '<path d="M18 10h28v12H18zM26 22h12v30l-6 6-6-6zM26 30h12M26 37h12M26 44h12"/>',
  nut: '<path d="M32 6l23 13v26L32 58 9 45V19z"/><circle cx="32" cy="32" r="11"/>',
  spool: '<circle cx="32" cy="32" r="26"/><circle cx="32" cy="32" r="17" stroke="var(--accent)" stroke-width="8"/><circle cx="32" cy="32" r="7"/>',
  plug: '<path d="M22 8v14m20-14v14M14 22h36v10a18 18 0 01-36 0zM32 50v10"/>',
  res: '<path d="M4 32h12m32 0h12"/><rect x="16" y="22" width="32" height="20" rx="8"/><path d="M25 22v20M32 22v20M40 22v20"/>',
  motor: '<rect x="10" y="16" width="44" height="42" rx="6"/><circle cx="32" cy="37" r="12"/><path d="M32 16V6"/>'
};
const icon = k => `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICONS[k] || ICONS.nut}</svg>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function status(p) {
  if (p.way) return { cls: "way", text: `${p.way} unterwegs` };
  if (p.qty === 0) return { cls: "warn", text: "leer" };
  if (p.min && p.qty < p.min) return { cls: "warn", text: "wird knapp" };
  return { cls: "ok", text: "da" };
}

// Ganz einfache Suche fürs Mockup. Später macht Haiku den Abgleich.
function findParts(q) {
  const words = q.toLowerCase().replace(/ohm/g, "ω").split(/[^a-z0-9äöüßω]+/).filter(w => w.length > 1);
  if (!words.length) return [];
  return Store.all()
    .map(p => { const hay = `${p.name} ${p.info} ${p.cat}`.toLowerCase(); return { p, n: words.filter(w => hay.includes(w)).length }; })
    .filter(x => x.n).sort((a, b) => b.n - a.n).map(x => x.p);
}

function toast(text) {
  const t = document.createElement("div");
  t.className = "toast"; t.role = "status"; t.textContent = text;
  document.body.append(t); setTimeout(() => t.remove(), 2400);
}

(function header() {
  const pages = [["index.html","Bestand"],["scan.html","Scannen"],["pruefen.html","Vor dem Kauf"],["orte.html","Orte"]];
  const here = location.pathname.split("/").pop() || "index.html";
  document.body.insertAdjacentHTML("afterbegin",
    `<header class="top"><a class="logo" href="index.html"><i></i>stock</a><nav aria-label="Hauptmenü">${pages.map(([h, l]) =>
      `<a href="${h}"${h === here ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav></header>`);
})();
