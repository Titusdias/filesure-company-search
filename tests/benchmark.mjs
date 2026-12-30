// Deterministic cases generated independently of the engine's normalized keys.
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { parseCompanies, search } from '../search.mjs';

const rows = parseCompanies(readFileSync(new URL('../companies.csv', import.meta.url), 'utf8'));
const cases = [];
const add = (group, text, target, filters = {}) => cases.push({group, text, target, filters});
const states = new Set(rows.map(c => c.state));
const statuses = new Set(rows.map(c => c.status));
const short = s => s.replace('Private', 'Pvt.').replace('Limited','Ltd.');
const drop = s => s.slice(0, 3) + s.slice(4);
const swap = s => s[0] + s[2] + s[1] + s.slice(3);

for (const [i,c] of rows.entries()) {
  add('Registered name', c.name, c);
  add('CIN', c.cin, c);
  if (c.former) add('Former name', c.former, c);
  if (i % 3 === 0) add('Name typo', i % 2 ? swap(c.name) : drop(c.name), c);
  if (i % 5 === 0) add('CIN typo', c.cin.slice(0, 11) + 'X' + c.cin.slice(12), c);
  if (i % 6 === 0) add('Abbreviation', short(c.name), c);
  if (i % 10 === 0) {
    const [brand,sector,...rest] = c.name.split(' ');
    add('Joined typo', drop(brand) + sector, c);
    add('Reordered', [sector,brand,...rest].join(' '), c);
  }
  if (i % 20 === 0) add('Punctuation', '   ' + c.name.toUpperCase().replaceAll(' ', ' -  ') + '  ', c);
}
for (const c of rows.filter(c => rows.some(r => r !== c && r.name === c.name)).slice(0,60)) {
  add('Same name + filters', c.name, c, {state:c.state,status:c.status});
}

const invalid = ['zzzzzz','xyqwerty123','orange satellite','---','<script>alert(1)</script>',
  '☃','🔍','000000000000000000000','totally unrelated','nilgiriqzzzzz','___','*','😀😀',
  'x'.repeat(10000),'12'.repeat(61),'qazwsxedc','bluepeak insurance','reliance industries',
  'manthan airlines','tata motors','pvt invalid','&%$#','99xqq','U16488TG1997PTC1006XX','metro rail'];

const stats = {}, times = [], failures = [];
for (const {group, text, target, filters} of cases) {
  const start = performance.now();
  const hits = search(rows, {text, ...filters});
  times.push(performance.now()-start);
  const rank = hits.findIndex(hit => hit.company.cin === target.cin) + 1;
  const s = stats[group] ??= {cases:0, first:0, top5:0, found:0};
  s.cases++;
  if (rank === 1) s.first++;
  if (rank && rank <= 5) s.top5++;
  if (rank) s.found++;
  else failures.push({group,text,cin:target.cin});
}
let filtersPassed = 0;
for (const state of states) for (const status of statuses) {
  const expected = rows.filter(c => c.state === state && c.status === status);
  const result = search(rows, {state,status});
  if (result.length === expected.length && result.every((h,i) => h.company.cin === expected[i].cin)) filtersPassed++;
}
const falsePositives = invalid.filter(text => search(rows, {text}).length);
times.sort((a,b) => a-b);
const percentile = p => Number(times[Math.ceil(times.length*p)-1].toFixed(2));
console.log(JSON.stringify({node:process.version, stats, rankedCases:cases.length, filtersPassed,
  filterCases:states.size*statuses.size, invalidCases:invalid.length, falsePositives,
  medianMs:percentile(.5), p95Ms:percentile(.95), misses:failures.length, examples:failures.slice(0,4)},null,2));
