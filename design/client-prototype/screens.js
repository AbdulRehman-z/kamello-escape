// Every client and guest screen. Each entry: { code, name, shell, nav?, step?, desc, render(), after?() }.
// shell: auth (sign-in), portal (signed-in client), flow (checkout), guest (public, no account).

const SCREENS = [];
const add = (s) => SCREENS.push(s);
const go = (code) => `#${SCREENS.find((s) => s.code === code).id}`; // ids are set in app.js before the first render

const TRIP = TRIPS[0];
const left = (t) => t.total - t.paid;
const NEXT = PLAN.find((p) => p.paid < p.amount);
const AFTER_NEXT = PLAN.slice(PLAN.indexOf(NEXT) + 1);
const TYPE_ICON = { Flight: 'plane', Hotel: 'bed', Resort: 'bed', Cruise: 'ship', Transport: 'car' };
const paidOn = (plan, trip) => (row) => PAYMENTS.find((p) => p.trip === trip && p.what === row.n);

// Who is paying in the checkout flow. Links and forms set PAYS with data-pays.
const PAY_CONTEXT = {
  self: { payer: ME.name, email: ME.email, amount: NEXT.amount, booking: `${TRIP.title} · ${TRIP.ref}`, what: `${NEXT.n}, due ${fmtDate(NEXT.due)}`, schedule: true },
  other: { payer: PAYER.name, email: PAYER.email, amount: NEXT.amount, booking: `${TRIP.title} · ${TRIP.ref}`, what: `${NEXT.n}, due ${fmtDate(NEXT.due)}`, schedule: true },
  guest: { payer: QUOTE.name, email: QUOTE.email, amount: QUOTE.amount, booking: `Airport transfer · ${QUOTE.id}`, what: `Arrival transfer on ${fmtDate(QUOTE.date)}`, schedule: false },
};
let PAYS = 'self';
const pay = () => PAY_CONTEXT[PAYS];

// Which trip Booking details shows and which file Document preview shows. Links set them with data-open-trip / data-open-doc.
let OPEN_TRIP = TRIP.ref;
let OPEN_DOC = DOCS[0].id;
const isUpcoming = (t) => t.status === 'Pending' || t.status === 'Confirmed';

// ---------- Building blocks ----------
const callBtn = () => `<a class="btn ghost" href="${AGENCY.tel}">${ico('phone')}Call Ka’Mello</a>`;

function head(title, sub = '', actions = '', back = null) {
  const backLink = back ? `<a class="back" href="${go(back[0])}">${ico('left', 16)}${esc(back[1])}</a>` : '';
  return `<div class="ph"><div>${backLink}<h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>${actions ? `<div class="acts">${actions}</div>` : ''}</div>`;
}

function emptyState(icon, title, body, actions = '', isError = false) {
  return `<div class="card"><div class="empty${isError ? ' err' : ''}"${isError ? ' role="alert"' : ''}><div class="ei">${ico(icon, 22)}</div><h3>${esc(title)}</h3><p>${esc(body)}</p>${actions ? `<div class="row">${actions}</div>` : ''}</div></div>`;
}

function skel(kind) {
  const line = (w, h = 14, mt = 0) => `<span class="sk" style="height:${h}px;width:${w};margin-top:${mt}px"></span>`;
  const block = (h) => `<section class="card card-b">${line('40%', 16)}${line('100%', h, 16)}</section>`;
  if (kind === 'home') return `<div class="stackv"><span class="sk" style="height:180px;border-radius:10px"></span><div class="g c21">${block(160)}${block(160)}</div></div>`;
  if (kind === 'form') return `<section class="card card-b"><div class="form">${`<div class="fld">${line('35%')}${line('100%', 44)}</div>`.repeat(4)}</div></section>`;
  if (kind === 'detail') return `<div class="g c21">${block(240)}${block(160)}</div>`;
  return `<section class="card">${Array.from({ length: 4 }, (_, i) => `<div style="padding:16px 24px;${i ? 'border-top:1px solid var(--line)' : ''}">${line('55%')}${line('35%', 12, 8)}</div>`).join('')}</section>`;
}

// area(html, kind, copy): the screen's data region in the selected preview state.
function area(html, kind, copy = {}) {
  if (PREVIEW === 'loading') return `<div aria-busy="true" aria-label="Loading">${skel(kind)}</div>`;
  if (PREVIEW === 'empty') return emptyState(copy.icon || 'file', copy.emptyTitle || 'Nothing here yet', copy.emptyBody || '', copy.emptyAction || '');
  if (PREVIEW === 'error') {
    return emptyState('alert', copy.errorTitle || 'We couldn’t load this page', copy.errorBody || 'The connection dropped or our server didn’t answer. Nothing was changed. Check your signal and try again.', copy.errorAction || btn('Try again', { kind: 'pri', icon: 'refresh', toast: 'Retrying… (prototype)' }) + callBtn(), true);
  }
  if (PREVIEW === 'denied') {
    return emptyState('lock', copy.deniedTitle || 'This page isn’t available to you', copy.deniedBody || 'It belongs to another account, or the link is out of date. Nothing from it is shown here.', btn('Go to home', { kind: 'pri', href: go('C05') }), true);
  }
  return html;
}

function steps(current) {
  const names = PAYS === 'guest' ? ['Quote', 'Verify', 'Agree', 'Pay'] : ['Amount', 'Payer', 'Verify', 'Agree', 'Pay'];
  const at = names.indexOf(current);
  return `<ol class="steps" aria-label="Payment steps">${names.map((n, i) => `<li class="${i < at ? 'done' : ''}"${i === at ? ' aria-current="step"' : ''}><span>${i + 1}. ${n}</span></li>`).join('')}</ol>`;
}

function choice(name, value, { checked = false, title, sub = '', amount = '', more = '' }) {
  return `<div class="choice"><label class="choice-row"><input type="radio" name="${name}" value="${value}"${checked ? ' checked' : ''}><span><b>${esc(title)}</b>${sub ? `<span class="s">${sub}</span>` : ''}</span><span class="amt">${amount}</span></label>${more ? `<div class="more">${more}</div>` : ''}</div>`;
}

function result(icon, tone, title, body, actions = '') {
  const ei = icon === 'spin' ? '<div class="ei"><span class="spin" aria-hidden="true"></span></div>' : `<div class="ei ${tone}">${ico(icon, 26)}</div>`;
  return `<div class="result"${tone === 'bad' ? ' role="alert"' : ''}>${ei}<h1>${esc(title)}</h1><p>${body}</p>${actions ? `<div class="row" style="margin-top:8px">${actions}</div>` : ''}</div>`;
}

const moneyRow = (t) => `<div class="stackv" style="gap:8px"><div class="money"><span><b>${money(t.paid)}</b> paid of ${money(t.total)}</span><span>${left(t) ? `<b>${money(left(t))}</b> left` : 'Paid in full'}</span></div>${progress(t.paid, t.total)}</div>`;

function tripCard(t) {
  const upcoming = isUpcoming(t);
  let money_ = moneyRow(t);
  if (t.status === 'Pending') money_ = '<p class="muted">Your agent is confirming this trip with the suppliers. Your payment plan appears once it’s confirmed.</p>';
  if (t.status === 'Cancelled') money_ = `<p class="muted">Cancelled on ${fmtDate(t.cancelled)}. No payment was taken, so nothing is owed.</p>`;
  const body = `<div class="between" style="align-items:flex-start"><div><h3>${esc(t.title)}</h3><p class="meta">${esc(t.dest)} · ${fmtRange(t.start, t.end)} · ${t.pax} travellers</p></div>${pill(t.status)}</div>
    ${upcoming ? `<span class="count">Departs in ${daysBetween(TODAY, t.start)} days</span>` : ''}${money_}`;
  return `<a class="card trip" href="${go('C07')}" data-open-trip="${t.ref}" data-trip="${upcoming ? 'upcoming' : 'past'}" data-status="${t.status.toLowerCase()}">${body}</a>`;
}

