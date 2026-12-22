'use strict';
const crypto = require('crypto');
const u = require('./_lib/util');
const M = require('./_lib/review-meta');

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const stars = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0; };

/* Public: a visitor submits a review. It waits in the admin queue until accepted. */
module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return u.send(res, 405, { error: 'method' });
    const b = u.body(req);
    if (b.hp_zq7) return u.send(res, 200, { ok: true, saved: false });            // honeypot: bots fill this
    const invite = await u.readReviewToken(b.token);
    if (!invite) return u.send(res, 403, { error: 'invalid_link', message: 'This review link is not valid, or it has already been used. Please ask Inkwake for a new one.' });
    if (!(await u.rateLimit('review:' + u.clientIp(req), 3, 3600))) {
      return u.send(res, 429, { error: 'too_many', message: 'Please try again later.' });
    }
    const name = clean(b.name, 60);
    const role = clean(b.role, 80);
    const email = clean(b.email, 120);
    const title = clean(b.title, 90);
    const type = Object.prototype.hasOwnProperty.call(M.TYPES, b.type) ? b.type : '';
    const college = type === 'college' ? clean(b.college, 100) : '';
    const typeOther = type === 'other' ? clean(b.typeOther, 60) : '';
    const emoji = M.EMOJIS.includes(b.emoji) ? b.emoji : '';
    const message = String(b.message == null ? '' : b.message).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, 600);
    const rating = stars(b.rating);
    const aspects = {};
    M.ASPECTS.forEach((k) => { const v = stars(b.aspects && b.aspects[k]); if (v) aspects[k] = v; });

    if (name.length < 2) return u.send(res, 400, { error: 'name', message: 'Please enter your name.' });
    if (!rating) return u.send(res, 400, { error: 'rating', message: 'Please give an overall rating.' });
    if (!type) return u.send(res, 400, { error: 'type', message: 'Please choose the type of project.' });
    if (type === 'college' && college.length < 3) return u.send(res, 400, { error: 'college', message: 'Please enter your college name.' });
    if (message.length < 20) return u.send(res, 400, { error: 'message', message: 'Please write at least 20 characters.' });
    if (email && !EMAIL.test(email)) return u.send(res, 400, { error: 'email', message: 'That email does not look right.' });
    if (b.consent !== true) return u.send(res, 400, { error: 'consent', message: 'Please tick the box to allow us to show your review.' });

    const photo = typeof b.photo === 'string' && b.photo ? b.photo : '';
    const shot = typeof b.shot === 'string' && b.shot ? b.shot : '';
    if (photo && (!JPEG.test(photo) || photo.length > 150000)) return u.send(res, 400, { error: 'photo', message: 'The photo could not be used. Try a smaller picture.' });
    if (shot && (!JPEG.test(shot) || shot.length > 300000)) return u.send(res, 400, { error: 'shot', message: 'The project image could not be used. Try a smaller picture.' });

    if (Number(await u.redis('HLEN', 'inkwake:reviews')) >= 1000) return u.send(res, 503, { error: 'full' });

    if (!(await u.useReviewToken(b.token))) return u.send(res, 403, { error: 'invalid_link', message: 'This review link has already been used.' });
    const id = crypto.randomUUID();
    const rec = { id, name, role, email: email || invite.email, title, type, typeOther, college, emoji, rating, aspects, message,
      hasPhoto: !!photo, hasShot: !!shot, status: 'pending', createdAt: Date.now() };
    if (photo) await u.redis('HSET', 'inkwake:rimg', id + ':photo', photo);
    if (shot) await u.redis('HSET', 'inkwake:rimg', id + ':shot', shot);
    await u.redis('HSET', 'inkwake:reviews', id, JSON.stringify(rec));
    const stored = await u.redis('HGET', 'inkwake:reviews', id);      // read it back to be sure it was saved
    if (!stored) return u.send(res, 500, { error: 'not_saved', message: 'Your review could not be saved. Please try again.' });
    return u.send(res, 200, { ok: true, saved: true });
  } catch (e) { return u.fail(res, e); }
};
