// The supplied CSV has a fixed schema and no quoted fields. Fail visibly if it changes.
const schema = 'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr';

export function parseCompanies(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== schema || !lines.length || csv.includes('"')) throw Error('Unexpected CSV format');
  const ids = new Set();
  return lines.map((line, i) => {
    const fields = line.split(',');
    const [cin, name, former, state, date, status, capital] = fields;
    if (fields.length !== 7 || !/^[A-Z0-9]{21}$/.test(cin) || ids.has(cin) ||
        !name || !state || !status || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d+$/.test(capital)) {
      throw Error('Invalid or duplicate record at row ' + (i + 2));
    }
    ids.add(cin);
    return { cin, name, former, state, date, status, capital: Number(capital),
      current: nameKey(name), previous: former ? nameKey(former) : null };
  });
}

function nameKey(text) {
  const normalized = text.toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\bpvt\b/g, 'private').replace(/\bltd\b/g, 'limited').trim();
  return { words: normalized.split(' '), flat: normalized.replaceAll(' ', '') };
}

// Optimal string alignment distance. One adjacent swap counts as one mistake.
function close(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return false;
  let older, prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(row[j-1] + 1, prev[j] + 1, prev[j-1] + (a[i-1] !== b[j-1]));
      if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) {
        row[j] = Math.min(row[j], older[j-2] + 1);
      }
      best = Math.min(best, row[j]);
    }
    if (best > limit) return false;
    older = prev;
    prev = row;
  }
  return prev[b.length] <= limit;
}

const MISS = Infinity;
function wordCost(q, word) {
  if (word === q) return 0;
  if (word.startsWith(q)) return 2;
  if (q.length >= 3 && word.includes(q)) return 4;
  if (q.length >= 4 && close(q, word, q.length >= 8 ? 2 : 1)) return 20;
  return MISS;
}

function nameCost(query, key, costsFor) {
  if (query.flat === key.flat) return 0;
  if (key.flat.startsWith(query.flat)) return 1;
  if (query.flat.length >= 3 && key.flat.includes(query.flat)) return 5;
  // Match out-of-order words once each, so repeated words cannot inflate relevance.
  const available = [...key.words];
  let cost = 6;
  for (const q of query.words) {
    const costs = available.map(word => costsFor(q, word));
    const min = Math.min(...costs);
    if (min === MISS) {
      // Covers joined words with a typo, e.g. "bluepekinfra".
      const prefix = key.flat.slice(0, query.flat.length);
      return query.flat.length >= 5 && close(query.flat, prefix, 1) ? 30 : MISS;
    }
    available.splice(costs.indexOf(min), 1);
    cost += min;
  }
  return cost;
}

function cinCost(q, cin) {
  if (cin === q) return 0;
  if (cin.includes(q)) return 2;
  if (q.length >= 20 && close(q, cin, 1)) return 20;
  return MISS;
}

const order = {
  relevance: (a, b) => a.score - b.score,
  name: (a, b) => a.company.name.localeCompare(b.company.name),
  newest: (a, b) => b.company.date.localeCompare(a.company.date),
  oldest: (a, b) => a.company.date.localeCompare(b.company.date),
  capital: (a, b) => b.company.capital - a.company.capital,
};

export function search(companies, { text = '', state, status, sort = 'relevance' } = {}) {
  text = text.trim();
  if (text.length > 120) return [];
  const query = nameKey(text);
  if (text && !query.flat) return [];
  const number = query.flat.toUpperCase();
  const hasDigits = /\d/.test(number);
  // Full CINs have many digits, whereas none of these company names have any.
  const idOnly = (number.match(/\d/g) || []).length >= 3;
  // Many rows reuse the same few words. Keep the edit-distance work per query.
  const cache = new Map();
  function costsFor(q, word) {
    const key = q + ':' + word;
    if (!cache.has(key)) cache.set(key, wordCost(q, word));
    return cache.get(key);
  }
  const hits = [];
  for (const company of companies) {
    if ((state && company.state !== state) || (status && company.status !== status)) continue;
    let score = 0, byFormer = false;
    if (text) {
      const current = idOnly ? MISS : nameCost(query, company.current, costsFor);
      const previous = !idOnly && company.previous ? nameCost(query, company.previous, costsFor) : MISS;
      const id = hasDigits ? cinCost(number, company.cin) : MISS;
      score = Math.min(id, current, previous);
      if (score === MISS) continue;
      byFormer = previous < current && previous < id;
      if (byFormer) score += 0.5;
    }
    hits.push({ company, score, byFormer });
  }
  return hits.sort(order[sort]);
}
