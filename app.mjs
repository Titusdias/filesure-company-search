import { parseCompanies, search, nameKey } from './search.mjs?v=2';

const $ = selector => document.querySelector(selector);
const icon = (name, cls = '') => `<svg class="${cls}" aria-hidden="true"><use href="#${name}"/></svg>`;
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const formatDate = new Intl.DateTimeFormat('en-GB', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' });
const formatMoney = new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR', maximumFractionDigits:0 });
const date = c => formatDate.format(new Date(c.date));
const money = c => formatMoney.format(c.capital);
const perPage = 10;
const storageKey = 'filesure.saved.v1';
const q = $('#q'), state = $('#state'), status = $('#status'), dialog = $('dialog');
let companies = [], page = 1, savedOnly = false, saved = new Set(), timer;
let memoryOnly = false, directoryView, detailCin;

function readSaved() {
  if (memoryOnly) return;
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    const ids = new Set(Array.isArray(data) ? data : []);
    saved = new Set(companies.filter(c => ids.has(c.cin)).map(c => c.cin));
  } catch { /* Keep the in-memory list if browser storage is unavailable. */ }
}

function announce(message) {
  clearTimeout(timer);
  const toast = $('#toast');
  (dialog.open ? dialog : document.body).append(toast);
  toast.textContent = message;
  timer = setTimeout(() => toast.textContent = '', 2500);
}

function logo(c) {
  const initials = c.name.split(' ').slice(0, 2).map(w => w[0]).join('');
  const tone = (c.cin.charCodeAt(1) + c.cin.charCodeAt(2)) % 6;
  return `<span aria-hidden="true" class="avatar tone${tone}">${esc(initials)}</span>`;
}
function badge(c) {
  return `<span class="badge" data-status="${esc(c.status)}">${esc(c.status)}</span>`;
}
function number(c, match) {
  const label = match?.field === 'cin' ? highlight(c.cin, match) : c.cin;
  return `<span class="cin"><span>${label}</span><button class="icon" data-copy="${c.cin}" title="Copy CIN" aria-label="Copy CIN ${c.cin}">${icon('copy')}</button></span>`;
}
function bookmark(c, large = false) {
  const on = saved.has(c.cin);
  return `<button class="${large ? 'primary' : 'icon'} save" data-save="${c.cin}" aria-pressed="${on}"
    title="${on ? 'Remove from saved' : 'Save company'}" aria-label="Save ${esc(c.name)} ${c.cin}">${icon('bookmark')}${large ? '<span>' + (on ? 'Saved' : 'Save company') + '</span>' : ''}</button>`;
}

function highlight(value, match) {
  if (!match) return esc(value);
  const { words, flat } = nameKey(q.value);
  if (match.field === 'cin') {
    const start = value.indexOf(flat.toUpperCase());
    if (start < 0) return esc(value);
    return value.slice(0,start) + '<mark>' + value.slice(start,start+flat.length) + '</mark>' + value.slice(start+flat.length);
  }
  if (match.kind === 'exact') return `<mark>${esc(value)}</mark>`;
  // Escape each piece independently. No user text is interpreted as a pattern or markup.
  return value.split(/([a-z0-9]+)/i).map(part => {
    const key = nameKey(part).flat;
    if (!key) return esc(part);
    const matches = words.some(w => w.length >= 2 && (key.includes(w) || w.includes(key)));
    return matches ? `<mark>${esc(part)}</mark>` : esc(part);
  }).join('');
}

function explanation(c, match) {
  if (!match) return '';
  const near = match.kind === 'approximate';
  if (match.field === 'cin') {
    if (near) return '<small class="caution">Close CIN match · Verify the number</small>';
    return `<small>${match.kind === 'exact' ? 'Exact' : 'Partial'} CIN match</small>`;
  }
  if (match.field === 'former') {
    return `<small>${near ? 'Close match · ' : ''}Formerly ${highlight(c.former, match)}</small>`;
  }
  if (near) return '<small>Close name match</small>';
  if (match.kind === 'exact') return '<small>Registered name match</small>';
  if (match.kind === 'words') return '<small>Matching name terms</small>';
  return '';
}

