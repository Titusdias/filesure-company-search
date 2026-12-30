import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCompanies, search } from '../search.mjs';

const csv = readFileSync(new URL('../companies.csv', import.meta.url), 'utf8');
const rows = parseCompanies(csv);
const find = (text, options) => search(rows, { text, ...options });
const names = text => find(text).map(hit => hit.company.name);

test('all records load and duplicates by name are preserved', () => {
  assert.equal(rows.length, 600);
  assert.equal(new Set(rows.map(c => c.cin)).size, 600);
  assert.equal(rows.filter(c => c.former).length, 90);
  assert.equal(names('Manthan Logistics Pvt Ltd').filter(n => n === 'Manthan Logistics Private Limited').length, 5);
  assert.throws(() => parseCompanies(csv.trim() + '\n' + csv.split('\n')[1]));
});

test('all CINs are unique top results, including after a last-character typo', () => {
  for (const row of rows) {
    assert.equal(find(row.cin.toLowerCase())[0].company, row);
    assert.equal(find(row.cin.slice(0,-1) + 'X')[0].company, row);
  }
});

test('every current and former name retrieves its original company', () => {
  for (const row of rows) {
    assert.ok(find(row.name).some(hit => hit.company === row && hit.score === 0));
    if (row.former) assert.ok(find(row.former).some(hit => hit.company === row && hit.score <= 0.5));
  }
});

test('punctuation, short forms, partial names, swaps, insertions and omissions', () => {
  const name = 'Bluepeak Infra India Limited';
  for (const text of ['bluepeak infra (India) ltd.', 'bLuEpeAk', 'bluepaek infra', 'Bluepeek', 'bluepeakx', 'bluepek', 'infra bluepe', 'bluepeakinfra']) {
    assert.ok(names(text).includes(name), text);
  }
  assert.equal(find('U16488 TG 1997 PTC 100685')[0].company.cin, 'U16488TG1997PTC100685');
  assert.equal(find('100685')[0].company.cin, 'U16488TG1997PTC100685');
});

test('typo in a former name is explained and the matching record survives filters', () => {
  const matches = find('Everlien Foods Private Limited', { state:'West Bengal', status:'Active' });
  assert.ok(matches.some(hit => hit.byFormer && hit.company.name === 'Quillon Agro India Private Limited'));
});

test('state and status narrow the same-name results without collapsing records', () => {
  const hits = find('Manthan logistics pvt ltd', { state:'Telangana', status:'Active' });
  assert.deepEqual(hits.map(hit => hit.company.cin), ['U16488TG1997PTC100685','U98736TG2000PTC157129']);
  assert.equal(find('', {status:'Active'}).length, 339);
  assert.equal(find('U16488TG1997PTC100685', {state:'Delhi'}).length, 0);
});

test('empty, invalid and very long input', () => {
  assert.equal(find('   ').length,600);
  for (const text of ['*','zzzzzz','unrelated company', 'x'.repeat(10000)]) assert.equal(find(text).length,0);
});

test('sort uses dates and numeric capital', () => {
  const recent = find('',{sort:'newest'});
  const rich = find('',{sort:'capital'});
  for (let i=1; i<rows.length; i++) {
    assert.ok(recent[i-1].company.date >= recent[i].company.date);
    assert.ok(rich[i-1].company.capital >= rich[i].company.capital);
  }
});
