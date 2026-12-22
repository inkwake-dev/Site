'use strict';
const nodemailer = require('nodemailer');
const u = require('../_lib/util');

const CATEGORIES = ['review', 'leads', 'freelance', 'custom'];
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const MAX_PER_SEND = 40;      // keeps one request inside the function time limit
const MAX_PER_DAY = 400;      // Gmail allows about 500 a day; stay below it
const OPT_OUT = '\n\n--\nIf you would rather not hear from us, just reply "stop" and we will not write again.';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* The review link shows as a short readable link instead of a bare long URL; other links stay as they are. */
const html = (text, reviewLink) => esc(text)
  .replace(/(https?:\/\/[^\s<]+)/g, (m) => '<a href="' + m + '">' + (reviewLink && m === esc(reviewLink) ? 'Write your review (takes a minute)' : m) + '</a>')
  .replace(/\n/g, '<br>');
const SIGNATURE = '\n\nInkwake\nFreelance software, AI & data studio\nhttps://inkwake.vercel.app';

function transporter() {
  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user: process.env.GMAIL_USER, pass: String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '') },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
  });
}

/* Turn a Gmail/SMTP failure into a sentence the admin can act on. */
function explain(e) {
  const code = e && e.responseCode; const msg = String((e && (e.response || e.message)) || '');
  if (code === 535 || /EAUTH|Invalid login|Username and Password not accepted/i.test(msg)) return 'Gmail refused the login. Use a 16-letter App Password (no spaces) created in the same Google account as GMAIL_USER, with 2-Step Verification on.';
  if (code === 534 || /Application-specific password required/i.test(msg)) return 'Gmail needs an App Password for this account (turn on 2-Step Verification, then create one).';
  if (code === 550 || code === 553 || code === 551) return 'The address was rejected: ' + msg.replace(/\s+/g, ' ').slice(0, 120);
  if (code === 421 || code === 450 || code === 452 || /rate|limit|quota/i.test(msg)) return 'Gmail is limiting sending right now (daily limit or too fast). Try later.';
  if (/ETIMEDOUT|ECONNECTION|ESOCKET|timeout/i.test(msg)) return 'Could not reach Gmail (timed out). Try again.';
  return 'Could not send: ' + (e && e.code ? e.code + ' ' : '') + msg.replace(/\s+/g, ' ').slice(0, 100);
}

