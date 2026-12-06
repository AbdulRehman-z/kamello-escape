// Shared helpers, building blocks and charts.

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function money(cents) {
  const sign = cents < 0 ? '−' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString('en-US');
  const rest = String(abs % 100).padStart(2, '0');
  return `${sign}$${dollars}.${rest}`;
}
const moneyK = (k) => (k === 0 ? '$0' : `$${Number(k.toFixed(1))}k`); // axis labels only; tables show exact cents
const sum = (list) => list.reduce((a, b) => a + b, 0);

function asDate(iso) {
  return new Date(`${iso.slice(0, 10)}T12:00:00Z`);
}
function fmtDate(iso, withYear = true) {
  if (!iso) return '—';
  const opts = { month: 'short', day: 'numeric', timeZone: 'UTC' };
  if (withYear) opts.year = 'numeric';
  return asDate(iso).toLocaleDateString('en-US', opts);
}
function fmtDay(iso) {
  return asDate(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
function fmtStamp(stamp) {
  if (!stamp) return '—';
  return `${fmtDate(stamp)}, ${stamp.slice(11, 16)}`;
}
function fmtRange(a, b) {
  const sameYear = a.slice(0, 4) === b.slice(0, 4);
  return `${fmtDate(a, !sameYear)} – ${fmtDate(b)}`;
}
function daysBetween(a, b) {
  return Math.round((asDate(b) - asDate(a)) / 86400000);
}
const initials = (name) => name.split(' ').map((p) => p[0]).slice(0, 2).join('');

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
  suitcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  building: '<path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M2 21h20M8 7h4M8 11h4M8 15h4"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  car: '<path d="M5 17H3v-5l2-5h14l2 5v5h-2"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6 15h4"/>',
  shield: '<path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  chart: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 5-6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17.5v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  link: '<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  plane: '<path d="M2 16.5 22 12 2 7.5l3 4.5z"/><path d="M5 12h9"/>',
  ship: '<path d="M3 17c2 2 4 2 6 0 2 2 4 2 6 0 2 2 4 2 6 0"/><path d="M5 14 4 10h16l-1 4M8 10V5h8v5M12 3v2"/>',
  bed: '<path d="M3 18V6M3 14h18v4M21 14v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="10.5" r="2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l5-5-5-5M15 12H3"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
};

function ico(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

const TONE = {
  Confirmed: 'ok', Paid: 'ok', Captured: 'ok', Approved: 'ok', Active: 'ok', Received: 'ok', Released: 'ok', Connected: 'ok', Visible: 'ok', Accepted: 'ok', Assigned: 'ok', Sent: 'ok',
  Pending: 'warn', 'Partially paid': 'warn', Upcoming: 'mute', Quoted: 'info', Booked: 'info', Invited: 'info', Review: 'info', New: 'gold', Open: 'warn', Held: 'warn', Sandbox: 'info', 'Awaiting approval': 'warn', Partial: 'warn',
  Overdue: 'bad', Failed: 'bad', Declined: 'bad', Cancelled: 'bad', Deactivated: 'mute', Refunded: 'mute', Draft: 'mute', Completed: 'mute', Expired: 'mute', 'Invite expired': 'warn', 'Not invited': 'mute', 'Not started': 'mute', 'Off this week': 'mute', Unassigned: 'bad', Internal: 'mute', Revoked: 'mute', Used: 'mute',
};
const pill = (text, tone) => `<span class="pill ${tone || TONE[text] || 'mute'}">${esc(text)}</span>`;

function btn(label, opts = {}) {
  const cls = `btn ${opts.kind || ''} ${opts.sm ? 'sm' : ''}`.trim();
  const icon = opts.icon ? ico(opts.icon, opts.sm ? 16 : 18) : '';
  const extra = `${opts.toast ? ` data-toast="${esc(opts.toast)}"` : ''}${opts.dialog ? ` data-dialog="${opts.dialog}" aria-haspopup="dialog"` : ''}${opts.copy ? ` data-copy="${esc(opts.copy)}"` : ''}${opts.disabled ? ' disabled' : ''}${opts.attrs || ''}`;
  if (opts.href) return `<a class="${cls}" href="${opts.href}"${extra}>${icon}${esc(label)}</a>`;
  return `<button type="${opts.submit ? 'submit' : 'button'}" class="${cls}"${extra}>${icon}${esc(label)}</button>`;
}

function pageHead(title, sub, actions = '', back = '') {
  const backLink = back ? `<a class="back" href="#${back.id}">${ico('left', 16)}${esc(back.label)}</a>` : '';
  return `<div class="ph"><div>${backLink}<h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="acts">${actions}</div>` : ''}</div>`;
}

function card(title, body, opts = {}) {
  const head = title ? `<div class="card-h"><div><h2>${esc(title)}</h2>${opts.sub ? `<p>${opts.sub}</p>` : ''}</div>${opts.action || ''}</div>` : '';
  const foot = opts.foot ? `<div class="card-f">${opts.foot}</div>` : '';
  const bodyCls = opts.flush ? 'card-b flush' : 'card-b';
  return `<section class="card ${opts.cls || ''}">${head}<div class="${bodyCls}">${body}</div>${foot}</section>`;
}

function spark(values, tone = 'var(--gold)') {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${32 - ((v - min) / span) * 28}`).join(' ');
  return `<svg viewBox="0 0 100 34" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,34 ${pts} 100,34" fill="color-mix(in srgb, ${tone} 14%, transparent)"/><polyline points="${pts}" fill="none" stroke="${tone}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}

function kpi({ label, value, delta, dir, values, tone }) {
  const arrow = dir === 'up' ? 'up' : dir === 'down' ? 'down' : '';
  return `<section class="card kpi"><div class="l">${esc(label)}</div><div class="v">${value}</div>${delta ? `<div class="d"><b class="${arrow}">${delta}</b></div>` : '<div class="d"></div>'}${values ? `<div class="sp">${spark(values, tone)}</div>` : ''}</section>`;
}

function field(f) {
  const id = f.id;
  const req = f.req ? ' <i aria-hidden="true">*</i>' : '';
  const errId = f.error ? `${id}-err` : '';
  const hintId = f.hint ? `${id}-hint` : '';
  const describedBy = [errId, hintId].filter(Boolean).join(' ');
  const aria = `${describedBy ? ` aria-describedby="${describedBy}"` : ''}${f.error ? ' aria-invalid="true"' : ''}${f.req ? ' required' : ''}`;
  const bad = f.error ? ' bad' : '';
  const ro = f.readonly ? ' readonly' : '';
  let control = '';
  if (f.type === 'select') {
    control = `<select class="in${bad}" id="${id}" name="${id}"${aria}>${f.options.map((o) => `<option${o === f.value ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
  } else if (f.type === 'textarea') {
    control = `<textarea class="in${bad}" id="${id}" name="${id}"${aria}${ro} placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`;
  } else if (f.type === 'radio') {
    control = `<div class="opts" role="radiogroup" aria-labelledby="${id}-l">${f.options.map((o, i) => `<label class="opt"><input type="radio" name="${id}" value="${esc(o)}"${o === f.value ? ' checked' : ''} id="${id}-${i}"><span>${esc(o)}</span></label>`).join('')}</div>`;
  } else {
    const input = `<input class="in${bad}" id="${id}" name="${id}" type="${f.type || 'text'}" value="${esc(f.value || '')}" placeholder="${esc(f.placeholder || '')}"${aria}${ro}${f.inputmode ? ` inputmode="${f.inputmode}"` : ''} autocomplete="${f.autocomplete || 'off'}">`;
    control = f.prefix ? `<div class="affix"><span>${esc(f.prefix)}</span>${input}</div>` : input;
  }
  const labelTag = f.type === 'radio' ? `<span class="lbl" id="${id}-l">${esc(f.label)}${req}</span>` : `<label for="${id}">${esc(f.label)}${req}</label>`;
  const err = f.error ? `<span class="err" id="${errId}">${ico('alert', 14)}${esc(f.error)}</span>` : '';
  const hint = f.hint ? `<span class="hint" id="${hintId}">${f.hint}</span>` : '';
  return `<div class="fld${f.full ? ' full' : ''}">${labelTag}${control}${err}${hint}</div>`;
}

function dl(pairs) {
  return `<dl class="dl">${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
}

function figs(items) {
  return `<div class="figs">${items.map(([l, v]) => `<div><div class="l">${esc(l)}</div><div class="v">${v}</div></div>`).join('')}</div>`;
}

function progress(part, whole) {
  const pct = whole ? Math.min(100, Math.round((part / whole) * 100)) : 0;
  return `<div class="bar" role="img" aria-label="${pct}% paid"><i style="width:${pct}%"></i></div>`;
}

function timeline(items) {
  return `<ol class="tl">${items.map((t) => `<li class="${t.state || ''}"><b>${esc(t.title)}</b><span>${t.sub}</span></li>`).join('')}</ol>`;
}

// Working tabs. items: [[label, count, panelHtml]]. Panels stay in the page; app.js switches them.
let TABSET_SEQ = 0;
function tabset(items, active, { wrap = (list) => list } = {}) {
  const id = `ts${(TABSET_SEQ += 1)}`;
  const list = `<div class="ptabs" role="tablist" aria-label="Sections">${items.map(([label, count], i) => {
    const on = label === active;
    return `<button type="button" role="tab" id="${id}-t${i}" aria-controls="${id}-p${i}" aria-selected="${on}" tabindex="${on ? 0 : -1}" data-tab>${esc(label)}${count !== undefined ? ` <small>${count}</small>` : ''}</button>`;
  }).join('')}</div>`;
  const panels = items.map(([label, , html], i) => `<div role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-t${i}" tabindex="0"${label === active ? '' : ' hidden'}>${html}</div>`).join('');
  return `<div class="tabset">${wrap(list)}${panels}</div>`;
}

function drawer({ title, sub, body, close, foot }) {
  return `<a class="scrim" href="#${close}" aria-label="Close panel"></a><aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title"><div class="drawer-h"><div><h2 id="drawer-title">${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div><a class="iconbtn" href="#${close}" aria-label="Close">${ico('x')}</a></div><div class="drawer-b">${body}</div>${foot ? `<div class="drawer-f">${foot}</div>` : ''}</aside>`;
}

// ---------- Tables ----------
// cols: [{ h, cell: (row) => html, num }]
function table(cfg) {
  const { id, cols, rows, search, filters = [], bulk = [], total, actions = '', select = true } = cfg;
  const per = Math.max(10, rows.length);
  const head = `<tr>${select ? `<th class="ckc"><input type="checkbox" class="ck" data-all aria-label="Select all rows"></th>` : ''}${cols.map((c) => `<th${c.num ? ' class="num"' : ''} scope="col">${esc(c.h)}</th>`).join('')}</tr>`;
  const body = rows.map((r, i) => `<tr>${select ? `<td class="ckc"><input type="checkbox" class="ck" data-row aria-label="Select row ${i + 1}"></td>` : ''}${cols.map((c) => `<td${c.num ? ' class="num"' : ''}>${c.cell(r)}</td>`).join('')}</tr>`).join('');
  const colCount = cols.length + (select ? 1 : 0);
  const shown = rows.length;
  const count = total || shown;
  const pages = Math.max(1, Math.ceil(count / per));
  const pageBtns = [1, 2, 3].filter((p) => p <= pages).map((p) => `<button type="button" aria-current="${p === 1 ? 'page' : 'false'}">${p}</button>`).join('') + (pages > 3 ? `<button type="button" disabled>…</button><button type="button">${pages}</button>` : '');
  const toolbar = search || filters.length || actions
    ? `<div class="tbar">${search ? `<label class="tsearch">${ico('search', 16)}<span class="sr">Search</span><input type="search" placeholder="${esc(search)}" data-search="${id}"></label>` : ''}${filters.map((f) => `<button type="button" class="chip${f.on ? ' on' : ''}" data-for="${id}">${esc(f.label)} <span>${esc(f.value)}</span>${ico('down', 14)}</button>`).join('')}<div class="sp1">${actions}</div></div>`
    : '';
  const bulkBar = bulk.length ? `<div class="bulk" data-bulk="${id}"><b><span data-count>0</span> selected</b>${bulk.map((b) => btn(b, { sm: true, toast: `${b}: done for selected rows (prototype)` })).join('')}</div>` : '';
  return `${toolbar}${bulkBar}<div class="tw"><table id="${id}"><thead>${head}</thead><tbody>${body}<tr class="nomatch" hidden><td colspan="${colCount}">No rows match your search. Check the spelling or clear the search.</td></tr></tbody></table></div><div class="tfoot"><span>Showing 1–${shown} of ${count.toLocaleString('en-US')}</span>${pages > 1 ? `<div class="pager" role="navigation" aria-label="Pagination">${pageBtns}</div>` : ''}</div>`;
}

const cellMain = (main, sub, href) => `${href ? `<a class="p" href="#${href}">${esc(main)}</a>` : `<span class="p">${esc(main)}</span>`}${sub ? `<span class="s">${esc(sub)}</span>` : ''}`;

// ---------- Preview states ----------
let PREVIEW = 'data';

function skeleton(kind) {
  const charts = '<div class="g c21"><section class="card card-b"><span class="sk" style="height:220px"></span></section><section class="card card-b"><span class="sk" style="height:220px"></span></section></div>';
  if (kind === 'charts') return charts;
  if (kind === 'cards') return `<div class="g c4">${'<section class="card kpi"><span class="sk" style="height:14px;width:60%"></span><span class="sk" style="height:30px;width:70%;margin-top:12px"></span><span class="sk" style="height:12px;width:40%;margin-top:10px"></span></section>'.repeat(4)}</div><div class="g c21" style="margin-top:24px"><section class="card card-b"><span class="sk" style="height:220px"></span></section><section class="card card-b"><span class="sk" style="height:220px"></span></section></div>`;
  if (kind === 'form') return `<div class="form">${'<div class="fld"><span class="sk" style="height:14px;width:30%"></span><span class="sk" style="height:40px"></span></div>'.repeat(6)}</div>`;
  if (kind === 'detail') return `<div class="g c21"><section class="card card-b"><span class="sk" style="height:18px;width:40%"></span><span class="sk" style="height:120px;margin-top:16px"></span><span class="sk" style="height:120px;margin-top:16px"></span></section><section class="card card-b"><span class="sk" style="height:18px;width:50%"></span><span class="sk" style="height:200px;margin-top:16px"></span></section></div>`;
  const rows = Array.from({ length: 6 }, (_, i) => `<tr><td class="ckc"><span class="sk" style="width:18px;height:18px"></span></td><td><span class="sk" style="height:14px;width:${60 + (i % 3) * 12}%"></span><span class="sk" style="height:12px;width:40%;margin-top:6px"></span></td><td><span class="sk" style="height:14px;width:70%"></span></td><td><span class="sk" style="height:24px;width:84px;border-radius:999px"></span></td><td><span class="sk" style="height:14px;width:60%;margin-left:auto"></span></td></tr>`).join('');
  return `<div class="tbar"><span class="sk" style="height:40px;width:300px"></span><span class="sk" style="height:40px;width:120px"></span></div><div class="tw"><table aria-busy="true"><tbody>${rows}</tbody></table></div>`;
}

// region(html, kind, copy): wraps a screen's main data area with the selected preview state.
function region(html, kind, copy = {}) {
  if (PREVIEW === 'loading') return `<div aria-busy="true" aria-label="Loading">${skeleton(kind)}</div>`;
  if (PREVIEW === 'empty') {
    return `<div class="empty"><div class="ei">${ico(copy.icon || 'file', 22)}</div><h3>${esc(copy.emptyTitle || 'Nothing here yet')}</h3><p>${esc(copy.emptyBody || 'Records you add will show up here.')}</p>${copy.emptyAction ? `<div class="row">${copy.emptyAction}</div>` : ''}</div>`;
  }
  if (PREVIEW === 'error') {
    return `<div class="empty err" role="alert"><div class="ei">${ico('alert', 22)}</div><h3>${esc(copy.errorTitle || 'We couldn’t load this')}</h3><p>${esc(copy.errorBody || 'The server didn’t respond. Nothing was changed. Check your connection and try again.')}</p><div class="row">${btn('Try again', { icon: 'refresh', toast: 'Retrying… (prototype)' })}${btn('Contact support', { kind: 'ghost', toast: 'Support details are in Settings → Security and operations' })}</div></div>`;
  }
  return html;
}

// ---------- Charts ----------
let OBSERVERS = [];
function observe(id, draw) {
  const box = document.getElementById(id);
  if (!box) return;
  const ro = new ResizeObserver(() => {
    const W = box.clientWidth;
    const H = box.clientHeight;
    if (W > 40 && H > 40) box.innerHTML = draw(W, H);
  });
  ro.observe(box);
  OBSERVERS.push(ro);
}
function stopObservers() {
  OBSERVERS.forEach((o) => o.disconnect());
  OBSERVERS = [];
}

function niceTicks(max, count = 4) {
  const raw = (max || 1) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw);
  const top = step * Math.ceil(max / step);
  const ticks = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Number(v.toFixed(6)));
  return ticks;
}

// Line or area chart. series[0] is the lead series (gold area); others are dashed reference lines.
function lineChart(id, { labels, series, fmt, label }) {
  observe(id, (W, H) => {
    const m = { t: 16, r: 20, b: 32, l: 56 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const all = series.flatMap((s) => s.values);
    const ticks = niceTicks(Math.max(...all));
    const top = ticks[ticks.length - 1];
    const x = (i) => m.l + (i * iw) / (labels.length - 1);
    const y = (v) => m.t + ih - (v / top) * ih;
    const every = W < 520 ? 3 : W < 760 ? 2 : 1;
    let g = ticks.map((t) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${m.l - 10}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('');
    g += labels.map((l, i) => (i % every === 0 ? `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>` : '')).join('');
    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
      if (si === 0 && s.area !== false) g += `<polygon class="area" points="${m.l},${y(0)} ${pts} ${x(s.values.length - 1)},${y(0)}"/>`;
      g += `<polyline class="${si === 0 ? 'lead' : 'ref'}" points="${pts}"/>`;
    });
    const lead = series[0].values;
    const li = lead.length - 1;
    g += `<circle class="dot" cx="${x(li)}" cy="${y(lead[li])}" r="4.5"/>`;
    const cw = iw / (labels.length - 1);
    g += labels.map((l, i) => {
      const tip = `${l}\n${series.map((s) => `${s.name}: ${fmt(s.values[i])}`).join('\n')}`;
      return `<rect class="hit" x="${x(i) - cw / 2}" y="${m.t}" width="${cw}" height="${ih}" data-tip="${esc(tip)}"/>`;
    }).join('');
    return `<svg role="img" aria-label="${esc(label)}">${g}</svg>`;
  });
}

// Vertical stacked bars. colors: CSS values per series.
function stackedBars(id, { labels, series, colors, fmt, label, totals = true }) {
  observe(id, (W, H) => {
    const m = { t: 24, r: 12, b: 32, l: 48 };
    const iw = W - m.l - m.r;
    const ih = H - m.t - m.b;
    const stackTotals = labels.map((_, i) => sum(series.map((s) => s.values[i])));
    const ticks = niceTicks(Math.max(...stackTotals));
    const top = ticks[ticks.length - 1];
    const band = iw / labels.length;
    const bw = Math.min(44, band * 0.58);
    const y = (v) => m.t + ih - (v / top) * ih;
    let g = ticks.map((t) => `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text class="ax" x="${m.l - 10}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('');
    labels.forEach((l, i) => {
      const cx = m.l + band * i + band / 2;
      let acc = 0;
      series.forEach((s, si) => {
        const v = s.values[i];
        if (!v) return;
        const y0 = y(acc);
        const y1 = y(acc + v);
        acc += v;
        g += `<rect class="seg" x="${cx - bw / 2}" y="${y1}" width="${bw}" height="${Math.max(0, y0 - y1 - 1)}" fill="${colors[si]}" data-tip="${esc(`${l} · ${s.name}\n${fmt(v)}`)}"/>`;
      });
      if (totals) g += `<text class="vl" x="${cx}" y="${y(acc) - 7}" text-anchor="middle">${fmt(acc)}</text>`;
      g += `<text class="ax" x="${cx}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`;
    });
    g += `<line class="base" x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}"/>`;
    return `<svg role="img" aria-label="${esc(label)}">${g}</svg>`;
  });
}