function row({ company: c, match }) {
  return `<li class="grid row" data-cin="${c.cin}">
    <div class="identity">${logo(c)}<div>
      <button class="name" data-open="${c.cin}" aria-haspopup="dialog">${match?.field === 'name' ? highlight(c.name, match) : esc(c.name)}</button>
      ${explanation(c, match)}
      ${number(c, match)}
    </div></div>
    <span class="location">${esc(c.state)}</span>
    <span class="date">${date(c)}</span>
    <span class="money">${money(c)}</span>
    ${badge(c)}
    <div class="actions">${bookmark(c)}${icon('down', 'next')}</div>
  </li>`;
}

function empty(text, filtered, source) {
  const outside = filtered ? search(source, {text}).length : 0;
  let title = 'No companies found', tip = 'Check the spelling or try part of the name or CIN.';
  let action = 'Clear search', id = 'clear';
  if (savedOnly && !saved.size) {
    title = 'No saved companies yet';
    tip = 'Select the bookmark next to a company to save it on this device.';
    action = 'Browse companies';
    id = 'browse';
  } else if (text.length > 120) {
    title = 'That search is too long';
    tip = 'Try a shorter name or CIN, up to 120 characters.';
  } else if (text && nameKey(text).flat.length < 2) {
    title = 'Keep typing';
    tip = 'Enter at least two letters or digits from the name or CIN.';
  } else if (outside) {
    title = 'No matches with these filters';
    tip = `${outside} ${outside === 1 ? 'company matches' : 'companies match'} your search without filters.`;
    action = 'Clear filters';
    id = 'filters';
  } else if (savedOnly) {
    tip = 'Try this search across the full directory.';
    action = 'Search all companies';
    id = 'all';
  }
  return `<div class="empty">${icon(id === 'browse' ? 'bookmark' : 'search')}
    <h3>${title}</h3><p>${tip}</p><button class="primary" data-action="${id}">${action}</button></div>`;
}

function pagination(total) {
  const last = Math.ceil(total / perPage);
  if (last < 2) return '';
  const links = [];
  const button = (n, label, name) => `<button data-page="${n}" aria-label="${name}" ${n === page ? 'aria-current="page"' : ''}
    ${n < 1 || n > last ? 'disabled' : ''}>${label}</button>`;
  links.push(button(page - 1, icon('down', 'prev'), 'Previous page'));
  let gap = false;
  for (let n = 1; n <= last; n++) {
    if (n === 1 || n === last || Math.abs(n - page) <= 1 || (page < 3 && n <= 4) || (page > last - 2 && n > last - 4)) {
      links.push(button(n, n, 'Page ' + n));
      gap = false;
    } else if (!gap) {
      links.push('<span>…</span>');
      gap = true;
    }
  }
  links.push(button(page + 1, icon('down', 'next'), 'Next page'));
  return `<span>Showing ${(page-1)*perPage+1}–${Math.min(total, page*perPage)} of ${total}</span><div>${links.join('')}</div>`;
}

function render(nextPage = 1) {
  if (!companies.length) return;
  const text = q.value.trim(), filtered = state.value || status.value;
  const source = savedOnly ? companies.filter(c => saved.has(c.cin)) : companies;
  const hits = search(source, { text, state:state.value, status:status.value, sort:$('#order').value });
  page = Math.max(1, Math.min(nextPage, Math.ceil(hits.length / perPage)));
  const heading = savedOnly ? 'Saved companies' : text || filtered ? 'Search results' : 'All companies';
  $('#summary').innerHTML = `${heading} <span>${hits.length}</span>`;
  $('#saved-count').textContent = saved.size;
  $('#saved').setAttribute('aria-pressed', savedOnly);
  $('#refine').hidden = !(text || filtered);
  const chips = filtered ? [state, status] : [q];
  $('#chips').innerHTML = chips.filter(input => input.value.trim()).map(input => {
    const value = input.value.trim();
    const label = value.length > 27 ? value.slice(0,26)+'…' : value;
    return `<button data-remove="${input.id}" aria-label="Remove ${esc(label)}">${esc(label)}${icon('close')}</button>`;
  }).join('');
  $('#share').hidden = savedOnly || text.length > 120 || !(text || filtered || page > 1 || $('#order').value !== 'relevance');
  $('.sort').hidden = hits.length < 2;
  $('#results').innerHTML = hits.length ? `<div class="records">
    <div class="grid columns" aria-hidden="true"><span>Company name</span><span>State</span><span>Incorporated</span><span>Paid-up capital</span><span>Status</span></div>
    <ul>${hits.slice((page-1)*perPage, page*perPage).map(row).join('')}</ul></div>` : empty(text, filtered, source);
  $('#pages').innerHTML = pagination(hits.length);
  updateLink(text);
}

