'use strict';
const u = require('../_lib/util');

const ACTIONS = { approve: 'approved', reject: 'rejected', pending: 'pending' };

module.exports = async (req, res) => {
  try {
    if (!u.requireAdmin(req, res)) return;
    if (req.method === 'GET') {
      const flat = (await u.redis('HGETALL', 'inkwake:reviews')) || [];
      const items = [];
      for (let i = 1; i < flat.length; i += 2) { try { items.push(JSON.parse(flat[i])); } catch (e) { /* skip */ } }
      items.sort((a, b) => b.createdAt - a.createdAt);
      return u.send(res, 200, { reviews: items, total: items.length });
    }
    if (req.method === 'POST') {
      const { id, action } = u.body(req);
      if (!id || typeof id !== 'string') return u.send(res, 400, { error: 'id' });
      if (action === 'delete') { await u.redis('HDEL', 'inkwake:reviews', id); await u.redis('HDEL', 'inkwake:rimg', id + ':photo', id + ':shot'); return u.send(res, 200, { ok: true }); }
      if (!ACTIONS[action]) return u.send(res, 400, { error: 'action' });
      const raw = await u.redis('HGET', 'inkwake:reviews', id);
      if (!raw) return u.send(res, 404, { error: 'not_found' });
      const rec = JSON.parse(raw);
      rec.status = ACTIONS[action];
      rec.decidedAt = Date.now();
      await u.redis('HSET', 'inkwake:reviews', id, JSON.stringify(rec));
      return u.send(res, 200, { ok: true, review: rec });
    }
    return u.send(res, 405, { error: 'method' });
  } catch (e) { return u.fail(res, e); }
};