const docRow = (d, withDownload = true) => `<li><span class="ic">${ico('file')}</span><a class="t" href="${go('C09')}" data-open-doc="${d.id}"><b>${esc(d.name)}</b><span>${esc(d.cat)} · ${esc(d.size)} · added ${fmtDate(d.date)}</span></a>${withDownload ? `<div class="r">${btn('Download', { sm: true, icon: 'download', toast: `Downloading ${d.name}. The link works for 5 minutes.` })}</div>` : ''}</li>`;

// ===== Sign-in =====
add({ code: 'C01', name: 'Client login', shell: 'auth', desc: 'Email and password. No sign-up: accounts come from an agent’s invitation.', render() {
  const loading = PREVIEW === 'loading';
  const blank = PREVIEW === 'empty';
  const err = PREVIEW === 'error' ? `<div class="note bad" role="alert">${ico('alert')}<div><b>Email or password is incorrect.</b> 2 tries left before sign-in pauses for 15 minutes.</div></div>` : '';
  return `<div class="auth-card"><div><h1>Sign in to your trips</h1><p class="lead" style="margin-top:8px">See your bookings and documents, and pay online.</p></div>${err}
  <form class="stackv" style="gap:16px" data-next="${go('C05')}">${field({ id: 'l-email', label: 'Email', type: 'email', value: blank ? '' : ME.email, autocomplete: 'username', req: true })}
  <div class="fld"><div class="between"><label for="l-pass">Password <i aria-hidden="true">*</i></label><a href="${go('C03')}" class="muted" style="font-size:13px">Forgot password?</a></div><input class="in${PREVIEW === 'error' ? ' bad' : ''}" id="l-pass" type="password" value="${blank ? '' : 'sample-pass'}" autocomplete="current-password" required${PREVIEW === 'error' ? ' aria-invalid="true"' : ''}></div>
  <button class="btn pri wide" type="submit"${loading ? ' disabled' : ''}>${loading ? 'Signing in…' : 'Sign in'}</button></form>
  <p class="muted" style="font-size:13px">New to Ka’Mello? Your agent sends an invitation email to set up your account. Lost it? Call ${AGENCY.phone}.</p></div>`;
} });

add({ code: 'C02', name: 'Invitation activation', shell: 'auth', desc: 'Opened from the invite email. Checks the single-use link, then the client sets a password.', render() {
  if (PREVIEW === 'loading') return `<div class="auth-card"><div class="row" style="gap:12px"><span class="spin" aria-hidden="true"></span><span>Checking your invitation…</span></div></div>`;
  if (PREVIEW === 'error') {
    return `<div class="auth-card"><div><h1>This invitation can’t be used</h1><p class="lead" style="margin-top:8px">Invitation links expire and work only once. This one has expired or was already used.</p></div>
    <div class="note">${ico('info')}<div>Ask your agent for a new invitation. If you already set a password, <a href="${go('C01')}">sign in</a> instead.</div></div><div class="row">${callBtn()}</div></div>`;
  }
  const blank = PREVIEW === 'empty';
  return `<div class="auth-card"><div><h1>Welcome, ${esc(ME.first)}</h1><p class="lead" style="margin-top:8px">${esc(TRIP.agent)} at Ka’Mello Escapes invited you to see your trips and pay online. Choose a password to finish.</p></div>
  <form class="stackv" style="gap:16px" data-next="${go('C05')}" data-toast="Account ready. Welcome to your trips.">${field({ id: 'a-email', label: 'Email', value: ME.email, readonly: true, hint: 'You’ll sign in with this email.' })}${field({ id: 'a-new', label: 'Password', type: 'password', value: blank ? '' : 'Coral-Serenade-27', autocomplete: 'new-password', req: true })}${field({ id: 'a-confirm', label: 'Confirm password', type: 'password', value: blank ? '' : 'Coral-Serenade-27', autocomplete: 'new-password', req: true })}
  <ul class="rules">${blank ? `<li>${ico('info', 14)}At least 12 characters</li><li>${ico('info', 14)}Both entries match</li>` : `<li class="ok">${ico('check', 14)}At least 12 characters</li><li class="ok">${ico('check', 14)}Both entries match</li>`}</ul>
  ${btn('Create account', { kind: 'pri wide', submit: true })}</form></div>`;
} });

add({ code: 'C03', name: 'Forgot password', shell: 'auth', desc: 'Same reply whether or not the email has an account.', render() {
  const sent = PREVIEW === 'empty';
  return `<div class="auth-card"><a class="back" href="${go('C01')}">${ico('left', 16)}Back to sign in</a><div><h1>Reset your password</h1><p class="lead" style="margin-top:8px">Enter the email you sign in with. We’ll send a reset link that works for 30 minutes.</p></div>
  ${sent ? `<div class="note gold" role="status">${ico('mail')}<div><b>Check your email.</b> If an account exists for ${esc(ME.email)}, a reset link is on its way. It can take a few minutes.</div></div>` : `<form class="stackv" style="gap:16px" data-toast="If an account exists for that email, a reset link is on its way.">${field({ id: 'f-email', label: 'Email', type: 'email', value: ME.email, req: true, error: PREVIEW === 'error' ? 'Enter an email address like name@example.com.' : '' })}${btn(PREVIEW === 'loading' ? 'Sending…' : 'Send reset link', { kind: 'pri wide', submit: true, disabled: PREVIEW === 'loading' })}</form>`}
  <p class="muted" style="font-size:13px">No email after 10 minutes? Check spam, or call ${AGENCY.phone}.</p></div>`;
} });

add({ code: 'C04', name: 'Reset password', shell: 'auth', desc: 'From the reset email. Saving signs the client out on every other device.', render() {
  const err = PREVIEW === 'error';
  const blank = PREVIEW === 'empty';
  return `<div class="auth-card"><div><h1>Choose a new password</h1><p class="lead" style="margin-top:8px">This link works once. After you save, you’ll be signed out on your other devices.</p></div>
  ${err ? `<div class="note bad" role="alert">${ico('alert')}<div><b>This reset link has expired.</b> Links last 30 minutes. <a href="${go('C03')}">Send a new one</a>.</div></div>` : ''}
  <form class="stackv" style="gap:16px" data-next="${go('C01')}" data-toast="Password saved. Sign in with your new password.">${field({ id: 'r-new', label: 'New password', type: 'password', value: blank ? '' : 'Coral-Serenade-27', autocomplete: 'new-password', req: true })}${field({ id: 'r-confirm', label: 'Confirm new password', type: 'password', value: blank ? '' : 'Coral-Serenade-27', autocomplete: 'new-password', req: true })}
  <ul class="rules"><li class="ok">${ico('check', 14)}At least 12 characters</li><li class="ok">${ico('check', 14)}Both entries match</li></ul>
  ${btn(PREVIEW === 'loading' ? 'Saving…' : 'Save password', { kind: 'pri wide', submit: true, disabled: err || PREVIEW === 'loading' })}</form></div>`;
} });

