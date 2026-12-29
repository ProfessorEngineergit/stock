import type { Part } from './db.ts';

export type Verdict = 'have' | 'way' | 'empty' | 'similar' | 'missing';
export type Check = { wanted: string; verdict: Verdict; ids: number[] };

export const fold = (text: string) => text.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/ohm|ω/g, ' ohm ').replace(/(\d)\s*[x×]\s*(\d)/g, '$1x$2');

const plain = (text: string) => fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const sameText = (a: string, b: string) => plain(a) === plain(b);

const words = (text: string) => fold(text).split(/[^a-z0-9]+/).filter(w => w.length > 1);

export function verdictFor(part: Part): Verdict {
  return part.qty > 0 ? 'have' : part.onWay > 0 ? 'way' : 'empty';
}

// Word matching for when there is no model to ask.
export function checkByWords(lines: string[], parts: Part[]): Check[] {
  return lines.map(wanted => {
    const asked = words(wanted);
    const hits = parts
      .map(part => {
        const have = words(`${part.name} ${part.info} ${part.category}`);
        const found = asked.filter(a => have.some(h => h === a || (a.length > 2 && h.startsWith(a)) || (h.length > 3 && a.startsWith(h))));
        return { part, score: asked.length ? found.length / asked.length : 0 };
      })
      .filter(hit => hit.score > 0.3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    const best = hits[0];
    return {
      wanted,
      verdict: !best ? 'missing' : best.score >= 0.6 ? verdictFor(best.part) : 'similar',
      ids: hits.map(h => h.part.id),
    };
  });
}
