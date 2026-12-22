'use strict';
const crypto = require('crypto');
const u = require('./_lib/util');

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/* Public: a visitor submits a review. It waits in the admin queue until accepted. */
module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return u.send(res, 405, { error: 'method' });
    const b = u.body(req);
    if (b.website) return u.send(res, 200, { ok: true });            // honeypot: bots fill this
    if (!(await u.rateLimit('review:' + u.clientIp(req), 3, 3600))) {
      return u.send(res, 429, { error: 'too_many', message: 'Please try again later.' });
    }
    const name = clean(b.name, 60);
    const role = clean(b.role, 80);
    const email = clean(b.email, 120);
    const message = String(b.message == null ? '' : b.message).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 600);
    const rating = Number(b.rating);
    if (name.length < 2) return u.send(res, 400, { error: 'name', message: 'Please enter your name.' });
    if (!(rating >= 1 && rating <= 5 && Number.isInteger(rating))) return u.send(res, 400, { error: 'rating', message: 'Please choose a rating.' });
    if (message.length < 20) return u.send(res, 400, { error: 'message', message: 'Please write at least 20 characters.' });
    if (email && !EMAIL.test(email)) return u.send(res, 400, { error: 'email', message: 'That email does not look right.' });
    if (b.consent !== true) return u.send(res, 400, { error: 'consent', message: 'Please tick the box to allow us to show your review.' });
    if (Number(await u.redis('HLEN', 'inkwake:reviews')) >= 1000) return u.send(res, 503, { error: 'full' });

    const id = crypto.randomUUID();
    const rec = { id, name, role, email, rating, message, status: 'pending', createdAt: Date.now() };
    await u.redis('HSET', 'inkwake:reviews', id, JSON.stringify(rec));
    return u.send(res, 200, { ok: true });
  } catch (e) { return u.fail(res, e); }
};