const mask = (a) => String(a || '').replace(/^(.).*(@.*)$/, '$1***$2');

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
    const configured = !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

    if (req.method === 'GET') {
      const q = new URL(req.url, 'http://x').searchParams;
      if (q.get('check')) {                 // connection check: logs in to Gmail, sends nothing
        if (!configured) return u.send(res, 200, { ok: false, message: 'GMAIL_USER / GMAIL_APP_PASSWORD are not set in Vercel.' });
        try { await transporter().verify(); return u.send(res, 200, { ok: true, sender: mask(process.env.GMAIL_USER), message: 'Connected to Gmail as ' + mask(process.env.GMAIL_USER) + '. Login works.' }); }
        catch (e) { return u.send(res, 200, { ok: false, sender: mask(process.env.GMAIL_USER), message: explain(e) }); }
      }
      const rows = u.redisReady() ? await u.redis('LRANGE', 'inkwake:maillog', 0, 19) : [];
      return u.send(res, 200, { sender: configured ? mask(process.env.GMAIL_USER) : '', log: rows.map((r) => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean) });
    }
    if (req.method !== 'POST') return u.send(res, 405, { error: 'method' });
    if (!configured) return u.send(res, 500, { error: 'mail_not_configured', message: 'GMAIL_USER / GMAIL_APP_PASSWORD are not set in Vercel.' });

    const b = u.body(req);
    const category = String(b.category || '');
    const test = b.test === true;
    const subject = (test ? '[TEST] ' : '') + String(b.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 150);
    const message = String(b.message || '').trim().slice(0, 5000);
    if (!CATEGORIES.includes(category)) return u.send(res, 400, { error: 'category', message: 'Choose a category.' });
    if (!String(b.subject || '').trim()) return u.send(res, 400, { error: 'subject', message: 'Add a subject.' });
    if (!message) return u.send(res, 400, { error: 'message', message: 'Write the message.' });
    const { ok: to, bad } = parseRecipients(b.recipients);
    if (bad.length) return u.send(res, 400, { error: 'recipients', message: 'Not valid: ' + bad.slice(0, 5).join(', ') });
    if (!to.length) return u.send(res, 400, { error: 'recipients', message: 'Add at least one email address.' });
    if (to.length > MAX_PER_SEND) return u.send(res, 400, { error: 'too_many', message: `Send at most ${MAX_PER_SEND} addresses at a time.` });

    if (u.redisReady() && !test) {
      const day = new Date().toISOString().slice(0, 10);
      const used = Number(await u.redis('INCRBY', 'inkwake:mailday:' + day, to.length));
      await u.redis('EXPIRE', 'inkwake:mailday:' + day, 172800);
      if (used > MAX_PER_DAY) return u.send(res, 429, { error: 'daily_limit', message: `Daily limit of ${MAX_PER_DAY} emails reached.` });
    }

    const needsLink = /\{\{\s*reviewLink\s*\}\}/i.test(message);
    if (category === 'review' && !needsLink) return u.send(res, 400, { error: 'message', message: 'A review request must contain {{reviewLink}}, because the review page only opens from that personal link.' });
    if (needsLink && !u.redisReady()) return u.send(res, 503, { error: 'storage_not_configured', message: 'Storage is needed to create review links.' });

    const proto = /^localhost|^127\./.test(req.headers.host || '') ? 'http' : 'https';
    const reviewBase = `${proto}://${req.headers.host}/review`;
    const withOptOut = category === 'leads' || category === 'freelance';
    const transport = transporter();
    const sender = process.env.GMAIL_USER;

    const results = [];
    for (const r of to) {                   // one message per person, so nobody sees the other addresses
      let reviewLink = '';
      try { if (needsLink) reviewLink = `${reviewBase}?t=${await u.makeReviewToken(r.email, r.name)}`; }
      catch (e) { results.push({ to: r.email, ok: false, error: 'Could not create the review link' }); continue; }
      let text = message.replace(/\{\{\s*name\s*\}\}/gi, r.name || 'there').replace(/\{\{\s*reviewLink\s*\}\}/gi, reviewLink);
      text += SIGNATURE;
      if (withOptOut) text += OPT_OUT;
      try {
        const info = await transport.sendMail({
          from: `"Inkwake" <${sender}>`,
          to: r.name ? `"${r.name}" <${r.email}>` : r.email,
          replyTo: sender,
          subject, text,
          html: `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#222">${html(text, reviewLink)}</div>`,
          headers: withOptOut ? { 'List-Unsubscribe': `<mailto:${sender}?subject=stop>` } : undefined,
        });
        const accepted = (info.accepted || []).map((a) => String(a).toLowerCase()).includes(r.email);
        results.push(accepted
          ? { to: r.email, ok: true, reply: String(info.response || '').slice(0, 80), id: String(info.messageId || '') }
          : { to: r.email, ok: false, error: 'Gmail did not accept this address' + ((info.rejected || []).length ? ' (rejected)' : '') });
      } catch (e) { results.push({ to: r.email, ok: false, error: explain(e) }); }
    }
    const sent = results.filter((r) => r.ok).length;
    if (u.redisReady()) {
      await u.redis('LPUSH', 'inkwake:maillog', JSON.stringify({ at: Date.now(), category, subject, test, sent, failed: results.length - sent,
        to: results.map((r) => ({ to: r.to, ok: r.ok, error: r.error || '' })).slice(0, 40) }));
      await u.redis('LTRIM', 'inkwake:maillog', 0, 99);
    }
    return u.send(res, 200, { ok: true, sent, failed: results.length - sent, from: mask(sender), results });
  } catch (e) { return u.fail(res, e); }
};
