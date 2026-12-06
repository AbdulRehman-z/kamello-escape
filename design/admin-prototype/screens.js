// Every admin screen. Each entry: { code, name, mod, render(), after?() }.

const bookingByRef = (ref) => BOOKINGS.find((b) => b.ref === ref);
const FOCUS_BOOKING = bookingByRef(FOCUS);
const TYPE_ICON = { Cruise: 'ship', Flight: 'plane', Hotel: 'bed', Resort: 'bed', Package: 'suitcase', Transport: 'car', Other: 'file' };
const C_STATUS = ['var(--gold)', 'color-mix(in srgb, var(--gold) 40%, var(--surface))', 'var(--line2)', 'color-mix(in srgb, var(--bad) 55%, var(--surface))'];
const C_FOUR = ['var(--gold)', 'color-mix(in srgb, var(--gold) 52%, var(--surface))', 'color-mix(in srgb, var(--ink) 62%, var(--surface))', 'var(--line2)'];
const C_NEUTRAL = 'color-mix(in srgb, var(--ink) 38%, var(--surface))';
const activeBookings = BOOKINGS.filter((b) => !['Cancelled', 'Draft'].includes(b.status));
const outstandingTotal = sum(activeBookings.map((b) => b.total - b.paid));
const overdueTotal = sum(OVERDUE.map((o) => o.amount));
const pendingCommission = COMMISSIONS.filter((c) => c.status === 'Pending');
const netPending = sum(pendingCommission.map((c) => c.gross - c.host));
const novCollected = sum(TRANSACTIONS.filter((t) => t.status === 'Captured' && t.date.startsWith('2026-11')).map((t) => t.amount));
const typeCell = (type) => `<span class="row" style="flex-wrap:nowrap;gap:10px"><span class="muted">${ico(TYPE_ICON[type] || 'file', 16)}</span>${esc(type)}</span>`;
const internalTag = '<span class="tag int">' + ico('eyeoff', 14) + 'Internal only</span>';

function formState(build) {
  if (PREVIEW === 'loading') return skeleton('form');
  return build(PREVIEW === 'empty', PREVIEW === 'error');
}

// ---------- Shared lists reused under drawers ----------
function clientsTable() {
  return table({
    id: 't-clients', search: 'Search name, email or phone', total: 128,
    filters: [{ label: 'Status', value: 'Active', on: true }, { label: 'Verification', value: 'Any' }, { label: 'Portal', value: 'Any' }],
    bulk: ['Send invitation', 'Export', 'Archive'],
    actions: btn('Export', { icon: 'download', toast: 'Export started. The file will download when ready.' }),
    rows: CLIENTS,
    cols: [
      { h: 'Client', cell: (c) => cellMain(c.name, c.email, 'a10-client-profile') },
      { h: 'Phone', cell: (c) => `<span class="nowrap">${esc(c.phone)}</span>` },
      { h: 'Island', cell: (c) => `<span class="nowrap">${esc(c.island)}</span>` },
      { h: 'Bookings', num: true, cell: (c) => BOOKINGS.filter((b) => b.client === c.name).length },
      { h: 'Outstanding', num: true, cell: (c) => { const owed = sum(BOOKINGS.filter((b) => b.client === c.name && b.status !== 'Cancelled').map((b) => b.total - b.paid)); return owed ? money(owed) : '<span class="muted">—</span>'; } },
      { h: 'Verification', cell: (c) => pill(c.ver) },
      { h: 'Portal', cell: (c) => pill(c.portal) },
      { h: 'Last activity', cell: (c) => `<span class="nowrap">${fmtDate(c.last)}</span>` },
    ],
  });
}

function bookingsTable() {
  return table({
    id: 't-bookings', search: 'Search reference, client or destination', total: 164,
    filters: [{ label: 'Status', value: 'All' }, { label: 'Type', value: 'All' }, { label: 'Travel dates', value: 'Any' }, { label: 'Owner', value: 'Anyone' }],
    bulk: ['Export', 'Archive'],
    actions: btn('Export', { icon: 'download', toast: 'Export started. The file will download when ready.' }),
    rows: BOOKINGS,
    cols: [
      { h: 'Booking', cell: (b) => cellMain(b.title, b.ref, 'a15-booking-details') },
      { h: 'Client', cell: (b) => esc(b.client) },
      { h: 'Type', cell: (b) => typeCell(b.type) },
      { h: 'Travel dates', cell: (b) => `<span class="nowrap">${fmtRange(b.start, b.end)}</span>` },
      { h: 'Total', num: true, cell: (b) => money(b.total) },
      { h: 'Balance', num: true, cell: (b) => (b.status === 'Cancelled' ? '<span class="muted">—</span>' : b.total === b.paid ? '<span class="muted">Paid in full</span>' : money(b.total - b.paid)) },
      { h: 'Status', cell: (b) => pill(b.status) },
      { h: 'Owner', cell: (b) => `<span class="nowrap">${esc(b.owner)}</span>` },
    ],
  });
}

function requestsTable() {
  return table({
    id: 't-requests', search: 'Search name, route or request ID', total: 64,
    filters: [{ label: 'Status', value: 'Open', on: true }, { label: 'Service date', value: 'Next 30 days' }, { label: 'Type', value: 'All' }],
    bulk: ['Decline', 'Export'],
    rows: TRANSPORT_REQUESTS,
    cols: [
      { h: 'Request', cell: (r) => cellMain(r.name, r.id, 'a30-request-details') },
      { h: 'Type', cell: (r) => `<span class="nowrap">${esc(r.kind)}</span>` },
      { h: 'Route', cell: (r) => esc(r.route) },
      { h: 'Service', cell: (r) => `<span class="nowrap">${fmtDay(r.date)}, ${r.time}</span><span class="s">${esc(r.flight)}</span>` },
      { h: 'Party', cell: (r) => `<span class="nowrap">${r.pax} pax · ${r.bags} bags</span>` },
      { h: 'Status', cell: (r) => pill(r.status) },
      { h: 'Received', cell: (r) => `<span class="nowrap">${fmtStamp(r.received)}</span>` },
    ],
  });
}

function transactionsTable() {
  return table({
    id: 't-txns', search: 'Search reference, booking or payer', total: 412,
    filters: [{ label: 'Status', value: 'All' }, { label: 'Type', value: 'All' }, { label: 'Date', value: 'Last 30 days', on: true }],
    bulk: ['Export'],
    actions: btn('Export', { icon: 'download', toast: 'Export started. The file will download when ready.' }),
    rows: TRANSACTIONS,
    cols: [
      { h: 'Reference', cell: (t) => cellMain(t.ref, t.kind, 'a40-transaction-details') },
      { h: 'Booking', cell: (t) => esc(t.booking) },
      { h: 'Payer', cell: (t) => esc(t.who) },
      { h: 'Method', cell: (t) => `<span class="nowrap">${esc(t.method)}</span>` },
      { h: 'Amount', num: true, cell: (t) => money(t.amount) },
      { h: 'Status', cell: (t) => pill(t.status) },
      { h: 'Date', cell: (t) => `<span class="nowrap">${fmtStamp(t.date)}</span>` },
    ],
  });
}

function verificationsTable() {
  return table({
    id: 't-ver', search: 'Search person, booking or session', total: 66, select: false,
    filters: [{ label: 'Status', value: 'All' }, { label: 'Role', value: 'All' }],
    rows: VERIFICATIONS,
    cols: [
      { h: 'Person', cell: (v) => cellMain(v.who, v.role, 'a45-verification-details') },
      { h: 'Booking', cell: (v) => esc(v.booking) },
      { h: 'Status', cell: (v) => pill(v.status) },
      { h: 'Didit session', cell: (v) => (v.ref ? `<span class="code">${esc(v.ref)}</span>` : '<span class="muted">Not created</span>') },
      { h: 'Started', cell: (v) => `<span class="nowrap">${fmtStamp(v.started)}</span>` },
      { h: 'Finished', cell: (v) => `<span class="nowrap">${fmtStamp(v.done)}</span>` },
    ],
  });
}

// ---------- Screens ----------
const SCREENS = [];
const add = (s) => SCREENS.push(s);

// ===== Sign-in =====
add({ code: 'A01', name: 'Admin login', mod: 'auth', render() {
  const loading = PREVIEW === 'loading';
  const err = PREVIEW === 'error' ? '<div class="note bad" role="alert">' + ico('alert') + '<div><b>Email or password is incorrect.</b> 2 attempts left before sign-in locks for 15 minutes.</div></div>' : '';
  return `<div class="auth-card"><div><h1>Sign in</h1><p class="lead" style="margin-top:8px">Staff access to clients, bookings and payments.</p></div>${err}
  <form class="stackv" style="gap:16px" data-form>${field({ id: 'l-email', label: 'Work email', type: 'email', value: PREVIEW === 'empty' ? '' : 'simone@kamello.example', autocomplete: 'username', error: PREVIEW === 'error' ? '' : '' })}
  <div class="fld"><div class="between"><label for="l-pass">Password</label><a href="#a02-forgot-password" class="muted" style="font-size:13px">Forgot password?</a></div><input class="in${PREVIEW === 'error' ? ' bad' : ''}" id="l-pass" type="password" value="${PREVIEW === 'empty' ? '' : 'sample-pass'}" autocomplete="current-password"></div>
  <button class="btn pri" type="submit" style="width:100%"${loading ? ' disabled' : ''}>${loading ? 'Signing in…' : 'Sign in'}</button></form>
  <p class="muted" style="font-size:13px">Accounts are created by a privileged admin. There is no public sign-up.</p></div>`;
} });

add({ code: 'A02', name: 'Forgot password', mod: 'auth', render() {
  const sent = PREVIEW === 'empty';
  return `<div class="auth-card"><a class="back" href="#a01-admin-login">${ico('left', 16)}Back to sign in</a><div><h1>Reset your password</h1><p class="lead" style="margin-top:8px">Enter your work email. If it belongs to an account, we’ll send a reset link that expires in 30 minutes.</p></div>
  ${sent ? '<div class="note gold" role="status">' + ico('mail') + '<div><b>Check your email.</b> If an account exists for simone@kamello.example, a reset link is on its way.</div></div>' : `<form class="stackv" style="gap:16px" data-form>${field({ id: 'f-email', label: 'Work email', type: 'email', value: 'simone@kamello.example', error: PREVIEW === 'error' ? 'Enter an email address like name@kamello.example.' : '' })}${btn(PREVIEW === 'loading' ? 'Sending…' : 'Send reset link', { kind: 'pri', submit: true, disabled: PREVIEW === 'loading' })}</form>`}
  <p class="muted" style="font-size:13px">We show the same message whether or not the email exists, so no one can check who has an account.</p></div>`;
} });

add({ code: 'A03', name: 'Reset password', mod: 'auth', render() {
  const err = PREVIEW === 'error';
  return `<div class="auth-card"><div><h1>Choose a new password</h1><p class="lead" style="margin-top:8px">This link works once. After you save, you’ll be signed out everywhere else.</p></div>
  ${err ? '<div class="note bad" role="alert">' + ico('alert') + '<div><b>This reset link has expired.</b> Links last 30 minutes. <a href="#a02-forgot-password">Request a new one</a>.</div></div>' : ''}
  <form class="stackv" style="gap:16px" data-form>${field({ id: 'r-new', label: 'New password', type: 'password', value: PREVIEW === 'empty' ? '' : 'Coral-Serenade-27', autocomplete: 'new-password' })}${field({ id: 'r-confirm', label: 'Confirm new password', type: 'password', value: PREVIEW === 'empty' ? '' : 'Coral-Serenade-27', autocomplete: 'new-password' })}
  <ul class="rules"><li class="ok">${ico('check', 14)}At least 12 characters</li><li class="ok">${ico('check', 14)}Not one of your last 5 passwords</li><li class="ok">${ico('check', 14)}Both entries match</li></ul>
  ${btn('Save password', { kind: 'pri', submit: true, disabled: err || PREVIEW === 'loading' })}</form></div>`;
} });

add({ code: 'A04', name: 'Session error', mod: 'auth', render() {
  return `<div class="auth-card"><div class="empty" style="padding:0;align-items:flex-start;text-align:left"><div class="ei">${ico('clock', 22)}</div><h1 style="font-size:30px">Your session has ended</h1><p style="font-size:16px;margin-top:8px">You were signed out after 30 minutes without activity. Unsaved changes on the last page were not kept.</p><div class="row" style="justify-content:flex-start">${btn('Sign in again', { kind: 'pri', href: '#a01-admin-login' })}</div></div>
  <section class="card card-b" style="margin-top:8px"><div class="row" style="gap:12px;align-items:flex-start;flex-wrap:nowrap"><span class="muted">${ico('ban')}</span><div><b style="font-weight:600">Other case: no permission</b><p class="muted" style="margin-top:4px">“You don’t have access to Integration settings. Ask a privileged admin.” The page shows no data from the protected record.</p></div></div></section></div>`;
} });

// ===== Overview =====
// The dashboard's money band: November's collections first, then what is owed, late and still to come.
function moneyBand(pct) {
  const top = `<div class="band-top"><span>Wednesday, December 2 · Good morning, Simone</span>${btn('New booking', { kind: 'onfield', icon: 'plus', href: '#a14-create-booking' })}</div>`;
  if (PREVIEW === 'error') return '';
  if (PREVIEW === 'loading') {
    return `<section class="band" aria-busy="true" aria-label="Loading money summary">${top}<div class="band-main"><div class="band-hero"><span class="sk" style="height:16px;width:180px"></span><span class="sk" style="height:64px;width:min(360px,100%);margin-top:12px"></span><span class="sk" style="height:16px;width:min(420px,100%);margin-top:14px"></span></div><dl>${'<div><span class="sk" style="height:72px"></span></div>'.repeat(3)}</dl></div></section>`;
  }
  const empty = PREVIEW === 'empty';
  const oldest = Math.max(...OVERDUE.map((o) => daysBetween(o.due, TODAY)));
  const owing = activeBookings.filter((b) => b.total > b.paid).length;
  const figure = (label, value, sub, href) => `<a href="#${href}"><dt>${label}</dt><dd class="v">${value}</dd><dd class="s">${sub}</dd></a>`;
  return `<section class="band" aria-labelledby="band-h">${top}<div class="band-main">
    <div class="band-hero"><h2 id="band-h">Collected in November</h2><p class="big">${empty ? '$0.00' : money(novCollected)}</p><p>${empty ? 'No payments yet. This fills in once the gateway confirms the first one.' : `18% more than October. Clients paid ${pct}% of what was scheduled over the last 12 weeks.`}</p></div>
    <dl>
      ${figure('Still owed', empty ? '$0.00' : money(outstandingTotal), empty ? 'No bookings yet' : `${owing} bookings`, 'a13-all-bookings')}
      ${figure('Late', empty ? '$0.00' : money(overdueTotal), empty ? 'Nothing late' : `${OVERDUE.length} installments, oldest ${oldest} days`, 'a43-overdue-and-reminders')}
      ${figure('Commission to come', empty ? '$0.00' : money(netPending), empty ? 'None recorded' : 'net, after host share', 'a27-commission-transactions')}
    </dl></div></section>`;
}

add({ code: 'A05', name: 'Dashboard', mod: 'overview', render() {
  const pct = Math.round((sum(COLLECTED_K) / sum(SCHEDULED_K)) * 100);
  const nov = BOOKINGS_BY_STATUS.map((s) => s.values[4]);
  const upcoming = BOOKINGS.filter((b) => b.status !== 'Cancelled' && daysBetween(TODAY, b.start) >= 0 && daysBetween(TODAY, b.start) <= 60).sort((a, b) => a.start.localeCompare(b.start));
  const attention = [
    { icon: 'alert', tone: 'bad', title: `${OVERDUE.length} installments overdue`, sub: `${money(overdueTotal)} across ${OVERDUE.length} bookings`, href: 'a43-overdue-and-reminders' },
    { icon: 'shield', tone: 'info', title: 'Latoya Bethel needs a verification decision', sub: 'Didit returned “review” at 07:55', href: 'a45-verification-details' },
    { icon: 'card', tone: 'warn', title: `${RISK.filter((r) => r.status !== 'Released').length} payments flagged for risk review`, sub: 'Name mismatch and third-party payer', href: 'a46-risk-review' },
    { icon: 'car', tone: 'gold', title: 'Dec 18 pickup has no driver', sub: 'TR-0231 · Grace Albury · LPIA 14:10', href: 'a34-driver-assignment' },
  ];
  const body = `<div class="g c21">
    ${card('Collections against schedule', `<div class="fig" id="ch-collect"></div><div style="margin-top:12px">${legend([['Collected', 'var(--gold)'], ['Scheduled', '', 'dash']])}</div>`, { sub: `Clients paid ${pct}% of scheduled installments over the last 12 weeks.`, action: btn('Payments', { sm: true, kind: 'ghost', href: '#a36-payment-dashboard', icon: 'chevron' }) })}
    ${card('Needs attention', `<ul class="list">${attention.map((a) => `<li><span class="ic ${a.tone}">${ico(a.icon)}</span><div class="t"><b>${esc(a.title)}</b><span>${esc(a.sub)}</span></div><a class="btn sm ghost" href="#${a.href}" aria-label="Open: ${esc(a.title)}">${ico('chevron', 16)}</a></li>`).join('')}</ul>`, { flush: true })}
  </div>
  <div class="g c21" style="margin-top:24px">
    ${card('Bookings created by status', `<div class="fig" id="ch-status"></div><div style="margin-top:12px">${legend(BOOKINGS_BY_STATUS.map((s, i) => [s.name, C_STATUS[i]]))}</div>`, { sub: `November was the busiest month: ${sum(nov)} bookings, ${nov[0]} confirmed. December is month to date.` })}
    ${card('Departing in the next 60 days', `<ul class="list">${upcoming.map((b) => `<li><div style="width:56px;flex:none"><b style="font-size:22px;font-weight:600;display:block;line-height:1">${asDate(b.start).getUTCDate()}</b><span class="muted" style="font-size:13px">${asDate(b.start).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}</span></div><div class="t"><b>${esc(b.client)}</b><span>${esc(b.title)} · ${esc(b.ref)}</span></div><div class="r">${b.total === b.paid ? pill('Paid in full', 'ok') : `<span class="tab-nums" style="font-weight:500">${money(b.total - b.paid)}</span><span class="s muted" style="display:block;font-size:13px">balance</span>`}</div></li>`).join('')}</ul>`, { flush: true })}
  </div>`;
  return `<h1 class="sr">Dashboard</h1>${moneyBand(pct)}` + region(body, 'charts', { icon: 'chart', emptyTitle: 'No activity yet', emptyBody: 'Create your first client and booking. Figures and charts fill in as payments arrive.', emptyAction: btn('Create client', { kind: 'pri', href: '#a09-create-client' }), errorTitle: 'The dashboard didn’t load' });
}, after() {
  lineChart('ch-collect', { labels: WEEKS, series: [{ name: 'Collected', values: COLLECTED_K }, { name: 'Scheduled', values: SCHEDULED_K }], fmt: moneyK, label: 'Weekly collections against scheduled installments' });
  stackedBars('ch-status', { labels: MONTHS, series: BOOKINGS_BY_STATUS, colors: C_STATUS, fmt: (v) => String(v), label: 'Bookings created per month by status' });
} });