// ===== Home and trips =====
add({ code: 'C05', name: 'Client dashboard', shell: 'portal', nav: 'home', desc: 'What’s due next and the upcoming trip, with Pay now front and centre.', render() {
  const due = `<section class="due" aria-labelledby="due-h"><div><h2 id="due-h">Next payment</h2><div class="big">${money(NEXT.amount)}</div><p>${esc(NEXT.n)} for ${esc(TRIP.title)} · due ${fmtDay(NEXT.due)}, in ${daysBetween(TODAY, NEXT.due)} days</p></div><div class="acts"><a class="btn" href="${go('C12')}" data-pays="self">Pay ${money(NEXT.amount)}</a><a class="btn line" href="${go('C11')}">See payment plan</a></div></section>`;
  const docs = card('Latest documents', `<ul class="list">${DOCS.filter((d) => d.trip === TRIP.ref).slice(0, 3).map((d) => docRow(d, false)).join('')}</ul>`, { flush: true, action: `<a href="${go('C08')}" class="muted">All documents</a>` });
  const agent = card('Questions about your trip?', `<p><b style="font-weight:500">${esc(TRIP.agent)}</b> is your agent.</p><p class="muted" style="margin-top:4px">${AGENCY.phone} · ${AGENCY.email}<br>${AGENCY.hours}</p>`);
  const body = `<div class="stackv">${due}<div class="g c21"><div class="stackv" style="gap:12px"><h2 class="sec-h">Upcoming trips</h2>${TRIPS.filter(isUpcoming).map(tripCard).join('')}</div><div class="stackv">${docs}${agent}</div></div>
    <div class="stackv" style="gap:12px"><h2 class="sec-h">Past trips</h2>${TRIPS.filter((t) => t.status === 'Completed').map(tripCard).join('')}</div></div>`;
  return head(`Good morning, ${ME.first}`, 'Here’s where your trips and payments stand.') + area(body, 'home', {
    icon: 'suitcase', emptyTitle: 'No trips yet', emptyBody: 'When your agent adds a trip, it shows up here with its documents and payment plan. We’ll email you when it’s ready.', emptyAction: callBtn(),
  });
} });

add({ code: 'C06', name: 'My bookings', shell: 'portal', nav: 'trips', desc: 'Only the client’s own trips, with search, an upcoming or past filter and a booking status filter.', render() {
  const statuses = ['All statuses', 'Pending', 'Confirmed', 'Completed', 'Cancelled'];
  // Upcoming trips first, soonest first; then past trips, most recent first.
  const byWhen = [...TRIPS].sort((a, b) => (isUpcoming(b) - isUpcoming(a)) || (isUpcoming(a) ? a.start.localeCompare(b.start) : b.start.localeCompare(a.start)));
  const tools = `<div class="tools"><input class="in" type="search" placeholder="Search by trip, place or reference" aria-label="Search trips" data-trip-search>
    <select class="in" aria-label="Booking status" data-trip-status style="width:auto">${statuses.map((o, i) => `<option value="${i ? o.toLowerCase() : 'all'}">${o}</option>`).join('')}</select>
    <div class="opts" role="radiogroup" aria-label="Show">${['Upcoming', 'Past', 'All'].map((o, i) => `<label class="opt"><input type="radio" name="tf" value="${o.toLowerCase()}"${i === 2 ? ' checked' : ''}><span>${o}</span></label>`).join('')}</div></div>`;
  const list = `${tools}<div class="trips">${byWhen.map(tripCard).join('')}</div><p class="muted" data-nomatch hidden style="padding:24px 0">No trips match. Clear the search, or choose All and All statuses.</p>`;
  return head('My trips', 'Trips your agent has booked for you.') + area(list, 'list', {
    icon: 'suitcase', emptyTitle: 'No trips yet', emptyBody: 'When your agent adds a trip, it appears here. Planning something? Call us and we’ll set it up.', emptyAction: callBtn(),
  });
}, after() {
  const search = document.querySelector('[data-trip-search]');
  if (!search) return;
  const status = document.querySelector('[data-trip-status]');
  const apply = () => {
    const q = search.value.trim().toLowerCase();
    const when = document.querySelector('input[name=tf]:checked').value;
    let shown = 0;
    document.querySelectorAll('[data-trip]').forEach((cardEl) => {
      const hit = (when === 'all' || cardEl.dataset.trip === when)
        && (status.value === 'all' || cardEl.dataset.status === status.value)
        && cardEl.textContent.toLowerCase().includes(q);
      cardEl.hidden = !hit;
      if (hit) shown += 1;
    });
    document.querySelector('[data-nomatch]').hidden = shown > 0;
  };
  search.addEventListener('input', apply);
  status.addEventListener('change', apply);
  document.querySelectorAll('input[name=tf]').forEach((r) => r.addEventListener('change', apply));
} });

add({ code: 'C07', name: 'Booking details', shell: 'portal', nav: 'trips', desc: 'Dates, itinerary, travellers, documents and payment status for any of the client’s trips. No supplier costs.', render() {
  const t = TRIPS.find((x) => x.ref === OPEN_TRIP) || TRIP;
  const detail = TRIP_DETAIL[t.ref];
  const itinerary = `<ul class="list">${detail.items.map((c) => `<li><span class="ic">${ico(TYPE_ICON[c.type])}</span><div class="t"><b>${esc(c.title)}</b><span>${esc(c.detail)} · ${esc(c.dates)}</span><span class="code">${c.ref ? `Confirmation ${esc(c.ref)}` : c.status === 'Cancelled' ? 'Cancelled before booking' : 'No confirmation number yet'}</span></div><div class="r">${pill(c.status, c.status === 'Being arranged' ? 'warn' : '')}</div></li>`).join('')}</ul>`;
  const travellers = `<ul class="list">${detail.people.map((p) => `<li><span class="av">${initials(p.name)}</span><div class="t"><b>${esc(p.name)}</b><span>${p.type}${p.lead ? ' · lead traveller' : ''}</span></div></li>`).join('')}</ul>`;
  const docs = DOCS.filter((d) => d.trip === t.ref);
  const docList = docs.length ? `<ul class="list">${docs.map((d) => docRow(d, false)).join('')}</ul>` : '<p class="muted" style="padding:8px 0 16px">No documents yet. Your agent adds confirmations and vouchers here as suppliers send them.</p>';
  const next = detail.plan.find((p) => p.paid < p.amount);
  let payments;
  let payFoot = '';
  if (t.status === 'Pending') {
    payments = `<dl class="calc"><dt class="tot">Quoted total</dt><dd class="tot">${money(t.total)}</dd></dl><p class="muted" style="margin-top:16px">Nothing to pay yet. Your agent sets up the payment plan once every part of the trip is confirmed.</p>`;
  } else if (t.status === 'Cancelled') {
    payments = `<div class="note bad">${ico('info')}<div><b>Cancelled on ${fmtDate(t.cancelled)}.</b> No payment was taken, so nothing is owed. Questions? Call ${AGENCY.phone}.</div></div>`;
  } else {
    payments = `<dl class="calc"><dt>Trip total</dt><dd>${money(t.total)}</dd><dt>Paid so far</dt><dd>${money(t.paid)}</dd><dt class="tot">Left to pay</dt><dd class="tot">${money(left(t))}</dd></dl>
      ${next ? `<p class="muted" style="margin-top:16px">Next: <b style="color:var(--ink);font-weight:500">${money(next.amount - next.paid)}</b> due ${fmtDay(next.due)}</p>` : '<p class="muted" style="margin-top:16px">Paid in full. Receipts are in Payment history.</p>'}`;
    // Only KE-1048 runs through the checkout prototype; a paid-off trip links to its receipts.
    payFoot = next ? btn('Payment plan', { kind: 'ghost', href: go('C11') }) + btn(`Pay ${money(next.amount - next.paid)}`, { kind: 'pri', href: go('C12'), attrs: ' data-pays="self"' }) : btn('View receipts', { kind: 'ghost', href: go('C21') });
  }
  const body = `<div class="g c21"><div class="stackv">
      ${card('Trip', dl([['Dates', fmtRange(t.start, t.end)], ['Destination', esc(t.dest)], ['Travellers', `${t.pax} adults`], ['Your agent', esc(t.agent)]]))}
      ${card('Itinerary', itinerary, { flush: true, sub: 'Your agent updates each status when the supplier confirms it.' })}
      ${card('Travellers', travellers, { flush: true })}
    </div><div class="stackv">
      ${card('Payments', payments, payFoot ? { foot: payFoot } : {})}
      ${card('Documents', docList, { flush: true })}
    </div></div>`;
  return head(t.title, `${t.ref} · ${esc(t.dest)} · ${pill(t.status)}`, '', ['C06', 'My trips']) + area(body, 'detail', {
    icon: 'suitcase', emptyTitle: 'Your agent is still building this trip', emptyBody: 'Flights, hotels and other parts appear here as they’re booked.',
    deniedTitle: 'We can’t find that trip', deniedBody: 'It isn’t on your account, or the link is old. Check My trips for everything booked for you.',
  });
} });

