import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sameText } from './match.ts';

export type Part = {
  id: number; name: string; info: string; category: string; qty: number; onWay: number;
  minQty: number; place: string; photo: string; createdAt: string; updatedAt: string;
};
export type PartInput = Partial<Pick<Part, 'name' | 'info' | 'category' | 'qty' | 'onWay' | 'minQty' | 'place' | 'photo'>>;
export type Place = { code: string; name: string };

export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

type Row = Record<string, unknown>;
const COLUMNS = 'id, name, info, category, qty, on_way AS onWay, min_qty AS minQty, place, photo, created_at AS createdAt, updated_at AS updatedAt';

export function openStore(dir: string) {
  mkdirSync(join(dir, 'photos'), { recursive: true });
  const db = new DatabaseSync(join(dir, 'stock.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS places (code TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS parts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, info TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
      qty INTEGER NOT NULL DEFAULT 0, on_way INTEGER NOT NULL DEFAULT 0, min_qty INTEGER NOT NULL DEFAULT 0,
      place TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS history (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, changes TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0);
  `);
  if (!(db.prepare('SELECT count(*) AS n FROM places').get() as Row).n) {
    const add = db.prepare('INSERT INTO places (code) VALUES (?)');
    for (const row of 'ABCD') for (let i = 1; i <= 4; i++) add.run(`${row}-0${i}`);
  }

  const parts = () => db.prepare(`SELECT ${COLUMNS} FROM parts WHERE deleted_at IS NULL ORDER BY updated_at DESC, id DESC`).all() as unknown as Part[];
  const places = () => db.prepare('SELECT code, name FROM places ORDER BY code').all() as unknown as Place[];
  const raw = (id: number) => db.prepare('SELECT * FROM parts WHERE id = ?').get(id) as Row | undefined;
  const get = (id: number) => db.prepare(`SELECT ${COLUMNS} FROM parts WHERE id = ? AND deleted_at IS NULL`).get(id) as unknown as Part | undefined;

  function clean(input: PartInput): PartInput {
    const out: PartInput = {};
    for (const key of ['name', 'info', 'category', 'place', 'photo'] as const) {
      if (input[key] === undefined) continue;
      if (typeof input[key] !== 'string') throw new Problem(400, `${key} muss Text sein`);
      out[key] = input[key].trim().slice(0, 200);
    }
    for (const key of ['qty', 'onWay', 'minQty'] as const) {
      if (input[key] === undefined) continue;
      const n = Number(input[key]);
      if (!Number.isInteger(n) || n < 0 || n > 1_000_000) throw new Problem(400, 'Anzahl muss eine ganze Zahl ab 0 sein');
      out[key] = n;
    }
    if (out.photo && !/^[a-f0-9-]+\.jpg$/.test(out.photo)) throw new Problem(400, 'Unbekanntes Foto');
    if (out.place && !db.prepare('SELECT 1 FROM places WHERE code = ?').get(out.place)) throw new Problem(400, `Schublade ${out.place} gibt es nicht`);
    return out;
  }

  // Every write goes through here, so every write can be taken back.
  type Change = { id: number; before: Row | null; after: Row };
  function record(write: (changes: Change[]) => void): { op: number; ids: number[] } {
    db.exec('BEGIN');
    try {
      const changes: Change[] = [];
      write(changes);
      const { lastInsertRowid } = db.prepare('INSERT INTO history (at, changes) VALUES (?, ?)').run(new Date().toISOString(), JSON.stringify(changes));
      db.exec('COMMIT');
      return { op: Number(lastInsertRowid), ids: changes.map(c => c.id) };
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  const stamp = () => new Date().toISOString();

  // Entering the same thing twice means two of it, not two entries. A different size or value stays its own part.
  function findSame(name: string, info: string) {
    const named = parts().filter(p => sameText(p.name, name));
    return named.find(p => sameText(p.info, info)) ?? (named.length === 1 && (!info || !named[0].info) ? named[0] : undefined);
  }

  function insert(changes: Change[], input: PartInput) {
    const p = clean(input);
    if (!p.name) throw new Problem(400, 'Ein Teil braucht einen Namen');
    const twin = findSame(p.name, p.info ?? '');
    if (twin) {
      return update(changes, twin.id, {
        qty: twin.qty + (p.qty ?? 0), onWay: twin.onWay + (p.onWay ?? 0), minQty: twin.minQty || p.minQty,
        info: twin.info || p.info, category: twin.category || p.category, place: twin.place || p.place, photo: twin.photo || p.photo,
      });
    }
    const now = stamp();
    const { lastInsertRowid } = db.prepare('INSERT INTO parts (name, info, category, qty, on_way, min_qty, place, photo, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(p.name, p.info ?? '', p.category ?? '', p.qty ?? 0, p.onWay ?? 0, p.minQty ?? 0, p.place ?? '', p.photo ?? '', now, now);
    const id = Number(lastInsertRowid);
    changes.push({ id, before: null, after: raw(id)! });
  }

  function update(changes: Change[], id: number, input: PartInput, deletedAt: string | null = null) {
    const current = get(id);
    if (!current) throw new Problem(404, 'Das Teil gibt es nicht mehr');
    const next = { ...current, ...clean(input) };
    if (!next.name) throw new Problem(400, 'Ein Teil braucht einen Namen');
    const before = raw(id)!;
    db.prepare('UPDATE parts SET name=?, info=?, category=?, qty=?, on_way=?, min_qty=?, place=?, photo=?, updated_at=?, deleted_at=? WHERE id=?')
      .run(next.name, next.info, next.category, next.qty, next.onWay, next.minQty, next.place, next.photo, stamp(), deletedAt, id);
    changes.push({ id, before, after: raw(id)! });
  }

  return {
    dir, parts, places, get,
    create: (input: PartInput) => record(c => insert(c, input)),
    change: (id: number, input: PartInput) => record(c => update(c, id, input)),
    remove: (id: number) => record(c => update(c, id, {}, stamp())),
    // Several finds from one photo are one step to undo.
    batch(items: (PartInput & { id?: number; add?: number })[]) {
      if (!Array.isArray(items) || !items.length || items.length > 100) throw new Problem(400, 'Nichts ausgewählt');
      return record(c => {
        for (const { id, add, ...input } of items) {
          if (!id) { insert(c, input); continue; }
          const current = get(id);
          if (!current) throw new Problem(404, 'Das Teil gibt es nicht mehr');
          update(c, id, { ...input, qty: add ? current.qty + add : input.qty });
        }
      });
    },
    undo(op: number) {
      const row = db.prepare('SELECT changes FROM history WHERE id = ? AND undone = 0').get(op) as { changes: string } | undefined;
      if (!row) throw new Problem(404, 'Schon rückgängig gemacht');
      const changes = JSON.parse(row.changes) as Change[];
      db.exec('BEGIN');
      try {
        for (const { id, before, after } of [...changes].reverse()) {
          if (JSON.stringify(raw(id)) !== JSON.stringify(after)) throw new Problem(409, 'Wurde inzwischen wieder geändert');
          if (!before) db.prepare('UPDATE parts SET deleted_at = ? WHERE id = ?').run(stamp(), id);
          else db.prepare('UPDATE parts SET name=?, info=?, category=?, qty=?, on_way=?, min_qty=?, place=?, photo=?, updated_at=?, deleted_at=? WHERE id=?')
            .run(...(['name', 'info', 'category', 'qty', 'on_way', 'min_qty', 'place', 'photo', 'updated_at', 'deleted_at', 'id'].map(k => before[k] as string | number | null)));
        }
        db.prepare('UPDATE history SET undone = 1 WHERE id = ?').run(op);
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    savePlace(code: string, name: string) {
      const c = String(code).trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9-]{0,11}$/.test(c)) throw new Problem(400, 'Kürzel: bis zu 12 Zeichen aus A bis Z, 0 bis 9 und Bindestrich');
      db.prepare('INSERT INTO places (code, name) VALUES (?, ?) ON CONFLICT(code) DO UPDATE SET name = excluded.name').run(c, String(name ?? '').trim().slice(0, 60));
    },
    removePlace(code: string) {
      if (db.prepare('SELECT 1 FROM parts WHERE place = ? AND deleted_at IS NULL').get(code)) throw new Problem(409, 'In der Schublade liegt noch etwas');
      db.prepare('DELETE FROM places WHERE code = ?').run(code);
    },
    close: () => db.close(),
  };
}
export type Store = ReturnType<typeof openStore>;