function showDetails(c) {
  detailCin = c.cin;
  $('#content').innerHTML = `${logo(c)}
    <h2 id="dialog-title">${esc(c.name)}</h2>
    ${c.former ? `<p>Formerly ${esc(c.former)}</p>` : ''}
    ${number(c)}
    <dl><dt>Status</dt><dd>${badge(c)}</dd><dt>State</dt><dd>${esc(c.state)}</dd>
    <dt>Incorporated</dt><dd>${date(c)}</dd><dt>Paid-up capital</dt><dd>${money(c)}</dd></dl>
    ${bookmark(c, true)}`;
  dialog.showModal();
}
dialog.addEventListener('close', () => {
  if (!detailCin || dialog.open) return;
  // Removing a saved company can replace the row that opened the dialog.
  ($(`[data-open="${detailCin}"]`) || $('#summary')).focus({preventScroll:true});
  detailCin = null;
});

// Keep the query in a fragment, out of requests to the static host.
function updateLink(text) {
  const params = new URLSearchParams();
  if (!savedOnly) {
    if (text && text.length <= 120) params.set('q', text);
    if (state.value) params.set('state', state.value);
    if (status.value) params.set('status', status.value);
    if ($('#order').value !== 'relevance') params.set('sort', $('#order').value);
    if (page > 1) params.set('page', page);
  }
  const hash = params.size ? '#' + params : '';
  if (location.hash !== hash) {
    try {
      history.replaceState(null, '', location.pathname + location.search + hash);
    } catch {
      // Some browsers limit how often a page can write to history.
      $('#share').hidden = true;
    }
  }
}

function restoreDirectory(params) {
  savedOnly = false;
  q.value = params.get('q') || '';
  for (const [select,key] of [[state,'state'], [status,'status'], [$('#order'),'sort']]) {
    const value = params.get(key);
    if (Array.from(select.options).some(option => option.value === value)) select.value = value;
    else select.selectedIndex = 0;
  }
  const requested = Number(params.get('page'));
  render(Number.isSafeInteger(requested) && requested > 0 ? requested : 1);
}
function restoreLink() {
  restoreDirectory(new URLSearchParams(location.hash.slice(1)));
}
window.addEventListener('hashchange', restoreLink);
$('#share').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    announce('Search link copied');
  } catch {
    announce('Copy the search link from the address bar.');
  }
};

function refreshBookmarks() {
  if (savedOnly) {
    const focused = document.activeElement.closest('[data-cin]');
    const action = document.activeElement.dataset.save ? 'save' : 'open';
    render(page);
    if (focused) ($(`[data-${action}="${focused.dataset.cin}"]`) || $('#summary')).focus({preventScroll:true});
  }
  $('#saved-count').textContent = saved.size;
  for (const button of document.querySelectorAll('[data-save]')) {
    const on = saved.has(button.dataset.save);
    button.setAttribute('aria-pressed', on);
    button.title = on ? 'Remove from saved' : 'Save company';
    const label = button.querySelector('span');
    if (label) label.textContent = on ? 'Saved' : 'Save company';
  }
}

window.addEventListener('storage', event => {
  if (memoryOnly || !companies.length || (event.key !== storageKey && event.key !== null)) return;
  readSaved();
  refreshBookmarks();
});

function toggleSave(cin) {
  const on = !saved.has(cin);
  // Another tab may have written to storage before its event reaches this tab.
  readSaved();
  if (on) saved.add(cin);
  else saved.delete(cin);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...saved]));
    memoryOnly = false;
    announce(on ? 'Company saved' : 'Removed from saved');
  } catch {
    memoryOnly = true;
    announce('Changes will only last for this visit.');
  }
  refreshBookmarks();
}

async function copy(cin, button) {
  try {
    await navigator.clipboard.writeText(cin);
    button.innerHTML = icon('tick');
    announce('CIN copied');
    setTimeout(() => button.innerHTML = icon('copy'), 1500);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(button.previousElementSibling);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    announce('CIN selected. Use your device’s copy command.');
  }
}