// ===== Documents =====
add({ code: 'C08', name: 'Travel documents', shell: 'portal', nav: 'docs', desc: 'Only files the agent marked visible, grouped by trip.', render() {
  const groups = TRIPS.map((t) => {
    const docs = DOCS.filter((d) => d.trip === t.ref);
    return docs.length ? card(t.title, `<ul class="list">${docs.map((d) => docRow(d)).join('')}</ul>`, { flush: true, sub: `${t.ref} · ${fmtRange(t.start, t.end)}` }) : '';
  }).join('');
  return head('Travel documents', 'Confirmations, vouchers and itineraries from your agent. Download links last 5 minutes, so open them from here each time.') + area(`<div class="stackv">${groups}</div>`, 'list', {
    icon: 'file', emptyTitle: 'No documents yet', emptyBody: 'Your agent adds confirmations and vouchers here as suppliers send them. We’ll email you when something new arrives.',
  });
} });

add({ code: 'C09', name: 'Document preview', shell: 'portal', nav: 'docs', desc: 'Short-lived private preview with download. An expired link says so and offers a way back.', render() {
  const d = DOCS.find((x) => x.id === OPEN_DOC) || DOCS[0];
  const trip = TRIPS.find((x) => x.ref === d.trip);
  const doc = DOC_PREVIEW[d.id];
  const paper = `<div class="paper" role="img" aria-label="Preview of ${esc(d.name)}"><div class="between"><h2>${esc(doc.heading)}</h2><span>${esc(doc.issuer)}</span></div><hr>
    ${dl(doc.rows.map(([k, v]) => [k, esc(v)]))}<hr>
    <p>${esc(doc.note)}</p></div>`;
  const body = `<div class="stackv"><div class="note">${ico('clock')}<div>This preview is private to you and expires 5 minutes after opening. You can reopen it from Travel documents at any time.</div></div>${paper}</div>`;
  return head(d.name, `${d.cat} · ${d.size} · ${esc(trip.title)}`, btn('Download', { kind: 'pri', icon: 'download', toast: `Downloading ${d.name}` }), ['C08', 'Travel documents']) + area(body, 'detail', {
    errorTitle: 'This preview link has expired', errorBody: 'For your security, links last 5 minutes. Go back to Travel documents and open the file again.', errorAction: btn('Back to documents', { kind: 'pri', href: go('C08') }),
    emptyTitle: 'This file is no longer shared', emptyBody: 'Your agent removed it or replaced it with a newer version. Check Travel documents for the latest files.', emptyAction: btn('Back to documents', { kind: 'pri', href: go('C08') }),
    deniedTitle: 'We can’t find that document', deniedBody: 'It isn’t shared with your account. Check Travel documents for the files your agent has shared.',
  });
} });

// ===== Payments =====
add({ code: 'C10', name: 'My payment plans', shell: 'portal', nav: 'payments', desc: 'One plan per trip: progress, what’s left and the next due date.', render() {
  const planCard = (t, plan) => {
    const next = plan.find((p) => p.paid < p.amount);
    const status = next ? pill('On track', 'ok') : pill('Paid in full', 'ok');
    const nextLine = next ? `<p>Next: <b style="font-weight:600">${money(next.amount - next.paid)}</b> due ${fmtDay(next.due)}</p>` : '<p class="muted">Every payment is in. Nothing more to pay.</p>';
    const foot = next ? btn('View schedule', { kind: 'ghost', href: go('C11') }) + btn(`Pay ${money(next.amount - next.paid)}`, { kind: 'pri', href: go('C12'), attrs: ' data-pays="self"' }) : btn('View receipts', { kind: 'ghost', href: go('C21') });
    return card(t.title, `<div class="stackv" style="gap:16px">${moneyRow(t)}${nextLine}</div>`, { sub: `${t.ref} · ${plan.length} payments`, action: status, foot });
  };
  const waiting = TRIPS.filter((t) => t.status === 'Pending').map((t) => card(t.title, '<p class="muted">Your agent sets up the payment plan once every part of this trip is confirmed. We’ll email you when it’s ready.</p>', { sub: `${t.ref} · quoted ${money(t.total)}`, action: pill('Pending') })).join('');
  const body = `<div class="stackv">${planCard(TRIPS[0], PLAN)}${waiting}${planCard(TRIPS[1], PLAN_0987)}</div>`;
  return head('Payment plans', 'How each trip is being paid off.', btn('Payment history', { icon: 'file', href: go('C21') })) + area(body, 'list', {
    icon: 'card', emptyTitle: 'No payment plans yet', emptyBody: 'Your agent sets up a plan when a trip is booked. It shows every payment and its due date.',
  });
} });

add({ code: 'C11', name: 'Plan details', shell: 'portal', nav: 'payments', states: ['data', 'late', 'loading', 'empty', 'error', 'denied'], desc: 'Every installment with paid, due and upcoming status. The Overdue state shows a partly paid installment that is past its due date.', render() {
  // "late" preview: only $600.00 of installment 1 arrived and its Nov 28 due date has passed.
  const late = PREVIEW === 'late';
  const plan = late
    ? PLAN.map((p) => (p.n === 'Installment 1 of 4' ? { ...p, paid: 60000, status: 'Overdue' } : p.n === 'Installment 2 of 4' ? { ...p, status: 'Upcoming' } : p))
    : PLAN;
  const paidTotal = plan.reduce((sum, p) => sum + p.paid, 0);
  const trip = { ...TRIP, paid: paidTotal };
  const next = plan.find((p) => p.paid < p.amount);
  const nextDue = next.amount - next.paid;
  const found = paidOn(PLAN, TRIP.ref);
  const rows = plan.map((p) => {
    let when = `Due ${fmtDay(p.due)}`;
    if (p.status === 'Paid') when = `Paid ${fmtDate(found(p).at)}`;
    if (p.status === 'Due soon') when = `Due ${fmtDay(p.due)}, in ${daysBetween(TODAY, p.due)} days`;
    if (p.status === 'Overdue') when = `Was due ${fmtDay(p.due)}, ${daysBetween(p.due, TODAY)} days ago · partly paid, ${money(p.paid)} of ${money(p.amount)}`;
    const amount = p.status === 'Overdue' ? `${money(p.amount - p.paid)} left` : money(p.amount);
    return `<li${p === next ? ' class="cur"' : ''}><div class="t"><b>${esc(p.n)}</b><span>${when}</span></div><div class="r"><b class="tab-nums" style="font-weight:600">${amount}</b>${pill(p.status, p.status === 'Due soon' ? 'gold' : '')}</div></li>`;
  }).join('');
  const lateNote = late ? `<div class="note bad" role="status">${ico('alert')}<div><b>${esc(next.n)} is ${daysBetween(next.due, TODAY)} days late.</b> ${money(nextDue)} is still due. Pay it now, or call your agent on ${AGENCY.phone} if you need more time.</div></div>` : '';
  const body = `<div class="stackv">${lateNote}
    <section class="card"><div class="card-b">${moneyRow(trip)}</div><div class="figs"><div><div class="l">Trip total</div><div class="v">${money(trip.total)}</div></div><div><div class="l">Paid</div><div class="v">${money(trip.paid)}</div></div><div><div class="l">Left to pay</div><div class="v">${money(left(trip))}</div></div></div></section>
    ${card('Schedule', `<ul class="list">${rows}</ul>`, { flush: true, sub: '30% deposit, then 4 payments every two weeks' })}
    <div class="note">${ico('info')}<div>Each payment goes to the earliest unpaid installment. Pay more than what’s due and the extra comes off the next one. Need a different date? Call your agent. Only Ka’Mello staff can change the schedule.</div></div></div>`;
  return head('Payment plan', `${TRIP.title} · ${TRIP.ref}`, btn(`Pay ${money(nextDue)}`, { kind: 'pri', href: go('C12'), attrs: ' data-pays="self"' }), ['C10', 'Payment plans']) + area(body, 'list', {
    icon: 'card', emptyTitle: 'No plan for this trip yet', emptyBody: 'Your agent hasn’t set up payments for this trip. Call us if you’d like to start paying.', emptyAction: callBtn(),
    deniedTitle: 'We can’t find that payment plan', deniedBody: 'It isn’t on your account. Check Payment plans for your trips.',
  });
} });

