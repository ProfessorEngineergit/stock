import { fold } from './lib.js';

const WORDS = { ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10 };
// "5 mm Bohrer" is a size, "5 Bohrer" is a number of things.
const UNIT = /^(m?v|k?w|m?a|mah|wh|mm|cm|m|zoll|kg|g|mg|ml|l|ohm|k|k?ohm|ω|[munpµ]?f|[munµ]?h|k?hz|mhz|ghz|bit|pin|polig|gb|tb|mb|fach|er)\b/i;

// "30 M3x8", "5x ESP32", "zwei Netzteile", "ESP32 3 Stück"
export function parse(line) {
  const text = line.trim().replace(/\s+/g, ' ').replace(/[.,;]+$/, '');
  let m = text.match(/^(\d{1,6}) ?(?:[x×*]|stk\.?|stück)? (.+)$/i);
  if (m && Number(m[1]) && !UNIT.test(m[2]) && !/^([x×*] ?)?\d/.test(m[2])) return { qty: Number(m[1]), name: m[2] };
  m = text.match(/^(.+) (\d{1,6}) ?(?:x|×|stk\.?|stück)$/i);
  if (m && Number(m[2])) return { qty: Number(m[2]), name: m[1] };
  m = text.match(/^(\p{L}+) (.+)$/u);
  if (m && WORDS[fold(m[1])] && !UNIT.test(m[2])) return { qty: WORDS[fold(m[1])], name: m[2] };
  return { qty: 1, name: text };
}

// Several things at once: one per line, or "30 M3x8, 5 ESP32" the way one says it.
export const split = text => text.split(/[\n;]+|, (?=\d+ ?[x×]? )/).map(s => s.trim()).filter(Boolean);

// What is meant by the letters so far. Every word has to fit, the start of a name counts most.
export function suggest(name, parts, limit = 5) {
  const query = fold(name).trim(), words = query.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return parts.map(part => {
    const title = fold(part.name), all = fold(`${part.name} ${part.info}`).split(/[^\p{L}\p{N}]+/u);
    if (!words.every(w => all.some(a => a.startsWith(w)) || (w.length > 2 && title.includes(w)))) return null;
    return { part, score: title === query ? 3 : title.startsWith(query) ? 2 : all.some(a => a.startsWith(words[0])) ? 1 : 0 };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, limit).map(hit => hit.part);
}

// Where the others of its kind are.
export function kinPlace(part, parts, kind) {
  const count = new Map();
  for (const p of parts) if (p.id !== part.id && p.place && (part.category ? p.category === part.category : kind(p) !== 'box' && kind(p) === kind(part))) count.set(p.place, (count.get(p.place) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}
