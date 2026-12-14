# Kuttu (కుట్టు) — Digital Tailor's Register PWA

Mobile-first, bilingual (Telugu + English) Progressive Web App built for independent tailoring shops and boutiques in India.

## Tech Stack
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS, Lucide Icons, Serwist PWA (`@serwist/next`)
- **Backend & Auth:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`) with Row-Level Security (RLS), triggers, and atomic RPCs (`create_order`, `mark_delivered`)
- **Offline State:** TanStack Query (`@tanstack/react-query`) + IndexedDB (`idb`) offline write queue (`src/lib/offlineQueue.ts`)
- **Media:** Cloudinary signed uploads (`/api/sign-upload`) with client-side WebP/JPEG compression (`max 1024px`, `75%` quality)
- **Monitoring:** Sentry (`@sentry/nextjs`)

---

## 1. Local Environment Setup

Copy `.env.local.example` to `.env.local` and fill in your credentials:

```bash
cp .env.local.example .env.local
```

Required environment variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` (same value as `CLOUDINARY_CLOUD_NAME`, used for image delivery URLs)
- `NEXT_PUBLIC_SENTRY_DSN` (optional)

Install dependencies and run the dev server:

```bash
npm install
npm run dev
```

---

## 2. Supabase Database Migration

Push `supabase/migrations/0001_init.sql`, `supabase/migrations/0002_multi_garment_and_templates.sql`, and `supabase/migrations/0003_chethipani_and_calendar.sql` to your Supabase project using the Supabase CLI or SQL Editor:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

Or copy the contents of `supabase/migrations/0001_init.sql` directly into **Supabase Dashboard → SQL Editor → Run**.

This sets up:
- Multi-tenant `shops` and `profiles` tables with `handle_new_user()` trigger
- `customers` (`+91[6-9]XXXXXXXXX` validation), `measurements`, `measurement_versions` (auto-versioned via `archive_measurement()` trigger)
- `orders` with `specs_snapshot`, `status` timestamps trigger (`stamp_status_times()`), and idempotency via `client_request_id`
- `payments` ledger and `dashboard_orders` IST (`Asia/Kolkata`) view
- Atomic `create_order` and `mark_delivered` PostgreSQL RPCs

---

## 3. Google OAuth & Magic Link Setup (Supabase Auth)

1. In **Supabase Dashboard → Authentication → URL Configuration**:
   - Set **Site URL** to `https://your-domain.vercel.app` (or `http://localhost:3000` for local dev).
   - Add **Redirect URLs**:
     - `http://localhost:3000/auth/callback`
     - `https://your-domain.vercel.app/auth/callback`
2. In **Authentication → Providers → Google**:
   - Enable Google OAuth and paste your Google Cloud OAuth **Client ID** and **Client Secret**.
   - In Google Cloud Console, add `https://<your-project-ref>.supabase.co/auth/v1/callback` as an Authorized Redirect URI.
3. **Email Magic Link** works out of the box via Supabase Auth OTP.

---

## 4. Cloudinary Keys Setup

1. Create a free Cloudinary account and copy your **Cloud Name**, **API Key**, and **API Secret** from the Dashboard.
2. Add them to `.env.local` (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, and `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`).
3. Signed uploads are authenticated per-user via `POST /api/sign-upload` and scoped to `kuttu/<shop_id>`.

---

## 5. Production Build & Vercel Deployment

Verify TypeScript and build locally:

```bash
npm run typecheck
npm run build
```

Deploy to Vercel:
1. Import the repository in [Vercel](https://vercel.com).
2. Add all environment variables from `.env.local.example` under **Project Settings → Environment Variables**.
3. Deploy — Vercel automatically builds with `npm run build` and serves the PWA manifest and service worker.
