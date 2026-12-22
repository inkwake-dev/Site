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

    const LABELS = { communication: 'Communication', quality: 'Quality', delivery: 'On time', value: 'Value' };
    list.forEach((t) => {
      const card = el('figure', 'tm-card'); card.setAttribute('role', 'listitem');
      const n = Math.max(1, Math.min(5, Number(t.rating) || 5));
      const top = el('div', 'tm-top');
      const stars = el('div', 'tm-stars', '★'.repeat(n) + '☆'.repeat(5 - n)); stars.setAttribute('aria-label', n + ' out of 5 stars');
      top.append(stars);
      if (t.emoji) top.append(el('span', 'tm-emoji', t.emoji));
      card.append(top);

      if (t.title || t.type) {
        const proj = el('div', 'tm-proj');
        if (t.title) proj.append(el('strong', null, t.title));
        const meta = [t.type, t.college].filter(Boolean).join(' · ');
        if (meta) proj.append(el('span', null, meta));
        card.append(proj);
      }
      card.append(el('blockquote', 'tm-quote', t.message));

      const chips = Object.keys(LABELS).filter((k) => t.aspects && t.aspects[k]);
      if (chips.length) {
        const row = el('div', 'tm-chips');
        chips.forEach((k) => row.append(el('span', null, LABELS[k] + ' ' + t.aspects[k] + '★')));
        card.append(row);
      }
      if (t.shot) {
        const a = document.createElement('a'); a.href = t.shot; a.target = '_blank'; a.rel = 'noopener'; a.className = 'tm-shot';
        const im = document.createElement('img'); im.src = t.shot; im.alt = (t.title || 'Project') + ' screenshot'; im.loading = 'lazy'; im.decoding = 'async';
        a.append(im); card.append(a);
      }
      const cap = el('figcaption', 'tm-cap');
      if (t.photo) { const av = document.createElement('img'); av.src = t.photo; av.alt = ''; av.className = 'tm-av'; av.loading = 'lazy'; av.width = 44; av.height = 44; cap.append(av); }
      else { cap.append(el('span', 'tm-av tm-init', (t.name || '?').trim().charAt(0).toUpperCase())); }
      const who = el('div', 'tm-who'); who.append(el('strong', null, t.name), el('span', null, t.role || ''));
      cap.append(who);
      card.append(cap);
      track.append(card);
    });

    const more = el('p', 'tm-more'); const a = el('a', null, 'Share your experience'); a.href = '/review'; more.append(a);
    wrap.append(head, track, more); sec.append(wrap);
    footer.parentNode.insertBefore(sec, footer);
  }
})();
