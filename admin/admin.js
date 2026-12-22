(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'inkwake-admin' };

  const TEMPLATES = {
    review: { subject: 'Could you share a quick review of Inkwake?',
      message: 'Hi {{name}},\n\nThank you for working with Inkwake. If you have a minute, we would be grateful for a short review of your experience. It helps other people decide whether we are the right team for them.\n\nYou can write it here: {{reviewLink}}\n\nThank you,\nInkwake' },
    leads: { subject: 'Can Inkwake help with your project?',
      message: 'Hi {{name}},\n\nI am from Inkwake. We build websites, apps, AI and data solutions for small businesses and startups.\n\nIf you have a project in mind, reply to this email with a few lines about it and we will send you a quick plan and quote.\n\nThanks,\nInkwake' },
    freelance: { subject: 'Freelance support from Inkwake',
      message: 'Hi {{name}},\n\nInkwake offers hands-on freelance support: web development, fixes and upgrades, AI and data work, and SEO.\n\nTell us what you need help with and we will reply with the next steps.\n\nThanks,\nInkwake' },
    custom: { subject: '', message: '' },
  };

  async function api(path, opts = {}) {
    const r = await fetch(path, { credentials: 'same-origin', headers: H, ...opts });
    let j = {}; try { j = await r.json(); } catch (e) { /* empty */ }
    if (r.status === 401 && path !== '/api/admin/login') showLogin();
    return { ok: r.ok, status: r.status, data: j };
  }
  const show = (id, on) => { $(id).hidden = !on; };
  function say(el, text, kind) { el.textContent = text || ''; el.className = 'msg' + (kind ? ' ' + kind : ''); }

  function showLogin() { show('#app', false); show('#login', true); }
  async function showApp(me) {
    show('#login', false); show('#app', true);
    const w = [];
    if (!me.storage) w.push('Storage is not connected: add Upstash Redis in Vercel (reviews need it).');
    if (!me.mail) w.push('Email is not set up: add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel.');
    $('#warn').hidden = !w.length; $('#warn').textContent = w.join(' ');
    loadLog(); loadReviews();
  }

  /* ---------- login ---------- */
  $('#login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = e.submitter || $('#login-form button'); btn.disabled = true; say($('#login-msg'), '');
    const r = await api('/api/admin/login', { method: 'POST', body: JSON.stringify({ username: $('#u').value.trim(), password: $('#p').value }) });
    btn.disabled = false;
    if (!r.ok) return say($('#login-msg'), r.data.message || 'Could not sign in.', 'err');
    $('#p').value = '';
    init();
  });
  $('#logout').addEventListener('click', async () => { await api('/api/admin/logout', { method: 'POST', body: '{}' }); showLogin(); });

  /* ---------- tabs ---------- */
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === t));
    show('#tab-mail', t.dataset.tab === 'mail'); show('#tab-reviews', t.dataset.tab === 'reviews');
    if (t.dataset.tab === 'reviews') loadReviews();
  }));

  /* ---------- email ---------- */
  function applyTemplate() {
    const t = TEMPLATES[$('#category').value];
    $('#subject').value = t.subject; $('#message').value = t.message;
  }
  $('#category').addEventListener('change', applyTemplate);
  applyTemplate();

  /* remember the admin's own test address in this browser */
  $('#myaddr').value = localStorage.getItem('inkwake_test_addr') || '';
  $('#myaddr').addEventListener('change', () => localStorage.setItem('inkwake_test_addr', $('#myaddr').value.trim()));

  function row(cls, text) { const d = document.createElement('div'); d.className = 'r ' + cls; d.textContent = text; return d; }
  function showResults(d) {
    const box = $('#mail-detail'); box.textContent = '';
    (d.results || []).forEach((x) => box.append(row(x.ok ? 'good' : 'bad', (x.ok ? '✓ Accepted by Gmail: ' : '✗ Not sent: ') + x.to + (x.ok ? (x.reply ? '  (' + x.reply + ')' : '') : ' — ' + x.error))));
    if (d.sent) { const t = document.createElement('div'); t.className = 'tip'; t.textContent = 'Sent from ' + d.from + '. If it is not in the inbox in a minute, look in Spam and Promotions, and in the Sent folder of that sending account.'; box.append(t); }
  }

  async function doSend(test) {
    const out = $('#mail-msg'); const buttons = [$('#send-btn'), $('#test-btn')];
    let recipients = $('#recipients').value;
    if (test) {
      recipients = $('#myaddr').value.trim();
      if (!recipients) return say(out, 'Type your test address below the buttons first.', 'err');
      localStorage.setItem('inkwake_test_addr', recipients);
    } else {
      const n = recipients.split(/[\n,;]+/).filter((s) => s.trim()).length;
      const unnamed = /\{\{\s*name\s*\}\}/i.test($('#message').value) ? recipients.split(/[\n,;]+/).filter((s) => s.trim() && !/</.test(s)).length : 0;
      const note = unnamed ? `\n\n${unnamed} address${unnamed === 1 ? ' has' : 'es have'} no name, so the greeting will read "Hi there". Mail that looks bulk is more likely to go to spam. Write them as: Name <mail@site.com>.` : '';
      if (!confirm(`Send this email to ${n} address${n === 1 ? '' : 'es'}?${note}`)) return;
    }
    buttons.forEach((b) => (b.disabled = true)); say(out, 'Sending…'); $('#mail-detail').textContent = '';
    const r = await api('/api/admin/send-email', { method: 'POST', body: JSON.stringify({
      category: $('#category').value, subject: $('#subject').value, message: $('#message').value, recipients, test }) });
    buttons.forEach((b) => (b.disabled = false));
    if (!r.ok) return say(out, r.data.message || 'Could not send.', 'err');
    say(out, `Accepted by Gmail: ${r.data.sent}` + (r.data.failed ? `, failed: ${r.data.failed}` : '') + (test ? ' (test copy)' : ''), r.data.failed ? 'err' : 'good');
    showResults(r.data);
    if (!test && !r.data.failed) $('#recipients').value = '';
    loadLog();
  }
  $('#mail-form').addEventListener('submit', (e) => { e.preventDefault(); doSend(false); });
  $('#test-btn').addEventListener('click', () => doSend(true));
  $('#check-btn').addEventListener('click', async () => {
    const out = $('#mail-msg'); say(out, 'Checking…'); $('#mail-detail').textContent = '';
    const r = await api('/api/admin/send-email?check=1');
    say(out, r.data.message || 'No answer.', r.data.ok ? 'good' : 'err');
  });

  async function loadLog() {
    const r = await api('/api/admin/send-email'); const ul = $('#log'); ul.textContent = '';
    (r.data.log || []).forEach((l) => {
      const li = document.createElement('li'); li.className = 'item';
      const m = document.createElement('div'); m.className = 'meta';
      m.textContent = new Date(l.at).toLocaleString() + ' · ' + l.category + (l.test ? ' · test' : '') + ' · accepted ' + l.sent + (l.failed ? ', failed ' + l.failed : '');
      const p = document.createElement('p'); p.textContent = l.subject;
      const t = document.createElement('div'); t.className = 'meta'; t.textContent = (l.to || []).map((x) => (x.ok ? '✓ ' : '✗ ') + x.to + (x.error ? ' (' + x.error + ')' : '')).join('   ');
      li.append(m, p); if (t.textContent) li.append(t); ul.append(li);
    });
    if (!ul.children.length) { const li = document.createElement('li'); li.className = 'hint'; li.textContent = 'Nothing sent yet.'; ul.append(li); }
  }

  /* ---------- reviews ---------- */
  let reviews = []; let filter = 'pending';
  document.querySelectorAll('.chip[data-filter]').forEach((c) => c.addEventListener('click', () => {
    filter = c.dataset.filter;
    document.querySelectorAll('.chip[data-filter]').forEach((x) => x.classList.toggle('on', x === c));
    renderReviews();
  }));

  async function loadReviews() {
    const r = await api('/api/admin/reviews');
    const info = $('#review-info');
    if (!r.ok) { info.textContent = 'Could not load reviews: ' + (r.data.message || r.data.error || ('error ' + r.status)); info.className = 'msg err'; reviews = []; renderReviews(); return; }
    reviews = r.data.reviews || [];
    const c = (s) => reviews.filter((x) => x.status === s).length;
    info.textContent = 'Stored: ' + reviews.length + ' (pending ' + c('pending') + ', accepted ' + c('approved') + ', rejected ' + c('rejected') + ') · updated ' + new Date().toLocaleTimeString();
    info.className = 'hint';
    const n = reviews.filter((x) => x.status === 'pending').length;
    $('#pending-count').textContent = n; $('#pending-count').hidden = !n;
    renderReviews();
  }
  function btn(label, cls, fn) { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip ' + cls; b.textContent = label; b.addEventListener('click', fn); return b; }
  async function act(id, action) {
    if (action === 'delete' && !confirm('Delete this review for good?')) return;
    await api('/api/admin/reviews', { method: 'POST', body: JSON.stringify({ id, action }) });
    loadReviews();
  }
  function renderReviews() {
    const ul = $('#reviews'); ul.textContent = '';
    const rows = reviews.filter((x) => x.status === filter);
    rows.forEach((r) => {
      const li = document.createElement('li'); li.className = 'item';
      const meta = document.createElement('div'); meta.className = 'meta';
      const who = document.createElement('span'); who.textContent = r.name + (r.role ? ' · ' + r.role : '') + (r.email ? ' · ' + r.email : '');
      const st = document.createElement('span'); st.className = 'stars'; st.textContent = '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating);
      meta.append(who, st);
      const p = document.createElement('p'); p.textContent = r.message;
      const TYPES = { ai: 'AI / ML', data: 'Data / Power BI', web: 'Web app', mobile: 'Mobile app', design: 'Design', seo: 'SEO', college: 'College project', other: 'Other' };
      const proj = document.createElement('div'); proj.className = 'meta';
      proj.textContent = [r.emoji, r.title, (r.type === 'other' && r.typeOther) ? r.typeOther : TYPES[r.type], r.college].filter(Boolean).join(' · ');
      const asp = Object.entries(r.aspects || {}).map(([k, v]) => k + ' ' + v + '★').join('  ');
      const pics = document.createElement('div'); pics.className = 'pics';
      [['photo', r.hasPhoto], ['shot', r.hasShot]].forEach(([k, has]) => { if (!has) return; const a = document.createElement('a'); a.href = '/api/review-image?id=' + r.id + '&k=' + k; a.target = '_blank'; a.rel = 'noopener'; const im = document.createElement('img'); im.src = a.href; im.alt = k; im.loading = 'lazy'; a.append(im); pics.append(a); });
      const d = document.createElement('div'); d.className = 'meta'; d.textContent = new Date(r.createdAt).toLocaleString();
      const a = document.createElement('div'); a.className = 'actions';
      if (r.status !== 'approved') a.append(btn('Accept', 'good', () => act(r.id, 'approve')));
      if (r.status !== 'rejected') a.append(btn('Reject', 'bad', () => act(r.id, 'reject')));
      if (r.status === 'approved') a.append(btn('Hide (back to pending)', '', () => act(r.id, 'pending')));
      a.append(btn('Delete', 'bad', () => act(r.id, 'delete')));
      const kids = [meta]; if (proj.textContent) kids.push(proj); kids.push(p); if (asp) { const e = document.createElement('div'); e.className = 'meta'; e.textContent = asp; kids.push(e); } if (pics.children.length) kids.push(pics); kids.push(d, a); li.append(...kids); ul.append(li);
    });
    if (!rows.length) { const li = document.createElement('li'); li.className = 'hint'; li.textContent = 'Nothing here.'; ul.append(li); }
  }

  async function init() {
    const r = await api('/api/admin/me');
    if (r.data.signedIn) showApp(r.data); else showLogin();
  }
  init();
})();