function reset() {
  $('#form').reset();
  $('#order').value = 'relevance';
  render();
}

$('#form').addEventListener('submit', event => {
  event.preventDefault();
  render();
  q.blur();
});
q.addEventListener('input', () => render());
for (const field of [state, status, $('#order')]) field.addEventListener('change', () => render());
$('#reset').onclick = () => { reset(); q.focus(); };
$('#saved').onclick = () => {
  if (savedOnly) return restoreDirectory(directoryView);
  directoryView = new URLSearchParams({
    q:q.value, state:state.value, status:status.value, sort:$('#order').value, page
  });
  savedOnly = true;
  reset();
};
$('#tips').onclick = () => {
  $('#content').innerHTML = `<h2 id="dialog-title">Search tips</h2>
    <p>Try a current or former name. Short forms like Pvt Ltd work too.</p>
    <button class="example" data-query="Manthan Logistics">${icon('search')}Manthan Logistics</button>
    <p>For close matches, compare the CIN, state and incorporation date.</p>
    <button class="example" data-query="Bluepek Infra">${icon('search')}Bluepek Infra</button>
    <p>Use a Corporate Identification Number (CIN) to identify one company. A partial number also works.</p>
    <button class="example" data-query="U16488TG1997PTC100685">${icon('search')}U16488TG1997PTC100685</button>
    <p>Press / to focus search. Use ↓ and ↑ to move between results, Enter to open a company and Esc to close.</p>`;
  dialog.showModal();
};
$('.dismiss').onclick = () => dialog.close();
dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
document.addEventListener('keydown', e => {
  if (dialog.open || e.isComposing || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (e.target === q || e.target.matches('.name'))) {
    const names = [...document.querySelectorAll('.name')];
    const index = names.indexOf(e.target);
    const next = index + (e.key === 'ArrowDown' ? 1 : -1);
    if (next < -1 || next >= names.length) return;
    e.preventDefault();
    (names[next] || q).focus();
  }
  if (e.key === '/' && !e.target.matches('input,select')) {
    e.preventDefault();
    q.focus();
  }
});
document.addEventListener('click', e => {
  const button = e.target.closest('button');
  const { save, copy:cin, page:next, action, query, remove } = button?.dataset || {};
  const row = e.target.closest('[data-cin]');
  if (remove) {
    const field = document.getElementById(remove);
    field.value = '';
    render();
    field.focus();
  }
  else if (save) toggleSave(save);
  else if (cin) copy(cin, button);
  else if (row && (button || !window.getSelection().toString())) showDetails(companies.find(c => c.cin === row.dataset.cin));
  else if (next) {
    render(Number(next));
    $('#summary').focus({ preventScroll:true });
    $('.directory').scrollIntoView();
  } else if (query) {
    if (dialog.open) dialog.close();
    savedOnly = false;
    reset();
    q.value = query;
    render();
    q.focus();
  } else if (action) {
    if (action === 'retry') return load();
    if (action === 'browse') {
      restoreDirectory(directoryView);
      q.focus();
      return;
    }
    if (action === 'all') savedOnly = false;
    if (action === 'clear') q.value = '';
    if (action === 'filters') state.value = status.value = '';
    render();
    q.focus();
  }
});

async function load() {
  $('#summary').textContent = 'Loading companies…';
  $('#results').replaceChildren();
  $('.sort').hidden = true;
  try {
    const response = await fetch('./companies.csv');
    if (!response.ok) throw Error('HTTP ' + response.status);
    const parsed = parseCompanies(await response.text());
    if (parsed.length !== 600) throw Error('Incomplete directory');
    companies = parsed;
    readSaved();
    for (const field of [state, status]) {
      const values = new Set(companies.map(c => c[field.id]));
      for (const value of [...values].sort()) field.add(new Option(value, value));
    }
    if (location.hash) restoreLink();
    else render();
  } catch (error) {
    console.error(error);
    $('#summary').textContent = 'Directory unavailable';
    $('#results').innerHTML = '<div class="empty"><p>Could not load the company list. Check your connection and retry.</p><button class="primary" data-action="retry">Retry</button></div>';
  }
}
load();
