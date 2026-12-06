// Shells, routing and review controls for the client portal prototype.

let toastTimer = 0;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
}

{
  const slug = (s) => `${s.code.toLowerCase()}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;
  SCREENS.forEach((s) => { s.id = slug(s); });
  const byId = Object.fromEntries(SCREENS.map((s) => [s.id, s]));
  const START = 'c05-client-dashboard';
  const INDEX = 'all-screens';
  // ?clean hides the review bar and prototype-only boxes, for screenshots.
  if (new URLSearchParams(location.search).has('clean')) document.documentElement.classList.add('clean');
  // ?theme=light or ?theme=dark pins the colour scheme, so screenshots don't depend on the OS setting.
  const theme = new URLSearchParams(location.search).get('theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;

  const frame = document.getElementById('frame');
  const stage = document.getElementById('stage');
  const review = document.getElementById('review');
  const NAV = [['home', 'Home', 'home', 'C05'], ['trips', 'Trips', 'suitcase', 'C06'], ['payments', 'Payments', 'card', 'C10'], ['docs', 'Documents', 'file', 'C08']];
  const GROUPS = [
    ['Sign-in', ['C01', 'C02', 'C03', 'C04']],
    ['Home and trips', ['C05', 'C06', 'C07']],
    ['Documents', ['C08', 'C09']],
    ['Payments', ['C10', 'C11', 'C21']],
    ['Checkout, in the order a payer meets it', ['C12', 'C17', 'C18', 'C14', 'C15', 'C16', 'C13', 'C19', 'C20']],
    ['Profile', ['C24']],
    ['Guest, no account', ['C22', 'C23']],
  ];
  const STATE_LABELS = { data: 'Data', late: 'Overdue', loading: 'Loading', empty: 'Empty', error: 'Error', denied: 'No access' };
  const byCode = (code) => SCREENS.find((s) => s.code === code);
  let pendingState = null; // set by links that land on a screen in a given state (the Didit and bank simulators)
  let width = 'desktop';

  const brand = (href) => `<a class="brand" href="${href}"><span class="mark" role="img" aria-label="Ka’Mello Escapes logo"></span><b>Ka’Mello Escapes</b></a>`;
  const footer = () => `<footer class="foot"><div class="foot-in"><span><b>Need help?</b> ${AGENCY.phone} · ${AGENCY.email}</span><span>${AGENCY.hours}</span></div></footer>`;

  function portalShell(screen, html) {
    const link = ([key, label, icon, code]) => `<a href="${go(code)}" aria-current="${screen.nav === key ? 'page' : 'false'}">${ico(icon, 20)}<span>${label}</span></a>`;
    return `<header class="top"><div class="top-in">${brand(go('C05'))}<nav class="tnav" aria-label="Main">${NAV.map(([key, label, , code]) => `<a href="${go(code)}" aria-current="${screen.nav === key ? 'page' : 'false'}">${label}</a>`).join('')}</nav>
      <a class="me" href="${go('C24')}" aria-current="${screen.nav === 'profile' ? 'page' : 'false'}" aria-label="Profile, ${esc(ME.name)}"><span class="av">${initials(ME.name)}</span></a></div></header>
      <main id="view" tabindex="-1">${html}</main>${footer()}
      <nav class="tabbar" aria-label="Main">${[...NAV, ['profile', 'Profile', 'user', 'C24']].map(link).join('')}</nav>`;
  }

  function flowShell(screen, html) {
    // The other payer and the guest have no client account, so their header has no way back into it.
    const outsider = screen.payerSide && PAYS !== 'self';
    const right = outsider
      ? `<span class="secure">${ico('lock', 16)}<span>Paying as ${esc(pay().payer)}</span></span>`
      : `<span class="secure">${ico('lock', 16)}<span>Secure payment</span></span><a class="btn ghost sm" href="${go('C05')}">Cancel</a>`;
    return `<header class="top"><div class="top-in">${outsider ? '<span class="brand"><span class="mark" role="img" aria-label="Ka’Mello Escapes logo"></span><b>Ka’Mello Escapes</b></span>' : brand(go('C05'))}${right}</div></header><main id="view" class="narrow" tabindex="-1">${html}</main>${footer()}`;
  }

  function guestShell(html, label, home = go('C22')) {
    return `<header class="top"><div class="top-in">${brand(home)}<span class="secure">${esc(label)}</span></div></header><main id="view" class="narrow" tabindex="-1">${html}</main>${footer()}`;
  }

  function authShell(html) {
    return `<div class="auth"><div class="auth-art"><img src="logo.jpeg" alt="Ka’Mello Escapes, curated journeys, elevated experiences"><p>Your trips, documents and payments in one place.</p></div><main class="auth-form" id="view" tabindex="-1">${html}</main></div>`;
  }

  function indexHtml() {
    const groups = GROUPS.map(([label, codes]) => card(label, `<ul class="list">${codes.map((code) => {
      const s = byCode(code);
      return `<li><a class="t" href="#${s.id}"><b>${s.code} · ${esc(s.name)}</b><span>${esc(s.desc)}</span></a></li>`;
    }).join('')}</ul>`, { flush: true })).join('');
    const flows = [
      ['Client pays an installment', ['C05', 'C12', 'C17', 'C13', 'C19', 'C20'], 'self'],
      ['Someone else pays for the client', ['C17', 'C18', 'C14', 'C15', 'C16', 'C13', 'C19', 'C20'], 'other'],
      ['Guest books an airport transfer', ['C22', 'C23', 'C14', 'C15', 'C16', 'C13', 'C19', 'C20'], 'guest'],
    ];
    const flowList = `<ul class="list">${flows.map(([name, codes, pays]) => `<li><a class="t" href="#${byCode(codes[0]).id}" data-pays="${pays}"><b>${name}</b><span>${codes.join(' → ')}</span></a></li>`).join('')}</ul>`;
    return `${`<div class="ph"><div><h1>Client and guest screens</h1><p>All ${SCREENS.length} screens from the Handover PRD (C01–C24). Use the bar at the top to switch preview state or phone width. Names, amounts and dates are sample data that match the admin prototype.</p></div></div>`}
      <div class="stackv">${card('Click-through flows', flowList, { flush: true, sub: 'Start at the first screen and follow the buttons.' })}
      <div class="note gold">${ico('eyeoff')}<div><b>Client-safe by design.</b> No screen shows supplier costs, commission, driver pay or profit. Supplier payment statuses are reworded for clients, and staff-only documents never appear.</div></div>
      ${groups}</div>`;
  }

  function reviewHtml(screen) {
    const states = screen.states || (['portal', 'flow'].includes(screen.shell) ? ['data', 'loading', 'empty', 'error', 'denied'] : ['data', 'loading', 'empty', 'error']);
    const options = GROUPS.map(([label, codes]) => `<optgroup label="${esc(label)}">${codes.map((code) => { const s = byCode(code); return `<option value="${s.id}"${s.id === screen.id ? ' selected' : ''}>${s.code} ${esc(s.name)}</option>`; }).join('')}</optgroup>`).join('');
    const stateBar = screen.id === INDEX ? '' : `<label id="st-l">State</label><div class="seg" role="group" aria-labelledby="st-l">${states.map((k) => `<button type="button" data-state="${k}" aria-pressed="${PREVIEW === k}">${STATE_LABELS[k]}</button>`).join('')}</div>`;
    return `<b>Client portal · design review</b><label for="pick">Screen</label><select id="pick"><option value="${INDEX}"${screen.id === INDEX ? ' selected' : ''}>All screens</option>${options}</select>
      ${stateBar}<label id="w-l">Width</label><div class="seg" role="group" aria-labelledby="w-l">${['desktop', 'phone'].map((w) => `<button type="button" data-width="${w}" aria-pressed="${width === w}">${w === 'desktop' ? 'Desktop' : 'Phone'}</button>`).join('')}</div>
      <a class="grow" href="#${INDEX}">All ${SCREENS.length} screens</a>`;
  }

  function render() {
    const id = (location.hash || '').slice(1) || START;
    const isIndex = id === INDEX;
    const screen = isIndex ? { id: INDEX, code: '', name: 'All screens', shell: 'index' } : byId[id] || byId[START];
    const allowed = screen.states || ['data', 'loading', 'empty', 'error', 'denied'];
    if (!allowed.includes(PREVIEW)) PREVIEW = 'data';
    let html = '';
    try {
      html = isIndex ? indexHtml() : screen.render();
    } catch (err) {
      html = `<div class="empty err" role="alert"><h3>This screen failed to render</h3><p>${esc(err.message)}</p></div>`;
      console.error(err);
    }
    const shells = {
      portal: () => portalShell(screen, html),
      flow: () => flowShell(screen, html),
      guest: () => guestShell(html, screen.code === 'C22' ? 'Airport transfers' : 'Transfer quote'),
      auth: () => authShell(html),
      index: () => guestShell(html, 'Design review', `#${INDEX}`),
    };
    frame.innerHTML = shells[screen.shell]();
    review.innerHTML = reviewHtml(screen);
    document.title = `${screen.code ? `${screen.code} ${screen.name}` : 'All screens'} · Ka’Mello Client Portal`;
    if (screen.after && !isIndex) {
      try { screen.after(); } catch (err) { console.error(err); }
    }
  }

  window.addEventListener('hashchange', () => {
    PREVIEW = pendingState || 'data';
    pendingState = null;
    render();
    window.scrollTo(0, 0);
    document.getElementById('view').focus({ preventScroll: true });
  });

  document.addEventListener('click', (e) => {
    const stateBtn = e.target.closest('[data-state]');
    if (stateBtn) { PREVIEW = stateBtn.dataset.state; render(); return; }
    const widthBtn = e.target.closest('[data-width]');
    if (widthBtn) { width = widthBtn.dataset.width; stage.classList.toggle('phone', width === 'phone'); render(); return; }
    const setState = e.target.closest('[data-set-state]');
    if (setState) pendingState = setState.dataset.setState;
    const pays = e.target.closest('[data-pays]');
    if (pays && pays.tagName === 'A') PAYS = pays.dataset.pays;
    const openTrip = e.target.closest('[data-open-trip]');
    if (openTrip) OPEN_TRIP = openTrip.dataset.openTrip;
    const openDoc = e.target.closest('[data-open-doc]');
    if (openDoc) OPEN_DOC = openDoc.dataset.openDoc;
    if (e.target.closest('[data-noop]')) e.preventDefault();
    const t = e.target.closest('[data-toast]');
    if (t && t.tagName !== 'FORM') toast(t.dataset.toast);
  });

  document.addEventListener('change', (e) => {
    if (e.target.id === 'pick') location.hash = e.target.value;
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.dataset.pays) PAYS = form.dataset.pays;
    if (form.dataset.toast) toast(form.dataset.toast);
    if ('done' in form.dataset) {
      const panel = form.nextElementSibling;
      form.hidden = true;
      panel.hidden = false;
      panel.focus();
      return;
    }
    if (form.dataset.next) { location.hash = form.dataset.next; return; }
    if (!form.dataset.toast) toast('Saved (prototype, nothing was sent)');
  });

  render();
}