function donut(id, { items, colors, fmt, center, label }) {
  observe(id, (W, H) => {
    const size = Math.min(W, H);
    const r = size / 2 - 14;
    const cx = W / 2;
    const cy = H / 2;
    const C = 2 * Math.PI * r;
    const total = sum(items.map((i) => i.value));
    let offset = 0;
    let g = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--sunk)" stroke-width="22"/>`;
    items.forEach((it, i) => {
      const len = (it.value / total) * C;
      const gap = items.length > 1 ? 2 : 0;
      g += `<circle class="arc" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${colors[i]}" stroke-width="22" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-offset}" transform="rotate(-90 ${cx} ${cy})" data-tip="${esc(`${it.name}\n${fmt(it.value)} · ${Math.round((it.value / total) * 100)}%`)}"/>`;
      offset += len;
    });
    g += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" style="font:600 22px var(--f);fill:var(--ink)">${esc(center.value)}</text><text class="ax" x="${cx}" y="${cy + 20}" text-anchor="middle">${esc(center.label)}</text>`;
    return `<svg role="img" aria-label="${esc(label)}">${g}</svg>`;
  });
}

function donutLegend(items, colors, fmt) {
  const total = sum(items.map((i) => i.value));
  return `<ul class="dleg">${items.map((it, i) => `<li><i style="background:${colors[i]}"></i><span>${esc(it.name)}</span><b class="tab-nums">${fmt(it.value)}</b><span class="pc">${Math.round((it.value / total) * 100)}%</span></li>`).join('')}</ul>`;
}

