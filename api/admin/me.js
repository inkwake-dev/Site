'use strict';
const u = require('../_lib/util');

module.exports = (req, res) => {
  try { return u.send(res, 200, { signedIn: u.isAdmin(req), storage: u.redisReady(), mail: !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) }); }
  catch (e) { return u.fail(res, e); }
};
