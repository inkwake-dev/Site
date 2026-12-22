/* Shows approved reviews on every page, just above the footer. Reviews come from /api/testimonials.
   If there are none (or the API is unreachable) nothing is shown, so the page never looks broken. */
(function () {
  'use strict';
  const footer = document.getElementById('site-footer') || document.querySelector('footer');
  if (!footer || document.getElementById('testimonials')) return;

  fetch('/api/testimonials', { headers: { Accept: 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((j) => { if (j && Array.isArray(j.testimonials) && j.testimonials.length) render(j.testimonials); })
    .catch(() => { /* leave the page as it is */ });

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function render(list) {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/assets/css/testimonials.css'; document.head.appendChild(link);

    const sec = el('section', 'tm-section'); sec.id = 'testimonials'; sec.setAttribute('aria-label', 'What clients say');
    const wrap = el('div', 'container');
    const head = el('div', 'section-head');
    head.append(el('p', 'eyebrow', 'Testimonials'), el('h2', null, 'What our clients say.'));
    const track = el('div', 'tm-track');
    track.setAttribute('role', 'list');

    list.forEach((t) => {
      const card = el('figure', 'tm-card'); card.setAttribute('role', 'listitem');
      const n = Math.max(1, Math.min(5, Number(t.rating) || 5));
      const stars = el('div', 'tm-stars', '★'.repeat(n) + '☆'.repeat(5 - n)); stars.setAttribute('aria-label', n + ' out of 5 stars');
      const quote = el('blockquote', 'tm-quote', t.message);
      const cap = el('figcaption', 'tm-cap');
      cap.append(el('strong', null, t.name), el('span', null, t.role || ''));
      card.append(stars, quote, cap);
      track.append(card);
    });

    const more = el('p', 'tm-more'); const a = el('a', null, 'Share your experience'); a.href = '/review'; more.append(a);
    wrap.append(head, track, more); sec.append(wrap);
    footer.parentNode.insertBefore(sec, footer);
  }
})();
