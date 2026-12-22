'use strict';
const u = require('./_lib/util');

/* Public: accepted reviews only. Email addresses and anything pending never leave the server. */
module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') return u.send(res, 405, { error: 'method' });
    let list = [];
    if (u.redisReady()) {
      const flat = (await u.redis('HGETALL', 'inkwake:reviews')) || [];
      for (let i = 1; i < flat.length; i += 2) {
        try { const r = JSON.parse(flat[i]); if (r.status === 'approved') list.push(r); } catch (e) { /* skip bad record */ }
      }
    }
    list.sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0));
    const out = list.slice(0, 30).map((r) => ({ name: r.name, role: r.role, rating: r.rating, message: r.message }));
    return u.send(res, 200, { testimonials: out }, { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' });
  } catch (e) { return u.fail(res, e); }
};
