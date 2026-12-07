# Deploying Ali's Panaflex

Static site: plain HTML files at the repository root, plus `assets/`, `images/`, `favicon/`.
No build step is required for hosting. The page generator lives outside this folder.

## 1. Vercel

### Option A - Vercel dashboard (recommended)
1. Push this folder to a GitHub/GitLab/Bitbucket repository.
2. On vercel.com: **Add New → Project**, import the repository.
3. Settings:
   - **Framework preset:** Other
   - **Build command:** leave empty
   - **Output directory:** leave empty (root)
   - **Install command:** leave empty
4. **Deploy**. Every push to the main branch redeploys.
5. `vercel.json` already adds security headers and cache rules. `404.html` is served
   automatically for unknown URLs.

### Option B - Vercel CLI
```powershell
npm i -g vercel
cd "G:\Ali's Panaflex (Website)"
vercel          # preview deployment
vercel --prod   # production
```

### Custom domain (alispanaflex.art)
1. Vercel → Project → **Settings → Domains** → add `alispanaflex.art` and `www.alispanaflex.art`.
2. At your domain registrar, create exactly the records Vercel shows there
   (typically an `A` record for the apex domain and a `CNAME` for `www`).
3. Wait for DNS to propagate; Vercel issues the SSL certificate automatically.

### After deploy, check
- https://alispanaflex.art/ loads and the loader plays once.
- `/privacy%20policy.html`, `/terms%20%26%20services.html`, `/404.html` resolve.
- `robots.txt`, `sitemap.xml`, `llm.txt`, `favicon/site.webmanifest` are reachable.
- Google Analytics `G-YPLD7D0YZS` receives page views.

---

## 2. Resend (email)

1. Create an account at resend.com and add your domain **alispanaflex.art** under **Domains**.
2. Resend gives you DNS records - add them at your registrar:
   - `MX` + `TXT` (SPF) for sending
   - `TXT` DKIM record
   - optional `TXT` DMARC record (e.g. `v=DMARC1; p=none;`)
3. Wait until Resend shows the domain as **Verified**.
4. Create an **API key** (starts with `re_`). This is the `RESEND_API_KEY`.
5. Choose a sender address on the verified domain, e.g. `Ali's Panaflex <hello@alispanaflex.art>`.
   The workshop inbox that receives enquiries is `capriconali125@gmail.com`.

> You cannot send email from an arbitrary address (like a Gmail address) through Resend
> unless that domain is verified. Verify `alispanaflex.art` and send from it.

---

## 3. Supabase (database for form submissions)

**Already set up** in project `vobbexpahxbheysbnxsq` (`https://vobbexpahxbheysbnxsq.supabase.co`):
the `public.form_submissions` table exists with Row Level Security and an
insert-only policy for `anon`/`authenticated`. No one can read the rows with the
public key; read them in the Supabase dashboard (Table editor / SQL editor) or
with the service role key.

Migration applied (`apply_migration` → `create_form_submissions`):

```sql
create table if not exists public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  form_type text not null check (form_type in ('contact','quote','voucher')),
  name text,
  email text,
  phone text,
  subject text,
  message text,
  payload jsonb not null default '{}'::jsonb
);

alter table public.form_submissions enable row level security;

create policy "Anyone can submit a form"
  on public.form_submissions
  for insert
  to anon, authenticated
  with check (
    char_length(coalesce(name, '')) <= 200
    and char_length(coalesce(email, '')) <= 320
    and char_length(coalesce(phone, '')) <= 40
    and char_length(coalesce(subject, '')) <= 300
    and char_length(coalesce(message, '')) <= 5000
  );

create index if not exists form_submissions_created_at_idx
  on public.form_submissions (created_at desc);
```

The site uses the **publishable key** (`sb_publishable_...`) in `assets/site.js`.
That key is meant to be public; RLS is what protects the data. The
**service_role key** must never appear in the site - it is only for a server
function or the dashboard.

Vouchers are also enforced in the database: `public.voucher_claims` (one row per
email) plus the `public.claim_voucher(email)` function. It returns the existing
code if that email already claimed a voucher, otherwise it creates a random
unique `AP20-XXXX` code. The browser calls it through `/rest/v1/rpc/claim_voucher`;
the table itself is not readable with the public key.

---

## 4. Connecting both to the forms

**Current state:**
- Contact, quote and voucher submissions are saved to Supabase from the browser
  (`saveSubmission()` in `assets/site.js` → `POST /rest/v1/form_submissions`).
- Email delivery still uses EmailJS.
- To move email to Resend, add a Vercel serverless function, e.g. `api/submit.js`:

```js
import { createClient } from '@supabase/supabase-js';
import { Resend } from 'resend';

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
const resend = new Resend(process.env.RESEND_API_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { form_type, name, email, phone, subject, message, payload } = req.body || {};
  if (!form_type || !name || !(email || phone)) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const { error } = await supabase.from('form_submissions').insert({
    form_type, name, email, phone, subject, message, payload
  });
  if (error) return res.status(500).json({ error: 'Could not save submission' });

  await resend.emails.send({
    from: process.env.MAIL_FROM,
    to: process.env.MAIL_TO,
    replyTo: email || undefined,
    subject: `New ${form_type} enquiry - ${name}`,
    text: [
      `Type: ${form_type}`,
      `Name: ${name}`,
      email && `Email: ${email}`,
      phone && `Phone: ${phone}`,
      subject && `Subject: ${subject}`,
      message && `Message:\n${message}`
    ].filter(Boolean).join('\n')
  });

  return res.status(200).json({ ok: true });
}
```

`package.json` (at the repository root) needs:
```json
{
  "private": true,
  "dependencies": {
    "@supabase/supabase-js": "^2",
    "resend": "^4"
  }
}
```

Then in `assets/site.js`, replace the EmailJS `send` calls with:
```js
fetch('/api/submit', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ form_type: 'contact', name, email, phone, subject, message })
});
```

### Environment variables (Vercel → Project → Settings → Environment Variables)
| Name | Value | Where |
| --- | --- | --- |
| `RESEND_API_KEY` | `re_...` | server (secret) |
| `MAIL_FROM` | `Ali's Panaflex <hello@alispanaflex.art>` | server |
| `MAIL_TO` | `capriconali125@gmail.com` (optional, this is the default) | server |

The Supabase keys are not needed by the function: the browser writes rows with the
publishable key and RLS. Never put the service_role key or the Resend key in
HTML/JS that ships to the browser. Redeploy after adding or changing variables.

`api/submit.js` is already in the repo, and the site tries it first, falling back to
EmailJS automatically if the endpoint is unavailable or not configured.

### What to send me when you want this wired
- Supabase project URL (and where to put the service role key: Vercel env only).
- Resend API key (Vercel env only) and the verified sender address.
- Whether the voucher code flow should also be stored in Supabase.
