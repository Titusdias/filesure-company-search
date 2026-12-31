// The supplied CSV has a fixed schema and no quoted fields. Fail visibly if it changes.
const schema = 'company_number,name,old_name,state,incorporated,status,paid_up_capital_inr';

export function parseCompanies(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== schema || !lines.length || csv.includes('"')) throw Error('Unexpected CSV format');
  const ids = new Set();
  return lines.map((line, i) => {
    const fields = line.split(',');
    const [cin, name, former, state, date, status, capital] = fields;
    const day = Date.parse(date);
    if (fields.length !== 7 || !/^[A-Z0-9]{21}$/.test(cin) || ids.has(cin) ||
        !name.trim() || !state.trim() || !status.trim() ||
        !Number.isFinite(day) || new Date(day).toISOString().slice(0,10) !== date ||
        !/^\d+$/.test(capital) || !Number.isSafeInteger(Number(capital))) {
      throw Error('Invalid or duplicate record at row ' + (i + 2));
    }
    ids.add(cin);
    return { cin, name, former, state, date, status, capital: Number(capital),
      current: nameKey(name), previous: former ? nameKey(former) : null };
  });
}

export function nameKey(text) {
  if (!/[a-z0-9]/i.test(text)) return { words: [], flat: '' };
  const normalized = text.toLowerCase()
    .replace(/^\s*cin\b(?:\s+no\b)?[^a-z0-9]+(?=[a-z]?\d)/, '')
    .replaceAll('&', ' and ')
    .replace(/(?:private|pvt)(?:limited|ltd)\b/g, ' private limited')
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
function wordCost(q, word, multiWord) {
  if (word === q) return 0;
  if (word.startsWith(q)) return 2;
  if (q.length >= 3 && word.includes(q)) return 4;
  // Allow one missing letter in Agro or a swapped abbreviation only in context.
  if (multiWord && q.length === 3) {
    const short = word === 'private' ? 'pvt' : word === 'limited' ? 'ltd' : word;
    if (close(q, short, 1)) return 20;
  }
  if (q.length >= 4 && close(q, word, 1)) return 20;
  if (q.length >= 8 && close(q, word, 2)) return 24;
  return MISS;
}

function nameCost(query, key, costsFor) {
  if (query.flat === key.flat) return 0;
  if (key.flat.startsWith(query.flat)) return 1;
  if (query.flat.length >= 3 && key.flat.includes(query.flat)) return 5;

  const cost = tokenCost(query, key, costsFor);
  if (cost !== MISS) return cost;
  // Also handle a space added or omitted alongside a spelling mistake.
  // Compare complete prefixes, so a deletion doesn't truncate the last word.
  if (query.flat.length >= 6 && query.words.every(w => w.length > 1)) {
    let prefix = '';
    for (const word of key.words) {
      prefix += word;
      if (prefix.length > query.flat.length + 1) break;
      if (close(query.flat, prefix, 1)) return 26;
    }
  }
  return MISS;
}

// Match each query term to a different word. In "i infra", the short prefix
// can match both India and Infra. Greedily choosing Infra loses a valid result.
function tokenCost(query, key, costsFor) {
  const extra = key.words.length - query.words.length;
  if (extra < 0) return MISS;
  const used = new Set();
  let best = MISS;
  function visit(index, cost) {
    if (cost >= best) return;
    if (index === query.words.length) {
      const privateIndex = key.words.indexOf('private');
      const unusedPrivate = query.words.includes('limited') && privateIndex >= 0 && !used.has(privateIndex);
      best = Math.min(best, cost + (unusedPrivate ? 2 : 0));
      return;
    }
    for (let i = 0; i < key.words.length; i++) {
      if (used.has(i)) continue;
      const step = costsFor(query.words[index], key.words[i]);
      if (step === MISS) continue;
      used.add(i);
      visit(index + 1, cost + step);
      used.delete(i);
    }
  }
  visit(0, 6 + extra);
  return best;
}

function cinCost(q, cin) {
  if (cin === q) return 0;
  if (cin.includes(q)) return 2;
  if (q.length >= 20 && close(q, cin, 1)) return 20;
  return MISS;
}

function reason(field, cost) {
  if (cost === 0) return { field, kind:'exact' };
  if (field === 'cin') return { field, kind:cost === 2 ? 'partial' : 'approximate' };
  const kind = cost === 1 ? 'prefix' : cost === 5 ? 'partial' : cost >= 26 ? 'approximate' : 'words';
  return { field, kind };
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
  if (text && query.flat.length < 2) return [];
  const number = query.flat.toUpperCase();
  const hasDigits = /\d/.test(number);
  // Full CINs have many digits, whereas none of these company names have any.
  const idOnly = (number.match(/\d/g) || []).length >= 3;
  // Many rows reuse the same few words. Keep the edit-distance work per query.
  const cache = new Map();
  function costsFor(q, word) {
    const key = q + ':' + word;
    if (!cache.has(key)) cache.set(key, wordCost(q, word, query.words.length > 1));
    return cache.get(key);
  }
  const hits = [];
  for (const company of companies) {
    if ((state && company.state !== state) || (status && company.status !== status)) continue;
    let score = 0, match = null;
    if (text) {
      const current = idOnly ? MISS : nameCost(query, company.current, costsFor);
      const previous = !idOnly && company.previous ? nameCost(query, company.previous, costsFor) : MISS;
      const id = hasDigits ? cinCost(number, company.cin) : MISS;
      score = Math.min(id, current, previous);
      if (score === MISS) continue;
      const field = score === id ? 'cin' : score === current ? 'name' : 'former';
      match = reason(field, score);
      if (field === 'former') score += 0.5;
    }
    hits.push({ company, score, match });
  }
  return hits.sort(order[sort]);
}
