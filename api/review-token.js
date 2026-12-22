'use strict';
const u = require('./_lib/util');

/* Tells the review page whether its link is valid (does not use it up). */
module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return u.send(res, 405, { error: 'method' });
    if (!(await u.rateLimit('rtoken:' + u.clientIp(req), 60, 3600))) return u.send(res, 429, { valid: false });
    const q = new URL(req.url, 'http://x').searchParams;
    const rec = await u.readReviewToken(q.get('t'));
    return u.send(res, 200, rec ? { valid: true, name: rec.name || '' } : { valid: false });
  } catch (e) { return u.fail(res, e); }
};