add({ code: 'A06', name: 'Notifications', mod: 'overview', render() {
  const unread = NOTIFICATIONS.filter((n) => n.unread).length;
  const target = { Payments: 'a39-all-transactions', Verification: 'a45-verification-details', Transport: 'a30-request-details', Clients: 'a12-client-invitation' };
  const list = (items, emptyText) => region(items.length ? `<ul class="list">${items.map((n) => `<li class="${n.unread ? 'unread' : ''}"><span class="ic ${n.tone}">${ico(n.icon)}</span><div class="t"><b>${esc(n.title)}</b><span>${esc(n.kind)} · ${esc(n.when)}</span></div><a class="btn sm" href="#${target[n.kind]}">Open</a></li>`).join('')}</ul>` : `<div class="empty"><div class="ei">${ico('check', 22)}</div><h3>Nothing here</h3><p>${emptyText}</p></div>`, 'table', { icon: 'bell', emptyTitle: 'You’re all caught up', emptyBody: 'New payments, verifications and requests will appear here.' });
  const kinds = ['Payments', 'Verification', 'Transport', 'Clients'];
  const tabs = [['All', NOTIFICATIONS.length, list(NOTIFICATIONS, '')], ['Unread', unread, list(NOTIFICATIONS.filter((n) => n.unread), 'You’ve read everything.')],
    ...kinds.map((k) => { const items = NOTIFICATIONS.filter((n) => n.kind === k); return [k, items.length, list(items, `No ${k.toLowerCase()} notifications.`)]; })];
  return pageHead('Notifications', `${unread} unread. Each notification links only to records you’re allowed to see.`, btn('Mark all as read', { icon: 'check', toast: 'All notifications marked as read' })) +
    `<section class="card">${tabset(tabs, 'All')}</section>`;
} });

add({ code: 'A07', name: 'Upcoming activity', mod: 'overview', render() {
  const events = [];
  UPCOMING_DUE.forEach((u) => events.push({ date: u.due, time: '', icon: 'card', tone: 'gold', title: `${u.who} · ${u.n}`, sub: `${u.booking} · due`, right: money(u.amount) }));
  TRANSPORT_REQUESTS.filter((r) => daysBetween(TODAY, r.date) >= 0 && !['Expired', 'Completed'].includes(r.status)).forEach((r) => events.push({ date: r.date, time: r.time, icon: 'car', tone: 'info', title: `${r.name} · ${r.kind}`, sub: `${r.id} · ${r.route}`, right: pill(r.status) }));
  BOOKINGS.filter((b) => b.status !== 'Cancelled' && daysBetween(TODAY, b.start) >= 0 && daysBetween(TODAY, b.start) <= 21).forEach((b) => events.push({ date: b.start, time: '', icon: TYPE_ICON[b.type], tone: 'ok', title: `${b.client} departs`, sub: `${b.ref} · ${b.title}`, right: pill(b.status) }));
  events.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const days = [...new Set(events.map((e) => e.date))];
  const body = days.map((d) => `<div class="board"><div class="tm" style="border-bottom:0"><span style="display:block;font-size:22px;line-height:1">${asDate(d).getUTCDate()}</span><span class="muted" style="font-size:13px;font-weight:400">${asDate(d).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })}</span></div><ul class="list" style="border-left:1px solid var(--line)">${events.filter((e) => e.date === d).map((e) => `<li><span class="ic ${e.tone}">${ico(e.icon)}</span><div class="t"><b>${esc(e.title)}</b><span>${e.time ? `${e.time} · ` : ''}${esc(e.sub)}</span></div><div class="r">${e.right}</div></li>`).join('')}</ul></div>`).join('');
  return pageHead('Upcoming activity', 'Departures, installments due and transport legs for the next three weeks.') +
    `<section class="card"><div class="tbar" style="padding-top:16px">${['Next 21 days', 'All types'].map((v, i) => `<button type="button" class="chip${i === 0 ? ' on' : ''}" data-options="${i ? 'All types|Payment due|Transport leg|Departure' : 'Next 7 days|Next 21 days|Next 60 days'}">${i ? 'Type' : 'Dates'} <span>${v}</span>${ico('down', 14)}</button>`).join('')}<div class="sp1">${legend([['Payment due', 'var(--gold)'], ['Transport leg', 'var(--info)'], ['Departure', 'var(--ok)']])}</div></div>${region(body, 'table', { icon: 'calendar', emptyTitle: 'Nothing scheduled', emptyBody: 'No departures, installments or transport legs in the next 21 days.' })}</section>`;
} });

// ===== Clients =====
add({ code: 'A08', name: 'All clients', mod: 'clients', render() {
  return pageHead('Clients', '128 clients. Only staff can create client accounts.', btn('New client', { kind: 'pri', icon: 'plus', href: '#a09-create-client' })) +
    `<section class="card" style="padding-top:16px">${region(clientsTable(), 'table', { icon: 'users', emptyTitle: 'No clients yet', emptyBody: 'Add a client, then send them a portal invitation so they can see bookings and pay.', emptyAction: btn('New client', { kind: 'pri', icon: 'plus', href: '#a09-create-client' }), errorTitle: 'Clients didn’t load' })}</section>`;
} });

add({ code: 'A09', name: 'Create client', mod: 'clients', render() {
  const form = formState((empty, err) => `<form data-form><div class="form">
    ${field({ id: 'cc-name', label: 'Full name', req: true, value: empty ? '' : 'Renee Sweeting', full: true })}
    ${field({ id: 'cc-email', label: 'Email', type: 'email', req: true, value: empty ? '' : err ? 'tamika.rolle@example.com' : 'renee.sweeting@example.com', error: err ? 'A client with this email already exists: Tamika Rolle.' : '', hint: err ? '' : 'Used to sign in. Must be unique.' })}
    ${field({ id: 'cc-phone', label: 'Phone', type: 'tel', req: true, value: empty ? '' : '+1 242 555 0161', hint: 'Include the country code.' })}
    ${field({ id: 'cc-island', label: 'Island', type: 'select', value: 'New Providence', options: ['New Providence', 'Grand Bahama', 'Abaco', 'Eleuthera', 'Exuma', 'Andros', 'Long Island', 'Outside The Bahamas'] })}
    ${field({ id: 'cc-addr', label: 'Address', value: empty ? '' : 'Westridge Drive, Nassau', hint: 'Optional.' })}
    ${field({ id: 'cc-notes', label: 'Internal notes', type: 'textarea', value: empty ? '' : 'Referred by Kendra Knowles. Prefers WhatsApp.', full: true, hint: 'Staff only. Never shown to the client.' })}
    <label class="check fld full"><input type="checkbox" class="ck" checked> <span><b style="font-weight:500">Email a portal invitation after saving</b><span class="hint" style="display:block">The link works once and expires in 72 hours.</span></span></label>
  </div></form>`);
  return pageHead('New client', 'Clients can’t sign up themselves. They get access only through an invitation you send.', '', { id: 'a08-all-clients', label: 'Clients' }) +
    `<div class="g c21">${card('Client details', form, { foot: btn('Cancel', { kind: 'ghost', href: '#a08-all-clients' }) + btn('Create client', { kind: 'pri', toast: 'Client created and invitation emailed (prototype)' }) })}
    ${card('What happens next', timeline([{ title: 'Profile is created', sub: 'Visible to staff right away', state: 'done' }, { title: 'Invitation is emailed', sub: 'Single use, expires in 72 hours. You can also copy it to WhatsApp.' }, { title: 'Client sets a password', sub: 'They see only their own bookings' }, { title: 'ID check before first payment', sub: 'Didit verifies government ID, selfie and liveness' }]))}</div>`;
} });

add({ code: 'A10', name: 'Client profile', mod: 'clients', render() {
  const c = CLIENTS[0];
  const bookings = BOOKINGS.filter((b) => b.client === c.name);
  const txns = TRANSACTIONS.filter((t) => t.who === c.name);
  const docs = DOCUMENTS.filter((d) => d.visible);
  const next = PLAN.find((p) => p.status === 'Upcoming');
  const body = `<section class="card" style="margin-bottom:24px">${figs([['Total booked', money(sum(bookings.map((b) => b.total)))], ['Paid', money(sum(bookings.map((b) => b.paid)))], ['Outstanding', money(sum(bookings.map((b) => b.total - b.paid)))], ['Next installment', `${money(next.amount)} <span class="muted" style="font-size:14px;font-weight:400">${fmtDate(next.due, false)}</span>`]])}</section>
  <div class="g c21"><div class="stackv">
    <section class="card">${tabset([
      ['Bookings', bookings.length, `<div class="tw"><table><thead><tr><th>Booking</th><th>Travel dates</th><th class="num">Total</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>${bookings.map((b) => `<tr><td>${cellMain(b.title, b.ref, 'a15-booking-details')}</td><td class="nowrap">${fmtRange(b.start, b.end)}</td><td class="num">${money(b.total)}</td><td class="num">${money(b.total - b.paid)}</td><td>${pill(b.status)}</td></tr>`).join('')}</tbody></table></div>`],
      ['Payments', txns.length, `<div class="tw"><table><thead><tr><th>Reference</th><th>Type</th><th>Card</th><th>Date</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${txns.map((t) => `<tr><td><a class="p" href="#a40-transaction-details">${esc(t.ref)}</a></td><td>${esc(t.kind)}</td><td class="nowrap">${esc(t.method)}</td><td class="nowrap">${fmtStamp(t.date)}</td><td class="num">${money(t.amount)}</td><td>${pill(t.status)}</td></tr>`).join('')}</tbody></table></div><p class="muted" style="padding:16px 24px;font-size:13px">Only the last four card digits come from the gateway. Card numbers are never stored.</p>`],
      ['Documents', docs.length, `<ul class="list">${docs.map((d) => `<li><span class="ic">${ico('file')}</span><div class="t"><b>${esc(d.name)}</b><span>${esc(d.cat)} · ${d.size} · ${fmtDate(d.date, false)}</span></div>${btn('Download', { sm: true, kind: 'ghost', icon: 'download', toast: 'Download link valid for 5 minutes' })}</li>`).join('')}</ul><p class="muted" style="padding:0 24px 16px;font-size:13px">These ${docs.length} files are visible to Tamika in the portal. Internal files are on the booking.</p>`],
      ['Verification', 1, `<div class="card-b">${dl([['Didit result', pill(c.ver)], ['Checked', 'Government ID, selfie and liveness'], ['Verified', 'Nov 14, 2026, 11:52'], ['Session', '<span class="code">dv_ses_51b0a2</span>']])}<div style="margin-top:20px">${timeline([{ title: 'Approved by Didit, webhook verified', sub: 'Nov 14, 11:52', state: 'done' }, { title: 'Submitted ID and selfie', sub: 'Nov 14, 11:49', state: 'done' }, { title: 'Session created at first checkout', sub: 'Nov 14, 11:46', state: 'done' }])}</div><p class="muted" style="margin-top:16px;font-size:13px">ID photos and selfies stay with Didit. Ka’Mello keeps the result and reference only.</p></div>`],
    ], 'Bookings')}</section>
  </div><div class="stackv">
    ${card('Contact', dl([['Email', esc(c.email)], ['Phone', esc(c.phone)], ['Island', esc(c.island)], ['Client since', 'Nov 12, 2026']]))}
    ${card('Portal access', dl([['Status', pill(c.portal)], ['Activated', 'Nov 13, 2026'], ['Last sign-in', 'Dec 1, 2026, 20:41']]), { action: btn('Invitation', { sm: true, href: '#a12-client-invitation' }) })}
    ${card('Activity', timeline([{ title: 'Paid installment 1 of 4', sub: 'Nov 28, 08:30 · $1,197.00', state: 'done' }, { title: 'Signed authorization uploaded', sub: 'Nov 14 · by Jade W.', state: 'done' }, { title: 'Paid deposit', sub: 'Nov 14, 12:18 · $2,052.00', state: 'done' }, { title: 'Activated portal', sub: 'Nov 13, 19:05', state: 'done' }]))}
  </div></div>`;
  return pageHead(c.name, `${pill(c.ver)} ${pill(c.portal)} <span style="margin-left:4px">Client since Nov 12, 2026 · Owner Simone K.</span>`, btn('Edit', { href: '#a11-edit-client' }) + btn('New booking', { kind: 'pri', icon: 'plus', href: '#a14-create-booking' }), { id: 'a08-all-clients', label: 'Clients' }) +
    region(body, 'detail', { icon: 'user', emptyTitle: 'No bookings for this client yet', emptyBody: 'Create a booking to start a payment plan and share documents.', emptyAction: btn('New booking', { kind: 'pri', href: '#a14-create-booking' }), errorTitle: 'This profile didn’t load' });
} });

add({ code: 'A11', name: 'Edit client', mod: 'clients', render() {
  const c = CLIENTS[0];
  const form = formState((empty, err) => `<form data-form><div class="form">
    ${field({ id: 'ec-name', label: 'Full name', req: true, value: c.name, full: true })}
    ${field({ id: 'ec-email', label: 'Email', type: 'email', req: true, value: c.email, hint: 'Changing it updates the sign-in email after the client confirms.' })}
    ${field({ id: 'ec-phone', label: 'Phone', type: 'tel', req: true, value: err ? '242 555' : c.phone, error: err ? 'Enter a full number with country code, for example +1 242 555 0142.' : '' })}
    ${field({ id: 'ec-island', label: 'Island', type: 'select', value: c.island, options: ['New Providence', 'Grand Bahama', 'Abaco', 'Eleuthera', 'Exuma', 'Andros', 'Long Island'] })}
    ${field({ id: 'ec-status', label: 'Status', type: 'select', value: 'Active', options: ['Active', 'Archived'], hint: 'Archiving hides the client. Financial history is kept.' })}
    ${field({ id: 'ec-ver', label: 'Identity verification', value: 'Approved by Didit on Nov 14, 2026', readonly: true, full: true, hint: 'Set by Didit. Staff can’t change it.' })}
  </div></form>`);
  return pageHead('Edit client', `${esc(c.name)} · changes are recorded in the audit log.`, '', { id: 'a10-client-profile', label: c.name }) +
    `<div style="max-width:880px">${card('', form, { foot: '<span class="muted" style="margin-right:auto;align-self:center">You have unsaved changes</span>' + btn('Cancel', { kind: 'ghost', href: '#a10-client-profile' }) + btn('Save changes', { kind: 'pri', toast: 'Client saved (prototype)' }) })}</div>`;
} });

add({ code: 'A12', name: 'Client invitation', mod: 'clients', render() {
  const link = 'https://portal.kamello.example/activate/7f3c9a…e91a';
  const msg = `Hi Kirk, here is your secure link to the Ka'Mello Escapes client portal: ${link} It works once and expires on Dec 5.`;
  const body = `<div class="g c21"><div class="stackv">
    ${card('Current invitation', `<div class="between" style="margin-bottom:16px"><div>${pill('Active')} <span class="muted" style="margin-left:8px">Expires Fri, Dec 5 at 09:12 (in 3 days)</span></div><span class="muted">Single use</span></div>
      <div class="linkbox"><code>${esc(link)}</code>${btn('Copy link', { sm: true, icon: 'copy', copy: link })}</div>
      <p class="muted" style="margin-top:8px;font-size:13px">Emailed to kirk.hanna@example.com on Dec 2 at 09:12. The full token is shown only once, when created.</p>
      <div class="sec" style="margin-top:24px"><h3>Share on WhatsApp</h3><textarea class="in" id="wa-msg" readonly aria-label="WhatsApp message">${esc(msg)}</textarea><div class="row" style="margin-top:8px">${btn('Copy message', { icon: 'copy', copy: msg })}<span class="muted" style="font-size:13px">Paste it into WhatsApp yourself. Nothing is sent automatically.</span></div></div>`,
      { foot: btn('Revoke invitation', { kind: 'dan', toast: 'Invitation revoked. The link no longer works.' }) + btn('Resend email', { icon: 'mail', toast: 'Invitation emailed again' }) })}
  </div><div class="stackv">
    ${card('History', timeline([{ title: 'New invitation created', sub: 'Dec 2, 09:12 · by Simone K.', state: 'done' }, { title: 'First invitation expired unused', sub: 'Nov 10, 14:30 · after 72 hours', state: 'bad' }, { title: 'First invitation emailed', sub: 'Nov 7, 14:30 · by Jade W.', state: 'done' }]))}
    ${card('Rules', `<ul class="rules" style="font-size:14px"><li>${ico('check', 14)}Works once, then the client sets a password</li><li>${ico('check', 14)}Expires after 72 hours</li><li>${ico('check', 14)}Creating a new link revokes the old one</li></ul>`)}
  </div></div>`;
  return pageHead('Portal invitation', 'Kirk Hanna · the previous link expired before it was used.', btn('Create new link', { icon: 'refresh', toast: 'New link created. The old one is revoked.' }), { id: 'a10-client-profile', label: 'Client profile' }) +
    region(body, 'detail', { icon: 'mail', emptyTitle: 'No invitation sent yet', emptyBody: 'Create a secure link. You can email it or copy it to WhatsApp.', emptyAction: btn('Create invitation', { kind: 'pri', toast: 'Invitation created and emailed. You can also copy the link to WhatsApp.' }) });
} });

// ===== Bookings =====
add({ code: 'A13', name: 'All bookings', mod: 'bookings', render() {
  return pageHead('Bookings', `164 bookings · ${money(outstandingTotal)} outstanding across active bookings.`, btn('New booking', { kind: 'pri', icon: 'plus', href: '#a14-create-booking' })) +
    `<section class="card" style="padding-top:16px">${region(bookingsTable(), 'table', { icon: 'suitcase', emptyTitle: 'No bookings yet', emptyBody: 'Create a booking for a client. Then add components, passengers and a payment plan.', emptyAction: btn('New booking', { kind: 'pri', icon: 'plus', href: '#a14-create-booking' }), errorTitle: 'Bookings didn’t load' })}</section>`;
} });

add({ code: 'A14', name: 'Create booking', mod: 'bookings', render() {
  const form = formState((empty, err) => `<form data-form><div class="form">
    ${field({ id: 'cb-client', label: 'Client', type: 'select', req: true, value: empty ? 'Choose a client' : 'Marcus Pinder', options: ['Choose a client', ...CLIENTS.map((c) => c.name)], full: true })}
    ${field({ id: 'cb-title', label: 'Trip title', req: true, value: empty ? '' : 'Dubai stopover', hint: 'Clients see this title in the portal.' })}
    ${field({ id: 'cb-dest', label: 'Destination', req: true, value: empty ? '' : 'Dubai, UAE' })}
    ${field({ id: 'cb-type', label: 'Type', type: 'radio', value: 'Hotel', options: ['Cruise', 'Resort', 'Hotel', 'Package'], full: true })}
    ${field({ id: 'cb-start', label: 'Start date', type: 'date', req: true, value: empty ? '' : '2027-04-02' })}
    ${field({ id: 'cb-end', label: 'End date', type: 'date', req: true, value: empty ? '' : err ? '2027-03-30' : '2027-04-06', error: err ? 'End date can’t be before the start date (Apr 2, 2027).' : '' })}
    ${field({ id: 'cb-pax', label: 'Passengers', type: 'number', req: true, value: empty ? '' : '2' })}
    ${field({ id: 'cb-supplier', label: 'Main supplier', type: 'select', value: 'Harbourline Suites', options: SUPPLIERS.map((s) => s.name) })}
    ${field({ id: 'cb-total', label: 'Booking total', req: true, prefix: 'USD', value: empty ? '' : '4,980.00', inputmode: 'decimal', hint: 'What the client pays in total.' })}
    ${field({ id: 'cb-owner', label: 'Internal owner', type: 'select', value: 'Jade Wilson', options: ['Simone Knowles', 'Jade Wilson', 'Terrence Moss'] })}
    ${field({ id: 'cb-notes', label: 'Internal notes', type: 'textarea', value: empty ? '' : 'Client wants a late checkout on Apr 6.', full: true })}
  </div></form>`);
  return pageHead('New booking', 'Start with the trip. Components, passengers and the payment plan come next.', '', { id: 'a13-all-bookings', label: 'Bookings' }) +
    `<div class="g c21">${card('Trip details', form, { foot: btn('Cancel', { kind: 'ghost', href: '#a13-all-bookings' }) + btn('Save as draft', { toast: 'Draft saved. Clients can’t see drafts. Find it in Bookings under Status: Draft.' }) + btn('Create booking', { kind: 'pri', toast: 'Booking KE-1049 created (prototype)' }) })}
    ${card('After you create it', `<ul class="list">${[['suitcase', 'Add components', 'Flight, hotel, cruise, transport'], ['users', 'Add passengers', 'Names and traveller type'], ['file', 'Upload documents', 'Choose what the client can see'], ['card', 'Create a payment plan', 'Deposit and installment dates']].map(([i, t, s]) => `<li><span class="ic">${ico(i)}</span><div class="t"><b>${t}</b><span>${s}</span></div></li>`).join('')}</ul>`, { flush: true })}</div>`;
} });

