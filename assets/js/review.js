/* Public review form: collects the details and pictures, sends them to /api/reviews.
   The review waits for admin approval before it appears on the site. */
(function () {
  'use strict';
  const form = document.getElementById('review-form');
  if (!form) return;
  const $ = (id) => document.getElementById(id);
  const ok = $('review-success');
  const btn = form.querySelector('button[type="submit"]');
  const token = new URLSearchParams(location.search).get('t') || '';
  const gate = $('review-gate');
  const state = { rating: 0, communication: 0, quality: 0, delivery: 0, value: 0, emoji: '', photo: '', shot: '' };

  /* The form opens only for a valid personal link. */
  (async function checkLink() {
    let good = false, name = '';
    try { const r = await fetch('/api/review-token?t=' + encodeURIComponent(token)); const j = await r.json(); good = !!j.valid; name = j.name || ''; } catch (e) { /* treat as closed */ }
    if (good) { form.style.display = ''; if (name && !$('r-name').value) $('r-name').value = name; }
    else { gate.style.display = 'block'; }
  })();

  const setErr = (el, msg) => { const box = el.closest('.field'); const s = box && box.querySelector('.error-msg'); if (s) s.textContent = msg || ''; };

  /* ---- star pickers ---- */
  form.querySelectorAll('.star-input').forEach((box) => {
    const key = box.dataset.key; const btns = [];
    for (let i = 1; i <= 5; i++) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = '★';
      b.setAttribute('role', 'radio'); b.setAttribute('aria-label', i + ' star' + (i > 1 ? 's' : '')); b.setAttribute('aria-checked', 'false');
      b.addEventListener('click', () => { state[key] = state[key] === i && key !== 'rating' ? 0 : i; paint(); });
      box.append(b); btns.push(b);
    }
    function paint() { btns.forEach((b, n) => { b.classList.toggle('on', n < state[key]); b.setAttribute('aria-checked', String(n + 1 === state[key])); }); }
    box._paint = paint;
  });

  /* ---- emoji ---- */
  const emojiBtns = form.querySelectorAll('.emoji-input button');
  emojiBtns.forEach((b) => b.addEventListener('click', () => {
    state.emoji = state.emoji === b.dataset.emoji ? '' : b.dataset.emoji;
    emojiBtns.forEach((x) => { x.classList.toggle('on', x.dataset.emoji === state.emoji); x.setAttribute('aria-checked', String(x.dataset.emoji === state.emoji)); });
  }));

  /* ---- project type ---- */
  $('r-type').addEventListener('change', (e) => {
    $('f-college').hidden = e.target.value !== 'college';
    $('f-other').hidden = e.target.value !== 'other';
  });

  /* ---- pictures: shrink in the browser so they upload fast ---- */
  function shrink(file, max, quality) {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith('image/')) return reject(new Error('Please choose a picture file.'));
      if (file.size > 12 * 1024 * 1024) return reject(new Error('That picture is too large (12 MB limit).'));
      const url = URL.createObjectURL(file); const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); resolve(c.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture could not be read. Try a JPG or PNG.')); };
      img.src = url;
    });
  }
  function wirePicture(inputId, prevId, key, max, quality) {
    const input = $(inputId), prev = $(prevId);
    input.addEventListener('change', async () => {
      setErr(input, ''); state[key] = ''; prev.hidden = true;
      const f = input.files && input.files[0]; if (!f) return;
      try { state[key] = await shrink(f, max, quality); prev.src = state[key]; prev.hidden = false; }
      catch (e) { input.value = ''; setErr(input, e.message); }
    });
  }
  wirePicture('r-photo', 'prev-photo', 'photo', 400, 0.8);
  wirePicture('r-shot', 'prev-shot', 'shot', 900, 0.75);

  /* ---- submit ---- */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    form.querySelectorAll('.error-msg').forEach((s) => (s.textContent = ''));
    const type = $('r-type').value;
    const data = {
      name: $('r-name').value.trim(), role: $('r-role').value.trim(), email: $('r-email').value.trim(),
      title: $('r-title').value.trim(), type, college: $('r-college').value.trim(), typeOther: $('r-other').value.trim(),
      rating: state.rating, emoji: state.emoji, message: $('r-message').value.trim(),
      aspects: { communication: state.communication, quality: state.quality, delivery: state.delivery, value: state.value },
      token, photo: state.photo, shot: state.shot, consent: $('r-consent').checked, hp_zq7: form.hp_zq7.value,
    };
    let bad = false; const first = [];
    const fail = (el, msg) => { setErr(el, msg); bad = true; first.push(el); };
    if (data.name.length < 2) fail($('r-name'), 'Please enter your name.');
    if (!type) fail($('r-type'), 'Please choose the type of project.');
    if (type === 'college' && data.college.length < 3) fail($('r-college'), 'Please enter your college name.');
    if (!data.rating) fail(form.querySelector('[data-key="rating"]'), 'Please give an overall rating.');
    if (data.message.length < 20) fail($('r-message'), 'Please write at least 20 characters.');
    if (!data.consent) fail($('r-consent'), 'Please tick the box to continue.');
    if (bad) { first[0].scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }

    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const r = await fetch('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json().catch(() => ({}));
      if (r.status === 403) { form.style.display = 'none'; gate.style.display = 'block'; return; }
      if (!r.ok) throw new Error(j.message || 'Could not send your review. Please try again.');
      if (!j.saved) throw new Error('Your review was not saved. Please reload this page and try again.');
      form.style.display = 'none'; ok.classList.add('show'); ok.style.display = 'block'; ok.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch (err) {
      setErr($('r-message'), err.message);
      btn.disabled = false; btn.textContent = btn.dataset.label;
    }
  });
})();
