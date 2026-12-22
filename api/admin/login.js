'use strict';
const u = require('../_lib/util');

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return u.send(res, 405, { error: 'method' });
    if (!u.csrfOk(req)) return u.send(res, 403, { error: 'forbidden' });
    if (!process.env.ADMIN_USER || !process.env.ADMIN_PASSWORD) {
      return u.send(res, 500, { error: 'admin_not_configured', message: 'ADMIN_USER / ADMIN_PASSWORD are not set in Vercel.' });
    }
    if (!(await u.rateLimit('login:' + u.clientIp(req), 8, 900))) {
      return u.send(res, 429, { error: 'too_many_attempts', message: 'Too many attempts. Try again in 15 minutes.' });
    }
    const b = u.body(req);
    const okUser = u.safeEqual(b.username || '', process.env.ADMIN_USER);
    const okPass = u.safeEqual(b.password || '', process.env.ADMIN_PASSWORD);
    if (!(okUser && okPass)) {
      await u.sleep(500);
      return u.send(res, 401, { error: 'bad_login', message: 'Wrong username or password.' });
    }
    return u.send(res, 200, { ok: true }, { 'Set-Cookie': u.makeSessionCookie(process.env.ADMIN_USER) });
  } catch (e) { return u.fail(res, e); }
};