add({ code: 'C21', name: 'Transaction history and receipt', shell: 'portal', nav: 'payments', desc: 'Bank-confirmed payments only, each with a receipt.', render() {
  const rows = PAYMENTS.map((p, i) => `<li${i === 0 ? ' class="cur"' : ''}><button type="button" class="t" data-receipt="${i}" aria-pressed="${i === 0}"><b>${esc(p.what)} · ${esc(p.trip)}</b><span>${fmtStamp(p.at)} · ${esc(p.card)}</span></button><div class="r"><b class="tab-nums" style="font-weight:600">${money(p.amount)}</b>${pill(p.status)}</div></li>`).join('');
  const body = `<div class="g c21"><div class="stackv">${card('Payments', `<ul class="list" data-receipts>${rows}</ul>`, { flush: true, sub: 'Select a payment to see its receipt.' })}
    <div class="note">${ico('info')}<div>A payment shows here once your bank confirms it to us. Card numbers are never stored, only the last 4 digits.</div></div></div>
    <div id="receipt">${receipt(PAYMENTS[0])}</div></div>`;
  return head('Payment history', 'Every payment on your account, newest first.', '', ['C10', 'Payment plans']) + area(body, 'list', {
    icon: 'card', emptyTitle: 'No payments yet', emptyBody: 'Your first payment and its receipt will show here.', emptyAction: btn('Make a payment', { kind: 'pri', href: go('C12'), attrs: ' data-pays="self"' }),
  });
}, after() {
  const list = document.querySelector('[data-receipts]');
  if (!list) return;
  list.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-receipt]');
    if (!pick) return;
    list.querySelectorAll('[data-receipt]').forEach((b) => { b.setAttribute('aria-pressed', String(b === pick)); b.closest('li').classList.toggle('cur', b === pick); });
    document.getElementById('receipt').innerHTML = receipt(PAYMENTS[Number(pick.dataset.receipt)]);
  });
} });

function receipt(p) {
  return card(`Receipt ${p.receipt}`, `<dl class="calc"><dt>Paid to</dt><dd>Ka’Mello Escapes</dd><dt>Date</dt><dd>${fmtStamp(p.at)}</dd><dt>Paid by</dt><dd>${esc(p.payer)}</dd><dt>Card</dt><dd>${esc(p.card)}</dd><dt>Trip</dt><dd>${esc(p.trip)}</dd><dt>For</dt><dd>${esc(p.what)}</dd><dt>Bank reference</dt><dd class="code">${esc(p.ref)}</dd><dt>Left to pay after</dt><dd>${money(p.balanceAfter)}</dd><dt class="tot">Amount paid</dt><dd class="tot">${money(p.amount)}</dd></dl>`, {
    sub: 'Nassau, The Bahamas', foot: btn('Download PDF', { icon: 'download', toast: `Downloading receipt ${p.receipt}` }),
  });
}

// ===== Checkout =====
add({ code: 'C12', name: 'Make payment', shell: 'flow', step: 'Amount', desc: 'Pick the next installment, the full balance or another amount. The server checks it again.', render() {
  const owe = left(TRIP);
  const err = PREVIEW === 'error';
  const other = field({ id: 'p-other', label: 'Amount (USD)', prefix: 'US$', inputmode: 'decimal', value: err ? '4,000.00' : '500.00', hint: err ? '' : `Between $1.00 and ${money(owe)}`, error: err ? `That’s more than you owe. Enter ${money(owe)} or less.` : '' });
  const form = `<form class="stackv" data-next="${go('C17')}"><fieldset><legend>How much do you want to pay?</legend><div class="choices">
    ${choice('amt', 'next', { checked: !err, title: 'Next installment', sub: `${NEXT.n} · due ${fmtDay(NEXT.due)}`, amount: money(NEXT.amount) })}
    ${choice('amt', 'all', { title: 'Full balance', sub: 'Pays off the whole trip', amount: money(owe) })}
    ${choice('amt', 'other', { checked: err, title: 'Another amount', sub: 'Pay part now, or more than one installment', more: other })}
  </div></fieldset>${btn('Continue', { kind: 'pri', submit: true })}</form>`;
  const aside = card('Paying toward', `<p><b style="font-weight:600">${esc(TRIP.title)}</b></p><p class="muted">${TRIP.ref} · ${fmtRange(TRIP.start, TRIP.end)}</p><dl class="calc" style="margin-top:16px"><dt>Currency</dt><dd>US dollars (USD)</dd><dt>Trip total</dt><dd>${money(TRIP.total)}</dd><dt>Paid so far</dt><dd>${money(TRIP.paid)}</dd><dt class="tot">Left to pay</dt><dd class="tot">${money(owe)}</dd></dl>`);
  const body = PREVIEW === 'empty'
    ? emptyState('check', 'Nothing to pay right now', 'Your trips are paid in full. Receipts are in Payment history.', btn('Payment history', { kind: 'pri', href: go('C21') }))
    : PREVIEW === 'error' ? `<div class="flow">${form}${aside}</div>` : area(`<div class="flow">${form}${aside}</div>`, 'form');
  return steps('Amount') + head('Make a payment') + body;
} });

