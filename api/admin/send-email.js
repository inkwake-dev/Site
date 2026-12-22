'use strict';
const nodemailer = require('nodemailer');
const u = require('../_lib/util');

const CATEGORIES = ['review', 'leads', 'freelance', 'custom'];
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const MAX_PER_SEND = 40;      // keeps one request inside the function time limit
const MAX_PER_DAY = 400;      // Gmail allows about 500 a day; stay below it
const OPT_OUT = '\n\n--\nIf you would rather not hear from us, just reply "stop" and we will not write again.';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const html = (text) => esc(text).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, '<br>');

/* "a@x.com, Priya <p@y.com>" or one per line */
function parseRecipients(raw) {
  const seen = new Set(); const ok = []; const bad = [];
  String(raw || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).forEach((tok) => {
    const m = tok.match(/^(.*?)<([^>]+)>$/);
    const email = (m ? m[2] : tok).trim().toLowerCase();
    const name = m ? m[1].replace(/["']/g, '').trim() : '';
    if (!EMAIL.test(email)) { bad.push(tok); return; }
    if (seen.has(email)) return;
    seen.add(email); ok.push({ email, name });
  });
  return { ok, bad };
}

module.exports = async (req, res) => {
  try {
    if (!u.requireAdmin(req, res)) return;

    if (req.method === 'GET') {            // recent sends
      const rows = u.redisReady() ? await u.redis('LRANGE', 'inkwake:maillog', 0, 19) : [];
      return u.send(res, 200, { log: rows.map((r) => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean) });
    }
    if (req.method !== 'POST') return u.send(res, 405, { error: 'method' });
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
      return u.send(res, 500, { error: 'mail_not_configured', message: 'GMAIL_USER / GMAIL_APP_PASSWORD are not set in Vercel.' });
    }

    const b = u.body(req);
    const category = String(b.category || '');
    const subject = String(b.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 150);
    const message = String(b.message || '').trim().slice(0, 5000);
    if (!CATEGORIES.includes(category)) return u.send(res, 400, { error: 'category', message: 'Choose a category.' });
    if (!subject) return u.send(res, 400, { error: 'subject', message: 'Add a subject.' });
    if (!message) return u.send(res, 400, { error: 'message', message: 'Write the message.' });
    const { ok: to, bad } = parseRecipients(b.recipients);
    if (bad.length) return u.send(res, 400, { error: 'recipients', message: 'Not valid: ' + bad.slice(0, 5).join(', ') });
    if (!to.length) return u.send(res, 400, { error: 'recipients', message: 'Add at least one email address.' });
    if (to.length > MAX_PER_SEND) return u.send(res, 400, { error: 'too_many', message: `Send at most ${MAX_PER_SEND} addresses at a time.` });

    if (u.redisReady()) {
      const day = new Date().toISOString().slice(0, 10);
      const used = Number(await u.redis('INCRBY', 'inkwake:mailday:' + day, to.length));
      await u.redis('EXPIRE', 'inkwake:mailday:' + day, 172800);
      if (used > MAX_PER_DAY) return u.send(res, 429, { error: 'daily_limit', message: `Daily limit of ${MAX_PER_DAY} emails reached.` });
    }

    const proto = /^localhost|^127\./.test(req.headers.host || '') ? 'http' : 'https';
    const reviewLink = `${proto}://${req.headers.host}/review`;
    const withOptOut = category === 'leads' || category === 'freelance';
    const transport = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });

    const results = [];
    for (const r of to) {                   // one message per person, so nobody sees the other addresses
      let text = message.replace(/\{\{\s*name\s*\}\}/gi, r.name || 'there').replace(/\{\{\s*reviewLink\s*\}\}/gi, reviewLink);
      if (withOptOut) text += OPT_OUT;
      try {
        await transport.sendMail({
          from: `"Inkwake" <${process.env.GMAIL_USER}>`,
          to: r.name ? `"${r.name}" <${r.email}>` : r.email,
          replyTo: process.env.GMAIL_USER,
          subject, text, html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#222">${html(text)}</div>`,
        });
        results.push({ to: r.email, ok: true });
      } catch (e) {
        results.push({ to: r.email, ok: false, error: (e && e.responseCode === 535) ? 'Gmail refused the login (check the app password)' : 'Could not send' });
      }
    }
    const sent = results.filter((r) => r.ok).length;
    if (u.redisReady()) {
      await u.redis('LPUSH', 'inkwake:maillog', JSON.stringify({ at: Date.now(), category, subject, sent, failed: results.length - sent }));
      await u.redis('LTRIM', 'inkwake:maillog', 0, 99);
    }
    return u.send(res, 200, { ok: true, sent, failed: results.length - sent, results });
  } catch (e) { return u.fail(res, e); }
};
