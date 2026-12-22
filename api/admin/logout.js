'use strict';
const u = require('../_lib/util');

module.exports = (req, res) => {
  if (req.method !== 'POST' || !u.csrfOk(req)) return u.send(res, 403, { error: 'forbidden' });
  return u.send(res, 200, { ok: true }, { 'Set-Cookie': u.clearSessionCookie() });
};
