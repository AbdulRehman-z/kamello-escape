// Shell, routing and page interactions.
{
  const MODULES = [
    { key: 'overview', label: 'Dashboard', crumb: 'Overview', icon: 'home' },
    { key: 'clients', label: 'Clients', icon: 'users' },
    { key: 'bookings', label: 'Bookings', icon: 'suitcase' },
    { key: 'suppliers', label: 'Suppliers', icon: 'building' },
    { key: 'commission', label: 'Commission', icon: 'percent' },
    { key: 'transport', label: 'Transportation', icon: 'car', count: 1 },
    { key: 'payments', label: 'Payments', icon: 'card', count: OVERDUE.length },
    { key: 'verification', label: 'Verification and risk', icon: 'shield', count: 2 },
    { key: 'reports', label: 'Reports', icon: 'chart' },
    { key: 'settings', label: 'Settings', icon: 'gear' },
  ];
  const slug = (s) => `${s.code.toLowerCase()}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;
  SCREENS.forEach((s) => { s.id = slug(s); });
  const byId = Object.fromEntries(SCREENS.map((s) => [s.id, s]));
  const START = 'a05-dashboard';
  // ?clean hides the review tools (screen codes, preview states, design review links) for client screenshots.
  if (new URLSearchParams(location.search).has('clean')) document.documentElement.classList.add('clean');
  const INDEX = 'all-screens';
  const app = document.getElementById('app');
  const authRoot = document.getElementById('authroot');
  const view = document.getElementById('view');

  function sideHtml(mod) {
    const link = (m) => {
      const first = SCREENS.find((s) => s.mod === m.key);
      const count = m.count ? `<span class="cnt">${m.count}</span>` : '';
      return `<a href="#${first.id}" aria-current="${m.key === mod ? 'page' : 'false'}">${ico(m.icon)}<span>${esc(m.label)}</span>${count}</a>`;
    };
    return `<a class="brand" href="#${START}"><span class="mark" role="img" aria-label="Ka’Mello Escapes logo"></span><div><b>Ka’Mello Escapes</b><span>Operations</span></div></a>
      <nav class="nav">${MODULES.map(link).join('')}</nav>
      <div class="nav-h proto">Design review</div>
      <nav class="nav proto"><a href="#a01-admin-login" aria-current="${mod === 'auth' ? 'page' : 'false'}">${ico('lock')}<span>Sign-in screens</span></a><a href="#${INDEX}" aria-current="${mod === 'index' ? 'page' : 'false'}">${ico('grid')}<span>All 52 screens</span></a></nav>
      <div class="side-foot"><span class="av">SK</span><div><b>Simone Knowles</b><span>Privileged admin</span></div></div>`;
  }

  function topHtml(screen) {
    const mod = MODULES.find((m) => m.key === screen.mod);
    const states = [['data', 'Data'], ['loading', 'Loading'], ['empty', 'Empty'], ['error', 'Error']];
    return `<div class="crumb">${mod ? esc(mod.crumb || mod.label) : 'Design review'} ${ico('chevron', 14)} <b>${esc(screen.name)}</b> <span class="sample">· ${esc(screen.code || '')}</span></div>
      <label class="gsearch">${ico('search', 16)}<span class="sr">Search everything</span><input type="search" placeholder="Search clients, bookings, references"><kbd>/</kbd></label>
      <div class="statebox"><label id="state-l">Preview state</label><div class="seg" role="group" aria-labelledby="state-l">${states.map(([k, l]) => `<button type="button" data-state="${k}" aria-pressed="${PREVIEW === k}">${l}</button>`).join('')}</div></div>
      <a class="iconbtn" href="#a06-notifications" aria-label="Notifications, 4 unread">${ico('bell')}<span class="dotn"></span></a>`;
  }

  function subHtml(screen) {
    return SCREENS.filter((s) => s.mod === screen.mod).map((s) => `<a href="#${s.id}" aria-current="${s.id === screen.id ? 'page' : 'false'}"><small>${s.code}</small>${esc(s.name)}</a>`).join('');
  }

  function indexHtml() {
    const groups = [...MODULES, { key: 'auth', label: 'Sign-in' }];
    const rows = groups.map((m) => {
      const list = SCREENS.filter((s) => s.mod === m.key);
      return `<tr><th scope="row" style="vertical-align:top;padding-top:16px;width:220px;color:var(--ink);font-size:14px;font-weight:600">${esc(m.label)}<span class="s" style="font-weight:400">${list.length} ${list.length === 1 ? 'screen' : 'screens'}</span></th><td style="padding:12px 24px"><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:4px 24px">${list.map((s) => `<a href="#${s.id}" style="display:flex;gap:12px;padding:6px 0;text-decoration:none"><span class="muted tab-nums" style="width:32px">${s.code}</span><span style="font-weight:500">${esc(s.name)}</span></a>`).join('')}</div></td></tr>`;
    }).join('');
    return `${pageHead('Phase 1 admin screens', `All ${SCREENS.length} screens from the Handover PRD (A01–A52). Use “Preview state” at the top to see each screen loading, empty and failing. Names, amounts and dates are sample data.`)}
      <section class="card"><div class="tw"><table><tbody>${rows}</tbody></table></div></section>
      <div class="g c3" style="margin-top:24px">
        ${card('Colour', `<div class="row" style="gap:12px">${[['Ink', 'var(--ink)'], ['Ivory', 'var(--bg)'], ['Gold', 'var(--gold)'], ['Gold text', 'var(--gold-ink)'], ['Sidebar', 'var(--side)']].map(([n, c]) => `<span style="display:flex;flex-direction:column;gap:6px;align-items:center;font-size:13px"><i style="width:44px;height:44px;border-radius:8px;background:${c};border:1px solid var(--line)"></i>${n}</span>`).join('')}</div><p class="muted" style="margin-top:16px">Gold comes from the KE monogram and is the only accent. Status colours are muted so money stays the focus.</p>`)}
        ${card('Type', `<div style="display:flex;flex-direction:column;gap:6px"><span style="font-size:30px;font-weight:600;letter-spacing:-.02em;line-height:1.1">Geist 30</span><span style="font-size:22px;font-weight:600">Geist 22 figures</span><span style="font-size:16px">Geist 16 body and inputs</span><span style="font-size:14px">Geist 14 tables and labels</span><span style="font-size:13px" class="muted">Geist 13 captions</span></div>`)}
        ${card('States', `<div class="stackv" style="gap:12px">${['Data', 'Loading', 'Empty', 'Error'].map((s) => `<div class="between"><span>${s}</span><span class="muted">${{ Data: 'Realistic content', Loading: 'Skeletons, never a blank page', Empty: 'What’s missing and what to do', Error: 'Plain reason and a retry' }[s]}</span></div>`).join('')}</div>`)}
      </div>`;
  }

  let toastTimer = 0;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function render() {
    stopObservers();
    const id = (location.hash || '').slice(1) || START;
    const isIndex = id === INDEX;
    const screen = isIndex ? { id: INDEX, code: '', name: 'All screens', mod: 'index' } : byId[id] || byId[START];
    document.getElementById('side').innerHTML = sideHtml(screen.mod);
    let html = '';
    try {
      html = isIndex ? indexHtml() : screen.render();
    } catch (err) {
      html = `<div class="empty err" role="alert"><div class="ei">${ico('alert', 22)}</div><h3>This screen failed to render</h3><p>${esc(err.message)}</p></div>`;
      console.error(err);
    }
    if (screen.mod === 'auth') {
      app.hidden = true;
      authRoot.innerHTML = `<nav class="authnav" aria-label="Sign-in screens">${SCREENS.filter((s) => s.mod === 'auth').map((s) => `<a href="#${s.id}" aria-current="${s.id === screen.id ? 'page' : 'false'}">${s.code} ${esc(s.name)}</a>`).join('')}<a href="#${START}">Exit</a></nav>
        <div class="auth"><div class="auth-art"><img src="logo.jpeg" alt="Ka’Mello Escapes, curated journeys, elevated experiences"><p>Staff access only · sessions end after 30 minutes without activity</p></div><div class="auth-form">${html}</div></div>`;
      document.getElementById('top').innerHTML = '';
    } else {
      app.hidden = false;
      authRoot.innerHTML = '';
      document.getElementById('top').innerHTML = topHtml(screen);
      document.getElementById('sub').innerHTML = isIndex ? '' : subHtml(screen);
      document.getElementById('sub').hidden = isIndex;
      view.innerHTML = html;
    }
    document.title = `${screen.code ? `${screen.code} ${screen.name}` : 'All screens'} · Ka’Mello Admin Screens`;
    if (screen.after && !isIndex) {
      try { screen.after(); } catch (err) { console.error(err); }
    }
    initChips();
    const current = document.querySelector('.sub a[aria-current=page]');
    if (current) current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  window.addEventListener('hashchange', () => { closeMenu(false); render(); window.scrollTo(0, 0); view.focus({ preventScroll: true }); });

  // ---------- Table filters: the search box and filter chips work together ----------
  // Date and other non-column chips have fixed choices; they change the label but the sample rows stay.
  const DATE_CHIPS = ['Date', 'Travel dates', 'Service date', 'Expected'];
  const CHIP_PRESETS = {
    Status: ['Active', 'Archived', 'All'],
    Type: ['All', 'Deposit', 'Installment', 'Transport', 'Refund'],
    Role: ['All', 'Client', 'Third-party payer'],
    'Terms version': ['All', 'v1.3', 'v1.2'],
    Date: ['Last 7 days', 'Last 30 days', 'Last 90 days', 'All time'],
    'Travel dates': ['Any', 'Next 30 days', 'Next 90 days', 'Past trips'],
    'Service date': ['Next 7 days', 'Next 30 days', 'Any'],
    Expected: ['Any month', 'December 2026', 'January to March 2027', 'April to June 2027'],
  };
  const chipLabel = (chip) => chip.childNodes[0].textContent.trim();
  const cellText = (row, col) => (row.cells[col]?.textContent || '').trim();
  const dataRows = (table) => [...table.tBodies[0].rows].filter((r) => !r.classList.contains('nomatch'));

  function applyRowFilters(table) {
    const input = document.querySelector(`[data-search="${table.id}"]`);
    const q = input ? input.value.trim().toLowerCase() : '';
    const active = [...document.querySelectorAll(`.chip[data-for="${table.id}"]`)].filter((c) => c.dataset.value);
    let shown = 0;
    dataRows(table).forEach((r) => {
      const hit = (!q || r.textContent.toLowerCase().includes(q)) && active.every((c) => cellText(r, Number(c.dataset.col)) === c.dataset.value);
      r.hidden = !hit;
      if (hit) shown += 1;
    });
    const none = table.querySelector('.nomatch');
    none.hidden = shown > 0;
    none.cells[0].textContent = active.length ? 'No rows match the search and filters. Set a filter back to All or clear the search.' : 'No rows match your search. Check the spelling or clear the search.';
  }

  function chipOptions(chip) {
    if (chip.dataset.options) return chip.dataset.options.split('|');
    if (chip.dataset.col) {
      const table = document.getElementById(chip.dataset.for);
      const values = dataRows(table).map((r) => cellText(r, Number(chip.dataset.col))).filter(Boolean);
      return [chip.dataset.allLabel, ...[...new Set(values)].sort()];
    }
    return CHIP_PRESETS[chipLabel(chip)] || [];
  }

  // Links each table chip to the column with the same heading, and applies chips that start switched on.
  function initChips() {
    const touched = new Set();
    document.querySelectorAll('.chip').forEach((chip) => {
      chip.setAttribute('aria-haspopup', 'menu');
      chip.setAttribute('aria-expanded', 'false');
      const table = chip.dataset.for && document.getElementById(chip.dataset.for);
      if (!table || DATE_CHIPS.includes(chipLabel(chip))) return;
      const col = [...table.tHead.rows[0].cells].findIndex((th) => th.textContent.trim().toLowerCase() === chipLabel(chip).toLowerCase());
      if (col < 0) return;
      const current = chip.querySelector('span').textContent;
      chip.dataset.col = col;
      chip.dataset.allLabel = /^(All|Any)/.test(current) ? current : 'All';
      if (current !== chip.dataset.allLabel && chipOptions(chip).includes(current)) chip.dataset.value = current;
      else if (current !== chip.dataset.allLabel) { chip.querySelector('span').textContent = chip.dataset.allLabel; chip.classList.remove('on'); }
      touched.add(table);
    });
    touched.forEach(applyRowFilters);
  }

  let menu = null;
  function closeMenu(refocus) {
    if (!menu) return;
    const chip = menu.chip;
    menu.remove();
    menu = null;
    chip.setAttribute('aria-expanded', 'false');
    if (refocus) chip.focus();
  }
  function openMenu(chip) {
    const current = chip.querySelector('span').textContent;
    menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', chipLabel(chip));
    menu.innerHTML = chipOptions(chip).map((o) => `<button type="button" role="menuitemradio" aria-checked="${o === current}" data-pick="${esc(o)}">${esc(o)}${o === current ? ico('check', 16) : ''}</button>`).join('');
    menu.chip = chip;
    document.body.append(menu);
    const r = chip.getBoundingClientRect();
    menu.style.top = `${r.bottom + window.scrollY + 4}px`;
    menu.style.left = `${Math.max(16, Math.min(r.left, window.innerWidth - menu.offsetWidth - 16)) + window.scrollX}px`;
    chip.setAttribute('aria-expanded', 'true');
    (menu.querySelector('[aria-checked=true]') || menu.firstElementChild).focus();
  }
  function choose(chip, value) {
    chip.querySelector('span').textContent = value;
    if (chip.dataset.col) {
      chip.dataset.value = value === chip.dataset.allLabel ? '' : value;
      chip.classList.toggle('on', Boolean(chip.dataset.value));
      applyRowFilters(document.getElementById(chip.dataset.for));
      return;
    }
    chip.classList.toggle('on', value !== chipOptions(chip)[0]);
    resetExport(chip);
    toast(`${chipLabel(chip)}: ${value}. The sample rows don’t change in this prototype.`);
  }

  // ---------- Report exports: a server job, so the button walks through preparing → ready → download ----------
  function startExport(button) {
    if (button.dataset.ready) { toast(`Downloaded ${button.dataset.export}`); return; }
    button.disabled = true;
    button.dataset.idle = button.innerHTML;
    button.textContent = 'Preparing export…';
    setTimeout(() => {
      if (!document.contains(button)) return;
      button.disabled = false;
      button.dataset.ready = '1';
      button.classList.add('pri');
      button.innerHTML = `${ico('download', 18)}Download .xlsx`;
      toast('Export ready. Select Download to save it.');
    }, 1500);
  }
  // A ready export no longer matches once a filter changes, so the button goes back to Export.
  function resetExport(chip) {
    const button = chip.closest('[role=tabpanel]')?.querySelector('[data-export][data-ready]');
    if (!button) return;
    delete button.dataset.ready;
    button.classList.remove('pri');
    button.innerHTML = button.dataset.idle;
  }

  // ---------- Dialogs: short forms and confirmations (DIALOGS lives in screens.js) ----------
  const dlg = document.getElementById('dlg');
  let dialogOpener = null;
  function openDialog(opener) {
    const d = DIALOGS[opener.dataset.dialog](opener.dataset.arg);
    dlg.innerHTML = `<form method="dialog"><div class="dlg-h"><h2 id="dlg-title">${esc(d.title)}</h2><button type="submit" value="cancel" formnovalidate class="iconbtn" aria-label="Close">${ico('x')}</button></div><div class="dlg-b">${d.intro ? `<p>${esc(d.intro)}</p>` : ''}${d.body}</div><div class="dlg-f"><button type="submit" value="cancel" formnovalidate class="btn ghost">Cancel</button><button type="submit" value="ok" class="btn ${d.danger ? 'dan solid' : 'pri'}">${esc(d.submit)}</button></div></form>`;
    dlg.dataset.toast = d.toast;
    dlg.returnValue = '';
    dialogOpener = opener;
    dlg.showModal();
    const first = dlg.querySelector('.dlg-b .in, .dlg-b input');
    if (first) first.focus();
  }
  dlg.addEventListener('close', () => {
    if (dlg.returnValue === 'ok') toast(dlg.dataset.toast);
    if (dialogOpener && document.contains(dialogOpener)) dialogOpener.focus();
  });

  document.addEventListener('click', (e) => {
    const stateBtn = e.target.closest('[data-state]');
    if (stateBtn) { PREVIEW = stateBtn.dataset.state; render(); return; }
    const tab = e.target.closest('[data-tab]');
    if (tab) { selectTab(tab); return; }
    const pick = e.target.closest('[data-pick]');
    if (pick) { const chip = menu.chip; choose(chip, pick.dataset.pick); closeMenu(true); return; }
    const chip = e.target.closest('.chip');
    if (menu && !e.target.closest('.menu')) {
      const same = chip === menu.chip;
      closeMenu(false);
      if (same) return;
    }
    if (chip) { openMenu(chip); return; }
    const exp = e.target.closest('[data-export]');
    if (exp) { startExport(exp); return; }
    const opener = e.target.closest('[data-dialog]');
    if (opener) { openDialog(opener); return; }
    const focusBtn = e.target.closest('[data-focus]');
    if (focusBtn) {
      const target = document.getElementById(focusBtn.dataset.focus);
      target.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
      return;
    }
    const page = e.target.closest('.pager button');
    if (page) {
      page.parentElement.querySelectorAll('button').forEach((b) => b.setAttribute('aria-current', String(b === page)));
      toast(`Page ${page.textContent} loads from the server in the real app. The prototype has one page of sample rows.`);
      return;
    }
    const noop = e.target.closest('[data-noop]');
    if (noop) { e.preventDefault(); return; }
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      const text = copyBtn.dataset.copy;
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Couldn’t copy. Select the text and copy it yourself.'));
      else toast('Couldn’t copy. Select the text and copy it yourself.');
      return;
    }
    const t = e.target.closest('[data-toast]');
    if (t) toast(t.dataset.toast);
  });

  // Shows the chosen tab's panel and hides its siblings (ARIA tabs pattern).
  function selectTab(tab) {
    const list = tab.closest('[role=tablist]');
    list.querySelectorAll('[role=tab]').forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    });
  }

  document.addEventListener('submit', (e) => {
    if (e.target.method === 'dialog') return; // dialog forms close themselves; see openDialog
    e.preventDefault();
    toast('Saved (prototype, nothing was sent)');
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('input[type=file]') && el.files.length) {
      toast(`${el.files.length} ${el.files.length === 1 ? 'file' : 'files'} added. They upload to private storage when you save (prototype).`);
      return;
    }
    if (el.matches('[data-vis]')) {
      const label = el.closest('label').querySelector('[data-vis-label]');
      if (label) label.textContent = el.checked ? 'Client can see' : 'Staff only';
      toast(el.checked ? 'Now visible to the client' : 'Hidden from the client');
    }
    if (el.matches('.ck[data-all], .ck[data-row]')) {
      const tableEl = el.closest('table');
      if (el.matches('[data-all]')) tableEl.querySelectorAll('.ck[data-row]').forEach((c) => { c.checked = el.checked; });
      const rows = [...tableEl.querySelectorAll('.ck[data-row]')];
      rows.forEach((c) => c.closest('tr').classList.toggle('sel', c.checked));
      const n = rows.filter((c) => c.checked).length;
      const all = tableEl.querySelector('.ck[data-all]');
      if (all) { all.checked = n === rows.length; all.indeterminate = n > 0 && n < rows.length; }
      const bar = document.querySelector(`[data-bulk="${tableEl.id}"]`);
      if (bar) { bar.classList.toggle('show', n > 0); bar.querySelector('[data-count]').textContent = n; }
    }
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches('[data-search]')) return;
    const table = document.getElementById(el.dataset.search);
    if (table) applyRowFilters(table);
  });

  document.addEventListener('keydown', (e) => {
    if (menu && menu.contains(e.target)) {
      const items = [...menu.querySelectorAll('[data-pick]')];
      const i = items.indexOf(e.target);
      const next = { ArrowDown: items[(i + 1) % items.length], ArrowUp: items[(i - 1 + items.length) % items.length], Home: items[0], End: items[items.length - 1] }[e.key];
      if (next) { e.preventDefault(); next.focus(); return; }
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(true); return; }
      if (e.key === 'Tab') closeMenu(false);
    }
    if (dlg.open) return;
    const tab = e.target.closest && e.target.closest('[data-tab]');
    if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      const tabs = [...tab.closest('[role=tablist]').querySelectorAll('[role=tab]')];
      const i = tabs.indexOf(tab);
      const next = { ArrowLeft: tabs[(i - 1 + tabs.length) % tabs.length], ArrowRight: tabs[(i + 1) % tabs.length], Home: tabs[0], End: tabs[tabs.length - 1] }[e.key];
      e.preventDefault();
      selectTab(next);
      next.focus();
      return;
    }
    if (e.key === 'Escape' && document.querySelector('.drawer')) {
      const close = document.querySelector('.drawer-h a');
      if (close) location.hash = close.getAttribute('href');
    }
    if (e.key === '/' && !e.target.closest('input, textarea, select')) {
      const g = document.querySelector('.gsearch input');
      if (g) { e.preventDefault(); g.focus(); }
    }
  });

  const tip = document.getElementById('tip');
  document.addEventListener('pointermove', (e) => {
    const target = e.target.closest ? e.target.closest('[data-tip]') : null;
    if (!target) { tip.hidden = true; return; }
    tip.textContent = target.getAttribute('data-tip');
    tip.hidden = false;
    const pad = 14;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let x = e.clientX + pad;
    let y = e.clientY - h - pad;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - pad;
    if (y < 8) y = e.clientY + pad;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  });

  render();
}
