# MasterCallers Training Office
Run npm run build, npm run validate and npm test with Node 22+. The office is a plain Cloudflare Worker: `npm run build` produces dist/server/index.js (the Worker entry, with the office's static assets inlined) and dist/wrangler.toml (the deploy config). Deploy with `npx wrangler deploy -c dist/wrangler.toml`, or upload the bundle in the Cloudflare dashboard with the same binding and vars. The Worker uses a private R2 binding named BUCKET and an OWNER_EMAIL environment setting for the first administrator.

Sign-in is website-native, backed by MasterCallers' own Supabase project. Students and staff sign in and sign up on the office's own /login and /signup pages with an email and password; nobody needs a ChatGPT account. On sign-in or sign-up the Worker calls the Supabase Auth endpoints with the project anon key and sets httpOnly session cookies; on every request it verifies the access token against the project's JWKS (checking signature, expiry, issuer and audience) and refreshes an expired token once from the refresh cookie. Identity is verified from Supabase-issued JWTs only, never from request headers. Set SUPABASE_URL and SUPABASE_ANON_KEY as Worker vars; the anon key is a public client key supplied per deployment, and the Worker never uses a service-role key. The OWNER_EMAIL account is administrator, and a user whose public.profiles row in Supabase has role 'admin' is administrator too; everyone else is a student (or an instructor assigned in the office's Staff roles).

The public catalog seeds the initial course listing. Published online changes persist in the office. Versioned uploads are stored outside Git in private object storage. The office links to the existing instructor presentations. Upload course-specific student files in Materials and assign their versions to a class.

Records are atomically saved in a version-checked R2 object. Conflicting writes retry against fresh records. Designed for the initial training operation; migrate structured records to a transactional database before substantial growth. Payments are a reconciliation ledger. Portal notifications appear in the recipient inbox.

A configured Resend sender enables optional staff-triggered email delivery and provider-status refresh. Set RESEND_API_KEY and MAIL_FROM as Worker secrets. Otherwise all messages stay in the portal. Card collection is outside the payment ledger. Staff can reconcile actual receipts, sponsorships and refunds here.

The private deployment build can supply private-materials/index.json and course files. Never commit these assets or generated Worker bundles to the public GitHub repository. Ordinary GitHub builds work without the optional pack. Administrators can also upload versioned materials through the application.

## Paid registration (Stripe Checkout)

The office's R2 ledger is the only seat inventory for MasterCallers, NorCal AI Works and Becoming Iconic. `src/checkout.js` adds:

- `POST /api/checkout/start`: server-side quote and capacity check, a 35-minute seat hold (compare-and-swap), then a Stripe Checkout Session created with an idempotency key. Accepts JSON or a plain form post from an allowed origin. Refuses to sell when the Stripe total differs from the ledger quote.
- `POST /api/stripe/webhook`: verifies `Stripe-Signature` (HMAC-SHA256, 5-minute tolerance), deduplicates event IDs, and handles `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired` and `charge.refunded`. A seat is confirmed only here, and only when the amount and currency match. A payment that lands after its seat was released and the class filled is recorded for staff review, never seated over capacity.
- `POST /api/checkout/cancel`, `GET /api/checkout/status?cs=`: release a cancelled hold after Stripe confirms expiry; report confirmed/pending/released/refunded/review.
- `POST /api/complimentary`: Becoming Iconic seat, same roster and capacity. Requires a signed-in office account and a MinistryRealm membership assertion (HS256 JWT, `iss=ministryrealm`, `aud=mastercallers-training-office`, `org`=configured church, `status=active`, lifetime under one hour, `email` equal to the signed-in email). Returns 503 until the integration secrets exist. Never calls Stripe.
- Admin `importSession` (from `seed/january-2027-sessions.json`, always imported closed) and `openSession`. Sessions sell only when opened, every price ID is a verified `price_…`, Stripe secrets are set, and a future meeting exists.

Worker secrets (set with `npx wrangler secret put NAME -c dist/wrangler.toml`; never commit or paste them in chat):

| Name | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe secret or restricted key (`sk_test_…` / `rk_test_…` for test mode). Restricted key needs Checkout Sessions write and Prices read. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the endpoint `https://<office>/api/stripe/webhook` subscribed to the five events above. |
| `MINISTRYREALM_ASSERTION_SECRET` | Shared HS256 secret used by MinistryRealm to sign membership assertions. |

Worker vars: `CHECKOUT_RETURN_ORIGINS=https://norcalaiworks.org,https://mastercallers.ai` and `MINISTRYREALM_ORG_ID=<Iconic Church org id in MinistryRealm>`.

Tests: `npm run build && npm test` runs the checkout suite with mocked Stripe and isolated storage.
