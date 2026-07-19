# Shortlist — AI Resume ATS Analyzer (production)

Free ATS match score, ₹99 full report. The AI analysis **and** the paywall both
run server-side, so neither the API key nor the paid fields ever reach the
browser until payment is verified.

## How it works

```
Browser                     Next.js API (server)                 Razorpay
  │                               │                                  │
  │ POST /api/scan  ─────────────>│  Claude analyzes (key server-side)
  │   resume + JD                 │  stores FULL report in session
  │<── free fields + sessionId ───│  returns ONLY score/verdict/matched
  │                               │
  │ POST /api/pay ───────────────>│  creates Razorpay order (secret) ─> order
  │<── orderId + public key_id ───│
  │                               │
  │ Razorpay Checkout (UPI/card) ────────────────────────────────────>│ pays
  │                               │<── webhook: payment.captured ──────│
  │                               │  verify signature, mark session PAID
  │ POST /api/report ────────────>│  release FULL report ONLY if paid
  │<── full report ───────────────│  (also fast-path verifies checkout sig)
```

Two independent confirmations make it robust:
- **Webhook** (`/api/webhook`) = source of truth. Marks paid even if the user
  closes the tab after paying.
- **Checkout callback signature** (`/api/report`) = fast path, so the report
  unlocks instantly without waiting on webhook latency.

## Why this is safe (vs. the single-file demo)

| Risk in the demo | Fixed here |
|---|---|
| API key visible in browser network calls | Claude runs server-side only |
| Full report sent to browser, just CSS-blurred | Paid fields withheld until `status === "paid"` |
| Unlock button trusts the client | Unlock requires a valid Razorpay signature |
| No payment verification | HMAC-verified webhook + checkout signature |

## Setup

```bash
npm install
cp .env.example .env.local   # fill in your keys
npm run dev                  # http://localhost:3000
```

### Environment (`.env.local`)

| Var | What |
|---|---|
| `ANTHROPIC_API_KEY` | Server-side Claude key |
| `CLAUDE_MODEL` | e.g. `claude-sonnet-5` (or `claude-haiku-4-5` for lower cost) |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | From Razorpay dashboard |
| `RAZORPAY_WEBHOOK_SECRET` | Set when you create the webhook (below) |
| `REPORT_PRICE_PAISE` | `9900` = ₹99 |

### Razorpay webhook

Dashboard → **Settings → Webhooks → Add**:
- **URL:** `https://your-domain.com/api/webhook`
- **Secret:** same string as `RAZORPAY_WEBHOOK_SECRET`
- **Active events:** `payment.captured`

Locally, expose your port with a tunnel (e.g. `ngrok http 3000`) and use that URL.

## Go-live checklist

- [ ] Switch Razorpay from `rzp_test_` to live keys
- [ ] Set the webhook to the live URL + live secret
- [ ] **Swap the session store** — `src/lib/store.ts` is in-memory (wiped on
      restart, not shared across serverless instances). Back it with Redis
      (Upstash) or your DB for real traffic.
- [ ] **Swap the rate limiter** — `src/lib/ratelimit.ts` is in-memory; use
      `@upstash/ratelimit` for multi-instance.
- [ ] Add logging/alerting on `/api/scan` failures and webhook signature fails
- [ ] GST invoice on the ₹99 (compliance)
- [ ] Confirm your Claude model string is valid for your account

## Structure

```
src/
├── app/
│   ├── page.tsx            UI (client) — scan → results → pay → unlock
│   ├── layout.tsx          fonts + Razorpay checkout script
│   ├── globals.css         scanner/diagnostic design system
│   └── api/
│       ├── scan/route.ts   Claude analysis, returns free fields only
│       ├── pay/route.ts    creates Razorpay order
│       ├── webhook/route.ts payment source of truth (signed)
│       └── report/route.ts releases full report if paid
└── lib/
    ├── claude.ts           server-side model call + prompt
    ├── razorpay.ts         order + signature verification
    ├── store.ts            session store (swap for Redis)
    ├── validation.ts       zod input + model-output schemas
    ├── ratelimit.ts        per-IP limiter
    └── types.ts            free/full report split
```

## Notes

- Blueprint said Gemini; wired to Claude (native PDF parsing, no separate
  extraction step). Swap the model call in `src/lib/claude.ts` if you prefer.
- Job links are live search deep-links (LinkedIn/Naukri/Indeed India) — no
  external job API key needed.