function heatmap(id, { rows, cols, values, fmt, label, unit }) {
  observe(id, (W, H) => {
    const m = { t: 26, r: 4, b: 4, l: 64 };
    const gap = 4;
    const cw = (W - m.l - m.r - gap * (cols.length - 1)) / cols.length;
    const ch = (H - m.t - m.b - gap * (rows.length - 1)) / rows.length;
    const max = Math.max(...values.flat());
    let g = cols.map((c, j) => `<text class="ax" x="${m.l + j * (cw + gap) + cw / 2}" y="16" text-anchor="middle">${esc(c)}</text>`).join('');
    rows.forEach((rname, i) => {
      const yy = m.t + i * (ch + gap);
      g += `<text class="ax" x="${m.l - 10}" y="${yy + ch / 2 + 4}" text-anchor="end">${esc(rname)}</text>`;
      cols.forEach((cname, j) => {
        const v = values[i][j];
        const pct = max ? Math.round((v / max) * 100) : 0;
        const fill = v ? `color-mix(in srgb, var(--gold) ${18 + pct * 0.82}%, var(--surface))` : 'var(--sunk)';
        const xx = m.l + j * (cw + gap);
        g += `<rect x="${xx}" y="${yy}" width="${cw}" height="${ch}" rx="4" fill="${fill}" data-tip="${esc(`${rname} · ${cname}\n${v ? fmt(v) : `No ${unit}`}`)}"/>`;
        if (v && cw > 34 && ch > 20) g += `<text x="${xx + cw / 2}" y="${yy + ch / 2 + 4}" text-anchor="middle" style="font:500 13px var(--f);fill:${pct > 55 ? '#17140F' : 'var(--ink)'};pointer-events:none">${esc(fmt(v, true))}</text>`;
      });
    });
    return `<svg role="img" aria-label="${esc(label)}">${g}</svg>`;
  });
}

