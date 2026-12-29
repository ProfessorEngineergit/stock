import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kind } from '../public/lib.js';
import { kinPlace, parse, split, suggest } from '../public/quick.js';

test('amounts are told apart from sizes', () => {
  const cases = {
    'ESP32': [1, 'ESP32'], '5 ESP32': [5, 'ESP32'], '5x ESP32': [5, 'ESP32'], '5 x ESP32': [5, 'ESP32'], 'ESP32 3 Stück': [3, 'ESP32'], '30 M3x8': [30, 'M3x8'],
    'zwei Netzteile': [2, 'Netzteile'], '5 mm Bohrer': [1, '5 mm Bohrer'], '12V Netzteil': [1, '12V Netzteil'], '4 x 20 Schraube': [1, '4 x 20 Schraube'], 'M3 x 8': [1, 'M3 x 8'], '220 Ohm': [1, '220 Ohm'],
  };
  for (const [line, [qty, name]] of Object.entries(cases)) assert.deepEqual(parse(line), { qty, name }, line);
});

test('several things in one go', () => {
  assert.deepEqual(split('30 M3x8, 5 ESP32'), ['30 M3x8', '5 ESP32']);
  assert.deepEqual(split('Netzteil 5,1 V, schwarz\nLötzinn'), ['Netzteil 5,1 V, schwarz', 'Lötzinn']);
});

const parts = [
  { id: 1, name: 'M3 x 8 Zylinderkopf', info: 'Edelstahl', category: 'Schrauben', place: 'C-01' },
  { id: 2, name: 'ESP32-S3 DevKit', info: 'N16R8', category: 'Elektronik', place: 'A-01' },
];
test('suggestions need every word to fit', () => {
  assert.deepEqual(suggest('esp', parts).map(p => p.id), [2]);
  assert.deepEqual(suggest('m3x8', parts).map(p => p.id), [1]);
  assert.deepEqual(suggest('m3 mutter', parts), []);
});
test('a new part is offered the drawer of its kin', () => {
  assert.equal(kinPlace({ id: 9, name: 'M4 Bolzen', category: 'Schrauben' }, parts, kind), 'C-01');
  assert.equal(kinPlace({ id: 9, name: 'Gummiente', category: '' }, parts, kind), '');
});
