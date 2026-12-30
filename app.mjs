import { parseCompanies, search } from './search.mjs';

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
try {
  const data = JSON.parse(localStorage.getItem(storageKey));
  if (Array.isArray(data)) saved = new Set(data);
} catch { /* Bookmarks stay in memory when storage is blocked. */ }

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
function number(c) {
  return `<span class="cin">${c.cin}<button class="icon" data-copy="${c.cin}" title="Copy CIN" aria-label="Copy CIN ${c.cin}">${icon('copy')}</button></span>`;
}
function bookmark(c, large = false) {
  const on = saved.has(c.cin);
  return `<button class="${large ? 'primary' : 'icon'} save" data-save="${c.cin}" aria-pressed="${on}"
    title="${on ? 'Remove from saved' : 'Save company'}" aria-label="Save ${esc(c.name)} ${c.cin}">${icon('bookmark')}${large ? on ? 'Saved' : 'Save company' : ''}</button>`;
}

function row({ company: c, byFormer, score }) {
  return `<li class="grid row" data-cin="${c.cin}">
    <div class="identity">${logo(c)}<div>
      <button class="name" data-open="${c.cin}">${esc(c.name)}</button>
      ${byFormer ? `<small>Formerly ${esc(c.former)}</small>` : ''}
      ${score >= 20 ? '<small>Close match</small>' : ''}
      ${number(c)}
    </div></div>
    <span class="location">${esc(c.state)}</span>
    <span class="date">${date(c)}</span>
    <span class="money">${money(c)}</span>
    ${badge(c)}
    <div class="actions">${bookmark(c)}${icon('down', 'next')}</div>
  </li>`;
}

function empty(text, filtered) {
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
  } else if (filtered) {
    tip = 'Try removing the state and status filters to widen your search.';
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
  $('#reset').hidden = !(text || filtered);
  $('.sort').hidden = hits.length < 2;
  $('#results').innerHTML = hits.length ? `<div class="records">
    <div class="grid columns" aria-hidden="true"><span>Company name</span><span>State</span><span>Incorporated</span><span>Paid-up capital</span><span>Status</span></div>
    <ul>${hits.slice((page-1)*perPage, page*perPage).map(row).join('')}</ul></div>` : empty(text, filtered);
  $('#pages').innerHTML = pagination(hits.length);
}

function showDetails(c) {
  $('#content').innerHTML = `${logo(c)}
    <h2 id="dialog-title">${esc(c.name)}</h2>
    ${c.former ? `<p>Formerly ${esc(c.former)}</p>` : ''}
    ${number(c)}
    <dl><dt>Status</dt><dd>${badge(c)}</dd><dt>State</dt><dd>${esc(c.state)}</dd>
    <dt>Incorporated</dt><dd>${date(c)}</dd><dt>Paid-up capital</dt><dd>${money(c)}</dd></dl>
    ${bookmark(c, true)}`;
  dialog.showModal();
}

function toggleSave(cin) {
  const on = !saved.has(cin);
  if (on) saved.add(cin);
  else saved.delete(cin);
  try {
    localStorage.setItem(storageKey, JSON.stringify([...saved]));
    announce(on ? 'Company saved' : 'Removed from saved');
  } catch { announce('Changes will only last for this visit.'); }
  const inDialog = dialog.open;
  render(page);
  if (inDialog) showDetails(companies.find(c => c.cin === cin));
  const target = (inDialog ? dialog : $('#results')).querySelector(`[data-save="${cin}"]`);
  (target || $('#summary')).focus({ preventScroll:true });
}

async function copy(cin, button) {
  try {
    await navigator.clipboard.writeText(cin);
    button.innerHTML = icon('tick');
    announce('CIN copied');
    setTimeout(() => button.innerHTML = icon('copy'), 1500);
  } catch {
    const range = document.createRange();
    range.selectNodeContents(button.parentElement.firstChild);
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
$('#saved').onclick = () => { savedOnly = !savedOnly; reset(); };
$('#tips').onclick = () => {
  $('#content').innerHTML = `<h2 id="dialog-title">Search tips</h2>
    <p>Try a current or former name. Short forms like Pvt Ltd work too.</p>
    <button class="example" data-query="Manthan Logistics">${icon('search')}Manthan Logistics</button>
    <p>A spelling mistake? Look for “Close match” and compare the state and incorporation date.</p>
    <button class="example" data-query="Bluepek Infra">${icon('search')}Bluepek Infra</button>
    <p>Use a Corporate Identification Number (CIN) to identify one company. A partial number also works.</p>
    <button class="example" data-query="U16488TG1997PTC100685">${icon('search')}U16488TG1997PTC100685</button>`;
  dialog.showModal();
};
$('.dismiss').onclick = () => dialog.close();
dialog.onclick = e => { if (e.target === dialog) dialog.close(); };
document.addEventListener('keydown', e => {
  if (e.key === '/' && !dialog.open && !e.ctrlKey && !e.altKey && !e.metaKey && !e.target.matches('input,select')) {
    e.preventDefault();
    q.focus();
  }
});
document.addEventListener('click', e => {
  const button = e.target.closest('button');
  const { save, copy:cin, page:next, action, query } = button?.dataset || {};
  const row = e.target.closest('[data-cin]');
  if (save) toggleSave(save);
  else if (cin) copy(cin, button);
  else if (row && (button || !window.getSelection().toString())) showDetails(companies.find(c => c.cin === row.dataset.cin));
  else if (next) {
    render(Number(next));
    $('#summary').focus({ preventScroll:true });
    $('.directory').scrollIntoView();
  } else if (query) {
    dialog.close();
    savedOnly = false;
    reset();
    q.value = query;
    render();
  } else if (action) {
    if (action === 'retry') return load();
    if (action === 'browse' || action === 'all') savedOnly = false;
    if (action === 'browse') reset();
    if (action === 'clear') q.value = '';
    if (action === 'filters') state.value = status.value = '';
    render();
    q.focus();
  }
});

async function load() {
  try {
    const response = await fetch('./companies.csv');
    if (!response.ok) throw Error('HTTP ' + response.status);
    companies = parseCompanies(await response.text());
    saved = new Set(companies.filter(c => saved.has(c.cin)).map(c => c.cin));
    for (const field of [state, status]) {
      const values = new Set(companies.map(c => c[field.id]));
      for (const value of [...values].sort()) field.add(new Option(value, value));
    }
    render();
  } catch (error) {
    console.error(error);
    $('#summary').textContent = 'Directory unavailable';
    $('#results').innerHTML = '<div class="empty"><p>Could not load the company list. Check your connection and retry.</p><button class="primary" data-action="retry">Retry</button></div>';
  }
}
load();