add({ code: 'C17', name: 'Payer selection', shell: 'flow', step: 'Payer', desc: 'The client pays, or sends a secure link to someone else who pays with their own ID check.', render() {
  const otherFields = `${field({ id: 'o-name', label: 'Their full name', value: PAYER.name, autocomplete: 'off' })}${field({ id: 'o-email', label: 'Their email', type: 'email', value: PAYER.email })}
    <div class="note">${ico('info')}<div>They get their own secure link that works only for this payment. They verify their own ID and agree to the payment themselves. Their card details never reach you or Ka’Mello.</div></div>`;
  const form = `<form class="stackv" id="payer-form" data-next="${go('C13')}" data-pays="self"><fieldset><legend>Who is paying?</legend><div class="choices">
    ${choice('payer', 'self', { checked: true, title: 'I’m paying', sub: `${esc(ME.name)} · ID verified ${fmtDate(ME.verified)}` })}
    ${choice('payer', 'other', { title: 'Someone else is paying', sub: 'A family member, friend or employer', more: otherFields })}
  </div></fieldset>${btn('Continue', { kind: 'pri', submit: true, attrs: ' id="payer-go"' })}</form>`;
  const aside = card('Payment', `<dl class="calc"><dt>For</dt><dd>${esc(NEXT.n)}</dd><dt>Trip</dt><dd>${TRIP.ref}</dd><dt class="tot">Amount</dt><dd class="tot">${money(NEXT.amount)}</dd></dl>`, { foot: btn('Change amount', { kind: 'ghost', sm: true, href: go('C12') }) });
  return steps('Payer') + head('Who’s paying?', 'Whoever pays must verify their ID before their first payment.') + area(`<div class="flow">${form}${aside}</div>`, 'form');
}, after() {
  const form = document.getElementById('payer-form');
  if (!form) return;
  form.addEventListener('change', () => {
    const other = form.payer.value === 'other';
    form.dataset.next = other ? go('C18') : go('C13');
    form.dataset.pays = other ? 'other' : 'self';
    if (other) form.dataset.toast = `Secure link sent to ${PAYER.email}. Next: what ${PAYER.first} sees.`;
    else delete form.dataset.toast;
    document.getElementById('payer-go').textContent = other ? 'Send secure link' : 'Continue';
  });
} });

add({ code: 'C18', name: 'Third-party payer verification', shell: 'flow', step: 'Verify', payerSide: true, desc: 'What the other payer sees from their link: only this payment, then their own ID check.', render() {
  PAYS = 'other';
  const body = `<div class="flow"><div class="stackv">
    ${card('Payment request', dl([['Amount', `<b>${money(NEXT.amount)} USD</b>`], ['Toward', `${esc(TRIP.title)} · ${TRIP.ref}`], ['For', esc(NEXT.n)], ['Requested by', esc(ME.name)], ['Link expires', PAYER.expires]]))}
    <div class="note">${ico('lock')}<div>This link shows only this payment, not ${esc(ME.first)}’s account. Before you pay, we confirm your identity with Didit. It takes about 2 minutes.</div></div>
    <div class="row">${btn('Verify my identity', { kind: 'pri', href: go('C14') })}</div></div></div>`;
  return steps('Verify') + head(`${ME.name} asked you to pay ${money(NEXT.amount)}`, `Hi ${esc(PAYER.first)}, this is a secure payment request from Ka’Mello Escapes.`) + area(body, 'form', {
    errorTitle: 'This payment link no longer works', errorBody: `It expired or ${ME.first} cancelled it. Ask ${ME.first} to send a new one. No payment was taken.`, errorAction: callBtn(),
    emptyTitle: 'This payment is already made', emptyBody: `${money(NEXT.amount)} toward ${TRIP.ref} has been paid. There’s nothing more to do.`, icon: 'check',
    deniedTitle: 'This link is for someone else', deniedBody: 'Payment links work only for the person they were sent to. Ask the traveller to send one to your email.',
  });
} });

add({ code: 'C14', name: 'Verification introduction', shell: 'flow', step: 'Verify', payerSide: true, desc: 'What Didit checks, what we keep (the result only) and how long it takes.', render() {
  const needs = `<ul class="list"><li><span class="ic">${ico('user')}</span><div class="t"><b>A government photo ID</b><span>Passport, driver’s licence or national ID card</span></div></li><li><span class="ic">${ico('eye')}</span><div class="t"><b>Your camera</b><span>For a selfie and a short liveness check</span></div></li><li><span class="ic">${ico('clock')}</span><div class="t"><b>About 2 minutes</b><span>On your phone or computer</span></div></li></ul>`;
  const back = PAYS === 'other' ? go('C18') : PAYS === 'guest' ? go('C23') : go('C05');
  const body = `<div class="flow"><div class="stackv">${card('You’ll need', needs, { flush: true })}
    <div class="note gold">${ico('lock')}<div>Didit, our verification partner, runs the check on its own secure page. Ka’Mello gets only the result and a reference number. We never see or keep photos of you or your ID.</div></div>
    <div class="row">${btn('Start verification', { kind: 'pri', href: go('C15') })}${btn('Not now', { kind: 'ghost', href: back })}</div></div></div>`;
  return steps('Verify') + head('Confirm who’s paying', 'Before a first payment, we check the payer’s ID. It protects you and the agency from card fraud.') + area(body, 'form', {
    errorTitle: 'We couldn’t start verification', errorBody: 'Didit didn’t respond. Nothing was saved. Try again in a minute.',
    emptyTitle: 'You’re already verified', emptyBody: 'Your ID was checked before. Continue to the payment.', emptyAction: btn('Continue', { kind: 'pri', href: go('C13') }), icon: 'check',
  });
} });

add({ code: 'C15', name: 'Didit hosted verification', shell: 'flow', step: 'Verify', payerSide: true, states: ['data', 'error'], desc: 'Hand-off to Didit’s own page. We never capture ID images ourselves.', render() {
  if (PREVIEW === 'error') {
    return steps('Verify') + result('alert', 'bad', 'We couldn’t open Didit', 'The verification page didn’t load. Nothing was saved. Check your connection and try again.', btn('Try again', { kind: 'pri', icon: 'refresh', toast: 'Opening Didit… (prototype)' }) + callBtn());
  }
  const sim = (label, state) => `<a class="btn sm" href="${go('C16')}" data-set-state="${state}">${label}</a>`;
  return `${steps('Verify')}<div class="stackv">${result('spin', '', 'Opening Didit’s secure page', 'Follow the steps there. When you finish, Didit sends you back here.', btn('Open Didit again', { kind: 'ghost', toast: 'Opening Didit… (prototype)' }))}
    <div class="protobox proto"><b>Prototype only</b><p>Didit designs and runs this page, so it isn’t drawn here. Pick what Didit sends back:</p><div class="row">${sim('Approved', 'data')}${sim('Still reviewing', 'loading')}${sim('Session expired', 'empty')}${sim('Declined', 'error')}</div></div></div>`;
} });

add({ code: 'C16', name: 'Verification result', shell: 'flow', step: 'Verify', payerSide: true, desc: 'Approved, pending, expired or declined, as confirmed by Didit to our server.', render() {
  const views = {
    data: result('check', 'ok', 'You’re verified', 'Didit confirmed your identity. You won’t need to do this again for future payments.', btn('Continue to payment', { kind: 'pri', href: go('C13') })),
    loading: result('spin', '', 'Checking your result', 'Didit is still reviewing. Most checks finish in under a minute. Some need a person and take up to a few hours. You can close this page. We’ll email you when it’s done.', btn('Check again', { kind: 'pri', icon: 'refresh', toast: 'Still reviewing (prototype)' })),
    empty: result('clock', 'warn', 'Your verification session expired', 'Sessions time out if left unfinished. Nothing was saved. Start again when you’re ready.', btn('Start again', { kind: 'pri', href: go('C14') })),
    error: result('x', 'bad', 'We couldn’t verify your identity', 'Didit couldn’t match your selfie to your ID. Good light and a clear photo of the whole ID usually fix this. You can’t pay until verification passes.', btn('Try again', { kind: 'pri', href: go('C14') }) + callBtn()),
    denied: result('lock', 'bad', 'This verification belongs to someone else', 'Open the link from your own email, or ask the traveller to send you a new one.', btn('Go to home', { kind: 'pri', href: go('C05') })),
  };
  return steps('Verify') + views[PREVIEW];
} });