function hrows(items, { fmt, sub, tone = '' }) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return `<div class="hrows">${items.map((it) => `<div class="hrow"><span>${esc(it.name)}</span><div class="tr" role="img" aria-label="${esc(`${it.name}: ${fmt(it.value)}`)}"><i class="${it.tone || tone}" style="width:${it.value ? Math.max(2, (it.value / max) * 100) : 0}%" data-tip="${esc(`${it.name}\n${fmt(it.value)}${sub ? ` · ${sub(it)}` : ''}`)}"></i></div><span class="vv">${fmt(it.value)}${sub ? `<span>${esc(sub(it))}</span>` : ''}</span></div>`).join('')}</div>`;
}

function funnel(steps) {
  const first = steps[0].value;
  return `<div class="funnel">${steps.map((s, i) => {
    const pct = Math.round((s.value / first) * 100);
    const conv = i ? `${Math.round((s.value / steps[i - 1].value) * 100)}%` : '';
    return `<div class="fstep"><span>${esc(s.name)}</span><div class="tr"><i style="width:${pct}%" data-tip="${esc(`${s.name}: ${s.value}\n${pct}% of requests${conv ? `\n${conv} of previous step` : ''}`)}">${s.value}</i></div><span class="cv">${conv ? `${conv} ↓` : ''}</span></div>`;
  }).join('')}</div>`;
}

function legend(items) {
  return `<div class="legend">${items.map(([name, color, kind]) => `<span><i class="${kind || ''}" style="${kind === 'dash' ? '' : `background:${color}`}"></i>${esc(name)}</span>`).join('')}</div>`;
}
