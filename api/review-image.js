'use strict';
const u = require('./_lib/util');

/* Serves a review's picture. Public only once the review is accepted; the admin can see pending ones. */
module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return u.send(res, 405, { error: 'method' });
    const q = new URL(req.url, 'http://x').searchParams;
    const id = String(q.get('id') || ''); const k = q.get('k') === 'shot' ? 'shot' : 'photo';
    if (!/^[0-9a-f-]{36}$/.test(id)) return u.send(res, 404, { error: 'not_found' });
    const raw = await u.redis('HGET', 'inkwake:reviews', id);
    if (!raw) return u.send(res, 404, { error: 'not_found' });
    const rec = JSON.parse(raw);
    const admin = u.isAdmin(req);
    if (rec.status !== 'approved' && !admin) return u.send(res, 404, { error: 'not_found' });
    const data = await u.redis('HGET', 'inkwake:rimg', id + ':' + k);
    if (!data) return u.send(res, 404, { error: 'not_found' });
    const buf = Buffer.from(String(data).split(',')[1] || '', 'base64');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', rec.status === 'approved' && !admin ? 'public, max-age=3600, s-maxage=3600' : 'private, no-store');
    res.end(buf);
  } catch (e) { return u.fail(res, e); }
};
