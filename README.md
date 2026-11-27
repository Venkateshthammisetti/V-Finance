# V-Finance

A personal finance PWA for one household in India: bank accounts, salary and academy income,
expenses, credit cards, investments, goals, a monthly allocation engine, tax and business reserve,
reports and reminders. Amounts are in INR; dates follow Asia/Kolkata.

## Packages

| Package | What it holds |
|---|---|
| `shared/` (`@vfin/shared`) | All money rules as pure, tested functions: paise arithmetic, INR formatting, IST calendar, ledger balances, net worth, income progress, goals, allocation engine, card bills, investment positions, tax estimate, reports. Request schemas live under `@vfin/shared/schemas`. |
| `server/` (`@vfin/server`) | Express 5 + Mongoose API. Verifies a Firebase ID token on every `/api/v1` route and scopes every query to that user. |
| `client/` (`@vfin/client`) | React 19 + Vite PWA: Tailwind v4, shadcn-style components on Radix, React Router, TanStack Query, Zustand, Recharts. |

The client only renders numbers. Balances, net worth, goal progress and allocations are computed by
`@vfin/shared`, executed on the server. Demo mode (no Firebase config) runs the same shared code on the
seed profile so the UI can be tried without an account.

## Money rules

- **Integer paise everywhere** (`₹1 = 100`). Rupee floats exist only at input and display. Rates and shares are basis points (`10_000 = 100%`).
- **Balances are derived, never stored**: opening balance + transactions dated on or after the account's opening date. Earlier transactions count in monthly reports only, because the opening balance already includes them.
- **Moves are not income or spending**: transfers between own accounts, card bill payments (the purchases were counted when charged) and investment purchases (money changes form).
- **Net worth** = bank balances + investment values + card credit balances − card outstanding. Each holding is counted once; duplicates throw.
- **Expected income is never money**: salary is measured by what was credited; the academy by actual profit (fees collected − teacher payments − operating costs).
- **Allocation engine** allocates only money received this month, after academy costs, personal spending, the rest of the personal budget, the buffer, unpaid card bills and earlier set-asides — capped by both this month's surplus and free cash in the bank. Lines fill in priority order. It recommends; the user confirms. Nothing moves between real accounts.
- **Goals** progress only through confirmed contributions. Required monthly amounts round **up** to the rupee.
- **Card bills** are only "paid" when payments are recorded. Entering a statement never marks it paid.
- **Investments** use manual valuations (no live prices) plus purchases after the valuation; gold is weight × your price per gram. Profit/loss shows only when the invested amount is known.
- **Tax** is an estimate from a rate you set, clearly labelled as not tax advice.

Randomised invariant tests (`shared/src/invariants.test.ts`) check these rules over thousands of generated transactions.

## Security

- Firebase ID tokens verified with revocation check on every API call; optional UID allowlist (`ALLOWED_FIREBASE_UIDS`).
- Every query filters by the signed-in user's id; cross-user access is covered by integration tests.
- Zod validation on every body, query and route parameter; Express 5's simple query parser (no nested objects).
- Helmet headers, exact-match CORS allowlist, rate limiting, 100 kB body limit, `Cache-Control: no-store` on API responses.
- Errors never include stack traces; logs carry method, path, status and duration only — no bodies, tokens or amounts.
- Writes that create money records require an `Idempotency-Key`; retries (including offline drafts) return the original record.
- Important records are soft-deleted and every change is written to an audit log.
- Frontend: strict Content-Security-Policy (no inline scripts), HSTS, `frame-ancestors 'none'`, no `dangerouslySetInnerHTML`.
- Never stored: bank passwords, UPI PINs, card numbers or CVVs, internet-banking credentials. There is no bank integration.

Accepted audit findings (reviewed, not exploitable here): `uuid` inside `exceljs` (only `v4()` without a buffer is used, while the advisory concerns v3/v5/v6 with a buffer) and `glob`/`minimatch` inside `workbox-build` (build-time only, run on our own patterns).

## Run locally

Requires Node 22+.

```bash
npm install
cp server/.env.example server/.env          # fill in MONGODB_URI, FIREBASE_SERVICE_ACCOUNT_BASE64, ALLOWED_FIREBASE_UIDS
cp client/.env.example client/.env.local    # fill in the Firebase web config (leave empty for demo mode)
npm run dev:server                          # http://localhost:4000/health
npm run dev:client                          # http://localhost:5173
```

Checks:

```bash
npm run typecheck
npm test          # shared + server (in-memory MongoDB replica set) + client
npm run build
```

The first server test run downloads a MongoDB binary for `mongodb-memory-server`.

Icons are generated by `node client/scripts/generate-icons.mjs` (already committed under `client/public/icons`).

## Deploy

### API on Render

1. New → Blueprint → select this repository. `render.yaml` defines the service (build, start, `/health` check).
2. Set the secret environment variables in the Render dashboard:
   - `MONGODB_URI` — your Atlas connection string.
   - `FIREBASE_SERVICE_ACCOUNT_BASE64` — base64 of the service-account JSON (one line).
   - `CORS_ORIGINS` — your Vercel URL, e.g. `https://v-finance.vercel.app` (comma-separate several).
   - `ALLOWED_FIREBASE_UIDS` — your Firebase UID.
3. MongoDB Atlas → Network Access: Render's free plan has no fixed IP, so allow `0.0.0.0/0`. The database user and password still protect the cluster; use a long generated password and a user limited to the `vfinance` database.
4. Render's free plan sleeps after inactivity; the first request after a pause takes a few seconds.

### Web app on Vercel

1. New Project → import this repository → **Root Directory: `client`**. `client/vercel.json` sets install, build, SPA rewrites, caching and security headers.
2. Environment variables: `VITE_API_BASE_URL` (the Render URL) and the four `VITE_FIREBASE_*` values.
3. If the API is not on `*.onrender.com`, update `connect-src` in `client/vercel.json`.
4. Firebase console → Authentication → Settings → **Authorized domains**: add your Vercel domain.

### Install on iPhone

Open the Vercel URL in **Safari** → Share → **Add to Home Screen**. It opens full-screen like an app.
When offline it still opens; new transactions are saved as drafts on the device and sync automatically
when you are back online, without duplicates.