add({ code: 'C13', name: 'Payment authorization', shell: 'flow', step: 'Agree', payerSide: true, desc: 'Exact amount, terms version and a one-time-payment disclosure. Consent is saved with a timestamp.', render() {
  const c = pay();
  const mismatch = PREVIEW === 'error' ? `<div class="note bad" role="alert">${ico('alert')}<div><b>The amount changed while you were on this page.</b> Check the amount below and agree again. Nothing was charged.</div></div>` : '';
  const later = c.schedule
    ? card('Still due after this', `<ul class="list">${AFTER_NEXT.map((p) => `<li><div class="t"><b>${esc(p.n)}</b><span>Due ${fmtDay(p.due)}</span></div><div class="r tab-nums">${money(p.amount)}</div></li>`).join('')}</ul>`, { flush: true, sub: 'Not charged automatically. You pay each one yourself, and we email a reminder before it’s due.' })
    : '<div class="note">' + ico('info') + '<div>This is a one-time payment. Nothing else will be charged.</div></div>';
  const form = `<form class="stackv" data-next="${go('C19')}">${mismatch}
    ${card('Payment details', dl([['Payer', esc(c.payer)], ['Toward', esc(c.booking)], ['For', esc(c.what)], ['Amount', `<b>${money(c.amount)} USD</b>`], ['Terms', `Travel Booking &amp; Payment Terms v1.3 · <a href="#" data-noop data-toast="The terms open as a PDF in the real app">Read terms</a>`]]))}
    ${later}
    <label class="check"><input type="checkbox" required><span>I authorize Ka’Mello Escapes to charge <b>${money(c.amount)} USD</b> to the card I enter on the next page, for ${esc(c.what)}, under the Travel Booking &amp; Payment Terms v1.3.</span></label>
    <div class="row">${btn('Agree and continue', { kind: 'pri', submit: true })}</div>
    <p class="muted" style="font-size:13px">We save this agreement with the date and time. If the amount or terms change, we’ll ask you again.</p></form>`;
  const body = PREVIEW === 'error' || PREVIEW === 'empty' ? form : area(form, 'form');
  return steps('Agree') + head('Review and agree', 'Check the details. You’ll enter your card on the next page.') + body;
} });

add({ code: 'C19', name: 'Hosted checkout', shell: 'flow', step: 'Pay', payerSide: true, states: ['data', 'error'], desc: 'Hand-off to the gateway’s card page and 3-D Secure. Card numbers never touch our servers.', render() {
  const c = pay();
  if (PREVIEW === 'error') {
    return steps('Pay') + result('alert', 'bad', 'We couldn’t open the payment page', 'Scotiabank didn’t respond. You weren’t charged. Try again in a minute.', btn('Try again', { kind: 'pri', icon: 'refresh', toast: 'Opening payment page… (prototype)' }) + callBtn());
  }
  const sim = (label, state) => `<a class="btn sm" href="${go('C20')}" data-set-state="${state}">${label}</a>`;
  return `${steps('Pay')}<div class="stackv">${result('spin', '', 'Taking you to Scotiabank’s secure payment page', 'Enter your card there. Your bank may text you a code to confirm it’s you. Ka’Mello never sees your card number.')}
    ${card('', `<dl class="calc"><dt>Pay to</dt><dd>Ka’Mello Escapes</dd><dt>For</dt><dd>${esc(c.what)}</dd><dt class="tot">Amount</dt><dd class="tot">${money(c.amount)} USD</dd></dl>`)}
    <div class="protobox proto"><b>Prototype only</b><p>Scotiabank runs the card page. Pick what happens next:</p><div class="row">${sim('Bank confirms payment', 'data')}${sim('Bank still processing', 'loading')}${sim('Card declined', 'error')}${sim('Payer leaves the page', 'empty')}</div></div></div>`;
} });

add({ code: 'C20', name: 'Payment result', shell: 'flow', step: 'Pay', payerSide: true, desc: 'Success only after the bank confirms to our server. Pending, failed and abandoned each say what happened.', render() {
  const c = pay();
  const next = AFTER_NEXT[0];
  const doneActions = {
    self: btn('View receipt', { kind: 'pri', href: go('C21') }) + btn('Back to home', { kind: 'ghost', href: go('C05') }),
    other: btn('Download receipt', { kind: 'pri', icon: 'download', toast: 'Downloading receipt R-2026-0431' }),
    guest: btn('Download receipt', { kind: 'pri', icon: 'download', toast: 'Downloading receipt R-2026-0431' }),
  }[PAYS];
  const doneNote = { self: '', other: `<p class="muted">You can close this page. ${esc(ME.first)} sees the payment in their account.</p>`, guest: '<p class="muted">We’ll email your driver’s name and phone number before pickup.</p>' }[PAYS];
  const summary = c.schedule
    ? `<dt>Left to pay</dt><dd>${money(left(TRIP) - c.amount)}</dd><dt>Next payment</dt><dd>${money(next.amount)} on ${fmtDate(next.due)}</dd>`
    : '';
  const views = {
    data: `${result('check', 'ok', 'Payment received', `Scotiabank confirmed ${money(c.amount)} at 9:14 AM. A receipt is on its way to ${esc(c.email)}.`)}
      ${card('', `<dl class="calc"><dt>Receipt</dt><dd>R-2026-0431</dd><dt>Bank reference</dt><dd class="code">SB-9T4M2Q</dd>${summary}<dt class="tot">Amount paid</dt><dd class="tot">${money(c.amount)}</dd></dl>`)}
      <div class="row">${doneActions}</div>${doneNote}`,
    loading: result('spin', '', 'Waiting for your bank to confirm', `Your payment is processing. We mark it paid only after Scotiabank confirms it to us directly, usually within a minute. <b>Please don’t pay again.</b> We’ll email your receipt once it’s confirmed.`, btn('Check again', { kind: 'pri', icon: 'refresh', toast: 'Still processing (prototype)' }) + (PAYS === 'self' ? btn('Back to home', { kind: 'ghost', href: go('C05') }) : '')),
    error: result('x', 'bad', 'Payment didn’t go through', 'Your bank declined the card. No money was taken. Try again, or use a different card.', btn('Try again', { kind: 'pri', href: go('C19') }) + callBtn()),
    empty: result('clock', 'warn', 'Payment not finished', 'You left the payment page before finishing. You weren’t charged.', btn('Return to payment', { kind: 'pri', href: go('C19') }) + (PAYS === 'self' ? btn('Back to home', { kind: 'ghost', href: go('C05') }) : '')),
    denied: result('lock', 'bad', 'This payment belongs to another account', 'Nothing about it is shown here. Sign in with the account that made the payment.', btn('Go to home', { kind: 'pri', href: go('C05') })),
  };
  return `${steps('Pay')}<div class="stackv">${views[PREVIEW]}</div>`;
} });

