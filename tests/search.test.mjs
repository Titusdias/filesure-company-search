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
  assert.ok(matches.some(hit => hit.match.field === 'former' && hit.match.kind === 'approximate' && hit.company.name === 'Quillon Agro India Private Limited'));
});

test('state and status narrow the same-name results without collapsing records', () => {
  const hits = find('Manthan logistics pvt ltd', { state:'Telangana', status:'Active' });
  assert.deepEqual(hits.map(hit => hit.company.cin), ['U16488TG1997PTC100685','U98736TG2000PTC157129']);
  assert.equal(find('', {status:'Active'}).length, 339);
  assert.equal(find('U16488TG1997PTC100685', {state:'Delhi'}).length, 0);
});

test('empty, invalid and very long input', () => {
  assert.equal(find('   ').length,600);
  for (const text of ['1','a','*','zzzzzz','unrelated company', 'x'.repeat(10000)]) assert.equal(find(text).length,0);
});

test('joined names with missing and extra letters reach the right sector', () => {
  for (const text of ['Bluepekinfra','BluepeakxInfra','BluepaekInfra']) {
    const hits = find(text);
    assert.equal(hits.length, 3);
    assert.ok(hits.every(h => h.company.name.startsWith('Bluepeak Infra') && h.match.kind === 'approximate'));
  }
});

test('prefer fewer extra words and the requested legal form after a typo', () => {
  const hits = names('Kaveriya Tradng Pvt Ltd');
  assert.deepEqual(hits.slice(0,5), Array(5).fill('Kaveriya Trading Private Limited'));
  assert.equal(hits[5], 'Kaveriya Trading India Private Limited');
  assert.equal(names('Manthan Logistcs Ltd')[0], 'Manthan Logistics Limited');
});

test('exact current, exact former and broader names keep distinct reasons', () => {
  const hits = find('Harbourly Electricals Private Limited');
  assert.deepEqual(hits[0].match, {field:'name',kind:'exact'});
  assert.deepEqual(hits[1].match, {field:'former',kind:'exact'});
  assert.equal(hits[3].match.kind,'words');
  assert.ok(hits[1].score < hits[3].score);
});

test('CIN explanations distinguish exact, partial and uncertain matches', () => {
  const cin = rows[0].cin;
  assert.deepEqual(find(cin)[0].match, {field:'cin',kind:'exact'});
  assert.equal(find(cin.slice(0,12))[0].match.kind, 'partial');
  assert.equal(find(cin.slice(0,20)+'X')[0].match.kind, 'approximate');
  assert.equal(find(cin.slice(0,19)+'XX').length, 0);
});

test('ampersand and and normalize alike without changing displayed names', () => {
  assert.equal(find('&%$#').length, 0);
  const fixture = parseCompanies(csv.replace('Chandika Textiles','Chandika & Textiles'));
  assert.equal(search(fixture, {text:'chandika and textiles'})[0].company.name, 'Chandika & Textiles Private Limited');
});

test('sort uses dates and numeric capital', () => {
  const recent = find('',{sort:'newest'});
  const rich = find('',{sort:'capital'});
  for (let i=1; i<rows.length; i++) {
    assert.ok(recent[i-1].company.date >= recent[i].company.date);
    assert.ok(rich[i-1].company.capital >= rich[i].company.capital);
  }
});

test('pasted CIN labels preserve exact and approximate number matching', () => {
  const {cin} = rows[0];
  for (const label of ['CIN: ', 'cin - ', 'CIN No. ']) {
    const top = find(label + cin)[0];
    assert.equal(top?.company.cin, cin);
    assert.deepEqual(top.match, {field:'cin', kind:'exact'});
  }
  assert.equal(find('CIN: ' + cin.slice(0,-1) + 'X')[0]?.match.kind, 'approximate');
  assert.equal(find('CIN: ' + cin.slice(0,-2) + 'XX').length, 0);
});

test('joined legal suffixes work on current and former names', () => {
  for (const suffix of ['PvtLtd', 'PrivateLtd', 'PvtLimited', 'Pvt.Ltd.']) {
    const text = 'Manthan Logistics ' + suffix;
    assert.deepEqual(names(text), names('Manthan Logistics Private Limited'), text);
    assert.equal(find('Everline Foods ' + suffix)[0]?.match.field, 'former');
  }
  assert.equal(find('BluepeakInfraPvtLtd')[0]?.company.name, 'Bluepeak Infra Private Limited');
});

test('typos in short or joined words retain the intended record', () => {
  for (const [text,name] of [
    ['Quillon Ago India', 'Quillon Agro India Private Limited'],
    ['Manthan Logistics Pvt Ldt', 'Manthan Logistics Private Limited'],
    ['BluepekInfra Private Limited', 'Bluepeak Infra Private Limited'],
    ['Blue peak infro','Bluepeak Infra India Limited']
  ]) {
    const hit = find(text).find(h => h.company.name === name);
    assert.equal(hit?.match.kind, 'approximate', text);
  }
  assert.equal(find('ago').length, 0);
  assert.equal(find('Quillon xyz').length, 0);
});

test('short prefixes cannot consume a token needed by a more specific term', () => {
  assert.deepEqual(names('Bluepeak i infra'), names('Bluepeak infra i'));
  assert.ok(names('Bluepeak i infra').includes('Bluepeak Infra India Limited'));
  assert.ok(names('Bluepeak i infra').every(name => name.includes('India')));
  assert.equal(find('Bluepeak x').length, 0);
});

test('reject impossible dates and corrupt amounts during loading', () => {
  for (const date of ['2023-02-29', '2023-13-10', '2023-01-00']) {
    assert.throws(() => parseCompanies(csv.replace(rows[0].date, date)));
  }
  assert.throws(() => parseCompanies(csv.replace(String(rows[0].capital), '9'.repeat(400))));
});