add({ code: 'A15', name: 'Booking details', mod: 'bookings', render() {
  const b = FOCUS_BOOKING;
  const comm = COMMISSIONS.find((c) => c.booking === b.ref);
  const next = PLAN.find((p) => p.status === 'Upcoming');
  const body = `<section class="card" style="margin-bottom:24px"><div class="card-b" style="padding-bottom:16px"><div class="between"><span class="muted">${Math.round((b.paid / b.total) * 100)}% paid</span><span class="muted">Final installment due Jan 9, 2027</span></div><div style="margin-top:8px">${progress(b.paid, b.total)}</div></div>${figs([['Booking total', money(b.total)], ['Paid', money(b.paid)], ['Balance', money(b.total - b.paid)], ['Next due', `${money(next.amount)} <span class="muted" style="font-size:14px;font-weight:400">${fmtDate(next.due, false)}</span>`]])}</section>
  <div class="g c21"><div class="stackv">
    ${card('Components', `<ul class="list">${COMPONENTS.map((c) => `<li><span class="ic">${ico(TYPE_ICON[c.type])}</span><div class="t"><b>${esc(c.desc)}</b><span>${esc(c.supplier)} · ${esc(c.ref)} · ${esc(c.dates)}</span></div>${pill(c.status)}</li>`).join('')}</ul>`, { flush: true, action: btn('Manage', { sm: true, href: '#a17-booking-components' }) })}
    ${card('Payment plan', `<div class="tw"><table><thead><tr><th>Item</th><th>Due</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${PLAN.map((p) => `<tr><td>${esc(p.n)}</td><td class="nowrap">${fmtDate(p.due)}</td><td class="num">${money(p.amount)}</td><td>${pill(p.status)}</td></tr>`).join('')}</tbody></table></div>`, { flush: true, sub: '30% deposit, then 4 biweekly installments.', action: btn('Plan details', { sm: true, href: '#a38-installment-details' }) })}
  </div><div class="stackv">
    ${card('Passengers', `<ul class="list">${PASSENGERS.map((p) => `<li><span class="av">${initials(p.name)}</span><div class="t"><b>${esc(p.name)}</b><span>${p.type}${p.lead ? ' · lead traveller' : ''}</span></div></li>`).join('')}</ul>`, { flush: true, action: btn('Manage', { sm: true, href: '#a19-passenger-management' }) })}
    ${card('Documents', `<ul class="list">${DOCUMENTS.slice(0, 4).map((d) => `<li><span class="ic">${ico('file')}</span><div class="t"><b>${esc(d.name)}</b><span>${esc(d.cat)}</span></div>${d.visible ? '' : pill('Internal')}</li>`).join('')}</ul>`, { flush: true, sub: '4 of 5 visible to the client', action: btn('Manage', { sm: true, href: '#a20-booking-documents' }) })}
    ${card('Commission', `${dl([['Rule', `${comm.rule} of ${money(comm.base)}`], ['Gross', money(comm.gross)], ['Host share (20%)', `−${money(comm.host)}`], ['Net to Ka’Mello', `<b>${money(comm.gross - comm.host)}</b>`], ['Status', pill(comm.status)]])}`, { action: internalTag })}
  </div></div>`;
  return pageHead(b.title, `${b.ref} · ${esc(b.client)} · ${fmtRange(b.start, b.end)} · ${b.pax} passengers · ${pill(b.status)}`, btn('Payment link', { icon: 'link', href: '#a41-generate-payment-link' }) + btn('Cancel booking', { kind: 'dan', href: '#a21-cancellation' }) + btn('Edit', { kind: 'pri', href: '#a16-edit-booking' }), { id: 'a13-all-bookings', label: 'Bookings' }) +
    region(body, 'detail', { icon: 'suitcase', errorTitle: 'This booking didn’t load' });
} });

add({ code: 'A16', name: 'Edit booking', mod: 'bookings', render() {
  const b = FOCUS_BOOKING;
  const form = formState((empty, err) => `<form data-form><div class="form">
    ${field({ id: 'eb-title', label: 'Trip title', req: true, value: b.title })}
    ${field({ id: 'eb-dest', label: 'Destination', req: true, value: b.dest })}
    ${field({ id: 'eb-start', label: 'Start date', type: 'date', value: b.start })}
    ${field({ id: 'eb-end', label: 'End date', type: 'date', value: b.end })}
    ${field({ id: 'eb-total', label: 'Booking total', prefix: 'USD', value: err ? '3,000.00' : '6,980.00', error: err ? `Total can’t be less than the ${money(b.paid)} already collected.` : '', hint: err ? '' : `Was ${money(b.total)}. ${money(b.paid)} has been collected.` })}
    ${field({ id: 'eb-status', label: 'Status', type: 'select', value: b.status, options: ['Draft', 'Pending', 'Confirmed', 'Completed'] })}
    ${field({ id: 'eb-reason', label: 'Reason for changing the total', req: true, type: 'textarea', value: 'Client upgraded to a balcony cabin with a better view (+$140.00).', full: true, hint: 'Required when the total changes. Saved in the audit log.' })}
  </div></form>`);
  return pageHead('Edit booking', `${b.ref} · ${esc(b.title)}`, '', { id: 'a15-booking-details', label: b.ref }) +
    `<div class="g c21">${card('', form, { foot: btn('Cancel', { kind: 'ghost', href: '#a15-booking-details' }) + btn('Save changes', { kind: 'pri', toast: 'Booking saved and balance adjusted (prototype)' }) })}
    <div class="stackv"><div class="note gold">${ico('info')}<div><b>The total is changing by +$140.00.</b> Saving creates an audited balance adjustment. The remaining 3 installments rise from $1,197.00 to $1,243.67, with the rounding on the last one.</div></div>
    ${card('Adjustment preview', `<dl class="calc"><dt>Current total</dt><dd>${money(b.total)}</dd><dt>New total</dt><dd>$6,980.00</dd><dt>Already collected</dt><dd>${money(b.paid)}</dd><dt class="tot">New balance</dt><dd class="tot">$3,731.00</dd></dl>`)}</div></div>`;
} });

add({ code: 'A17', name: 'Booking components', mod: 'bookings', render() {
  const tbl = `<div class="tw"><table><thead><tr><th>Type</th><th>Details</th><th>Supplier</th><th>Reference</th><th>Dates</th><th>Status</th><th class="num">Cost</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${COMPONENTS.map((c) => `<tr><td>${typeCell(c.type)}</td><td>${esc(c.desc)}</td><td class="nowrap">${esc(c.supplier)}</td><td class="code nowrap">${esc(c.ref)}</td><td class="nowrap">${esc(c.dates)}</td><td>${pill(c.status)}</td><td class="num">${money(c.cost)}</td><td><a class="btn sm ghost" href="#a18-add-edit-component">Edit</a></td></tr>`).join('')}<tr><td colspan="6" style="font-weight:600">Total supplier cost</td><td class="num" style="font-weight:600">${money(sum(COMPONENTS.map((c) => c.cost)))}</td><td></td></tr></tbody></table></div>`;
  return pageHead('Components', `${FOCUS} · ${esc(FOCUS_BOOKING.title)}`, btn('Add component', { kind: 'pri', icon: 'plus', href: '#a18-add-edit-component' }), { id: 'a15-booking-details', label: FOCUS }) +
    `<div class="note" style="margin-bottom:24px">${ico('info')}<div>Statuses are set by staff. They record what you did with the supplier and don’t confirm anything automatically.</div></div>` +
    card('', region(tbl, 'table', { icon: 'suitcase', emptyTitle: 'No components yet', emptyBody: 'Add the flight, hotel, cruise or transport that make up this trip.', emptyAction: btn('Add component', { kind: 'pri', href: '#a18-add-edit-component' }) }), { flush: true, action: '', sub: '', cls: '' }).replace('<div class="card-b flush">', '<div class="card-b flush" style="padding-top:0"><div class="between" style="padding:16px 24px"><span class="muted">Costs are internal and never shown to the client.</span>' + internalTag + '</div>');
} });

add({ code: 'A18', name: 'Add/edit component', mod: 'bookings', render() {
  const c = COMPONENTS[2];
  const form = formState((empty, err) => `<form data-form><div class="form">
    ${field({ id: 'co-type', label: 'Type', type: 'radio', value: 'Cruise', options: ['Flight', 'Hotel', 'Cruise', 'Transport', 'Other'], full: true })}
    ${field({ id: 'co-supplier', label: 'Supplier', type: 'select', req: true, value: c.supplier, options: SUPPLIERS.map((s) => s.name) })}
    ${field({ id: 'co-ref', label: 'Supplier reference', value: empty ? '' : c.ref, error: err ? 'Reference CL-77812 is already used on KE-1040.' : '' })}
    ${field({ id: 'co-desc', label: 'Service details', req: true, value: empty ? '' : c.desc, full: true })}
    ${field({ id: 'co-start', label: 'Start date', type: 'date', value: '2027-03-14' })}
    ${field({ id: 'co-end', label: 'End date', type: 'date', value: '2027-03-21' })}
    ${field({ id: 'co-status', label: 'Status', type: 'select', value: c.status, options: ['Pending', 'Partially paid', 'Paid', 'Booked', 'Confirmed'], hint: 'Set by staff. It doesn’t contact the supplier.' })}
    ${field({ id: 'co-cost', label: 'Supplier cost', prefix: 'USD', value: empty ? '' : '5,124.00', hint: 'Internal only. Never shown to the client.' })}
  </div></form>`);
  return pageHead('Edit component', `${FOCUS} · Cruise · Coral Line Cruises`, '', { id: 'a17-booking-components', label: 'Components' }) +
    `<div style="max-width:880px">${card('', form, { foot: `<span style="margin-right:auto">${btn('Delete component', { kind: 'dan', toast: 'Component removed. You can undo for 10 seconds.' })}</span>${btn('Cancel', { kind: 'ghost', href: '#a17-booking-components' })}${btn('Save component', { kind: 'pri', toast: 'Component saved (prototype)' })}` })}</div>`;
} });

add({ code: 'A19', name: 'Passenger management', mod: 'bookings', render() {
  const rows = PASSENGERS.map((p) => `<tr><td>${cellMain(p.name, p.lead ? 'Lead traveller' : '')}</td><td>${p.type}</td><td class="nowrap">${fmtDate(p.dob)}</td><td>${pill(p.docs, 'ok')}</td><td class="num"><button type="button" class="btn sm ghost" data-dialog="passenger" data-arg="${esc(p.name)}" aria-haspopup="dialog">Edit</button><button type="button" class="btn sm ghost" data-dialog="remove-passenger" data-arg="${esc(p.name)}" aria-haspopup="dialog">Remove</button></td></tr>`).join('');
  const tbl = `<div class="tw"><table><thead><tr><th>Name</th><th>Type</th><th>Date of birth</th><th>Travel documents</th><th class="num"><span class="sr">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  const addForm = `<form data-form class="card-b" style="border-top:1px solid var(--line)"><h3 style="font-size:14px;font-weight:600;margin-bottom:16px">Add passenger</h3><div class="form" style="grid-template-columns:2fr 1fr 1fr auto;align-items:end">${field({ id: 'ps-name', label: 'Full name as on passport', value: PREVIEW === 'error' ? '' : '', error: PREVIEW === 'error' ? 'Enter the passenger’s full name.' : '' })}${field({ id: 'ps-type', label: 'Type', type: 'select', value: 'Adult', options: ['Adult', 'Child (2–11)', 'Infant (under 2)'] })}${field({ id: 'ps-dob', label: 'Date of birth', type: 'date', value: '' })}<div class="fld"><button type="submit" class="btn pri">${ico('plus')}Add</button></div></div></form>`;
  return pageHead('Passengers', `${FOCUS} · ${FOCUS_BOOKING.pax} travellers`, '', { id: 'a15-booking-details', label: FOCUS }) +
    `<div class="note" style="margin-bottom:24px">${ico('lock')}<div>Store only what this booking needs. Passport numbers stay with the supplier and are not kept here.</div></div>` +
    `<section class="card">${region(tbl, 'table', { icon: 'users', emptyTitle: 'No passengers yet', emptyBody: 'Add each traveller with their name exactly as it appears on their passport.' })}${addForm}</section>`;
} });

add({ code: 'A20', name: 'Booking documents', mod: 'bookings', render() {
  const rows = DOCUMENTS.map((d, i) => `<tr><td><span class="row" style="flex-wrap:nowrap;gap:12px"><span class="muted">${ico('file')}</span><span>${cellMain(d.name, `${d.size} · uploaded ${fmtDate(d.date, false)} by ${d.by}`)}</span></span></td><td>${d.cat === 'Signed agreement' ? pill(d.cat, 'gold') : esc(d.cat)}</td><td><label class="row" style="flex-wrap:nowrap;gap:10px"><span class="toggle"><input type="checkbox" ${d.visible ? 'checked' : ''} data-vis id="vis-${i}" aria-label="Visible to client: ${esc(d.name)}"><span></span></span><span class="muted" data-vis-label>${d.visible ? 'Client can see' : 'Staff only'}</span></label></td><td class="num"><button type="button" class="btn sm ghost" data-toast="Download started. The link is valid for 5 minutes.">${ico('download', 16)}Download</button><button type="button" class="btn sm ghost" data-toast="Document archived">Archive</button></td></tr>`).join('');
  const tbl = `<div class="tw"><table><thead><tr><th>Document</th><th>Category</th><th>Visibility</th><th class="num"><span class="sr">Actions</span></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  return pageHead('Documents', `${FOCUS} · clients download only files marked visible.`, '', { id: 'a15-booking-details', label: FOCUS }) +
    `<section class="card card-b" style="margin-bottom:24px"><div class="drop">${ico('upload', 28)}<div style="flex:1"><b>Drop files here or choose files</b><div style="font-size:13px">PDF, JPG or PNG up to 15 MB. Files are scanned and stored privately.</div></div>${field({ id: 'up-cat', label: 'Category', type: 'select', value: 'Confirmation', options: ['Confirmation', 'Itinerary', 'Ticket', 'Voucher', 'Signed agreement', 'Supplier record'] })}<label class="row" style="flex-wrap:nowrap;gap:10px;align-self:flex-end;height:40px"><span class="toggle"><input type="checkbox" checked aria-label="Visible to client"><span></span></span>Visible to client</label><label class="btn pri">${ico('upload', 18)}Choose files<input type="file" class="sr" multiple accept=".pdf,.jpg,.jpeg,.png"></label></div></section>` +
    `<section class="card">${region(tbl, 'table', { icon: 'file', emptyTitle: 'No documents yet', emptyBody: 'Upload confirmations, tickets and the signed authorization. Then choose what the client can see.' })}</section>`;
} });

add({ code: 'A21', name: 'Cancellation', mod: 'bookings', render() {
  const b = FOCUS_BOOKING;
  const supplierFee = 121800;
  const agencyFee = 15000;
  const charges = supplierFee + agencyFee;
  const refund = b.paid - charges;
  const future = PLAN.filter((p) => p.status === 'Upcoming');
  const form = formState((empty, err) => `<form data-form><div class="form">
    ${field({ id: 'cx-reason', label: 'Reason', type: 'select', req: true, value: 'Client request', options: ['Client request', 'Supplier cancelled', 'Medical', 'Travel advisory', 'Other'] })}
    ${field({ id: 'cx-date', label: 'Cancellation date', type: 'date', value: TODAY })}
    ${field({ id: 'cx-supplier', label: 'Supplier cancellation charge', prefix: 'USD', value: '1,218.00', hint: 'From Coral Line Cruises’ notice. 20% of fare at 102 days out.' })}
    ${field({ id: 'cx-agency', label: 'Agency fee', prefix: 'USD', value: '150.00' })}
    ${field({ id: 'cx-mode', label: 'How the refund is paid', type: 'radio', value: 'Back to original card', options: ['Back to original card', 'Manual record (bank transfer)'], full: true })}
    ${field({ id: 'cx-notes', label: 'Details', type: 'textarea', value: 'Client called Dec 2. Family emergency. Asked to keep a credit for later travel instead if possible.', full: true })}
    <label class="check fld full"><input type="checkbox" class="ck"${err ? '' : ' checked'}> <span><b style="font-weight:500">I confirm the charges match the supplier’s written notice</b>${err ? '<span class="err" style="display:flex;margin-top:4px">' + ico('alert', 14) + 'Confirm the charges before cancelling.</span>' : ''}</span></label>
  </div></form>`);
  return pageHead('Cancel booking', `${b.ref} · ${esc(b.title)} · ${esc(b.client)}`, '', { id: 'a15-booking-details', label: b.ref }) +
    `<div class="g c21">${card('Cancellation details', form, { foot: btn('Keep booking', { kind: 'ghost', href: '#a15-booking-details' }) + btn('Cancel booking', { kind: 'dan solid', toast: 'Booking cancelled. Refund record created (prototype)' }) })}
    <div class="stackv">${card('What changes', `<dl class="calc"><dt>Booking total</dt><dd>${money(b.total)}</dd><dt>Collected so far</dt><dd>${money(b.paid)}</dd><dt>Supplier charge</dt><dd>−${money(supplierFee)}</dd><dt>Agency fee</dt><dd>−${money(agencyFee)}</dd><dt>Revised amount owed</dt><dd>${money(charges)}</dd><dt class="tot">Refund due</dt><dd class="tot">${money(refund)}</dd></dl>`)}
    ${card('Also happens', `<ul class="rules" style="font-size:14px;gap:10px"><li>${ico('x', 14)}${future.length} future installments (${money(sum(future.map((p) => p.amount)))}) are cancelled</li><li>${ico('x', 14)}Reminders for this booking stop</li><li>${ico('check', 14)}A refund record starts as pending until the gateway confirms it</li><li>${ico('check', 14)}Financial history is kept and audited</li></ul>`)}
    <div class="note">${ico('info')}<div>No refund policy is assumed. The refund is calculated only from the charges you enter.</div></div></div></div>`;
} });

// ===== Suppliers =====
add({ code: 'A22', name: 'All suppliers', mod: 'suppliers', render() {
  const tbl = table({
    id: 't-sup', search: 'Search suppliers', total: SUPPLIERS.length, select: false,
    filters: [{ label: 'Category', value: 'All' }, { label: 'Status', value: 'Active', on: true }],
    rows: SUPPLIERS,
    cols: [
      { h: 'Supplier', cell: (s) => cellMain(s.name, s.cat, 'a23-supplier-details') },
      { h: 'Category', cell: (s) => `<span class="tag">${esc(s.cat)}</span>` },
      { h: 'Contact', cell: (s) => `${esc(s.contact)}<span class="s">${esc(s.email)}</span>` },
      { h: 'Active bookings', num: true, cell: (s) => s.bookings },
      { h: 'Default commission', cell: (s) => esc(s.rule) },
    ],
  });
  return pageHead('Suppliers', 'Cruise lines, resorts, hotels, tour operators and the host agency.', btn('Add supplier', { kind: 'pri', icon: 'plus', dialog: 'supplier' })) +
    `<section class="card" style="padding-top:16px">${region(tbl, 'table', { icon: 'building', emptyTitle: 'No suppliers yet', emptyBody: 'Add the suppliers you book with so components and commission can link to them.', emptyAction: btn('Add supplier', { kind: 'pri', dialog: 'supplier' }) })}</section>`;
} });

