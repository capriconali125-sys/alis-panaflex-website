/* POST /api/submit - sends a form notification through Resend.
   Required env (Vercel): RESEND_API_KEY, MAIL_FROM. Optional: MAIL_TO. */
import { Resend } from 'resend';

const KINDS = ['contact', 'quote', 'voucher'];
const TO_DEFAULT = 'capriconali125@gmail.com';

const lim = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method-not-allowed' });
  }

  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  const to = process.env.MAIL_TO || TO_DEFAULT;

  const body = req.body || {};
  const kind = lim(body.kind, 20);
  if (!KINDS.includes(kind)) return res.status(400).json({ error: 'bad-kind' });

  const name = lim(body.name, 200);
  const email = lim(body.email, 320);
  const phone = lim(body.phone, 40);
  const service = lim(body.service, 300);
  const message = lim(body.message, 5000);
  const code = lim(body.code, 40);

  let subject = '';
  const lines = [];
  let replyTo = '';

  if (kind === 'contact') {
    if (!name || !phone || !message) return res.status(400).json({ error: 'missing-fields' });
    subject = 'New enquiry - ' + (service || 'General');
    lines.push('Name: ' + name, 'Phone: ' + phone, 'Service: ' + (service || 'General enquiry'), '', message);
  } else if (kind === 'quote') {
    if (!name || !email || !service) return res.status(400).json({ error: 'missing-fields' });
    subject = 'Quote request - ' + service;
    replyTo = email;
    lines.push('Name: ' + name, 'Email: ' + email, 'Phone: ' + phone, 'Service: ' + service);
    if (body.business) lines.push('Business: ' + lim(body.business, 200));
    if (body.quantity) lines.push('Size / quantity: ' + lim(body.quantity, 200));
    if (body.design_file) lines.push('Design file: ' + lim(body.design_file, 200));
    lines.push('', message || 'No additional instructions.');
  } else {
    if (!email || !code) return res.status(400).json({ error: 'missing-fields' });
    subject = 'Voucher request - ' + email;
    replyTo = email;
    lines.push('Email: ' + email, 'Voucher code: ' + code);
  }

  try {
    if (!key || !from) return res.status(500).json({ error: 'mail-not-configured' });
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
      from,
      to,
      subject,
      text: lines.join('\n'),
      ...(replyTo ? { replyTo } : {})
    });
    if (error) return res.status(502).json({ error: 'send-failed' });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(502).json({ error: 'send-failed' });
  }
}
