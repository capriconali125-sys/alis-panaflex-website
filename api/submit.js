/* POST /api/submit - sends a form notification through Resend.
   Required env (Vercel): RESEND_API_KEY, MAIL_FROM. Optional: MAIL_TO. */
import { Resend } from 'resend';

const KINDS = ['contact', 'quote', 'voucher'];
const TO_DEFAULT = 'capriconali125@gmail.com';
const RED = '#ED0B14';
const INK = '#111111';
const MUTED = '#6b6b6b';

const lim = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function renderEmail({ kicker, heading, intro, rows = [], code = '', note = '' }) {
  const rowsHtml = rows.map(([k, v]) => `
      <tr>
        <td style="padding:10px 12px 10px 0;border-bottom:1px solid #ececec;font:700 10px/1.5 Arial,Helvetica,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:${MUTED};width:34%;vertical-align:top;white-space:nowrap;">${esc(k)}</td>
        <td style="padding:10px 0;border-bottom:1px solid #ececec;font:400 14px/1.6 Arial,Helvetica,sans-serif;color:${INK};vertical-align:top;">${esc(v).replace(/\n/g, '<br>')}</td>
      </tr>`).join('');
  const codeHtml = code ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">
        <tr>
          <td align="center" style="padding:22px 16px;border:2px dashed ${RED};background:#fff7f7;">
            <div style="font:700 10px/1.4 Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:${MUTED};margin-bottom:8px;">Your 20% voucher code</div>
            <div style="font:800 32px/1.1 'Courier New',Courier,monospace;letter-spacing:.1em;color:${RED};">${esc(code)}</div>
          </td>
        </tr>
      </table>` : '';
  const noteHtml = note ? `<p style="margin:16px 0 0;font:400 12px/1.7 Arial,Helvetica,sans-serif;color:${MUTED};">${note}</p>` : '';

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:0;background:#f4f2f0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2f0;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-top:5px solid ${RED};">
        <tr>
          <td style="padding:26px 30px 18px;">
            <div style="font:900 22px/1 Arial,Helvetica,sans-serif;letter-spacing:-.02em;color:${INK};text-transform:uppercase;">ALI'S <span style="color:${RED};">PANAFLEX</span></div>
            <div style="font:700 9px/1.5 Arial,Helvetica,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:${MUTED};margin-top:8px;">Print &amp; Signage &middot; Hyderabad</div>
          </td>
        </tr>
        <tr><td style="padding:0 30px;"><div style="border-top:1px solid #ececec;"></div></td></tr>
        <tr>
          <td style="padding:24px 30px 6px;">
            <div style="font:700 10px/1.4 Arial,Helvetica,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:${RED};">${esc(kicker)}</div>
            <h1 style="margin:10px 0 12px;font:800 24px/1.15 Arial,Helvetica,sans-serif;letter-spacing:-.02em;color:${INK};">${esc(heading)}</h1>
            ${intro ? `<p style="margin:0 0 18px;font:400 14px/1.65 Arial,Helvetica,sans-serif;color:#444444;">${intro}</p>` : ''}
            ${codeHtml}
            ${rowsHtml ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml}
            </table>` : ''}
            ${noteHtml}
          </td>
        </tr>
        <tr>
          <td style="padding:22px 30px 28px;">
            <div style="border-top:1px solid #ececec;padding-top:16px;font:400 12px/1.7 Arial,Helvetica,sans-serif;color:${MUTED};">
              Ali's Panaflex &middot; Station Road, Hyder Chowk, Hyderabad, Sindh<br>
              <a href="tel:+923153281391" style="color:${INK};text-decoration:none;">0315-3281391</a> &middot;
              <a href="tel:+923003065993" style="color:${INK};text-decoration:none;">0300-3065993</a> &middot;
              <a href="https://alispanaflex.art" style="color:${RED};text-decoration:none;">alispanaflex.art</a>
            </div>
          </td>
        </tr>
      </table>
      <div style="max-width:600px;margin:14px auto 0;font:400 10px/1.5 Arial,Helvetica,sans-serif;color:#9a9a9a;text-align:center;">Sent from the Ali's Panaflex website form.</div>
    </td></tr>
  </table>
</body>
</html>`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'method-not-allowed' });
  }

  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;
  const shopInbox = process.env.MAIL_TO || TO_DEFAULT;

  const body = req.body || {};
  const kind = lim(body.kind, 20);
  if (!KINDS.includes(kind)) return res.status(400).json({ error: 'bad-kind' });

  const name = lim(body.name, 200);
  const email = lim(body.email, 320);
  const phone = lim(body.phone, 40);
  const service = lim(body.service, 300);
  const message = lim(body.message, 5000);
  const code = lim(body.code, 40);

  let mail;
  let replyTo = '';

  if (kind === 'contact') {
    if (!name || !phone || !message) return res.status(400).json({ error: 'missing-fields' });
    mail = {
      subject: 'New enquiry - ' + (service || 'General'),
      kicker: 'Website enquiry',
      heading: 'New enquiry from ' + name,
      intro: 'A visitor sent a message through the contact form.',
      rows: [['Name', name], ['Phone', phone], ['Service', service || 'General enquiry'], ['Message', message]]
    };
  } else if (kind === 'quote') {
    if (!name || !email || !service) return res.status(400).json({ error: 'missing-fields' });
    replyTo = email;
    mail = {
      subject: 'Quote request - ' + service + ' - ' + name,
      kicker: 'Quote request',
      heading: 'Quote request from ' + name,
      intro: 'A visitor submitted a quote brief through the website.',
      rows: [
        ['Name', name],
        ['Email', email],
        ['Phone', phone],
        ['Service', service],
        ['Business', lim(body.business, 200) || 'Not provided'],
        ['Size / qty', lim(body.quantity, 200) || '-'],
        ['Design file', lim(body.design_file, 200) || 'None attached'],
        ['Notes', message || 'No additional instructions.']
      ]
    };
  } else {
    if (!email || !code) return res.status(400).json({ error: 'missing-fields' });
    replyTo = email;
    mail = {
      subject: 'Your 20% voucher - ' + code,
      kicker: '20% voucher',
      heading: 'Here is your 20% voucher',
      intro: 'Thanks for signing up. Keep this code - it is your one voucher for this email address.',
      code,
      rows: [['Email', email]],
      note: 'Show this code at the workshop or send it on WhatsApp to redeem 20% off. One voucher per email address.'
    };
  }

  const text = [
    mail.heading,
    '',
    ...mail.rows.map(([k, v]) => k + ': ' + v),
    code ? '\nVoucher code: ' + code : '',
    '',
    "Ali's Panaflex - Station Road, Hyder Chowk, Hyderabad, Sindh",
    '0315-3281391 / 0300-3065993 - https://alispanaflex.art'
  ].filter(Boolean).join('\n');

  try {
    if (!key || !from) return res.status(500).json({ error: 'mail-not-configured' });
    const resend = new Resend(key);
    const { error } = await resend.emails.send({
      from,
      to: kind === 'voucher' ? email : shopInbox,
      subject: mail.subject,
      text,
      html: renderEmail(mail),
      ...(replyTo ? { replyTo } : {}),
      ...(kind === 'voucher' && shopInbox ? { cc: [shopInbox] } : {})
    });
    if (error) return res.status(502).json({ error: 'send-failed' });
    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(502).json({ error: 'send-failed' });
  }
}