add({ code: 'A23', name: 'Supplier details', mod: 'suppliers', render() {
  const s = SUPPLIERS[0];
  const related = BOOKINGS.filter((b) => b.supplier === s.name);
  const body = `<div class="g c21"><div class="stackv">
    ${card('Related bookings', `<div class="tw"><table><thead><tr><th>Booking</th><th>Client</th><th>Sails</th><th class="num">Total</th><th>Status</th></tr></thead><tbody>${related.map((b) => `<tr><td>${cellMain(b.title, b.ref, 'a15-booking-details')}</td><td>${esc(b.client)}</td><td class="nowrap">${fmtDate(b.start)}</td><td class="num">${money(b.total)}</td><td>${pill(b.status)}</td></tr>`).join('')}</tbody></table></div>`, { flush: true })}
    ${card('Commission rules', dl([['Default', '12% of cruise fare (excludes taxes and port fees)'], ['Host share', '20% to Horizon Travel Network'], ['Booking overrides', 'None'], ['Pending net', money(sum(pendingCommission.filter((c) => c.supplier === s.name).map((c) => c.gross - c.host)))]]), { action: btn('Edit rule', { sm: true, href: '#a26-commission-configuration' }) })}
  </div><div class="stackv">
    ${card('Contact', dl([['Contact', esc(s.contact)], ['Email', esc(s.email)], ['Phone', '+1 954 555 0188'], ['Agency ID', 'CL-BS-20417']]))}
    ${card('Supplier payments', `${dl([['Recorded paid', '$7,412.00'], ['Outstanding', '$2,180.00'], ['Last record', 'Nov 15, 2026']])}<p class="muted" style="font-size:13px;margin-top:12px">Records only. No money moves through this system.</p>`, { action: btn('Records', { sm: true, href: '#a24-supplier-payment-records' }) })}
  </div></div>`;
  return pageHead(s.name, `${s.cat} · ${related.length} bookings`, btn('Archive', { kind: 'ghost', dialog: 'archive-supplier', attrs: ` data-arg="${esc(s.name)}"` }) + btn('Edit', { kind: 'pri', dialog: 'supplier', attrs: ` data-arg="${esc(s.name)}"` }), { id: 'a22-all-suppliers', label: 'Suppliers' }) + region(body, 'detail', { errorTitle: 'This supplier didn’t load' });
} });

add({ code: 'A24', name: 'Supplier payment records', mod: 'suppliers', render() {
  const recs = [
    { date: '2026-11-15', supplier: 'Coral Line Cruises', booking: 'KE-1048', amount: 512400, ref: 'Wire 88213-CL', by: 'Simone K.', status: 'Recorded' },
    { date: '2026-11-12', supplier: 'Coral Bay Resort', booking: 'KE-1045', amount: 228800, ref: 'Card ending 3301', by: 'Jade W.', status: 'Recorded' },
    { date: '2026-11-08', supplier: 'Harbourline Suites', booking: 'KE-1041', amount: 478400, ref: 'Wire 87990-HS', by: 'Jade W.', status: 'Recorded' },
    { date: '2026-11-03', supplier: 'Sunstate Vacations', booking: 'KE-1047', amount: 800800, ref: 'Wire 87512-SV', by: 'Simone K.', status: 'Recorded' },
    { date: '2026-10-28', supplier: 'Coral Line Cruises', booking: 'KE-1037', amount: 95000, ref: 'Card ending 3301', by: 'Jade W.', status: 'Voided' },
  ];
  const tbl = `<div class="tw"><table><thead><tr><th>Paid on</th><th>Supplier</th><th>Booking</th><th>Reference</th><th>Recorded by</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${recs.map((r) => `<tr><td class="nowrap">${fmtDate(r.date)}</td><td>${esc(r.supplier)}</td><td>${esc(r.booking)}</td><td class="code">${esc(r.ref)}</td><td>${esc(r.by)}</td><td class="num">${money(r.amount)}</td><td>${pill(r.status, r.status === 'Voided' ? 'mute' : 'ok')}</td></tr>`).join('')}</tbody></table></div>`;
  return pageHead('Supplier payment records', 'Payments made to suppliers outside this system.', btn('Record payment', { kind: 'pri', icon: 'plus', dialog: 'supplier-payment' })) +
    `<div class="note gold" style="margin-bottom:24px">${ico('info')}<div><b>Conditional screen.</b> Built only if confirmed under Schedule F. These are records only. No money moves from here, and there are no payouts.</div></div>` +
    `<section class="card" style="margin-bottom:24px">${figs([['Recorded this quarter', money(sum(recs.filter((r) => r.status === 'Recorded').map((r) => r.amount)))], ['Outstanding to suppliers', '$9,284.00'], ['Records', String(recs.length)]])}</section>` +
    card('', region(tbl, 'table', { icon: 'building', emptyTitle: 'No supplier payments recorded', emptyBody: 'When you pay a supplier by wire or card, record it here with the reference.' }), { flush: true });
} });

// ===== Commission =====
add({ code: 'A25', name: 'Commission dashboard', mod: 'commission', render() {
  const net = COMMISSION_MONTHLY.gross.map((g, i) => +(g - COMMISSION_MONTHLY.host[i]).toFixed(2));
  const peak = net.indexOf(Math.max(...net));
  const byType = {};
  COMMISSIONS.forEach((c) => { const t = bookingByRef(c.booking).type; byType[t] = (byType[t] || 0) + (c.gross - c.host); });
  const items = Object.entries(byType).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const bySupplier = {};
  pendingCommission.forEach((c) => { bySupplier[c.supplier] = (bySupplier[c.supplier] || 0) + (c.gross - c.host); });
  const supRows = Object.entries(bySupplier).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  const grossAll = sum(COMMISSION_MONTHLY.gross);
  const hostAll = sum(COMMISSION_MONTHLY.host);
  const body = `<div class="g c4">
    ${kpi({ label: 'Gross commission, 6 months', value: moneyK(grossAll), delta: '+22% vs prior 6 months', dir: 'up', values: COMMISSION_MONTHLY.gross })}
    ${kpi({ label: 'Host agency share', value: moneyK(hostAll), delta: '20% to Horizon Travel Network' })}
    ${kpi({ label: 'Net to Ka’Mello', value: moneyK(grossAll - hostAll), delta: 'After host share', values: net })}
    ${kpi({ label: 'Pending net', value: money(netPending), delta: `${pendingCommission.length} bookings awaiting supplier payment` })}
  </div>
  <div class="g c21" style="margin-top:24px">
    ${card('Commission by month', `<div class="fig" id="ch-comm"></div><div style="margin-top:12px">${legend([['Net to Ka’Mello', 'var(--gold)'], ['Host share', C_NEUTRAL]])}</div>`, { sub: `Net commission peaked in ${MONTHS[peak]} at ${moneyK(net[peak])}. December is month to date.` })}
    ${card('Net commission by trip type', `<div class="fig short" id="ch-type"></div><div style="margin-top:16px">${donutLegend(items, C_FOUR, money)}</div>`, { sub: `${items[0].name} bookings earn the most net commission.` })}
  </div>
  ${card('Pending net commission by supplier', hrows(supRows, { fmt: money, sub: (it) => `${pendingCommission.filter((c) => c.supplier === it.name).length} bookings` }), { cls: '', sub: 'What suppliers still owe after the host share. Ordered by amount.', action: btn('All commission', { sm: true, href: '#a27-commission-transactions' }) }).replace('<section class="card ', '<section style="margin-top:24px" class="card ')}`;
  return pageHead('Commission', 'Gross, host share and net, from recorded commission. Supplier payments are tracked, not automated.', btn('Export', { icon: 'download', toast: 'Excel export started' })) + region(body, 'cards', { icon: 'percent', emptyTitle: 'No commission recorded yet', emptyBody: 'Commission appears when a booking has a supplier with a commission rule.' });
}, after() {
  const net = COMMISSION_MONTHLY.gross.map((g, i) => +(g - COMMISSION_MONTHLY.host[i]).toFixed(2));
  stackedBars('ch-comm', { labels: MONTHS, series: [{ name: 'Net to Ka’Mello', values: net }, { name: 'Host share', values: COMMISSION_MONTHLY.host }], colors: ['var(--gold)', C_NEUTRAL], fmt: moneyK, label: 'Monthly gross commission split into net and host share' });
  const byType = {};
  COMMISSIONS.forEach((c) => { const t = bookingByRef(c.booking).type; byType[t] = (byType[t] || 0) + (c.gross - c.host); });
  const items = Object.entries(byType).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  donut('ch-type', { items, colors: C_FOUR, fmt: money, center: { value: moneyK(sum(items.map((i) => i.value)) / 100000), label: 'net total' }, label: 'Net commission by trip type' });
} });

add({ code: 'A26', name: 'Commission configuration', mod: 'commission', render() {
  const rules = [
    ['All suppliers (default)', 'Percentage', '10%', '20%'],
    ['Coral Line Cruises', 'Percentage', '12%', '20%'],
    ['Azure Bay Resort', 'Percentage', '11%', '20%'],
    ['Harbourline Suites', 'Percentage', '8%', '20%'],
    ['Sunstate Vacations', 'Percentage', '9%', '20%'],
    ['KE-1044 (booking override)', 'Fixed amount', '$600.00', '20%'],
  ];
  const tbl = `<div class="tw"><table><thead><tr><th>Applies to</th><th>Type</th><th class="num">Rate</th><th class="num">Host share</th></tr></thead><tbody>${rules.map((r, i) => `<tr${i === 1 ? ' class="sel"' : ''}><td><span class="p">${esc(r[0])}</span></td><td>${r[1]}</td><td class="num">${r[2]}</td><td class="num">${r[3]}</td></tr>`).join('')}</tbody></table></div>`;
  const form = formState((empty, err) => `<form data-form class="stackv" style="gap:20px">
    ${field({ id: 'cr-type', label: 'Commission type', type: 'radio', value: 'Percentage', options: ['Percentage', 'Fixed amount'] })}
    <div class="form">${field({ id: 'cr-rate', label: 'Rate (%)', value: err ? '120' : '12', inputmode: 'decimal', error: err ? 'Enter a rate between 0 and 100.' : '' })}${field({ id: 'cr-host', label: 'Host share (%)', value: '20', inputmode: 'decimal' })}</div>
    ${field({ id: 'cr-base', label: 'Preview with a base amount', prefix: 'USD', value: '5,980.00', inputmode: 'decimal', hint: 'Eligible base: fare without taxes and port fees.' })}
    <dl class="calc" id="cr-out"></dl></form>`);
  return pageHead('Commission rules', 'Defaults per supplier, with booking-level overrides.', btn('Add rule', { icon: 'plus', dialog: 'commission-rule' })) +
    `<div class="g c21">${card('Rules', region(tbl, 'table', { icon: 'percent', emptyTitle: 'No rules yet', emptyBody: 'Set a default rate, then add supplier rules where they differ.' }), { flush: true })}
    ${card('Coral Line Cruises', form, { sub: 'Changes apply to new commission records only. Existing ones keep their rule.', foot: btn('Cancel', { kind: 'ghost', toast: 'Changes discarded. The rule is unchanged.' }) + btn('Save rule', { kind: 'pri', toast: 'Rule saved. Applies to new records.' }) })}</div>`;
}, after() {
  const out = document.getElementById('cr-out');
  if (!out) return;
  const cents = (id) => Math.round(parseFloat((document.getElementById(id)?.value || '0').replace(/,/g, '')) * 100) || 0;
  const pct = (id) => parseFloat(document.getElementById(id)?.value || '0') || 0;
  const draw = () => {
    const base = cents('cr-base');
    const fixed = document.querySelector('input[name="cr-type"]:checked')?.value === 'Fixed amount';
    const gross = fixed ? Math.round(pct('cr-rate') * 100) : Math.round((base * pct('cr-rate')) / 100);
    const host = Math.round((gross * pct('cr-host')) / 100);
    out.innerHTML = `<dt>Gross commission</dt><dd>${money(gross)}</dd><dt>Host share</dt><dd>−${money(host)}</dd><dt class="tot">Net to Ka’Mello</dt><dd class="tot">${money(gross - host)}</dd>`;
  };
  ['cr-rate', 'cr-host', 'cr-base'].forEach((id) => document.getElementById(id)?.addEventListener('input', draw));
  document.querySelectorAll('input[name="cr-type"]').forEach((r) => r.addEventListener('change', () => {
    const label = document.querySelector('label[for="cr-rate"]');
    if (label) label.textContent = r.value === 'Fixed amount' ? 'Amount (USD)' : 'Rate (%)';
    draw();
  }));
  draw();
} });

add({ code: 'A27', name: 'Commission transactions', mod: 'commission', render() {
  const tbl = table({
    id: 't-comm', search: 'Search booking, client or supplier', total: 74,
    filters: [{ label: 'Status', value: 'All' }, { label: 'Supplier', value: 'All' }, { label: 'Expected', value: 'Any month' }],
    bulk: ['Mark received', 'Export'],
    actions: btn('Export', { icon: 'download', toast: 'Excel export started' }),
    rows: COMMISSIONS,
    cols: [
      { h: 'Booking', cell: (c) => cellMain(c.booking, c.client, 'a15-booking-details') },
      { h: 'Supplier', cell: (c) => esc(c.supplier) },
      { h: 'Rule', cell: (c) => `<span class="nowrap">${esc(c.rule)}</span>` },
      { h: 'Base', num: true, cell: (c) => money(c.base) },
      { h: 'Gross', num: true, cell: (c) => money(c.gross) },
      { h: 'Host share', num: true, cell: (c) => `−${money(c.host)}` },
      { h: 'Net', num: true, cell: (c) => `<b style="font-weight:600">${money(c.gross - c.host)}</b>` },
      { h: 'Status', cell: (c) => pill(c.status) },
      { h: 'Expected / received', cell: (c) => `<span class="nowrap">${fmtDate(c.expected)}</span>` },
    ],
  });
  const adj = `<div class="tw"><table><thead><tr><th>Booking</th><th>Reason</th><th>By</th><th>Date</th><th class="num">Change</th></tr></thead><tbody><tr><td>KE-1044</td><td>Supplier promotion reduced commission</td><td>Simone K.</td><td class="nowrap">Nov 20, 2026</td><td class="num">−$50.00</td></tr><tr><td>KE-1037</td><td>Booking cancelled, commission reversed</td><td>Jade W.</td><td class="nowrap">Nov 18, 2026</td><td class="num">−$304.13</td></tr></tbody></table></div>`;
  return pageHead('Commission records', 'One record per booking. The rule, base and currency are fixed when the record is created; changes go through adjustments.', btn('Add adjustment', { icon: 'plus', dialog: 'commission-adjustment' })) +
    `<section class="card" style="padding-top:16px;margin-bottom:24px">${region(tbl, 'table', { icon: 'percent', emptyTitle: 'No commission records', emptyBody: 'Records are created when a booking with a commissionable supplier is confirmed.' })}</section>` +
    card('Adjustments', adj, { flush: true, sub: 'Logged changes. The original records are never edited.' });
} });

// ===== Transportation =====
add({ code: 'A28', name: 'Transportation dashboard', mod: 'transport', render() {
  const f = TRANSPORT_FUNNEL;
  const drops = f.slice(1).map((s, i) => ({ from: f[i].name, to: s.name, lost: f[i].value - s.value }));
  const worst = drops.reduce((a, b) => (b.lost > a.lost ? b : a));
  let peak = { d: 0, s: 0, v: 0 };
  PICKUP_HEAT.forEach((row, d) => row.forEach((v, s) => { if (v > peak.v) peak = { d, s, v }; }));
  const revenue = TRANSPORT_STACK.map((x) => sum(x.values));
  const margin = Math.round((revenue[2] / sum(revenue)) * 100);
  const nextLegs = LEGS_DEC18.slice(0, 4);
  const body = `<div class="g c4">
    ${kpi({ label: 'Open requests', value: String(TRANSPORT_REQUESTS.filter((r) => ['New', 'Quoted'].includes(r.status)).length), delta: '1 new today, 1 quote waiting' })}
    ${kpi({ label: 'Awaiting payment', value: String(TRANSPORT_REQUESTS.filter((r) => r.status === 'Accepted').length), delta: 'Sophie Laurent, Dec 9' })}
    ${kpi({ label: 'Legs in the next 21 days', value: '9', delta: '1 without a driver', dir: 'down' })}
    ${kpi({ label: 'Estimated profit, November', value: money(sum(REP_TR[2].values.filter((_, i) => REP_TR_WEEKS[i].startsWith('Nov')))), delta: `${margin}% of transport revenue`, dir: 'up', values: TRANSPORT_STACK[2].values })}
  </div>
  <div class="g c2" style="margin-top:24px">
    ${card('From request to completed trip', funnel(f), { sub: `${Math.round((f[4].value / f[0].value) * 100)}% of requests end as completed trips. The biggest drop is ${worst.from.toLowerCase()} to ${worst.to.toLowerCase()} (${worst.lost} lost). Last 90 days.` })}
    ${card('When pickups happen', `<div class="fig" id="ch-heat"></div>`, { sub: `${PICKUP_DAYS[peak.d]} ${PICKUP_SLOTS[peak.s].replace('–', ':00–')}:00 is the busiest window. Pickups per slot, last 90 days.` })}
  </div>
  <div class="g c21" style="margin-top:24px">
    ${card('Weekly transport revenue', `<div class="fig" id="ch-trev"></div><div style="margin-top:12px">${legend([['Driver payable', C_NEUTRAL], ['Expenses', 'var(--line2)'], ['Estimated profit', 'var(--gold)']])}</div>`, { sub: `Profit held at about ${margin}% of what clients paid. The week of Nov 30 is to date.` })}
    ${card('Next legs, Fri Dec 18', `<ul class="list">${nextLegs.map((l) => `<li><b class="tab-nums" style="width:48px;flex:none">${l.time}</b><div class="t"><b>${esc(l.who)}</b><span>${esc(l.route)}</span></div>${l.driver ? `<span class="muted nowrap">${esc(l.driver)}</span>` : pill('Unassigned')}</li>`).join('')}</ul>`, { flush: true, action: btn('Assign', { sm: true, href: '#a34-driver-assignment' }) })}
  </div>`;
  return pageHead('Transportation', 'Airport and private transfers. Quotes, drivers and costs are managed by staff.', btn('Requests', { kind: 'pri', href: '#a29-transportation-requests' })) + region(body, 'cards', { icon: 'car', emptyTitle: 'No transport activity yet', emptyBody: 'Guest requests from the public form appear here.' });
}, after() {
  heatmap('ch-heat', { rows: PICKUP_DAYS, cols: PICKUP_SLOTS, values: PICKUP_HEAT, fmt: (v, short) => (short ? String(v) : `${v} pickups`), unit: 'pickups', label: 'Pickups by weekday and time of day' });
  stackedBars('ch-trev', { labels: TRANSPORT_WEEKS, series: TRANSPORT_STACK, colors: [C_NEUTRAL, 'var(--line2)', 'var(--gold)'], fmt: (v) => `$${v.toLocaleString('en-US')}`, label: 'Weekly transport revenue split into driver payable, expenses and profit' });
} });

