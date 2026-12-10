/**
 * Optional SMTP delivery.
 *
 * Nothing is sent unless SMTP_HOST / SMTP_USER / SMTP_PASS are set. That keeps the
 * project runnable with no third-party account, and makes the "forgot password" page
 * honest: when mail is not configured the API says so instead of promising an email
 * that will never arrive.
 *
 * Any SMTP provider works - Brevo, Resend, Mailgun, or a Gmail app password.
 */
let transport = null;
let loaded = false;

/** The SMTP port, trimmed of any stray whitespace or trailing comment. */
function PORT() {
  const raw = String(process.env.SMTP_PORT || 587).trim().split(/\s|#/)[0];
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 587;
}

function isConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransport() {
  if (!isConfigured()) return null;
  if (!loaded) {
    const nodemailer = require('nodemailer');
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: PORT(),
      secure: PORT() === 465,
      requireTLS: PORT() === 587,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // without these a blocked port or dead DNS hangs for minutes
      // the browser gives up at 15s, so the whole attempt must finish inside that
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });
    loaded = true;
  }
  return transport;
}

/** Sends the reset link. Returns true when the message was accepted by the server. */
async function sendPasswordReset({ to, name, token, appUrl }) {
  const mailer = getTransport();
  if (!mailer) return false;

  // the link must work for the recipient: prefer the configured public URL, then the one
  // the hosting platform injects, and only then localhost
  const base = (appUrl || process.env.APP_URL || process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5000').replace(/\/$/, '');
  const link = `${base}/reset-password.html?token=${encodeURIComponent(token)}`;

  try {
    await send(mailer, { to, name, link });
  } catch (err) {
    throw new Error(explain(err));
  }
  return true;
}

/** Turns an SMTP failure into the sentence the person setting it up needs to read. */
function explain(err) {
  const code = err.code || '';
  const text = String(err.response || err.message || '');

  if (code === 'EAUTH' || /535|Invalid login|authentication failed/i.test(text)) {
    return `${err.message} - the SMTP login is the one Brevo shows on the SMTP tab (usually something@smtp-brevo.com), and the password must be an SMTP key, not your Brevo account password.`;
  }
  if (/550|sender|from address/i.test(text)) {
    return `${err.message} - Brevo only sends from a verified sender: add this address under Senders, click the link in the confirmation email, then try again.`;
  }
  if (code === 'ETIMEDOUT' || code === 'ECONNECTION' || code === 'ESOCKET') {
    return `${err.message} - the port is unreachable. Try SMTP_PORT=587, then 2525.`;
  }
  return err.message;
}

async function send(mailer, { to, name, link, subject, lead, cta }) {
  const heading = subject || 'Reset your Lostly password';
  const message = lead || 'Use this link to choose a new password. It works once and expires in 30 minutes.';
  const button = cta || 'Reset my password';

  await mailer.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject: heading,
    text: `Hello ${name || 'there'},\n\n${message}\n\n${link}\n\nIf you did not ask for this, you can ignore this email.\n\n— Lostly, Campus Lost & Found`,
    html: `<p>Hello ${name || 'there'},</p>
<p>${message}</p>
<p><a href="${link}">${button}</a></p>
<p style="color:#5b6670;font-size:13px">If you did not ask for this, you can ignore this email.</p>
<p style="color:#5b6670;font-size:13px">— Lostly, Campus Lost &amp; Found</p>`,
  });
  return true;
}

/**
 * Actually connects and authenticates, without sending anything. This is what tells the
 * difference between "the keys are present" and "the keys work from this host" - a blocked
 * port and a wrong password both look like silence otherwise.
 */
async function verify() {
  const mailer = getTransport();
  if (!mailer) return { ok: false, reason: 'not-configured' };
  try {
    await mailer.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: explain(err), code: err.code || null };
  }
}

/** Sends the "confirm your address" link. Returns true when the server accepted it. */
async function sendVerification({ to, name, token, appUrl }) {
  const mailer = getTransport();
  if (!mailer) return false;

  const base = (appUrl || process.env.APP_URL || process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || 'http://localhost:5000').replace(/\/$/, '');
  const link = `${base}/verify-email.html?token=${encodeURIComponent(token)}`;

  try {
    await send(mailer, {
      to,
      name,
      link,
      subject: 'Confirm your Lostly account',
      lead: 'Confirm this address to finish setting up your account. You can browse without it, but posting a listing or claiming an item needs a confirmed address.',
      cta: 'Confirm my email address',
    });
  } catch (err) {
    throw new Error(explain(err));
  }
  return true;
}

module.exports = { isConfigured, sendPasswordReset, sendVerification, verify, PORT };