// ===== Profile =====
add({ code: 'C24', name: 'Profile', shell: 'portal', nav: 'profile', desc: 'Edit phone and address, change password, sign out. Name and email go through the agent.', render() {
  const err = PREVIEW === 'error';
  const contact = card('Contact details', `<div class="form">${field({ id: 'pr-name', label: 'Full name', value: ME.name, readonly: true, hint: 'Must match your travel documents. Ask your agent to change it.' })}${field({ id: 'pr-email', label: 'Email', value: ME.email, readonly: true, hint: 'You sign in with this. Ask your agent to change it.' })}${field({ id: 'pr-phone', label: 'Phone', type: 'tel', value: err ? '555 0142' : ME.phone, autocomplete: 'tel', error: err ? 'Include the country code, like +1 242 555 0142.' : '', hint: err ? '' : 'For WhatsApp messages from your agent.' })}${field({ id: 'pr-addr', label: 'Address', value: ME.address, autocomplete: 'street-address' })}</div>`, { foot: btn('Save changes', { kind: 'pri', toast: 'Contact details saved (prototype)' }) });
  const password = card('Change password', `<div class="form">${field({ id: 'pw-cur', label: 'Current password', type: 'password', value: '', autocomplete: 'current-password', full: true })}${field({ id: 'pw-new', label: 'New password', type: 'password', value: '', autocomplete: 'new-password', hint: 'At least 12 characters' })}${field({ id: 'pw-confirm', label: 'Confirm new password', type: 'password', value: '', autocomplete: 'new-password' })}</div>`, { foot: btn('Update password', { kind: 'pri', toast: 'Password updated. Other devices were signed out (prototype)' }) });
  const side = `${card('Identity', `<p>${pill('Approved')}</p><p class="muted" style="margin-top:8px">Verified by Didit on ${fmtDate(ME.verified)}. You won’t be asked again unless your details change.</p>`)}
    ${card('Sign out', '<p class="muted">You’re signed in on this device.</p>', { foot: btn('Sign out everywhere else', { kind: 'ghost', toast: 'Signed out on all other devices (prototype)' }) + btn('Sign out', { href: go('C01') }) })}
    ${card('Your agent', `<p><b style="font-weight:500">${esc(TRIP.agent)}</b></p><p class="muted">${AGENCY.phone}<br>${AGENCY.email}</p>`)}`;
  return head('Profile') + area(`<div class="g c21"><div class="stackv">${contact}${password}</div><div class="stackv">${side}</div></div>`, 'form', {
    icon: 'user', emptyTitle: 'Your profile is empty', emptyBody: 'Your agent hasn’t added your contact details yet. Call us to complete them.', emptyAction: callBtn(),
  });
} });

// ===== Guest =====
add({ code: 'C22', name: 'Guest transport request', shell: 'guest', desc: 'Public form for airport transfers. No account, no payment until a quote is accepted.', render() {
  const blank = PREVIEW === 'empty';
  const err = PREVIEW === 'error';
  const v = (value) => (blank ? '' : value);
  const kind = ['Arrival', 'Departure', 'Round trip'];
  const form = `<form class="stackv" data-done>
    ${card('', `<fieldset><legend>Your details</legend><div class="form">${field({ id: 'g-name', label: 'Full name', value: v('Grace Albury'), req: true, autocomplete: 'name' })}${field({ id: 'g-email', label: 'Email', type: 'email', value: err ? 'grace.albury@' : v('grace.albury@example.com'), req: true, autocomplete: 'email', error: err ? 'Enter an email like name@example.com. We send your quote there.' : '' })}${field({ id: 'g-phone', label: 'Phone or WhatsApp', type: 'tel', value: v('+1 305 555 0187'), autocomplete: 'tel', hint: 'Include the country code' })}</div></fieldset>`)}
    ${card('', `<fieldset><legend>Your trip</legend><div class="form">${field({ id: 'g-kind', label: 'Transfer', type: 'radio', options: kind, value: blank ? 'Arrival' : 'Round trip', full: true })}${field({ id: 'g-flight', label: 'Arrival flight', value: v('CB 214 from Miami'), req: true, placeholder: 'e.g. CB 214 from Miami' })}${field({ id: 'g-date', label: 'Arrival date', type: 'date', value: err ? '2026-11-30' : v('2026-12-18'), req: true, error: err ? 'Pick today or a later date.' : '' })}${field({ id: 'g-time', label: 'Landing time', type: 'time', value: v('14:10'), req: true, hint: 'Nassau time' })}</div>
      <div class="form" data-return style="margin-top:20px">${field({ id: 'g-rflight', label: 'Return flight', value: v('CB 219 to Miami') })}${field({ id: 'g-rdate', label: 'Return date', type: 'date', value: v('2026-12-23') })}${field({ id: 'g-rtime', label: 'Departure time', type: 'time', value: v('16:40'), hint: 'We pick you up about 3 hours before' })}</div></fieldset>`)}
    ${card('', `<fieldset><legend>Where and who</legend><div class="form">${field({ id: 'g-pick', label: 'Pickup', value: v('Lynden Pindling International Airport'), req: true })}${field({ id: 'g-drop', label: 'Drop-off', value: v('Westwind Villas, Cable Beach'), req: true })}${field({ id: 'g-pax', label: 'Passengers', type: 'number', value: v('4'), inputmode: 'numeric', req: true })}${field({ id: 'g-bags', label: 'Bags', type: 'number', value: v('6'), inputmode: 'numeric' })}${field({ id: 'g-notes', label: 'Anything else?', type: 'textarea', value: v('One child seat, please.'), full: true, placeholder: 'Child seats, wheelchair, extra stops' })}</div></fieldset>`)}
    <div class="note">${ico('info')}<div>No payment now. We email you a quote, usually within a few hours during business hours (${AGENCY.hours}). You pay only if you accept it.</div></div>
    <div class="row">${btn(PREVIEW === 'loading' ? 'Sending…' : 'Send request', { kind: 'pri', submit: true, disabled: PREVIEW === 'loading' })}</div></form>
    <div data-done-panel hidden tabindex="-1">${result('check', 'ok', 'Request sent', `Your reference is <b>TR-0231</b>. We’ll email a quote to grace.albury@example.com. Questions in the meantime? Call ${AGENCY.phone}.`, `<a class="btn proto" href="${go('C23')}">Prototype: open the quote email link</a>`)}</div>`;
  return head('Book an airport transfer', 'Private car between Nassau’s airport and your hotel, villa or cruise port.') + form;
}, after() {
  const ret = document.querySelector('[data-return]');
  if (!ret) return;
  const sync = () => { ret.hidden = document.querySelector('input[name=g-kind]:checked').value !== 'Round trip'; };
  document.querySelectorAll('input[name=g-kind]').forEach((r) => r.addEventListener('change', sync));
  sync();
} });

add({ code: 'C23', name: 'Transport quote and payment', shell: 'guest', desc: 'Opened from the quote email. Accept, then the same verify, agree and pay steps as clients.', render() {
  const q = QUOTE;
  const body = `<div class="g c21"><div class="stackv">
      ${card('Your transfer', dl([['Type', q.kind], ['Date', `${fmtDay(q.date)}, lands ${q.time}`], ['Flight', esc(q.flight)], ['From', esc(q.from)], ['To', esc(q.to)], ['Passengers', `${q.pax} · ${q.bags} bags`]]))}
      <div class="note">${ico('info')}<div>To pay, you verify your ID once (about 2 minutes), agree to the payment, then enter your card on Scotiabank’s secure page.</div></div>
    </div><div class="stackv">
      ${card('Price', `<dl class="calc"><dt>Private car, ${q.kind.toLowerCase()}</dt><dd>${money(q.amount)}</dd><dt class="tot">Total</dt><dd class="tot">${money(q.amount)} USD</dd></dl><p class="muted" style="margin-top:12px;font-size:13px">Valid until ${q.expires}</p>`, { foot: btn('Decline', { kind: 'ghost', toast: 'Quote declined. We’ve let the Ka’Mello team know.' }) + btn(`Accept and pay ${money(q.amount)}`, { kind: 'pri', href: go('C14'), attrs: ' data-pays="guest"' }) })}
    </div></div>`;
  return head(`Your transfer quote, ${q.id}`, `For ${esc(q.name)} · sent by Ka’Mello Escapes`) + area(body, 'detail', {
    errorTitle: 'This quote has expired', errorBody: `It was valid until ${q.expires}. Send a new request and we’ll quote again, or call us.`, errorAction: btn('Request a new quote', { kind: 'pri', href: go('C22') }) + callBtn(),
    icon: 'check', emptyTitle: 'This transfer is booked and paid', emptyBody: `You paid ${money(q.amount)} on Dec 2. We’ll email your driver’s name and phone number before pickup.`,
  });
} });