add({ code: 'A29', name: 'Transportation requests', mod: 'transport', render() {
  return pageHead('Transport requests', 'From the public request form. Each one is reviewed and quoted by staff.', btn('Copy public form link', { icon: 'link', copy: 'https://kamello.example/transport' })) +
    `<section class="card" style="padding-top:16px">${region(requestsTable(), 'table', { icon: 'car', emptyTitle: 'No open requests', emptyBody: 'Share the public form link. New requests show up here and notify staff.', emptyAction: btn('Copy form link', { icon: 'link', copy: 'https://kamello.example/transport' }) })}</section>`;
} });

add({ code: 'A30', name: 'Request details', mod: 'transport', render() {
  const r = TRANSPORT_REQUESTS[0];
  const body = `<div class="sec"><h3>Guest</h3>${dl([['Name', esc(r.name)], ['Email', 'grace.albury@example.com'], ['Phone', '+1 305 555 0147'], ['Received', fmtStamp(r.received)]])}</div>
  <div class="sec"><h3>Arrival</h3>${dl([['Flight', 'CB 214 from Miami, lands 14:10'], ['Date', fmtDay(r.date)], ['Pickup', 'Lynden Pindling International (LPIA)'], ['Drop-off', 'Westwind Villas, Cable Beach']])}</div>
  <div class="sec"><h3>Return</h3>${dl([['Flight', 'CB 215 to Miami, departs 13:40'], ['Date', 'Wed, Dec 23'], ['Pickup', 'Westwind Villas at 11:00'], ['Drop-off', 'LPIA']])}</div>
  <div class="sec"><h3>Party</h3>${dl([['Passengers', '4 (2 adults, 2 children)'], ['Luggage', '6 checked bags'], ['Notes', 'Needs a car seat for a 3-year-old.']])}</div>`;
  return `<div aria-hidden="true">${SCREENS.find((s) => s.code === 'A29').render()}</div>` + drawer({ title: `${r.name} · ${r.kind}`, sub: `${r.id} · ${pill(r.status)}`, body: PREVIEW === 'data' ? body : region('', 'detail', { errorTitle: 'This request didn’t load' }), close: 'a29-transportation-requests', foot: btn('Decline', { kind: 'dan', toast: 'Request declined. The guest is emailed.' }) + btn('Create quote', { kind: 'pri', href: '#a31-create-edit-quote' }) });
} });

add({ code: 'A31', name: 'Create/edit quote', mod: 'transport', render() {
  const leg = (title, p) => `<div class="sec"><h3>${title}</h3><div class="form">${field({ id: `${p}-date`, label: 'Date', type: 'date', value: p === 'q1' ? '2026-12-18' : '2026-12-23' })}${field({ id: `${p}-time`, label: 'Pickup time', type: 'time', value: p === 'q1' ? '14:10' : '11:00', error: PREVIEW === 'error' && p === 'q2' ? 'Pickup must be at least 2.5 hours before the 13:40 flight.' : '' })}${field({ id: `${p}-from`, label: 'Pickup', value: p === 'q1' ? 'LPIA arrivals' : 'Westwind Villas, Cable Beach' })}${field({ id: `${p}-to`, label: 'Drop-off', value: p === 'q1' ? 'Westwind Villas, Cable Beach' : 'LPIA departures' })}${field({ id: `${p}-veh`, label: 'Vehicle', type: 'select', value: 'Minivan, 7 seats', options: ['Sedan, 3 seats', 'Minivan, 7 seats', 'Van, 12 seats'] })}${field({ id: `${p}-price`, label: 'Client charge', prefix: 'USD', value: '85.00' })}</div></div>`;
  const form = formState(() => `<form data-form class="stackv">${leg('Arrival leg', 'q1')}${leg('Return leg', 'q2')}<div class="form">${field({ id: 'q-valid', label: 'Quote valid until', type: 'date', value: '2026-12-05' })}${field({ id: 'q-send', label: 'Send by', type: 'radio', value: 'Email', options: ['Email', 'Copy link'] })}</div>${field({ id: 'q-notes', label: 'Note to guest', type: 'textarea', value: 'A child car seat is included at no extra charge. Your driver will meet you at arrivals with a Ka’Mello sign.' })}</form>`);
  return pageHead('New quote', 'TR-0231 · Grace Albury · round trip', '', { id: 'a30-request-details', label: 'TR-0231' }) +
    `<div class="g c21">${card('Quote', form, { foot: btn('Save draft', { kind: 'ghost', toast: 'Quote saved as a draft. The guest sees nothing until you send it.' }) + btn('Send quote', { kind: 'pri', toast: 'Quote emailed to Grace Albury (prototype)' }) })}
    <div class="stackv">${card('What the guest sees', `<dl class="calc"><dt>Arrival · Fri, Dec 18, 14:10</dt><dd>$85.00</dd><dt>Return · Wed, Dec 23, 11:00</dt><dd>$85.00</dd><dt class="tot">Total</dt><dd class="tot">$170.00</dd></dl><p class="muted" style="margin-top:12px;font-size:13px">Valid until Dec 5. The guest accepts and pays through a secure checkout link.</p>`)}
    <div class="note">${ico('eyeoff')}<div>Driver pay and expenses are never shown on quotes.</div></div></div></div>`;
} });

add({ code: 'A32', name: 'Transportation booking', mod: 'transport', render() {
  const legCard = (title, when, route, driver, state) => `<section class="card"><div class="card-h"><div><h2>${title}</h2><p>${when}</p></div>${pill(state)}</div><div class="card-b">${dl([['Route', route], ['Driver', driver ? esc(driver) : pill('Unassigned')], ['Vehicle', driver ? 'Chevrolet Suburban · NP 7710' : '—']])}</div></section>`;
  const body = `<div class="g c21"><div class="stackv">
    <div class="g c2">${legCard('Outbound', 'Fri, Dec 18 · pickup 07:15', 'Lyford Cay → LPIA', 'Dion Clarke', 'Assigned')}${legCard('Return', 'Mon, Dec 21 · pickup 18:40', 'LPIA → Lyford Cay', '', 'Pending')}</div>
    ${card('Status', timeline([{ title: 'Request received', sub: 'Nov 21, 12:40', state: 'done' }, { title: 'Quote sent, $140.00', sub: 'Nov 21, 15:02', state: 'done' }, { title: 'Accepted and paid', sub: 'Nov 22, 09:30 · SB-7Z1C08 captured', state: 'done' }, { title: 'Drivers assigned', sub: 'Outbound done, return pending' }, { title: 'Completed', sub: 'After the return leg' }]))}
  </div><div class="stackv">
    ${card('Booking', dl([['Linked booking', '<a href="#a15-booking-details">KE-1045 · Exuma long weekend</a>'], ['Client', 'Andre Cartwright'], ['Quote', '$140.00 (2 legs)'], ['Payment', pill('Captured')], ['Receipt', 'Emailed Nov 22']]))}
    ${card('Operational status', field({ id: 'tb-op', label: 'Status', type: 'select', value: 'Scheduled', options: ['Scheduled', 'In progress', 'Completed', 'Cancelled'] }), { foot: btn('Expenses and completion', { href: '#a35-expenses-and-completion' }) })}
  </div></div>`;
  return pageHead('TR-0228 · Andre Cartwright', `Round trip · Lyford Cay ↔ LPIA · ${pill('Paid')}`, btn('Assign drivers', { kind: 'pri', href: '#a34-driver-assignment' }), { id: 'a29-transportation-requests', label: 'Requests' }) + region(body, 'detail');
} });

add({ code: 'A33', name: 'Driver management', mod: 'transport', render() {
  const tbl = table({
    id: 't-drivers', search: 'Search drivers', total: DRIVERS.length, select: false,
    rows: DRIVERS,
    cols: [
      { h: 'Driver', cell: (d) => `<span class="row" style="flex-wrap:nowrap;gap:12px"><span class="av">${initials(d.name)}</span><span class="p">${esc(d.name)}</span></span>` },
      { h: 'Phone', cell: (d) => `<span class="nowrap">${esc(d.phone)}</span>` },
      { h: 'Vehicle', cell: (d) => `${esc(d.vehicle)}<span class="s">${esc(d.plate)}</span>` },
      { h: 'Legs this month', num: true, cell: (d) => d.legs },
      { h: 'Status', cell: (d) => pill(d.status) },
      { h: '', cell: (d) => `<button type="button" class="btn sm ghost" data-dialog="driver" data-arg="${esc(d.name)}" aria-haspopup="dialog" aria-label="Edit ${esc(d.name)}">Edit</button>` },
    ],
  });
  return pageHead('Drivers', 'Internal records for assigning legs. Drivers don’t log in.', btn('Add driver', { kind: 'pri', icon: 'plus', dialog: 'driver' })) +
    `<section class="card" style="padding-top:16px">${region(tbl, 'table', { icon: 'car', emptyTitle: 'No drivers yet', emptyBody: 'Add a driver with their phone and vehicle so you can assign legs.', emptyAction: btn('Add driver', { kind: 'pri', dialog: 'driver' }) })}</section>`;
} });

add({ code: 'A34', name: 'Driver assignment', mod: 'transport', render() {
  const opts = (sel) => ['Unassigned', ...DRIVERS.filter((d) => d.status === 'Active').map((d) => d.name)].map((n) => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const rows = LEGS_DEC18.map((l, i) => {
    const conflict = l.req === 'TR-0231';
    return `<div class="tm">${l.time}<span class="muted" style="display:block;font-size:13px;font-weight:400">to ${l.ends}</span></div><div><div class="between" style="align-items:flex-start"><div><b style="font-weight:500">${esc(l.who)}</b> <span class="muted">· ${l.req} · ${l.pax} pax</span><div class="muted">${esc(l.route)}</div></div><div style="width:240px"><label class="sr" for="drv-${i}">Driver for ${l.req}</label><select class="in${conflict ? ' bad' : ''}" id="drv-${i}">${opts(conflict ? 'Ricardo Fox' : l.driver)}</select></div></div>${conflict ? `<div class="note warn" style="margin-top:12px">${ico('alert')}<div><b>Ricardo Fox is busy until 14:20</b> with Owen Rahming (TR-0225). Choose Keno Smith, who is free from 10:20, or confirm the overlap.</div></div>` : ''}</div>`;
  }).join('');
  const body = `<div class="g c21"><section class="card"><div class="card-h" style="padding-bottom:16px"><div class="row">${btn('', { kind: 'ghost', sm: true, icon: 'left', toast: 'Thursday, Dec 17: no legs scheduled.', attrs: ' aria-label="Previous day"' })}<h2 style="font-size:16px">Friday, Dec 18, 2026</h2>${btn('', { kind: 'ghost', sm: true, icon: 'chevron', toast: 'Saturday, Dec 19: no legs scheduled.', attrs: ' aria-label="Next day"' })}</div><span class="muted">${LEGS_DEC18.length} legs</span></div><div class="board">${rows}</div><div class="card-f">${btn('Save assignments', { kind: 'pri', toast: 'Assignments saved. Drivers are contacted by staff.' })}</div></section>
  ${card('Drivers that day', `<ul class="list">${DRIVERS.map((d) => { const n = LEGS_DEC18.filter((l) => l.driver === d.name).length; return `<li><span class="av">${initials(d.name)}</span><div class="t"><b>${esc(d.name)}</b><span>${esc(d.vehicle)}</span></div><span class="muted nowrap">${d.status === 'Active' ? `${n} ${n === 1 ? 'leg' : 'legs'}` : 'Off'}</span></li>`; }).join('')}</ul>`, { flush: true, sub: 'Assignment is manual. There is no automatic dispatch.' })}</div>`;
  return pageHead('Driver assignment', 'Choose a driver for each leg. Overlaps are flagged before you save.') + region(body, 'detail', { icon: 'car', emptyTitle: 'No legs on this day', emptyBody: 'Pick another date, or confirm a transport booking to add legs.' });
} });

add({ code: 'A35', name: 'Expenses and completion', mod: 'transport', render() {
  const charge = 14000;
  const driver = 7000;
  const expenses = [['Fuel', 1200], ['LPIA parking', 500]];
  const profit = charge - driver - sum(expenses.map((e) => e[1]));
  const form = formState((empty, err) => `<form data-form class="stackv">
    <div class="form">${field({ id: 'ex-charge', label: 'Client charge', prefix: 'USD', value: '140.00', readonly: true, hint: 'From the accepted quote.' })}${field({ id: 'ex-driver', label: 'Driver payable', prefix: 'USD', value: err ? '' : '70.00', error: err ? 'Enter what the driver is owed, even if it’s 0.00.' : '' })}</div>
    <div class="sec"><h3>Expenses</h3><div class="tw"><table><thead><tr><th>Category</th><th>Note</th><th class="num">Amount</th><th></th></tr></thead><tbody>${expenses.map(([c, a]) => `<tr><td>${c}</td><td class="muted">${c === 'Fuel' ? 'Both legs' : 'Arrival wait, 40 min'}</td><td class="num">${money(a)}</td><td class="num"><button type="button" class="btn sm ghost" data-toast="${c} expense removed. Estimated profit updated." aria-label="Remove ${c} expense">Remove</button></td></tr>`).join('')}</tbody></table></div><div style="margin-top:12px">${btn('Add expense', { sm: true, icon: 'plus', dialog: 'expense' })}</div></div>
    <div class="form">${field({ id: 'ex-date', label: 'Completed on', type: 'date', value: '2026-12-21' })}${field({ id: 'ex-proof', label: 'Attachment', value: 'parking-receipt-1221.jpg', readonly: true, hint: 'Optional. Receipts or notes.' })}</div>
    ${field({ id: 'ex-notes', label: 'Completion notes', type: 'textarea', value: 'Return flight landed 25 minutes late. Waited at arrivals.' })}</form>`);
  return pageHead('Expenses and completion', 'TR-0228 · Andre Cartwright · round trip', '', { id: 'a32-transportation-booking', label: 'TR-0228' }) +
    `<div class="g c21">${card('Costs and completion', form, { foot: btn('Save', { kind: 'ghost', toast: 'Costs saved. The trip stays open until you mark it completed.' }) + btn('Mark completed', { kind: 'pri', toast: 'Trip marked completed (prototype)' }) })}
    <div class="stackv">${card('Estimated profit', `<dl class="calc"><dt>Client charge</dt><dd>${money(charge)}</dd><dt>Driver payable</dt><dd>−${money(driver)}</dd><dt>Expenses</dt><dd>−${money(sum(expenses.map((e) => e[1])))}</dd><dt class="tot">Estimated profit</dt><dd class="tot">${money(profit)}</dd></dl><p class="muted" style="margin-top:12px;font-size:13px">${Math.round((profit / charge) * 100)}% margin. Collected cash is tracked in Payments, separately from this estimate.</p>`, { action: internalTag })}</div></div>`;
} });

// ===== Payments =====
add({ code: 'A36', name: 'Payment dashboard', mod: 'payments', render() {
  let peak = { w: 0, d: 0, v: 0 };
  DUE_HEAT.forEach((row, w) => row.forEach((v, d) => { if (v > peak.v) peak = { w, d, v }; }));
  const peakDate = new Date(asDate('2026-11-30').getTime() + (peak.w * 7 + peak.d) * 86400000).toISOString().slice(0, 10);
  const pending = TRANSACTIONS.filter((t) => t.status === 'Pending');
  const body = `<div class="g c4">
    ${kpi({ label: 'Collected in November', value: money(novCollected), delta: '+18% vs October', dir: 'up', values: COLLECTED_K })}
    ${kpi({ label: 'Outstanding', value: money(outstandingTotal), delta: 'Across active bookings' })}
    ${kpi({ label: 'Overdue', value: money(overdueTotal), delta: `${OVERDUE.length} installments`, dir: 'down', values: [1, 2, 2, 3, 2, 4, 4], tone: 'var(--bad)' })}
    ${kpi({ label: 'Pending at gateway', value: money(sum(pending.map((t) => t.amount))), delta: `${pending.length} attempt, not counted as paid` })}
  </div>
  <div class="g c21" style="margin-top:24px">
    ${card('Weekly collections', `<div class="fig" id="ch-pay"></div><div style="margin-top:12px">${legend([['Collected', 'var(--gold)'], ['Scheduled', '', 'dash']])}</div>`, { sub: `Collections trailed the schedule in ${COLLECTED_K.filter((v, i) => v < SCHEDULED_K[i]).length} of the last 12 weeks.` })}
    ${card('Overdue by age', hrows(AGING.map((a) => ({ name: a.name, value: a.amount, count: a.count, tone: 'bd' })), { fmt: money, sub: (it) => `${it.count} ${it.count === 1 ? 'installment' : 'installments'}` }), { sub: 'Nothing is older than 30 days.', action: btn('Follow up', { sm: true, href: '#a43-overdue-and-reminders' }) })}
  </div>
  <div class="g c21" style="margin-top:24px">
    ${card('Installments due, next 6 weeks', `<div class="fig" id="ch-due"></div>`, { sub: `${fmtDay(peakDate)} is the heaviest day, with ${money(peak.v * 100)} due.` })}
    ${card('Pending gateway attempts', `<ul class="list">${pending.map((t) => `<li><span class="ic warn">${ico('clock')}</span><div class="t"><b>${esc(t.who)} · ${money(t.amount)}</b><span>${t.ref} · started ${t.date.slice(11)} · waiting for gateway confirmation</span></div><a class="btn sm" href="#a40-transaction-details">Check</a></li>`).join('')}</ul><p class="muted" style="padding:0 24px 20px;font-size:13px">A payment counts only after a verified gateway event. A browser redirect is never enough.</p>`, { flush: true })}
  </div>`;
  return pageHead('Payments', 'Collections, balances and gateway activity.', btn('Payment link', { icon: 'link', href: '#a41-generate-payment-link' }) + btn('Transactions', { kind: 'pri', href: '#a39-all-transactions' })) + region(body, 'cards', { icon: 'card', emptyTitle: 'No payments yet', emptyBody: 'Create a payment plan on a booking. Payments appear here once clients pay.' });
}, after() {
  lineChart('ch-pay', { labels: WEEKS, series: [{ name: 'Collected', values: COLLECTED_K }, { name: 'Scheduled', values: SCHEDULED_K }], fmt: moneyK, label: 'Weekly collections against schedule' });
  heatmap('ch-due', { rows: DUE_WEEKS.map((w) => `Wk ${w}`), cols: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], values: DUE_HEAT, fmt: (v, short) => (short ? `$${(v / 1000).toFixed(1)}k` : `$${v.toLocaleString('en-US')} due`), unit: 'payments due', label: 'Installments due per day for the next six weeks' });
} });

