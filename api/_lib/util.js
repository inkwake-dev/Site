'use strict';
const crypto = require('crypto');

/* ---------- Storage: Upstash Redis over HTTPS (added from the Vercel Marketplace, no server) ---------- */
const redisUrl = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const redisToken = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const redisReady = () => !!(redisUrl() && redisToken());

async function redis(...cmd) {
  if (!redisReady()) throw new Error('storage_not_configured');
  const r = await fetch(redisUrl(), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + redisToken(), 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd.map(String)),
  });
  const j = await r.json();
  if (!r.ok || j.error) throw new Error(j.error || 'redis_error');
  return j.result;
}

/* ---------- Small helpers ---------- */
function send(res, status, obj, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const k of Object.keys(headers)) res.setHeader(k, headers[k]);
  res.end(JSON.stringify(obj));
}

function body(req) {
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  return b && typeof b === 'object' ? b : {};
}

function clientIp(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || (req.socket && req.socket.remoteAddress) || 'unknown';
}

async function rateLimit(key, limit, windowSec) {
  if (!redisReady()) return true;
  const k = 'inkwake:rl:' + key;
  const n = Number(await redis('INCR', k));
  if (n === 1) await redis('EXPIRE', k, windowSec);
  return n <= limit;
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Admin session: signed, HttpOnly cookie (no database needed) ---------- */
const COOKIE = 'inkwake_admin';
const SESSION_MS = 8 * 60 * 60 * 1000;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 24) throw new Error('session_secret_missing');
  return s;
}
const sign = (p) => crypto.createHmac('sha256', secret()).update(p).digest('base64url');

function makeSessionCookie(user) {
  const payload = user + '.' + (Date.now() + SESSION_MS);
  const token = Buffer.from(payload).toString('base64url') + '.' + sign(payload);
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${secure}`;
}
function clearSessionCookie() {
  const secure = process.env.VERCEL ? '; Secure' : '';
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
}

function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach((p) => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
  return out;
}

function isAdmin(req) {
  try {
    const tok = cookies(req)[COOKIE];
    if (!tok) return false;
    const [b64, sig] = tok.split('.');
    const payload = Buffer.from(b64, 'base64url').toString();
    const expected = sign(payload);
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
    const i = payload.lastIndexOf('.');
    const user = payload.slice(0, i);
    const exp = Number(payload.slice(i + 1));
    return !!process.env.ADMIN_USER && user === process.env.ADMIN_USER && exp > Date.now();
  } catch (e) { return false; }
}

/* Every admin call must be a same-site fetch carrying this header (a cross-site form cannot add it). */
const csrfOk = (req) => req.headers['x-requested-with'] === 'inkwake-admin';

/* Returns true when the request may continue; otherwise it has already answered. */
function requireAdmin(req, res) {
  if (req.method !== 'GET' && !csrfOk(req)) { send(res, 403, { error: 'forbidden' }); return false; }
  if (!isAdmin(req)) { send(res, 401, { error: 'not_signed_in' }); return false; }
  return true;
}

function fail(res, e) {
  const code = e && e.message;
  if (code === 'storage_not_configured') return send(res, 503, { error: 'storage_not_configured', message: 'Storage is not connected yet (add Upstash Redis in Vercel).' });
  if (code === 'session_secret_missing') return send(res, 500, { error: 'session_secret_missing', message: 'SESSION_SECRET is not set (24+ characters).' });
  console.error(e);
  return send(res, 500, { error: 'server_error' });
}

/* Personal, single-use review links: only an email sent from the admin page carries one. */
const TOKEN_RE = /^[A-Za-z0-9_-]{20,40}$/;
const TOKEN_DAYS = 30;
const tokenKey = (t) => 'inkwake:rtoken:' + t;
async function makeReviewToken(email, name) {
  const tok = crypto.randomBytes(18).toString('base64url');
  await redis('SET', tokenKey(tok), JSON.stringify({ email, name: name || '', at: Date.now() }), 'EX', TOKEN_DAYS * 86400);
  return tok;
}
async function readReviewToken(tok) {
  if (!TOKEN_RE.test(String(tok || ''))) return null;
  const raw = await redis('GET', tokenKey(tok));
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
/* true only for the first caller: the link works once */
async function useReviewToken(tok) { return Number(await redis('DEL', tokenKey(tok))) === 1; }

module.exports = { makeReviewToken, readReviewToken, useReviewToken, redis, redisReady, send, body, clientIp, rateLimit, safeEqual, sleep, makeSessionCookie, clearSessionCookie, isAdmin, requireAdmin, csrfOk, fail };
