# V-Finance

Personal finance management PWA: accounts, income cycles, goals, investments,
credit cards and a recommendation-only allocation engine. INR, Asia/Kolkata.

## Layout

| Package | What it holds |
|---|---|
| `shared/` (`@vfin/shared`) | Money in integer paise, INR formatting, IST calendar helpers, net worth / cash flow / goal calculations, seed profile, dashboard summary builder. Pure and unit-tested. |
| `server/` (`@vfin/server`) | Express 5 + Mongoose API. Firebase ID-token verification on every `/api/v1` route, helmet, CORS allowlist, rate limiting, validated env. |
| `client/` (`@vfin/client`) | React 19 + Vite + Tailwind v4 + shadcn-style components, React Router, TanStack Query, Zustand, Recharts. |

Financial rules live in `shared` and are executed by the server. The client only renders numbers.

## Run locally

```bash
npm install
npm run dev:client          # http://localhost:5173 — demo mode without Firebase config
cp server/.env.example server/.env   # fill MONGODB_URI and FIREBASE_SERVICE_ACCOUNT_BASE64
npm run dev:server          # http://localhost:4000/health
```

Demo mode: when `client/.env.local` has no Firebase values, the app shows the seed
profile with illustrative monthly history, clearly labelled as sample data.

## Checks

```bash
npm run typecheck
npm test
npm run build
```

## Money rules

- Amounts are integer paise (`₹1 = 100`). Rupee floats exist only at input/display edges.
- Rates and shares are integer basis points (`10_000 = 100%`).
- Net worth = bank balances + investment valuations − recorded liabilities. Each holding is counted once; duplicates throw.
- Transfers between own accounts are neither income nor expense.
- Goal progress counts confirmed contributions only. Required monthly amounts round up to the rupee.
- Expected income is never treated as received.
