/* Public review form: sends the review to /api/reviews, where it waits for admin approval. */
(function () {
  'use strict';
  const form = document.getElementById('review-form');
  if (!form) return;
  const ok = document.getElementById('review-success');
  const btn = form.querySelector('button[type="submit"]');

  const setErr = (field, msg) => {
    const box = field.closest('.field'); const span = box && box.querySelector('.error-msg');
    if (span) span.textContent = msg || '';
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    form.querySelectorAll('.error-msg').forEach((s) => (s.textContent = ''));
    const f = (id) => document.getElementById(id);
    const data = {
      name: f('r-name').value.trim(), role: f('r-role').value.trim(), email: f('r-email').value.trim(),
      rating: Number(f('r-rating').value), message: f('r-message').value.trim(),
      consent: f('r-consent').checked, website: form.website.value,
    };
    let bad = false;
    if (data.name.length < 2) { setErr(f('r-name'), 'Please enter your name.'); bad = true; }
    if (!data.rating) { setErr(f('r-rating'), 'Please choose a rating.'); bad = true; }
    if (data.message.length < 20) { setErr(f('r-message'), 'Please write at least 20 characters.'); bad = true; }
    if (!data.consent) { setErr(f('r-consent'), 'Please tick the box to continue.'); bad = true; }
    if (bad) return;

    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      const r = await fetch('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message || 'Could not send your review. Please try again.');
      form.style.display = 'none'; ok.classList.add('show'); ok.style.display = 'block';
    } catch (err) {
      setErr(f('r-message'), err.message);
      btn.disabled = false; btn.textContent = btn.dataset.label;
    }
  });
})();