add({ code: 'A37', name: 'Create payment plan', mod: 'payments', render() {
  const b = bookingByRef('KE-1043');
  const form = formState((empty, err) => `<form data-form class="stackv" id="plan-form">
    ${field({ id: 'pl-dep', label: 'Deposit', type: 'radio', value: '30%', options: ['20%', '30%', '50%', 'Custom'] })}
    <div class="form">${field({ id: 'pl-custom', label: 'Custom deposit', prefix: 'USD', value: '', placeholder: '0.00', inputmode: 'decimal', hint: 'Used when Custom is selected.' })}${field({ id: 'pl-freq', label: 'Frequency', type: 'select', value: 'Biweekly', options: ['Weekly', 'Biweekly', 'Monthly'] })}
    ${field({ id: 'pl-start', label: 'First installment', type: 'date', value: '2026-12-16' })}${field({ id: 'pl-count', label: 'Installments', type: 'select', value: '5', options: ['1', '2', '3', '4', '5', '6', '8', '10', '12'] })}</div>
    <div id="pl-warn"></div></form>`);
  return pageHead('New payment plan', `${b.ref} · ${esc(b.title)} · ${esc(b.client)} · total ${money(b.total)}`, '', { id: 'a15-booking-details', label: b.ref }) +
    `<div class="g c12">${card('Plan settings', form, { sub: 'The supplier needs final payment 30 days before travel: by Mar 3, 2027.' })}
    ${card('Schedule preview', `<div id="pl-out"></div>`, { flush: true, sub: 'Amounts are split evenly. Any rounding cent goes on the last installment.', foot: btn('Cancel', { kind: 'ghost', href: '#a15-booking-details' }) + btn('Create plan', { kind: 'pri', toast: 'Plan created. The client sees it in the portal.' }) })}</div>`;
}, after() {
  const out = document.getElementById('pl-out');
  if (!out) return;
  const total = bookingByRef('KE-1043').total;
  const deadline = '2027-03-03';
  const addDays = (iso, n) => new Date(asDate(iso).getTime() + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (iso, n) => {
    const d = asDate(iso);
    const day = d.getUTCDate();
    const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1, 12));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0, 12)).getUTCDate();
    target.setUTCDate(Math.min(day, lastDay));
    return target.toISOString().slice(0, 10);
  };
  const draw = () => {
    const depChoice = document.querySelector('input[name="pl-dep"]:checked')?.value || '30%';
    const custom = Math.round(parseFloat((document.getElementById('pl-custom').value || '0').replace(/,/g, '')) * 100) || 0;
    const deposit = depChoice === 'Custom' ? Math.min(custom, total) : Math.round((total * parseInt(depChoice, 10)) / 100);
    const count = parseInt(document.getElementById('pl-count').value, 10);
    const freq = document.getElementById('pl-freq').value;
    const start = document.getElementById('pl-start').value || '2026-12-16';
    const remaining = total - deposit;
    const each = Math.floor(remaining / count);
    const rows = [{ n: 'Deposit', due: TODAY, amount: deposit }];
    for (let i = 0; i < count; i += 1) {
      const due = freq === 'Monthly' ? addMonths(start, i) : addDays(start, i * (freq === 'Weekly' ? 7 : 14));
      rows.push({ n: `Installment ${i + 1} of ${count}`, due, amount: i === count - 1 ? remaining - each * (count - 1) : each });
    }
    const last = rows[rows.length - 1].due;
    const late = last > deadline;
    out.innerHTML = `<div class="tw"><table><thead><tr><th>Item</th><th>Due</th><th class="num">Amount</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${r.n}</td><td class="nowrap">${r.n === 'Deposit' ? 'Today' : fmtDay(r.due)}${r.due > deadline ? ' ' + pill('After deadline', 'bad') : ''}</td><td class="num">${money(r.amount)}</td></tr>`).join('')}<tr><td colspan="2" style="font-weight:600">Total</td><td class="num" style="font-weight:600">${money(sum(rows.map((r) => r.amount)))}</td></tr></tbody></table></div>`;
    document.getElementById('pl-warn').innerHTML = late ? `<div class="note bad" role="alert">${ico('alert')}<div><b>The last installment is due ${fmtDate(last)}</b>, after the Mar 3 supplier deadline. Use fewer installments or a shorter frequency.</div></div>` : depChoice === 'Custom' && !custom ? `<div class="note warn">${ico('info')}<div>Enter the custom deposit amount.</div></div>` : '';
  };
  document.getElementById('plan-form')?.addEventListener('input', draw);
  document.getElementById('plan-form')?.addEventListener('change', draw);
  draw();
} });

add({ code: 'A38', name: 'Installment details', mod: 'payments', render() {
  const b = bookingByRef('KE-1044');
  const paid = sum(PLAN_1044.map((p) => p.paid));
  const tbl = `<div class="tw"><table><thead><tr><th>Item</th><th>Due</th><th class="num">Amount</th><th class="num">Paid</th><th class="num">Remaining</th><th>Status</th><th></th></tr></thead><tbody>${PLAN_1044.map((p) => { const status = p.status === 'Overdue' && p.paid ? 'Overdue' : p.status; return `<tr${p.status === 'Overdue' ? ' class="sel"' : ''}><td>${esc(p.n)}</td><td class="nowrap">${fmtDate(p.due)}</td><td class="num">${money(p.amount)}</td><td class="num">${p.paid ? money(p.paid) : '—'}</td><td class="num">${p.amount - p.paid ? money(p.amount - p.paid) : '—'}</td><td>${pill(status)}${p.status === 'Overdue' && p.paid ? ' ' + pill('Partial') : ''}</td><td class="num">${p.status === 'Upcoming' ? '<button type="button" class="btn sm ghost" data-focus="rs-date">Reschedule</button>' : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  const body = `<section class="card" style="margin-bottom:24px">${figs([['Booking total', money(b.total)], ['Paid', money(paid)], ['Remaining', money(b.total - paid)], ['Overdue', `<span style="color:var(--bad)">${money(37250)}</span>`]])}</section>
  <div class="g c21">${card('Schedule', tbl, { flush: true, sub: '30% deposit, then 4 biweekly installments. Payments go to the earliest unpaid item first.' })}
  <div class="stackv">${card('Reschedule installment 3', `<form data-form class="stackv" style="gap:16px">${field({ id: 'rs-date', label: 'New due date', type: 'date', value: '2026-12-19' })}${field({ id: 'rs-reason', label: 'Reason', req: true, type: 'textarea', value: 'Client is paid on the 18th this month.' })}</form>`, { sub: 'Changes are audited and the client is emailed.', foot: btn('Save new date', { kind: 'pri', toast: 'Due date changed and audited (prototype)' }) })}
  ${card('Allocations', timeline([{ title: '$931.25 to installment 2 (partial)', sub: 'SB-7W4L22 · Nov 28', state: 'done' }, { title: '$1,303.75 to installment 1', sub: 'SB-7P9M03 · Nov 14', state: 'done' }, { title: '$2,235.00 to deposit', sub: 'SB-7H2A51 · Oct 31', state: 'done' }]))}</div></div>`;
  return pageHead('Installment plan', `${b.ref} · ${esc(b.title)} · ${esc(b.client)}`, btn('Send reminder', { icon: 'mail', toast: 'Reminder emailed to Shanice Moss' }) + btn('Payment link', { kind: 'pri', icon: 'link', href: '#a41-generate-payment-link' }), { id: 'a15-booking-details', label: b.ref }) + region(body, 'detail', { icon: 'card', emptyTitle: 'No payment plan', emptyBody: 'This booking has no plan yet. Create one to set the deposit and installment dates.', emptyAction: btn('Create plan', { kind: 'pri', href: '#a37-create-payment-plan' }) });
} });

add({ code: 'A39', name: 'All transactions', mod: 'payments', render() {
  return pageHead('Transactions', 'Every gateway payment and refund. Card numbers are never stored, only the last four digits from the gateway.') +
    `<section class="card" style="padding-top:16px">${region(transactionsTable(), 'table', { icon: 'card', emptyTitle: 'No transactions yet', emptyBody: 'Payments made through checkout or payment links appear here.' })}</section>`;
} });

add({ code: 'A40', name: 'Transaction details', mod: 'payments', render() {
  const t = TRANSACTIONS[1];
  const body = `${figs([['Amount', money(t.amount)], ['Currency', 'USD'], ['Status', pill(t.status)]])}
  <div class="sec"><h3>Gateway</h3>${dl([['Provider', 'Scotiabank eCom+ (sandbox)'], ['Provider reference', '<span class="code">40917732</span>'], ['Merchant reference', '<span class="code">KE-1046-DEP</span>'], ['Card', esc(t.method)], ['3-D Secure', 'Authenticated']])}</div>
  <div class="sec"><h3>Status history</h3>${timeline([{ title: 'Checkout created', sub: 'Nov 30, 16:09:12', state: 'done' }, { title: 'Pending at gateway', sub: 'Nov 30, 16:11:40', state: 'done' }, { title: 'Webhook received, signature verified', sub: 'Nov 30, 16:12:03 · event evt_31c2', state: 'done' }, { title: 'Captured, matched by status check', sub: 'Nov 30, 16:12:05 · amount and booking match', state: 'done' }, { title: 'Receipt emailed', sub: 'Nov 30, 16:12:31', state: 'done' }])}</div>
  <div class="sec"><h3>Payer and consent</h3>${dl([['Payer', 'Kendra Knowles (booking client)'], ['Verification', `${pill('Approved')} Didit, Nov 30`], ['Terms accepted', 'v1.3 at 16:11:02'], ['Allocated to', 'KE-1046 deposit']])}</div>`;
  return `<div aria-hidden="true">${SCREENS.find((s) => s.code === 'A39').render()}</div>` + drawer({ title: t.ref, sub: `${t.kind} · ${esc(t.who)} · ${fmtStamp(t.date)}`, body: PREVIEW === 'data' ? body : region('', 'detail', { errorTitle: 'This transaction didn’t load' }), close: 'a39-all-transactions', foot: btn('Refund', { kind: 'dan', href: '#a42-refund-management' }) + btn('Check status with gateway', { icon: 'refresh', toast: 'Status matches the gateway: captured' }) + btn('View receipt', { kind: 'pri', icon: 'file', toast: 'Receipt PDF opened in a new tab (prototype)' }) });
} });

add({ code: 'A41', name: 'Generate payment link', mod: 'payments', render() {
  const link = 'https://pay.kamello.example/l/Q7k2-mT9x';
  const links = [
    { for: 'TR-0230 · Mark Ellis', amount: 9500, exp: 'Dec 5, 15:20', status: 'Active' },
    { for: 'KE-1040 · Patrice Munnings', amount: 89200, exp: 'Dec 1, 08:00', status: 'Expired' },
    { for: 'TR-0219 · Michelle Adderley', amount: 18500, exp: 'Nov 30, 10:00', status: 'Used' },
    { for: 'KE-1043 · Marcus Pinder', amount: 99600, exp: 'Nov 28, 12:00', status: 'Revoked' },
  ];
  const form = formState((empty, err) => `<form data-form><div class="form">
    ${field({ id: 'pk-for', label: 'Booking or quote', type: 'select', req: true, value: 'TR-0229 · Sophie Laurent (transport quote)', options: ['TR-0229 · Sophie Laurent (transport quote)', 'KE-1044 · Shanice Moss', 'KE-1035 · Kirk Hanna'], full: true })}
    ${field({ id: 'pk-amt', label: 'Amount', prefix: 'USD', value: err ? '650.00' : '65.00', error: err ? 'Amount is more than the $65.00 quote.' : '', hint: err ? '' : 'Balance due: $65.00' })}
    ${field({ id: 'pk-exp', label: 'Expires after', type: 'select', value: '72 hours', options: ['24 hours', '72 hours', '7 days'] })}
    ${field({ id: 'pk-to', label: 'Recipient email', type: 'email', value: 'sophie.laurent@example.com', full: true })}
  </div></form>`);
  return pageHead('Payment link', 'A secure link for one booking and one amount. It opens the gateway’s hosted checkout.') +
    `<div class="g c2"><div class="stackv">${card('New link', form, { foot: btn('Create link', { kind: 'pri', toast: 'Link created' }) })}
    ${card('Link ready', `<div class="linkbox"><code>${link}</code>${btn('Copy', { sm: true, icon: 'copy', copy: link })}</div><p class="muted" style="margin-top:8px;font-size:13px">$65.00 for TR-0229. Expires Sat, Dec 5 at 11:40. Guests verify ID with Didit before paying.</p>`, { foot: btn('Revoke', { kind: 'dan', toast: 'Link revoked' }) + btn('Email to guest', { icon: 'mail', toast: 'Link emailed to Sophie Laurent' }) })}</div>
    ${card('Recent links', `<div class="tw"><table><thead><tr><th>For</th><th class="num">Amount</th><th>Expires</th><th>Status</th></tr></thead><tbody>${links.map((l) => `<tr><td>${esc(l.for)}</td><td class="num">${money(l.amount)}</td><td class="nowrap">${l.exp}</td><td>${pill(l.status)}</td></tr>`).join('')}</tbody></table></div>`, { flush: true })}</div>`;
} });

add({ code: 'A42', name: 'Refund management', mod: 'payments', render() {
  const refunds = [
    { ref: 'RF-0012', txn: 'SB-8A21FE', who: 'Cedric Thompson', amount: 79200, reason: 'Cancellation, KE-1037', mode: 'Gateway', status: 'Refunded', date: 'Nov 18' },
    { ref: 'RF-0011', txn: 'SB-86T2QA', who: 'Dwight Strachan', amount: 12000, reason: 'Hotel overcharge', mode: 'Gateway', status: 'Pending', date: 'Nov 17' },
    { ref: 'RF-0010', txn: 'SB-84K8WD', who: 'Alicia Major', amount: 5000, reason: 'Duplicate fee', mode: 'Gateway', status: 'Failed', date: 'Nov 9' },
  ];
  const tbl = `<div class="tw"><table><thead><tr><th>Refund</th><th>Client</th><th>Reason</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${refunds.map((r) => `<tr><td>${cellMain(r.ref, `${r.txn} · ${r.date}`)}</td><td>${esc(r.who)}</td><td>${esc(r.reason)}</td><td class="num">${money(r.amount)}</td><td>${pill(r.status)}</td></tr>`).join('')}</tbody></table></div>`;
  const form = formState((empty, err) => `<form data-form class="stackv" style="gap:16px">
    ${field({ id: 'rf-txn', label: 'Transaction', type: 'select', value: 'SB-8A21FE · Cedric Thompson · $1,188.00', options: ['SB-8A21FE · Cedric Thompson · $1,188.00', 'SB-7Q2K9D · Tamika Rolle · $1,197.00'] })}
    <dl class="calc"><dt>Captured</dt><dd>$1,188.00</dd><dt>Already refunded</dt><dd>−$792.00</dd><dt class="tot">Left to refund</dt><dd class="tot">$396.00</dd></dl>
    ${field({ id: 'rf-amt', label: 'Refund amount', prefix: 'USD', value: err ? '500.00' : '396.00', error: err ? 'That’s more than the $396.00 left to refund.' : '' })}
    ${field({ id: 'rf-mode', label: 'Method', type: 'radio', value: 'Through the gateway', options: ['Through the gateway', 'Manual record'] })}
    ${field({ id: 'rf-reason', label: 'Reason', req: true, type: 'textarea', value: 'Supplier waived the remaining cancellation charge.' })}</form>`);
  return pageHead('Refunds', 'A refund is complete only when the gateway confirms it, or when a manual record has a reference and evidence.') +
    `<div class="g c21">${card('Refunds', region(tbl, 'table', { icon: 'refresh', emptyTitle: 'No refunds', emptyBody: 'Refunds you start from a transaction or cancellation appear here.' }), { flush: true })}
    ${card('New refund', form, { foot: btn('Start refund', { kind: 'pri', toast: 'Refund sent to the gateway. Status: pending.' }) })}</div>`;
} });

add({ code: 'A43', name: 'Overdue and reminders', mod: 'payments', render() {
  const tbl = table({
    id: 't-overdue', search: 'Search client or booking', total: OVERDUE.length,
    bulk: ['Send reminder', 'Export'],
    rows: OVERDUE,
    cols: [
      { h: 'Client', cell: (o) => cellMain(o.who, `${o.booking} · ${o.n}`, 'a38-installment-details') },
      { h: 'Due', cell: (o) => `<span class="nowrap">${fmtDate(o.due)}</span>` },
      { h: 'Days late', num: true, cell: (o) => `<b style="color:var(--bad);font-weight:600">${daysBetween(o.due, TODAY)}</b>` },
      { h: 'Amount', num: true, cell: (o) => money(o.amount) },
      { h: 'Last reminder', cell: (o) => `<span class="nowrap">${fmtDate(o.reminded, false)}</span>` },
      { h: 'Note', cell: (o) => `<span class="muted">${esc(o.note)}</span>` },
      { h: '', cell: () => btn('Remind', { sm: true, icon: 'mail', toast: 'Reminder emailed' }) },
    ],
  });
  const up = `<div class="tw"><table><thead><tr><th>Client</th><th>Due</th><th class="num">Amount</th><th>Automatic reminder</th></tr></thead><tbody>${UPCOMING_DUE.map((u) => `<tr><td>${cellMain(u.who, `${u.booking} · ${u.n}`)}</td><td class="nowrap">${fmtDay(u.due)}</td><td class="num">${money(u.amount)}</td><td class="nowrap">${fmtDate(new Date(asDate(u.due).getTime() - 3 * 86400000).toISOString(), false)}, 09:00</td></tr>`).join('')}</tbody></table></div>`;
  return pageHead('Overdue and reminders', `${money(overdueTotal)} overdue across ${OVERDUE.length} installments. Reminders stop when an item is paid or cancelled.`, btn('Reminder settings', { icon: 'gear', href: '#a49-business-settings' })) +
    `<section class="card" style="padding-top:16px;margin-bottom:24px">${region(tbl, 'table', { icon: 'check', emptyTitle: 'Nothing overdue', emptyBody: 'Every installment due so far has been paid.' })}</section>` +
    `<div class="g c21">${card('Due in the next 14 days', up, { flush: true })}${card('Reminder policy', `<ul class="rules" style="font-size:14px;gap:10px"><li>${ico('mail', 14)}3 days before the due date</li><li>${ico('mail', 14)}On the due date</li><li>${ico('mail', 14)}3 and 7 days after, then staff follow up</li></ul><p class="muted" style="margin-top:12px;font-size:13px">All emails send at 09:00 Nassau time.</p>`)}</div>`;
} });

// ===== Verification and risk =====
add({ code: 'A44', name: 'Verification dashboard', mod: 'verification', render() {
  const counts = [{ name: 'Approved', value: 41 }, { name: 'Pending', value: 6 }, { name: 'In review', value: 3 }, { name: 'Declined or expired', value: 9 }];
  const body = `<div class="g c4">
    ${kpi({ label: 'Approved, last 30 days', value: '41', delta: '85% approval rate', dir: 'up', values: VERIF_APPROVED })}
    ${kpi({ label: 'Pending', value: '6', delta: 'Started, not finished' })}
    ${kpi({ label: 'Needs review', value: '3', delta: 'Payments blocked until resolved', dir: 'down' })}
    ${kpi({ label: 'Declined or expired', value: '9', delta: 'Retry links can be sent', values: VERIF_FAILED, tone: 'var(--bad)' })}
  </div>
  <div class="g c21" style="margin-top:24px">
    ${card('Verifications per week', `<div class="fig short" id="ch-ver"></div><div style="margin-top:12px">${legend([['Approved', 'var(--gold)'], ['Declined or expired', '', 'dash']])}</div>`, { sub: 'Approvals rose as more clients reached their first payment.' })}
    ${card('Outcomes, last 30 days', `<div class="fig short" id="ch-vdonut"></div><div style="margin-top:16px">${donutLegend(counts, C_FOUR, String)}</div>`)}
  </div>
  <section class="card" style="margin-top:24px;padding-top:16px">${verificationsTable()}</section>`;
  return pageHead('Identity verification', 'Didit checks government ID, selfie and liveness before a payer’s first payment.') +
    `<div class="note" style="margin-bottom:24px">${ico('lock')}<div>Ka’Mello stores the status, Didit reference and timestamps only. ID photos and selfies stay with Didit.</div></div>` + region(body, 'cards', { icon: 'shield', emptyTitle: 'No verifications yet', emptyBody: 'Sessions start when a client or payer reaches their first checkout.' });
}, after() {
  lineChart('ch-ver', { labels: VERIF_WEEKS, series: [{ name: 'Approved', values: VERIF_APPROVED }, { name: 'Declined or expired', values: VERIF_FAILED }], fmt: (v) => String(Math.round(v)), label: 'Verifications per week' });
  donut('ch-vdonut', { items: [{ name: 'Approved', value: 41 }, { name: 'Pending', value: 6 }, { name: 'In review', value: 3 }, { name: 'Declined or expired', value: 9 }], colors: C_FOUR, fmt: String, center: { value: '59', label: 'sessions' }, label: 'Verification outcomes' });
} });

add({ code: 'A45', name: 'Verification details', mod: 'verification', render() {
  const v = VERIFICATIONS[1];
  const body = `<div class="note warn">${ico('alert')}<div><b>Payments for this client are blocked</b> until Didit approves or a privileged admin records an approved exception.</div></div>
  <div class="sec"><h3>Session</h3>${dl([['Person', `${esc(v.who)} (client)`], ['Booking', 'KE-1042 · Honeymoon in Saint Lucia'], ['Provider', 'Didit'], ['Workflow', 'Government ID + selfie + liveness'], ['Session', `<span class="code">${v.ref}</span>`]])}</div>
  <div class="sec"><h3>Didit result</h3>${dl([['Status', pill('Review')], ['ID document', `${pill('Accepted', 'ok')} Bahamas passport`], ['Face match', pill('Passed', 'ok')], ['Liveness', `${pill('Below threshold', 'warn')}`]])}</div>
  <div class="sec"><h3>History</h3>${timeline([{ title: 'Session created at checkout', sub: 'Dec 2, 07:48:10', state: 'done' }, { title: 'Client opened Didit', sub: 'Dec 2, 07:49:02', state: 'done' }, { title: 'Submitted', sub: 'Dec 2, 07:54:41', state: 'done' }, { title: 'Webhook verified, status review', sub: 'Dec 2, 07:55:03', state: 'done' }])}</div>`;
  return `<div aria-hidden="true">${SCREENS.find((s) => s.code === 'A44').render()}</div>` + drawer({ title: v.who, sub: `Verification · ${pill(v.status)}`, body: PREVIEW === 'data' ? body : region('', 'detail', { errorTitle: 'This verification didn’t load' }), close: 'a44-verification-dashboard', foot: btn('Record exception', { kind: 'ghost', toast: 'Exceptions need a privileged admin and a written reason' }) + btn('Send new link', { kind: 'pri', icon: 'mail', toast: 'New verification link emailed to Latoya Bethel' }) });
} });

add({ code: 'A46', name: 'Risk review', mod: 'verification', render() {
  const actions = {
    Open: `<div style="margin-top:16px">${field({ id: 'rk-note', label: 'Decision note', type: 'textarea', value: 'Called client. She says the card is her own under her married name. Asked for a photo of the card front with numbers covered.' })}</div><div class="row" style="margin-top:12px">${btn('Hold fulfillment', { kind: 'pri', toast: 'Fulfillment held. Booking can’t be confirmed with suppliers.' })}${btn('Release', { toast: 'Released and noted in the audit log' })}</div>`,
    Held: `<p class="muted" style="margin-top:12px">Held by Simone K. on Nov 25: “Wait for Latoya’s own verification before confirming with the resort.”</p><div class="row" style="margin-top:12px">${btn('Release hold', { kind: 'pri', toast: 'Hold released and noted in the audit log' })}${btn('Add note', { toast: 'Note added to the audit log' })}</div>`,
    Released: '<p class="muted" style="margin-top:12px">Released by Jade W. on Nov 22: “Issuer decline, not fraud. Client will retry with another card.”</p>',
  };
  const item = (r) => `<li style="align-items:flex-start;padding:20px 24px"><span class="ic ${r.status === 'Released' ? 'ok' : 'warn'}">${ico(r.status === 'Released' ? 'check' : 'alert')}</span><div class="t"><div class="between"><b style="font-size:15px">${esc(r.who)}</b><span class="tab-nums" style="font-weight:600">${money(r.amount)}</span></div><span style="display:block;margin-top:2px">${r.txn} · ${r.booking} · flagged ${r.age} ago</span><div class="row" style="margin:10px 0">${r.flags.map((f) => pill(f, 'warn')).join('')}${pill(r.status)}</div><p style="color:var(--ink)">${esc(r.detail)}</p>${actions[r.status]}</div></li>`;
  const emptyCopy = { Open: 'No payments are waiting for a decision.', Held: 'No fulfillment is on hold.', Released: 'Nothing has been released yet.' };
  const tabs = ['Open', 'Held', 'Released'].map((st) => {
    const rows = RISK.filter((r) => r.status === st);
    return [st, rows.length, region(rows.length ? `<ul class="list">${rows.map(item).join('')}</ul>` : `<div class="empty"><div class="ei">${ico('check', 22)}</div><h3>Nothing here</h3><p>${emptyCopy[st]}</p></div>`, 'table', { icon: 'shield', emptyTitle: 'No flagged payments', emptyBody: 'Flags appear for name mismatches, new cards and third-party payers, when the gateway provides that data.' })];
  });
  return pageHead('Risk review', 'Payments flagged from gateway data. Holds stop fulfillment here; they can’t reverse a settled card payment.') +
    `<section class="card">${tabset(tabs, 'Open')}</section>` +
    `<div class="note" style="margin-top:24px">${ico('info')}<div>Checks depend on what the approved gateway returns. Name matching and new-card detection run only when the gateway sends reliable data.</div></div>`;
} });

add({ code: 'A47', name: 'Payment authorization records', mod: 'verification', render() {
  const tbl = table({
    id: 't-auth', search: 'Search payer, booking or transaction', total: 318, select: false,
    filters: [{ label: 'Terms version', value: 'All' }, { label: 'Date', value: 'Last 30 days', on: true }],
    actions: btn('Export', { icon: 'download', toast: 'Excel export started' }),
    rows: AUTHS,
    cols: [
      { h: 'Payer', cell: (a) => cellMain(a.who, a.mode) },
      { h: 'Booking', cell: (a) => esc(a.booking) },
      { h: 'Amount', num: true, cell: (a) => money(a.amount) },
      { h: 'Terms', cell: (a) => (a.terms === 'v1.3' ? esc(a.terms) : `${esc(a.terms)} <span class="muted">(previous)</span>`) },
      { h: 'Agreed at', cell: (a) => `<span class="nowrap">${fmtStamp(a.at)}</span>` },
      { h: 'Transaction', cell: (a) => `<a href="#a40-transaction-details" class="code">${esc(a.txn)}</a>` },
      { h: '', cell: () => `<span class="muted" title="Can’t be edited">${ico('lock', 16)}</span>` },
    ],
  });
  return pageHead('Payment authorizations', 'One record each time a payer ticks the consent box at checkout: payer, booking, amount, terms version and time. Records can’t be edited.') +
    `<section class="card" style="padding-top:16px">${region(tbl, 'table', { icon: 'lock', emptyTitle: 'No authorizations yet', emptyBody: 'A record is saved every time someone agrees to pay at checkout.' })}</section>`;
} });

// ===== Reports =====
// ----- Report data, Jun 1 – Nov 30, 2026. Money is in minor units (cents). -----
// Every total here must match the other screens: November receipts = dashboard, refunds = A42,
// net commission still to come = dashboard and A27, transport charges = A28.
const REP_MONTHS = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'];
const REP_RANGE = 'Jun 1 – Nov 30, 2026';
const REP_FILE = (name) => `kamello-${name}-2026-06-01-to-2026-11-30.xlsx`;

// Transport legs in this period: weeks starting Oct 12 to Nov 23. The week of Nov 30 has no legs before Dec 1.
const REP_TR_WEEKS = TRANSPORT_WEEKS.slice(0, 7);
const REP_TR = TRANSPORT_STACK.map((x) => ({ name: x.name, values: x.values.slice(0, 7).map((v) => v * 100) }));
const REP_TR_CHARGES = REP_TR_WEEKS.map((_, i) => sum(REP_TR.map((x) => x.values[i])));
const trInMonth = (prefix) => sum(REP_TR_CHARGES.filter((_, i) => REP_TR_WEEKS[i].startsWith(prefix)));

const REP_RECEIVED = [1286540, 1458215, 1532090, 1704475, Math.round(novCollected / 1.18), novCollected];
const REP_TRANSPORT_IN = [0, 0, 0, 0, trInMonth('Oct'), trInMonth('Nov')];
const REP_DEPOSITS = [452090, 503170, 548215, 610340, 652810, 801455];
const REP_INSTALLMENTS = REP_RECEIVED.map((t, i) => t - REP_DEPOSITS[i] - REP_TRANSPORT_IN[i]);
const REP_REFUNDED = [0, 45000, 0, 118800, 26500, 79200];
const REP_BOOKED = [4823450, 6151820, 5498675, 7243010, 8089540, 9432105];

const REP_STATUS = BOOKINGS_BY_STATUS.map((st, i) => ({ name: st.name, values: [[10, 4, 3, 1][i], ...st.values.slice(0, 5)] }));
const REP_CREATED = REP_MONTHS.map((_, i) => sum(REP_STATUS.map((st) => st.values[i])));

const REP_COMM_GROSS = [360000, ...COMMISSION_MONTHLY.gross.slice(0, 5).map((k) => Math.round(k * 100000))];
const REP_COMM_HOST = REP_COMM_GROSS.map((g) => g / 5); // the host agency keeps 20%

// Commission by supplier: pending amounts come from the commission records; the rest of the
// period's commission has been received, split across the same suppliers.
const REP_SUPPLIERS = (() => {
  const names = [...new Set(COMMISSIONS.map((c) => c.supplier))];
  const weights = [0.24, 0.2, 0.12, 0.1, 0.14, 0.11, 0.09];
  const pendingGross = (n) => sum(COMMISSIONS.filter((c) => c.supplier === n && c.status === 'Pending').map((c) => c.gross));
  const receivedTotal = sum(REP_COMM_GROSS) - sum(names.map(pendingGross));
  const confirmed = sum(REP_STATUS[0].values);
  let receivedLeft = receivedTotal;
  let bookingsLeft = confirmed;
  return names.map((name, i) => {
    const last = i === names.length - 1;
    const received = last ? receivedLeft : Math.round((receivedTotal * weights[i]) / 5) * 5;
    const bookings = last ? bookingsLeft : Math.round(confirmed * weights[i]);
    receivedLeft -= received;
    bookingsLeft -= bookings;
    const gross = received + pendingGross(name);
    return { name, bookings, gross, host: gross / 5, netReceived: received - received / 5, netPending: pendingGross(name) - pendingGross(name) / 5 };
  }).sort((a, b) => b.gross - a.gross);
})();

const pct = (part, whole) => `${Math.round((part / whole) * 100)}%`;
const orDash = (minor) => (minor ? money(minor) : '<span class="muted">—</span>');
const less = (minor) => (minor ? money(-minor) : '<span class="muted">—</span>');
const weekRange = (label) => {
  const start = new Date(`${label}, 2026 12:00 UTC`);
  const end = new Date(start.getTime() + 6 * 86400000);
  const fmt = (d, withMonth) => d.toLocaleDateString('en-US', withMonth ? { month: 'short', day: 'numeric', timeZone: 'UTC' } : { day: 'numeric', timeZone: 'UTC' });
  return `${fmt(start, true)} – ${fmt(end, start.getUTCMonth() !== end.getUTCMonth())}`;
};

// A report table with a totals row. The first column is the row label; the rest are numbers.
function reportTable(cols, rows, total) {
  const cell = (c, i) => `<td${i ? ' class="num"' : ''}>${c}</td>`;
  return `<div class="tw"><table><thead><tr>${cols.map((c, i) => `<th scope="col"${i ? ' class="num"' : ''}>${c}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody><tfoot><tr><th scope="row">${total[0]}</th>${total.slice(1).map((c) => `<td class="num">${c}</td>`).join('')}</tr></tfoot></table></div>`;
}

// Filters and export for one report. Export runs as a server job, so the button shows its progress.
function reportBar(chips, file) {
  const chipHtml = chips.map(([label, options]) => `<button type="button" class="chip" data-options="${esc(options.join('|'))}">${label} <span>${esc(options[0])}</span>${ico('down', 14)}</button>`).join('');
  const exportBtn = `<button type="button" class="btn" data-export="${file}"${PREVIEW === 'data' ? '' : ' disabled'}>${ico('download', 18)}Export to Excel</button>`;
  return `<div class="tbar rep-bar">${chipHtml}<div class="sp1">${exportBtn}</div></div>`;
}
const DATES = ['Dates', [REP_RANGE, 'Last 30 days', 'This quarter', 'Year to date']];
const CURRENCY = ['Currency', ['USD', 'BSD']];
const summary = (items) => `<section class="card" style="margin-bottom:24px">${figs(items)}</section>`;
const small = (text) => ` <span class="muted" style="font-size:14px;font-weight:400">${text}</span>`;

add({ code: 'A48', name: 'Financial reports', mod: 'reports', render() {
  const empty = { icon: 'chart', emptyTitle: 'No records for these dates', emptyBody: 'Try a wider date range, or switch currency. Reports include only verified payments and saved records.' };

  // Receipts and refunds
  const received = sum(REP_RECEIVED);
  const refunded = sum(REP_REFUNDED);
  const receipts = summary([['Received', money(received)], ['Refunded', `${money(-refunded)}${small(pct(refunded, received))}`], ['Net received', money(received - refunded)], ['November', `${money(novCollected)}${small('+18% on Oct')}`]]) +
    card('Money received by month', `<div class="fig tall" id="ch-rep"></div><div style="margin-top:12px">${legend([['Deposits', C_FOUR[0]], ['Installments', C_FOUR[1]], ['Transport', C_FOUR[2]]])}</div>`, { sub: `Receipts grew every month. Refunds were ${pct(refunded, received)} of what came in. Only payments confirmed by the gateway count.` }) +
    `<div style="margin-top:24px">${card('By month', reportTable(['Month', 'Deposits', 'Installments', 'Transport', 'Received', 'Refunded', 'Net received'],
      REP_MONTHS.map((m, i) => [`${m} 2026`, money(REP_DEPOSITS[i]), money(REP_INSTALLMENTS[i]), orDash(REP_TRANSPORT_IN[i]), money(REP_RECEIVED[i]), less(REP_REFUNDED[i]), `<b style="font-weight:600">${money(REP_RECEIVED[i] - REP_REFUNDED[i])}</b>`]),
      ['Total', money(sum(REP_DEPOSITS)), money(sum(REP_INSTALLMENTS)), money(sum(REP_TRANSPORT_IN)), money(received), money(-refunded), money(received - refunded)]), { flush: true })}</div>`;

  // Bookings
  const created = sum(REP_CREATED);
  const confirmed = sum(REP_STATUS[0].values);
  const cancelled = sum(REP_STATUS[3].values);
  const booked = sum(REP_BOOKED);
  const bookings = summary([['Bookings created', `${created}`], ['Confirmed', `${confirmed}${small(pct(confirmed, created))}`], ['Cancelled', `${cancelled}${small(pct(cancelled, created))}`], ['Booked value', money(booked)]]) +
    card('Bookings created by status', `<div class="fig tall" id="ch-rep-book"></div><div style="margin-top:12px">${legend(REP_STATUS.map((st, i) => [st.name, C_STATUS[i]]))}</div>`, { sub: `November was the busiest month with ${REP_CREATED[5]} bookings. ${pct(confirmed, created)} of bookings in the period are confirmed.` }) +
    `<div style="margin-top:24px">${card('By month', reportTable(['Month', 'Created', 'Confirmed', 'Pending', 'Draft', 'Cancelled', 'Booked value', 'Average booking'],
      REP_MONTHS.map((m, i) => [`${m} 2026`, `<b style="font-weight:600">${REP_CREATED[i]}</b>`, ...REP_STATUS.map((st) => st.values[i] || '<span class="muted">—</span>'), money(REP_BOOKED[i]), money(Math.round(REP_BOOKED[i] / REP_CREATED[i]))]),
      ['Total', created, ...REP_STATUS.map((st) => sum(st.values)), money(booked), money(Math.round(booked / created))]), { flush: true, sub: 'Booked value is the total trip price of bookings created that month, before any payments.' })}</div>`;

  // Commission
  const gross = sum(REP_COMM_GROSS);
  const host = sum(REP_COMM_HOST);
  const netPendingAll = sum(REP_SUPPLIERS.map((r) => r.netPending));
  const best = REP_COMM_GROSS.indexOf(Math.max(...REP_COMM_GROSS));
  const commission = summary([['Gross commission', money(gross)], ['Host agency share', `${money(-host)}${small('20%')}`], ['Net to Ka’Mello', money(gross - host)], ['Net still to come', money(netPendingAll)]]) +
    card('Commission by booking month', `<div class="fig tall" id="ch-rep-comm"></div><div style="margin-top:12px">${legend([['Net to Ka’Mello', 'var(--gold)'], ['Host agency share', C_NEUTRAL]])}</div>`, { sub: `${['June', 'July', 'August', 'September', 'October', 'November'][best]} earned the most: ${money(REP_COMM_GROSS[best] - REP_COMM_HOST[best])} net. Bars show commission on bookings made each month, received or not. Labels show gross.`, action: internalTag }) +
    `<div style="margin-top:24px">${card('By supplier', reportTable(['Supplier', 'Bookings', 'Gross', 'Host share', 'Net', 'Net received', 'Net still to come'],
      REP_SUPPLIERS.map((r) => [esc(r.name), r.bookings, money(r.gross), money(-r.host), `<b style="font-weight:600">${money(r.gross - r.host)}</b>`, orDash(r.netReceived), orDash(r.netPending)]),
      ['Total', sum(REP_SUPPLIERS.map((r) => r.bookings)), money(gross), money(-host), money(gross - host), money(sum(REP_SUPPLIERS.map((r) => r.netReceived))), money(netPendingAll)]), { flush: true, action: internalTag })}</div>`;

  // Transport profit
  const charges = sum(REP_TR_CHARGES);
  const [driver, expenses, profit] = REP_TR.map((x) => sum(x.values));
  const margins = REP_TR_WEEKS.map((_, i) => Math.round((REP_TR[2].values[i] / REP_TR_CHARGES[i]) * 100));
  const transport = summary([['Client charges', money(charges)], ['Driver payable', money(-driver)], ['Expenses', money(-expenses)], ['Estimated profit', `${money(profit)}${small(pct(profit, charges))}`]]) +
    card('Transport charges and estimated profit by week', `<div class="fig tall" id="ch-rep-tr"></div><div style="margin-top:12px">${legend([['Driver payable', C_NEUTRAL], ['Expenses', 'var(--line2)'], ['Estimated profit', 'var(--gold)']])}</div>`, { sub: `Profit held at ${Math.min(...margins)}–${Math.max(...margins)}% of client charges every week. The first leg in this period was on Oct 12.`, action: internalTag }) +
    `<div style="margin-top:24px">${card('By week', reportTable(['Week', 'Client charges', 'Driver payable', 'Expenses', 'Estimated profit', 'Margin'],
      REP_TR_WEEKS.map((w, i) => [weekRange(w), money(REP_TR_CHARGES[i]), money(-REP_TR[0].values[i]), money(-REP_TR[1].values[i]), `<b style="font-weight:600">${money(REP_TR[2].values[i])}</b>`, `${margins[i]}%`]),
      ['Total', money(charges), money(-driver), money(-expenses), money(profit), pct(profit, charges)]), { flush: true, sub: 'Profit stays estimated until each trip is marked completed with its final expenses.' })}</div>`;

  const panel = (chips, file, html) => reportBar(chips, REP_FILE(file)) + region(html, 'cards', empty);
  return pageHead('Reports', 'Pick a report, set the dates and currency, then export it to Excel. Totals here match the dashboard and the record screens.') +
    tabset([
      ['Receipts and refunds', undefined, panel([DATES, CURRENCY], 'receipts-and-refunds', receipts)],
      ['Bookings', undefined, panel([DATES, CURRENCY, ['Owner', ['All owners', 'Simone K.', 'Jade W.']]], 'bookings', bookings)],
      ['Commission', undefined, panel([DATES, CURRENCY, ['Supplier', ['All suppliers', ...REP_SUPPLIERS.map((r) => r.name)]]], 'commission', commission)],
      ['Transport profit', undefined, panel([DATES, CURRENCY, ['Driver', ['All drivers', ...DRIVERS.map((d) => d.name)]]], 'transport-profit', transport)],
    ], 'Receipts and refunds', { wrap: (list) => `<div class="rep-tabs">${list}</div>` });
}, after() {
  const k = (list) => list.map((v) => v / 100000);
  stackedBars('ch-rep', { labels: REP_MONTHS, series: [{ name: 'Deposits', values: k(REP_DEPOSITS) }, { name: 'Installments', values: k(REP_INSTALLMENTS) }, { name: 'Transport', values: k(REP_TRANSPORT_IN) }], colors: C_FOUR.slice(0, 3), fmt: moneyK, label: 'Money received per month, split into deposits, installments and transport' });
  stackedBars('ch-rep-book', { labels: REP_MONTHS, series: REP_STATUS, colors: C_STATUS, fmt: (v) => String(v), label: 'Bookings created per month by status' });
  stackedBars('ch-rep-comm', { labels: REP_MONTHS, series: [{ name: 'Net to Ka’Mello', values: k(REP_COMM_GROSS.map((g, i) => g - REP_COMM_HOST[i])) }, { name: 'Host agency share', values: k(REP_COMM_HOST) }], colors: ['var(--gold)', C_NEUTRAL], fmt: moneyK, label: 'Commission per booking month, split into net and host agency share' });
  stackedBars('ch-rep-tr', { labels: REP_TR_WEEKS, series: REP_TR.map((x) => ({ name: x.name, values: x.values.map((v) => v / 100) })), colors: [C_NEUTRAL, 'var(--line2)', 'var(--gold)'], fmt: (v) => `$${v.toLocaleString('en-US')}`, label: 'Weekly transport charges split into driver payable, expenses and estimated profit' });
} });

// ===== Settings =====
add({ code: 'A49', name: 'Business settings', mod: 'settings', render() {
  const form = formState((empty, err) => `<div class="stackv">
    ${card('Brand', `<div class="row" style="gap:20px;flex-wrap:nowrap"><span class="mark" style="width:64px;height:64px;background-size:138px 132px;background-position:-37px -8px"></span><div class="form" style="flex:1">${field({ id: 'bs-name', label: 'Business name', value: 'Ka’Mello Escapes' })}${field({ id: 'bs-from', label: 'Email sender name', value: 'Ka’Mello Escapes Bookings' })}</div></div>`)}
    ${card('Region', `<div class="form">${field({ id: 'bs-tz', label: 'Time zone', type: 'select', value: 'America/Nassau (EST/EDT)', options: ['America/Nassau (EST/EDT)'] })}${field({ id: 'bs-cur', label: 'Default currency', type: 'select', value: 'USD', options: ['USD', 'BSD'], hint: 'BSD and USD trade 1:1. The gateway settles in the currency it supports.' })}</div>`)}
    ${card('Payment terms', `<div class="form">${field({ id: 'bs-terms', label: 'Current terms version', value: 'v1.3, effective Nov 1, 2026', readonly: true })}${field({ id: 'bs-file', label: 'Terms document', value: 'Travel-Booking-Payment-Terms-v1.3.pdf', readonly: true })}</div><p class="muted" style="margin-top:12px;font-size:13px">Uploading new terms creates v1.4. Clients agree again at their next payment.</p>`, { action: btn('Upload new terms', { sm: true, icon: 'upload', dialog: 'upload-terms' }) })}
    ${card('Reminders', `<div class="stackv" style="gap:12px">${[['3 days before due date', true], ['On the due date', true], ['3 days after due date', true], ['7 days after due date', true], ['14 days after due date', false]].map(([l, on], i) => `<label class="row" style="flex-wrap:nowrap;gap:12px"><span class="toggle"><input type="checkbox" id="rm-${i}"${on ? ' checked' : ''}><span></span></span>${l}</label>`).join('')}<div style="max-width:240px;margin-top:8px">${field({ id: 'bs-time', label: 'Send time', type: 'time', value: err ? '' : '09:00', error: err ? 'Choose a send time.' : '' })}</div></div>`)}
  </div>`);
  return pageHead('Business settings', 'Changes are validated and recorded in the audit log.', btn('Save changes', { kind: 'pri', toast: 'Settings saved' })) + `<div style="max-width:880px">${form}</div>`;
} });

add({ code: 'A50', name: 'Admin access settings', mod: 'settings', render() {
  const tbl = table({
    id: 't-admins', total: ADMINS.length, select: false,
    rows: ADMINS,
    cols: [
      { h: 'Admin', cell: (a) => `<span class="row" style="flex-wrap:nowrap;gap:12px"><span class="av">${initials(a.name)}</span><span>${cellMain(a.name, a.email)}</span></span>` },
      { h: 'Role', cell: (a) => (a.role === 'Privileged admin' ? pill(a.role, 'gold') : esc(a.role)) },
      { h: 'Two-step sign-in', cell: (a) => (a.mfa ? pill('On', 'ok') : pill('Off', 'warn')) },
      { h: 'Last active', cell: (a) => `<span class="nowrap">${esc(a.last)}</span>` },
      { h: 'Status', cell: (a) => pill(a.status) },
      { h: '', cell: (a) => (a.name === 'Simone Knowles' ? '<span class="muted">This is you. Another privileged admin can change your access.</span>' : a.status === 'Active' ? `<span class="row" style="flex-wrap:nowrap;justify-content:flex-end">${btn('Sign out everywhere', { sm: true, kind: 'ghost', toast: `${a.name} signed out of all sessions` })}${btn('Deactivate', { sm: true, kind: 'dan', dialog: 'deactivate-admin', attrs: ` data-arg="${esc(a.name)}"` })}</span>` : btn('Reactivate', { sm: true, dialog: 'reactivate-admin', attrs: ` data-arg="${esc(a.name)}"` })) },
    ],
  });
  return pageHead('Admin access', 'Privileged admins manage access and integrations. Admins run daily operations.', btn('Invite admin', { kind: 'pri', icon: 'plus', dialog: 'invite-admin' })) +
    `<section class="card" style="padding-top:8px">${region(tbl, 'table', { icon: 'users' })}</section>` +
    `<div class="g c2" style="margin-top:24px">${card('Privileged admin', '<ul class="rules" style="font-size:14px;gap:8px"><li>Everything an admin can do</li><li>Manage admin accounts and roles</li><li>Change integrations and business settings</li><li>Record verification exceptions</li></ul>')}${card('Admin', '<ul class="rules" style="font-size:14px;gap:8px"><li>Clients, bookings, documents and suppliers</li><li>Commission, transport and payment plans</li><li>Refunds and reminders</li><li>No access to integrations or admin accounts</li></ul>')}</div>`;
} });

add({ code: 'A51', name: 'Integration settings', mod: 'settings', render() {
  const row = (icon, name, sub, status, details, action) => `<div class="provider"><span class="lg">${ico(icon, 22)}</span><div><div class="row"><b style="font-weight:600;font-size:15px">${name}</b>${status}</div><p class="muted" style="margin:4px 0 12px">${sub}</p>${dl(details)}</div><div>${action}</div></div>`;
  const body = card('', [
    row('card', 'Scotiabank eCom+', 'Payment gateway · hosted checkout', `${pill('Sandbox', 'info')} ${pill('Awaiting approval')}`, [['Environment', 'Sandbox connected. Live needs merchant approval and your sign-off.'], ['Webhook URL', '<span class="code">https://api.kamello.example/webhooks/gateway</span>'], ['Signing secret', 'Stored in the secret manager · rotated Nov 20'], ['Last event', 'Nov 30, 16:12 · verified']], btn('Test connection', { sm: true, toast: 'Sandbox connection OK' })),
    row('card', 'Powertranz', 'Alternative gateway', pill('Not selected', 'mute'), [['Status', 'Only one gateway can be live.']], ''),
    row('shield', 'Didit', 'Identity verification', pill('Sandbox', 'info'), [['Workflow', 'ID + selfie + liveness'], ['Webhook', 'Verified · last event Dec 2, 07:55'], ['Data kept', 'Status, reference, timestamps']], btn('Test connection', { sm: true, toast: 'Didit sandbox OK' })),
    row('mail', 'Brevo', 'Transactional email', pill('Connected'), [['Sender', 'bookings@kamello.example'], ['Delivered, 7 days', '214 of 216']], btn('Send test email', { sm: true, toast: 'Test email sent to simone@kamello.example' })),
    row('database', 'Cloudflare R2', 'Private document storage', pill('Connected'), [['Bucket', 'Private, encrypted at rest'], ['Downloads', 'Signed links, 5 minutes']], ''),
  ].join(''), { flush: true });
  return pageHead('Integrations', 'Provider settings by reference. Secrets are never shown here.') +
    `<div class="note warn" style="margin-bottom:24px">${ico('alert')}<div><b>Live payments are off.</b> Gateway merchant approval is pending with the bank. Nothing is charged until you approve going live.</div></div>` + region(body, 'detail');
} });

add({ code: 'A52', name: 'Security and operations', mod: 'settings', render() {
  const tbl = table({
    id: 't-audit', search: 'Search actor, action or record', total: 2841, select: false,
    filters: [{ label: 'Actor', value: 'Anyone' }, { label: 'Action', value: 'All' }, { label: 'Date', value: 'Last 7 days', on: true }],
    actions: btn('Export', { icon: 'download', toast: 'Audit export started' }),
    rows: AUDIT,
    cols: [
      { h: 'Time', cell: (a) => `<span class="nowrap">${fmtStamp(a.at)}</span>` },
      { h: 'Actor', cell: (a) => esc(a.actor) },
      { h: 'Action', cell: (a) => `<span class="p">${esc(a.action)}</span>` },
      { h: 'Record', cell: (a) => esc(a.target) },
      { h: 'Source', cell: (a) => `<span class="muted nowrap">${esc(a.ip)}</span>` },
    ],
  });
  return pageHead('Security and operations', 'Audit trail and backup status. Restores follow the operator runbook.') +
    `<section class="card" style="margin-bottom:24px">${figs([['Last backup', 'Today, 02:00'], ['Last restore test', 'Nov 24 · passed'], ['Failed sign-ins, 24 h', '3'], ['Active admin sessions', '4']])}</section>` +
    `<section class="card" style="padding-top:16px">${region(tbl, 'table', { icon: 'lock', emptyTitle: 'No audit events match', emptyBody: 'Try a wider date range.' })}</section>`;
} });


// ===== Dialogs =====
// Short forms and confirmations, opened by buttons with data-dialog (and data-arg for the record's name).
// Submitting validates the required fields, closes the dialog and shows the toast.
const DIALOGS = {
  'invite-admin': () => ({
    title: 'Invite an admin',
    intro: 'They get a single-use invitation by email and set their own password.',
    body: `<div class="form">${field({ id: 'ia-name', label: 'Full name', req: true, full: true })}${field({ id: 'ia-email', label: 'Work email', type: 'email', req: true, full: true })}${field({ id: 'ia-role', label: 'Role', type: 'select', value: 'Admin', options: ['Admin', 'Privileged admin'], full: true, hint: 'Privileged admins manage access and integrations. Admins run daily operations.' })}</div>`,
    submit: 'Send invitation',
    toast: 'Invitation sent',
  }),
  'deactivate-admin': (name) => ({
    title: `Deactivate ${name}?`,
    intro: 'They are signed out everywhere and can’t sign in again. Everything they did stays in the audit log.',
    body: field({ id: 'da-reason', label: 'Reason', type: 'textarea', req: true, full: true, hint: 'Saved in the audit log.' }),
    submit: 'Deactivate',
    danger: true,
    toast: `${name} deactivated and signed out`,
  }),
  'reactivate-admin': (name) => ({
    title: `Reactivate ${name}?`,
    intro: 'They get a new invitation by email and set a new password before signing in.',
    body: field({ id: 'ra-reason', label: 'Reason', type: 'textarea', req: true, full: true, hint: 'Saved in the audit log.' }),
    submit: 'Reactivate',
    toast: `${name} reactivated. New invitation sent.`,
  }),
  'archive-supplier': (name) => ({
    title: `Archive ${name}?`,
    intro: 'Archived suppliers can’t be added to new bookings. Existing bookings, commission and payment records stay exactly as they are.',
    body: field({ id: 'as-reason', label: 'Reason', type: 'textarea', full: true, hint: 'Optional. Saved in the audit log.' }),
    submit: 'Archive supplier',
    danger: true,
    toast: `${name} archived. Find it in Suppliers under Status: Archived.`,
  }),
  supplier: (name) => {
    const sup = SUPPLIERS.find((x) => x.name === name) || { cat: 'Resort' };
    return {
      title: name ? `Edit ${name}` : 'Add a supplier',
      body: `<div class="form">${field({ id: 'sp-name', label: 'Supplier name', req: true, value: sup.name, full: true })}${field({ id: 'sp-cat', label: 'Category', type: 'select', value: sup.cat, options: [...new Set(SUPPLIERS.map((x) => x.cat))] })}${field({ id: 'sp-contact', label: 'Contact person', value: sup.contact })}${field({ id: 'sp-email', label: 'Email', type: 'email', req: true, value: sup.email, full: true })}</div>`,
      submit: name ? 'Save supplier' : 'Add supplier',
      toast: name ? 'Supplier saved' : 'Supplier added. Set its commission rule next.',
    };
  },
  'supplier-payment': () => ({
    title: 'Record a supplier payment',
    intro: 'Records a payment already made outside this system. No money moves, and what the client owes doesn’t change.',
    body: `<div class="form">${field({ id: 'pay-sup', label: 'Supplier', type: 'select', value: SUPPLIERS[0].name, options: SUPPLIERS.map((x) => x.name) })}${field({ id: 'pay-bk', label: 'Booking', type: 'select', value: BOOKINGS[0].ref, options: BOOKINGS.map((b) => b.ref) })}${field({ id: 'pay-amt', label: 'Amount', req: true, prefix: '$', inputmode: 'decimal', placeholder: '0.00' })}${field({ id: 'pay-cur', label: 'Currency', type: 'select', value: 'USD', options: ['USD', 'BSD'] })}${field({ id: 'pay-date', label: 'Paid on', type: 'date', req: true, value: TODAY })}${field({ id: 'pay-method', label: 'Method', type: 'select', value: 'Bank transfer', options: ['Bank transfer', 'Card', 'Cheque', 'Cash'] })}${field({ id: 'pay-ref', label: 'Supplier reference', full: true, hint: 'Invoice or transfer number.' })}</div>`,
    submit: 'Record payment',
    toast: 'Supplier payment recorded',
  }),
  'commission-rule': () => ({
    title: 'Add a commission rule',
    intro: 'Rules apply to new commission records only. Existing records keep the rule they were created with.',
    body: `<div class="form">${field({ id: 'cr-sup', label: 'Supplier', type: 'select', value: SUPPLIERS[0].name, options: SUPPLIERS.map((x) => x.name), full: true })}${field({ id: 'cr-type', label: 'Rule type', type: 'radio', value: 'Percentage', options: ['Percentage', 'Fixed amount'], full: true })}${field({ id: 'cr-val', label: 'Value', req: true, inputmode: 'decimal', placeholder: '10', hint: 'Percent of the commissionable amount, or a dollar amount for fixed rules.' })}${field({ id: 'cr-from', label: 'Applies from', type: 'date', req: true, value: TODAY })}</div>`,
    submit: 'Add rule',
    toast: 'Rule added. New bookings with this supplier use it.',
  }),
  'commission-adjustment': () => ({
    title: 'Add a commission adjustment',
    intro: 'Commission records are never edited. An adjustment is added next to the original record and kept in the audit log.',
    body: `<div class="form">${field({ id: 'ca-bk', label: 'Booking', type: 'select', value: COMMISSIONS[0].booking, options: COMMISSIONS.map((c) => `${c.booking} · ${c.client}`), full: true })}${field({ id: 'ca-amt', label: 'Gross amount', req: true, prefix: '$', inputmode: 'decimal', placeholder: '-120.00', hint: 'Use a minus sign to reduce commission.' })}${field({ id: 'ca-cur', label: 'Currency', type: 'select', value: 'USD', options: ['USD'], hint: 'Fixed by the original record.' })}${field({ id: 'ca-reason', label: 'Reason', type: 'textarea', req: true, full: true })}</div>`,
    submit: 'Add adjustment',
    toast: 'Adjustment added. Net commission recalculated.',
  }),
  driver: (name) => {
    const d = DRIVERS.find((x) => x.name === name) || {};
    return {
      title: name ? `Edit ${name}` : 'Add a driver',
      intro: name ? '' : 'Drivers are internal records for assigning legs. They don’t get a login.',
      body: `<div class="form">${field({ id: 'dr-name', label: 'Full name', req: true, value: d.name, full: true })}${field({ id: 'dr-phone', label: 'Phone', type: 'tel', req: true, value: d.phone, hint: 'Include the country code.' })}${field({ id: 'dr-plate', label: 'Plate', value: d.plate })}${field({ id: 'dr-veh', label: 'Vehicle', value: d.vehicle, full: true, placeholder: 'Make, model and seats' })}${name ? field({ id: 'dr-status', label: 'Status', type: 'select', value: d.status, options: ['Active', 'Inactive'], full: true, hint: 'Inactive drivers can’t be assigned new legs.' }) : ''}</div>`,
      submit: name ? 'Save driver' : 'Add driver',
      toast: name ? 'Driver saved' : 'Driver added. You can assign them legs now.',
    };
  },
  passenger: (name) => {
    const p = PASSENGERS.find((x) => x.name === name);
    return {
      title: `Edit ${name}`,
      body: `<div class="form">${field({ id: 'px-name', label: 'Full name as on passport', req: true, value: p.name, full: true })}${field({ id: 'px-type', label: 'Type', type: 'select', value: p.type, options: ['Adult', 'Child', 'Infant'] })}${field({ id: 'px-dob', label: 'Date of birth', type: 'date', req: true, value: p.dob })}</div><p class="muted" style="font-size:13px">Record names and dates only. Don’t upload passport images here.</p>`,
      submit: 'Save passenger',
      toast: 'Passenger saved',
    };
  },
  'remove-passenger': (name) => ({
    title: `Remove ${name}?`,
    intro: 'They come off this booking’s passenger list. Payments and documents are not affected.',
    body: '',
    submit: 'Remove passenger',
    danger: true,
    toast: `${name} removed from the booking`,
  }),
  expense: () => ({
    title: 'Add an expense',
    body: `<div class="form">${field({ id: 'ex-cat', label: 'Category', type: 'select', value: 'Fuel', options: ['Fuel', 'Tolls', 'Parking', 'Airport fee', 'Other'] })}${field({ id: 'ex-amt', label: 'Amount', req: true, prefix: '$', inputmode: 'decimal', placeholder: '0.00' })}${field({ id: 'ex-note', label: 'Note', full: true })}</div>`,
    submit: 'Add expense',
    toast: 'Expense added. Estimated profit updated.',
  }),
  'upload-terms': () => ({
    title: 'Upload new payment terms',
    intro: 'This creates v1.4. Clients agree to it at their next payment. Agreements to earlier versions stay on record.',
    body: `<div class="form">${field({ id: 'ut-file', label: 'Terms document (PDF)', type: 'file', req: true, full: true })}${field({ id: 'ut-ver', label: 'Version', value: 'v1.4', readonly: true })}${field({ id: 'ut-date', label: 'Effective from', type: 'date', req: true, value: TODAY })}</div>`,
    submit: 'Upload terms',
    toast: 'Terms v1.4 uploaded. Clients agree at their next payment.',
  }),
};
