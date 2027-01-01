// Paid registration tests: mocked Stripe API, signed mock webhooks, isolated
// in-memory R2 with real etag compare-and-swap. No network, no live keys.
import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync } from "node:crypto";
import worker from "../dist/server/index.js";

const SUPABASE_URL = "https://auth.example.test";
const OFFICE = "https://office.example.test";
const NORCAL = "https://norcalaiworks.org";
const WHSEC = "whsec_test_only";
const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const sb = (email) => {
  const t = Math.floor(Date.now() / 1000);
  const u = enc({ alg: "RS256", typ: "JWT", kid: "k1" }) + "." +
    enc({ sub: "sub-" + email, email, aud: "authenticated", iss: SUPABASE_URL + "/auth/v1", iat: t, exp: t + 3600 });
  return "mc_access=" + u + "." + (
    globalThis.__sign(u));
};
import { createSign } from "node:crypto";
globalThis.__sign = (u) => createSign("RSA-SHA256").update(u).sign(privateKey).toString("base64url");

// --- Mock Stripe ---------------------------------------------------------
const PRICES = { price_everyday49: 4900, price_studio599: 59900, price_team99: 9900, price_wrong: 1234 };
const stripeSessions = new Map();
let stripeCalls = [], stripeDown = false, n = 0;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin === SUPABASE_URL) {
    if (u.pathname.endsWith("jwks.json")) return Response.json({ keys: [jwk] });
    if (u.pathname === "/rest/v1/profiles") return Response.json([]);
  }
  if (u.origin === "https://api.stripe.com") {
    stripeCalls.push({ path: u.pathname, method: init.method || "GET", key: init.headers?.Authorization, idem: init.headers?.["Idempotency-Key"] });
    if (stripeDown) return Response.json({ error: { message: "down" } }, { status: 500 });
    const p = new URLSearchParams(init.body || "");
    if (u.pathname === "/v1/checkout/sessions" && init.method === "POST") {
      let total = 0;
      for (let i = 0; p.has(`line_items[${i}][price]`); i++)
        total += PRICES[p.get(`line_items[${i}][price]`)] * Number(p.get(`line_items[${i}][quantity]`));
      const cs = { id: "cs_test_" + ++n, url: "https://checkout.stripe.test/" + n, amount_total: total,
        currency: "usd", status: "open", metadata: { hold: p.get("metadata[hold]") },
        success_url: p.get("success_url"), cancel_url: p.get("cancel_url"), payment_intent: "pi_test_" + n,
        expires_at: Number(p.get("expires_at")) };
      stripeSessions.set(cs.id, cs);
      return Response.json(cs);
    }
    const m = u.pathname.match(/^\/v1\/checkout\/sessions\/(cs_[^/]+)(\/expire)?$/);
    if (m) {
      const cs = stripeSessions.get(m[1]);
      if (m[2]) {
        if (cs.status === "complete") return Response.json({ error: { code: "checkout_session_not_expirable" } }, { status: 400 });
        cs.status = "expired";
      }
      return Response.json(cs);
    }
  }
  return Response.json({ error: "not stubbed" }, { status: 404 });
};

// --- Isolated R2 with CAS and async interleaving ---------------------------
const data = new Map();
let rev = 0;
const tick = () => new Promise((r) => setTimeout(r, Math.random() * 3));
const BUCKET = {
  async get(k) { await tick(); const r = data.get(k); return r && { etag: r.etag, json: async () => JSON.parse(r.value) }; },
  async put(k, v, opt) {
    await tick();
    const old = data.get(k);
    if ((opt?.onlyIf?.etagMatches && old?.etag !== opt.onlyIf.etagMatches) || (opt?.onlyIf?.etagDoesNotMatch && old)) return null;
    const row = { etag: String(++rev), value: v }; data.set(k, row); return row;
  },
  async delete(k) { data.delete(k); },
};
const MR_SECRET = "ministryrealm-test-secret";
const base = {
  OWNER_EMAIL: "owner@example.test", SUPABASE_URL, SUPABASE_ANON_KEY: "anon", BUCKET,
  STRIPE_SECRET_KEY: "sk_test_mock", STRIPE_WEBHOOK_SECRET: WHSEC,
  CHECKOUT_RETURN_ORIGINS: NORCAL + ",https://mastercallers.ai",
};
let env = { ...base };
const state = () => JSON.parse(data.get("office/v1/records.json").value);

async function call(path, { method = "GET", body, origin = OFFICE, cookie, headers = {}, raw } = {}) {
  const r = await worker.fetch(new Request(OFFICE + path, {
    method, body: raw ?? (body && JSON.stringify(body)),
    headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...headers },
  }), env);
  return [r.status, await r.json().catch(() => ({}))];
}
const admin = (action, body) => call("/api/" + action, { method: "POST", body, cookie: sb("owner@example.test") });
function signed(evt, secret = WHSEC, t = Math.floor(Date.now() / 1000)) {
  const raw = JSON.stringify(evt);
  const sig = createHmac("sha256", secret).update(t + "." + raw).digest("hex");
  return call("/api/stripe/webhook", { method: "POST", raw, headers: { "Stripe-Signature": `t=${t},v1=${sig}` } });
}
let ev = 0;
const event = (type, cs, extra = {}) => ({ id: "evt_" + ++ev, type, data: { object: { ...cs, ...extra } } });
const paid = (csId) => event("checkout.session.completed", stripeSessions.get(csId), { payment_status: "paid", status: "complete" });
const catalogSession = async (id) => (await call("/api/catalog"))[1].sessions.find((s) => s.id === id);
const start = (session, b = {}, origin = NORCAL, ip = "10.0." + (++n % 250) + "." + (n % 199)) =>
  call("/api/checkout/start", { method: "POST", origin, headers: { "CF-Connecting-IP": ip }, body: { session, name: "Test Buyer", email: "buyer" + ++n + "@example.test", returnOrigin: NORCAL, returnPath: "/classes/checkout", source: "norcal", ...b } });

const everyday = (over = {}) => ({
  id: "t-everyday-" + ++n, course: "ai-for-everyday-life",
  courseRecord: { id: "ai-for-everyday-life", title: "AI for Everyday Life", price: 49, unit: "person" },
  title: "AI for Everyday Life", meetings: ["2027-06-13T01:00:00.000Z", "2027-06-14T01:00:00.000Z"],
  capacity: 3, location: "Suite 128, Vacaville", instructor: "owner@example.test",
  checkout: { unit: "person", format: "in-person", timezone: "America/Los_Angeles", complimentary: true,
    options: [{ id: "standard", label: "Per person", amount: 4900, units: 1, attendees: 1, priceId: "price_everyday49" }], addOn: null },
  ...over,
});
async function openSession(rec) {
  const [s1, r1] = await admin("importSession", rec); assert.equal(s1, 200, JSON.stringify(r1));
  const [s2] = await admin("openSession", { session: rec.id, open: true }); assert.equal(s2, 200);
  return rec.id;
}

test("seeded sessions import closed and fail closed without verified prices or Stripe", async () => {
  const rec = everyday({ checkout: { ...everyday().checkout, options: [{ id: "standard", label: "x", amount: 4900, units: 1, attendees: 1, priceId: null }] } });
  await admin("importSession", rec);
  let s = await catalogSession(rec.id);
  assert.equal(s.paidOpen, false, "imports closed");
  await admin("openSession", { session: rec.id, open: true });
  s = await catalogSession(rec.id);
  assert.equal(s.paidOpen, false, "null price ID stays closed even when opened");
  assert.equal((await start(rec.id))[0], 409);
  const good = await openSession(everyday());
  env = { ...base, STRIPE_WEBHOOK_SECRET: "" };
  assert.equal((await catalogSession(good)).paidOpen, false, "no webhook secret, no sales");
  assert.equal((await start(good))[0], 409);
  env = { ...base };
  assert.equal((await catalogSession(good)).paidOpen, true);
});

test("$49 paid path: hold, redirect does not confirm, verified webhook confirms", async () => {
  const sid = await openSession(everyday());
  const [st, r] = await start(sid);
  assert.equal(st, 200, JSON.stringify(r));
  const cs = [...stripeSessions.values()].at(-1);
  assert.equal(cs.amount_total, 4900);
  assert.ok(cs.success_url.startsWith(NORCAL + "/classes/checkout?cs="));
  assert.ok(cs.cancel_url.startsWith(NORCAL + "/classes/checkout?session=" + sid + "&checkout=cancelled"));
  assert.equal(stripeCalls.at(-1).idem, "hold-" + r.hold, "idempotent Checkout creation");
  assert.equal((await catalogSession(sid)).remaining, 2, "hold reserves the seat");
  assert.equal((await call("/api/checkout/status?cs=" + cs.id))[1].status, "pending", "redirect alone is not payment");
  assert.equal((await signed(paid(cs.id), "whsec_forged"))[0], 400, "forged signature rejected");
  assert.equal((await signed(paid(cs.id), WHSEC, Math.floor(Date.now() / 1000) - 900))[0], 400, "stale timestamp rejected");
  assert.equal((await call("/api/checkout/status?cs=" + cs.id))[1].status, "pending");
  assert.equal((await signed(paid(cs.id)))[0], 200);
  const [, conf] = await call("/api/checkout/status?cs=" + cs.id);
  assert.equal(conf.status, "confirmed");
  assert.equal(conf.amount, 49);
  const e = state().enrollments.find((e) => e.checkoutSession === cs.id);
  assert.deepEqual([e.status, e.payment, e.paid, e.source], ["enrolled", "paid", 49, "norcal"]);
  assert.equal((await catalogSession(sid)).remaining, 2);
});

test("duplicate and out-of-order webhooks are idempotent", async () => {
  const sid = await openSession(everyday());
  await start(sid);
  const cs = [...stripeSessions.values()].at(-1);
  const evt = paid(cs.id);
  await signed(evt); await signed(evt); await signed(paid(cs.id)); // same event twice + a second event id
  assert.equal(state().enrollments.filter((e) => e.checkoutSession === cs.id).length, 1);
  await signed(event("checkout.session.expired", cs, { status: "expired" }));
  assert.equal((await call("/api/checkout/status?cs=" + cs.id))[1].status, "confirmed", "late expiry ignored");
  assert.equal((await catalogSession(sid)).remaining, 2);
});

test("completion after local release with no seat left goes to staff review, not a seat", async () => {
  const sid = await openSession(everyday({ capacity: 1 }));
  await start(sid);
  const late = [...stripeSessions.values()].at(-1);
  await signed(event("checkout.session.expired", late, { status: "expired" }));
  await start(sid);
  const winner = [...stripeSessions.values()].at(-1);
  await signed(paid(winner.id));
  await signed(paid(late.id));
  const s = state();
  assert.equal(s.enrollments.filter((e) => e.session === sid && e.status === "enrolled").length, 1);
  assert.ok(s.reviews.some((r) => r.kind === "paid-over-capacity" && r.checkoutSession === late.id));
  assert.equal((await call("/api/checkout/status?cs=" + late.id))[1].status, "review");
});

test("cancelled checkout and time expiry release seats", async () => {
  const sid = await openSession(everyday({ capacity: 1 }));
  const [, r] = await start(sid);
  assert.equal((await start(sid))[0], 409, "final seat held");
  const [, c] = await call("/api/checkout/cancel", { method: "POST", origin: NORCAL, body: { hold: r.hold } });
  assert.equal(c.released, true);
  assert.equal([...stripeSessions.values()].find((x) => x.metadata.hold === r.hold).status, "expired", "Stripe session expired before release");
  assert.equal((await catalogSession(sid)).remaining, 1);
  const [, r2] = await start(sid);
  assert.ok(r2.url);
  const raw = data.get("office/v1/records.json"); const s = JSON.parse(raw.value);
  s.holds.find((h) => h.id === r2.hold).expires = new Date(Date.now() - 1000).toISOString();
  data.set("office/v1/records.json", { etag: String(++rev), value: JSON.stringify(s) });
  assert.equal((await catalogSession(sid)).remaining, 1, "expired hold no longer counts");
  assert.equal((await start(sid))[0], 200);
});

test("failed delayed payment holds then releases; Stripe outage and price mismatch take no seat", async () => {
  const sid = await openSession(everyday({ capacity: 2 }));
  await start(sid);
  const cs = [...stripeSessions.values()].at(-1);
  await signed(event("checkout.session.completed", cs, { payment_status: "unpaid" }));
  assert.equal((await call("/api/checkout/status?cs=" + cs.id))[1].status, "pending");
  assert.equal((await catalogSession(sid)).remaining, 1, "processing payment keeps the seat");
  await signed(event("checkout.session.async_payment_failed", cs));
  assert.equal((await call("/api/checkout/status?cs=" + cs.id))[1].status, "released");
  assert.equal((await catalogSession(sid)).remaining, 2);
  stripeDown = true;
  assert.equal((await start(sid))[0], 502);
  stripeDown = false;
  assert.equal((await catalogSession(sid)).remaining, 2, "outage released its hold");
  const bad = await openSession(everyday({ checkout: { ...everyday().checkout, options: [{ id: "standard", label: "x", amount: 4900, units: 1, attendees: 1, priceId: "price_wrong" }] } }));
  assert.equal((await start(bad))[0], 409, "Stripe price disagreeing with ledger is never sold");
  assert.equal((await catalogSession(bad)).remaining, 3);
});

test("amount mismatch in webhook never confirms", async () => {
  const sid = await openSession(everyday());
  await start(sid);
  const cs = [...stripeSessions.values()].at(-1);
  await signed(event("checkout.session.completed", cs, { payment_status: "paid", amount_total: 100 }));
  assert.equal((await call("/api/checkout/status?cs=" + cs.id))[1].status, "review");
  assert.ok(!state().enrollments.some((e) => e.checkoutSession === cs.id));
});

test("refund cancels the enrollment and returns the seat", async () => {
  const sid = await openSession(everyday({ capacity: 1 }));
  await start(sid);
  const cs = [...stripeSessions.values()].at(-1);
  await signed(paid(cs.id));
  assert.equal((await catalogSession(sid)).remaining, 0);
  await signed(event("charge.refunded", { id: "ch_1", payment_intent: cs.payment_intent, refunded: true, amount_refunded: 4900 }));
  const e = state().enrollments.find((e) => e.checkoutSession === cs.id);
  assert.deepEqual([e.status, e.payment], ["cancelled", "refunded"]);
  assert.equal((await call("/api/checkout/status?cs=" + cs.id))[1].status, "refunded");
  assert.equal((await catalogSession(sid)).remaining, 1);
});

// Church membership assertion as MinistryRealm would sign it.
function assertion(claims, secret = MR_SECRET) {
  const t = Math.floor(Date.now() / 1000);
  const u = enc({ alg: "HS256", typ: "JWT" }) + "." + enc({ iss: "ministryrealm", aud: "mastercallers-training-office", org: "iconic", status: "active", exp: t + 600, ...claims });
  return u + "." + createHmac("sha256", secret).update(u).digest("base64url");
}
const churchEnv = { ...base, MINISTRYREALM_ASSERTION_SECRET: MR_SECRET, MINISTRYREALM_ORG_ID: "iconic" };
const comp = (sid, who, a) => call("/api/complimentary", { method: "POST", cookie: sb(who), body: { session: sid, assertion: a } });

test("church path unavailable without the MinistryRealm integration; rejects self-declared and forged membership", async () => {
  const sid = await openSession(everyday());
  const who = "member@example.test";
  assert.equal((await comp(sid, who, assertion({ sub: "m1", email: who })))[0], 503, "integration missing: closed");
  env = churchEnv;
  assert.equal((await call("/api/complimentary", { method: "POST", body: { session: sid, assertion: assertion({ sub: "m1", email: who }) } }))[0], 401, "sign-in required");
  assert.equal((await comp(sid, who, "self-declared"))[0], 403);
  assert.equal((await comp(sid, who, assertion({ sub: "m1", email: who }, "forged")))[0], 403);
  assert.equal((await comp(sid, who, assertion({ sub: "m1", email: "someone@else.test" })))[0], 403, "email must match verified sign-in");
  assert.equal((await comp(sid, who, assertion({ sub: "m1", email: who, status: "inactive" })))[0], 403);
  assert.equal((await comp(sid, who, assertion({ sub: "m1", email: who, org: "other" })))[0], 403);
  const before = stripeCalls.length;
  assert.equal((await comp(sid, who, assertion({ sub: "m1", email: who })))[0], 200);
  assert.equal(stripeCalls.length, before, "complimentary never calls Stripe");
  const e = state().enrollments.find((e) => e.memberId === "m1");
  assert.deepEqual([e.status, e.payment, e.paid, e.source], ["enrolled", "complimentary", 0, "becoming-iconic"]);
  assert.equal((await comp(sid, who, assertion({ sub: "m1", email: who })))[0], 409, "one seat per member");
  const studio = await openSession(everyday({ checkout: { ...everyday().checkout, complimentary: false } }));
  assert.equal((await comp(studio, who, assertion({ sub: "m1", email: who })))[0], 409, "not offered on this class");
  env = { ...base };
});

test("final-seat race: paid buyers and church member contend for one seat; exactly one wins", async () => {
  env = churchEnv;
  for (let round = 0; round < 5; round++) {
    const sid = await openSession(everyday({ capacity: 1 }));
    const who = "racer" + round + "@example.test";
    const results = await Promise.all([start(sid), start(sid), comp(sid, who, assertion({ sub: "race" + round, email: who }))]);
    const wins = results.filter(([s]) => s === 200).length;
    assert.equal(wins, 1, "round " + round + ": " + JSON.stringify(results.map((r) => r[0])));
    const s = state();
    const used = s.enrollments.filter((e) => e.session === sid && e.status === "enrolled").length +
      s.holds.filter((h) => h.session === sid && ["pending", "processing"].includes(h.status)).length;
    assert.equal(used, 1);
  }
  env = { ...base };
});

test("AI Operations Studio: business capacity, $599 incl. one teammate, $99 additional, attendee cap", async () => {
  const sid = await openSession({
    id: "t-studio", course: "ai-operations-studio",
    courseRecord: { id: "ai-operations-studio", title: "AI Operations Studio for Small Business Owners", price: 599, unit: "business" },
    title: "AI Operations Studio", meetings: ["2027-06-04T02:00:00.000Z"], capacity: 2,
    location: "Suite 128", instructor: "owner@example.test",
    checkout: { unit: "business", format: "in-person", complimentary: false,
      options: [{ id: "business", label: "Per business", amount: 59900, units: 1, attendees: 2, priceId: "price_studio599" }],
      addOn: { id: "teammate", label: "Additional teammate", amount: 9900, priceId: "price_team99", max: 3 }, attendeeCap: 6 },
  });
  const c = await catalogSession(sid);
  assert.equal(c.fee, 599); assert.equal(c.addOn.amount, 99); assert.equal(c.unit, "business");
  assert.equal((await start(sid, { addOn: 4 }))[0], 400, "over per-business teammate max");
  assert.equal((await start(sid, { addOn: 1.5 }))[0], 400);
  const [sa, a] = await start(sid, { addOn: 2, teammates: ["Ana", "Ben", "Cy"] });
  assert.equal(sa, 200, JSON.stringify(a));
  const csA = [...stripeSessions.values()].at(-1);
  assert.equal(csA.amount_total, 59900 + 2 * 9900, "$797 = $599 + 2 × $99");
  assert.equal((await start(sid, { addOn: 3 }))[0], 409, "attendee cap 6: 4 held + 5 exceeds");
  const [, b] = await start(sid, { addOn: 0 });
  assert.ok(b.url, "second business, 2 attendees fits");
  assert.equal((await catalogSession(sid)).remaining, 0, "two businesses fill business capacity");
  assert.equal((await catalogSession(sid)).attendeesRemaining, 0);
  await signed(paid(csA.id));
  const e = state().enrollments.find((e) => e.checkoutSession === csA.id);
  assert.deepEqual([e.units, e.attendees, e.addOn, e.paid], [1, 4, 2, 797]);
});

test("existing flows preserved; internal ledger actions not callable; foreign origins refused", async () => {
  const sid = await openSession(everyday());
  assert.equal((await call("/api/register", { method: "POST", cookie: sb("learner@example.test"), body: { session: sid, name: "L" } }))[0], 409, "self-register cannot bypass payment");
  for (const a of ["hold", "holdRelease", "stripeEvent", "complimentary"])
    if (a !== "complimentary") assert.equal((await admin(a, { session: sid }))[0], 404, a);
  assert.equal((await start(sid, {}, "https://evil.example"))[0], 403);
  const wide = await openSession(everyday({ capacity: 10 }));
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await start(wide, {}, NORCAL, "203.0.113.9"))[0]);
  assert.deepEqual(codes, [200, 200, 200, 429], "one visitor cannot hold a whole class");
  // Admin manual enroll + payment reconciliation still works on paid sessions.
  await admin("enroll", { session: sid, name: "Walk In", email: "walkin@example.test" });
  let e = state().enrollments.find((e) => e.session === sid && e.payer === "walkin@example.test");
  assert.equal(e.status, "waitlisted", "unpaid admin entry takes no paid seat");
  await admin("payment", { enrollment: e.id, payment: "paid", paid: 49 });
  e = state().enrollments.find((x) => x.id === e.id);
  assert.equal(e.status, "enrolled", "reconciled receipt promotes within capacity");
  // Non-checkout sessions keep the original behaviour.
  await admin("session", { course: "muse-101", title: "Legacy", location: "Room", instructor: "owner@example.test", meetings: "2027-07-01", capacity: 1, cost: 0 });
  const legacy = state().sessions.find((s) => s.title === "Legacy");
  await call("/api/register", { method: "POST", cookie: sb("learner@example.test"), body: { session: legacy.id, name: "L" } });
  assert.equal(state().enrollments.find((x) => x.session === legacy.id).status, "enrolled");
  assert.equal((await catalogSession(legacy.id)).paidOpen, false, "legacy session never advertises paid checkout");
});

// --- In-person capacity (Terrence's ruling, Jan 1, 2027) -------------------
// Every class caps the room at a fixed number of in-person attendees while
// online attendance carries the overflow at the same price. The room cap is
// checkout.inPersonCapacity, counted in attendees and enforced apart from
// the combined purchase-unit capacity.
const hybrid = (over = {}) => ({
  id: "t-hybrid-" + ++n, course: "ai-for-everyday-life",
  courseRecord: { id: "ai-for-everyday-life", title: "AI for Everyday Life", price: 49, unit: "person" },
  title: "AI for Everyday Life", meetings: ["2027-06-13T01:00:00.000Z", "2027-06-14T01:00:00.000Z"],
  capacity: 30, location: "Suite 128, Vacaville", instructor: "owner@example.test",
  checkout: { unit: "person", format: "in-person + online", timezone: "America/Los_Angeles", complimentary: true,
    inPersonCapacity: 20,
    options: [{ id: "standard", label: "Per person", amount: 4900, units: 1, attendees: 1, priceId: "price_everyday49" }], addOn: null },
  ...over,
});
const withRoom = (rec, room) => ({ ...rec, checkout: { ...rec.checkout, inPersonCapacity: room } });

test("in-person cap 20: the 21st in-person buyer is refused while an online buyer succeeds", async () => {
  const sid = await openSession(hybrid());
  const c0 = await catalogSession(sid);
  assert.deepEqual(c0.formats, ["in-person", "online"]);
  assert.equal(c0.inPersonCapacity, 20);
  assert.equal(c0.inPersonRemaining, 20);
  let firstHold;
  for (let i = 0; i < 20; i++) {
    const [st, r] = await start(sid, { format: "in-person" });
    assert.equal(st, 200, "in-person buyer " + (i + 1) + ": " + JSON.stringify(r));
    if (i === 0) firstHold = r.hold;
  }
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0, "twenty in-person holds fill the room");
  assert.equal((await catalogSession(sid)).remaining, 10, "combined capacity still has room: the refusal is the room cap, not the class cap");
  const [st21, r21] = await start(sid, { format: "in-person" });
  assert.equal(st21, 409);
  assert.match(r21.error, /In-person seats are full/);
  const [stOn, rOn] = await start(sid, { format: "online" });
  assert.equal(stOn, 200, "online buyer succeeds at the same moment: " + JSON.stringify(rOn));
  const csOn = [...stripeSessions.values()].find((x) => x.metadata.hold === rOn.hold);
  await signed(paid(csOn.id));
  const eOn = state().enrollments.find((e) => e.checkoutSession === csOn.id);
  assert.deepEqual([eOn.format, eOn.inPersonAttendees], ["online", 0], "online enrollment records its chosen format and takes no room seat");
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0);
  const csIp = [...stripeSessions.values()].find((x) => x.metadata.hold === firstHold);
  await signed(paid(csIp.id));
  const eIp = state().enrollments.find((e) => e.checkoutSession === csIp.id);
  assert.deepEqual([eIp.format, eIp.inPersonAttendees], ["in-person", 1], "in-person enrollment records its chosen format");
  assert.equal((await call("/api/checkout/status?cs=" + csIp.id))[1].format, "in-person");
});

test("in-person holds count against the room cap and release on cancel and on expiry", async () => {
  const sid = await openSession(withRoom(hybrid(), 1));
  const [, r1] = await start(sid, { format: "in-person" });
  assert.ok(r1.url);
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0, "a live hold takes the only room seat");
  assert.equal((await start(sid, { format: "in-person" }))[0], 409);
  assert.equal((await start(sid, { format: "online" }))[0], 200, "online is never refused for room reasons");
  const [, c] = await call("/api/checkout/cancel", { method: "POST", origin: NORCAL, body: { hold: r1.hold } });
  assert.equal(c.released, true);
  assert.equal((await catalogSession(sid)).inPersonRemaining, 1, "cancel frees the room seat");
  const [, r2] = await start(sid); // no format chosen: defaults to in-person, as before the choice existed
  assert.ok(r2.url);
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0);
  const raw = data.get("office/v1/records.json"); const s = JSON.parse(raw.value);
  s.holds.find((h) => h.id === r2.hold).expires = new Date(Date.now() - 1000).toISOString();
  data.set("office/v1/records.json", { etag: String(++rev), value: JSON.stringify(s) });
  assert.equal((await catalogSession(sid)).inPersonRemaining, 1, "an expired hold frees the room seat");
  assert.equal((await start(sid, { format: "in-person" }))[0], 200);
});

test("refund cancels the enrollment and frees the in-person seat", async () => {
  const sid = await openSession(withRoom(hybrid(), 1));
  await start(sid, { format: "in-person" });
  const cs = [...stripeSessions.values()].at(-1);
  await signed(paid(cs.id));
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0);
  assert.equal((await start(sid, { format: "in-person" }))[0], 409);
  await signed(event("charge.refunded", { id: "ch_2", payment_intent: cs.payment_intent, refunded: true, amount_refunded: 4900 }));
  assert.equal((await catalogSession(sid)).inPersonRemaining, 1, "the refunded enrollment leaves the room count");
  assert.equal((await start(sid, { format: "in-person" }))[0], 200);
});

test("Studio: included attendees take the room first; add-on teammates spill online past the cap", async () => {
  const sid = await openSession({
    id: "t-studio-room", course: "ai-operations-studio",
    courseRecord: { id: "ai-operations-studio", title: "AI Operations Studio for Small Business Owners", price: 599, unit: "business" },
    title: "AI Operations Studio", meetings: ["2027-06-04T02:00:00.000Z"], capacity: 10,
    location: "Suite 128", instructor: "owner@example.test",
    checkout: { unit: "business", format: "in-person + online", complimentary: false, inPersonCapacity: 3,
      options: [{ id: "business", label: "Per business", amount: 59900, units: 1, attendees: 2, priceId: "price_studio599" }],
      addOn: { id: "teammate", label: "Additional teammate", amount: 9900, priceId: "price_team99", max: 3 } },
  });
  // Business A: 2 included attendees + 2 add-on teammates = 4 attendees, room holds 3.
  const [sa, a] = await start(sid, { format: "in-person", addOn: 2, teammates: ["Ana", "Ben"] });
  assert.equal(sa, 200, JSON.stringify(a));
  const csA = [...stripeSessions.values()].at(-1);
  assert.equal(csA.amount_total, 59900 + 2 * 9900);
  await signed(paid(csA.id));
  const eA = state().enrollments.find((e) => e.checkoutSession === csA.id);
  assert.deepEqual([eA.attendees, eA.inPersonAttendees, eA.format], [4, 3, "in-person"],
    "2 included + 1 add-on in the room; the last add-on teammate is online, not refused");
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0);
  // Business B's included party no longer fits in the room...
  const [sb, rb] = await start(sid, { format: "in-person" });
  assert.equal(sb, 409);
  assert.match(rb.error, /In-person seats are full/);
  // ...but B enrolls online, add-on included, without touching the room count.
  const [so, ro] = await start(sid, { format: "online", addOn: 1 });
  assert.equal(so, 200, JSON.stringify(ro));
  const csB = [...stripeSessions.values()].at(-1);
  await signed(paid(csB.id));
  const eB = state().enrollments.find((e) => e.checkoutSession === csB.id);
  assert.deepEqual([eB.attendees, eB.inPersonAttendees, eB.format], [3, 0, "online"]);
  assert.equal((await catalogSession(sid)).remaining, 8, "both businesses count against business capacity");
});

test("Studio: add-on teammates are unlimited when max is null; extra attendees spill online", async () => {
  // Terrence, Jan 1 2027: "There is no limit on add ons." The seed carries
  // addOn.max as null, which the quote reads as uncapped.
  const sid = await openSession({
    id: "t-studio-unlimited", course: "ai-operations-studio",
    courseRecord: { id: "ai-operations-studio", title: "AI Operations Studio for Small Business Owners", price: 599, unit: "business" },
    title: "AI Operations Studio", meetings: ["2027-06-04T02:00:00.000Z"], capacity: 10,
    location: "Suite 128", instructor: "owner@example.test",
    checkout: { unit: "business", format: "in-person + online", complimentary: false, inPersonCapacity: 20,
      options: [{ id: "business", label: "Per business", amount: 59900, units: 1, attendees: 2, priceId: "price_studio599" }],
      addOn: { id: "teammate", label: "Each additional teammate", amount: 9900, priceId: "price_team99", max: null } },
  });
  const c = await catalogSession(sid);
  assert.equal(c.addOn.max, null, "catalog carries the as-seeded no-limit value");
  assert.equal(c.addOn.amount, 99, "the $99 add-on price is unchanged");
  assert.equal((await start(sid, { addOn: -1 }))[0], 400, "negative quantities still refused");
  assert.equal((await start(sid, { addOn: 2.5 }))[0], 400, "fractional quantities still refused");
  // 25 add-ons for one business: far past the old proposed max of 2, and
  // more attendees than the 20-seat room holds.
  const [s, r] = await start(sid, { format: "in-person", addOn: 25 });
  assert.equal(s, 200, JSON.stringify(r));
  const cs = [...stripeSessions.values()].at(-1);
  assert.equal(cs.amount_total, 59900 + 25 * 9900, "$599 + 25 x $99");
  await signed(paid(cs.id));
  const e = state().enrollments.find((e) => e.checkoutSession === cs.id);
  assert.deepEqual([e.attendees, e.inPersonAttendees, e.addOn], [27, 20, 25],
    "2 included + 18 add-ons fill the 20-seat room; the other 7 add-ons attend online, none refused");
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0);
});

test("complimentary church seat counts against the in-person cap", async () => {
  env = churchEnv;
  const sid = await openSession(withRoom(hybrid(), 1));
  const who = "member2@example.test";
  assert.equal((await comp(sid, who, assertion({ sub: "m9", email: who })))[0], 200);
  const e = state().enrollments.find((e) => e.memberId === "m9");
  assert.deepEqual([e.format, e.inPersonAttendees], ["in-person", 1]);
  assert.equal((await catalogSession(sid)).inPersonRemaining, 0);
  assert.equal((await start(sid, { format: "in-person" }))[0], 409, "the room is full for paid in-person buyers too");
  assert.equal((await start(sid, { format: "online" }))[0], 200);
  const who2 = "member3@example.test";
  assert.equal((await comp(sid, who2, assertion({ sub: "m10", email: who2 })))[0], 409, "a second church seat is refused when the room is full");
  env = { ...base };
});

test("importSession validates the in-person capacity; a zero cap is online-only", async () => {
  assert.equal((await admin("importSession", withRoom(hybrid(), -1)))[0], 400);
  assert.equal((await admin("importSession", withRoom(hybrid(), 2.5)))[0], 400);
  const zero = withRoom(hybrid(), 0);
  assert.equal((await admin("importSession", zero))[0], 200);
  assert.equal((await admin("openSession", { session: zero.id, open: true }))[0], 200);
  assert.equal((await catalogSession(zero.id)).inPersonRemaining, 0);
  assert.equal((await start(zero.id, { format: "in-person" }))[0], 409);
  assert.equal((await start(zero.id, { format: "online" }))[0], 200);
  assert.equal((await start(zero.id, { format: "carrier-pigeon" }))[0], 400, "unknown formats are refused");
});

test("no-JavaScript form post redirects to Stripe, and errors return to the branded page", async () => {
  const sid = await openSession(everyday({ capacity: 1 }));
  const post = (fields) => worker.fetch(new Request(OFFICE + "/api/checkout/start", { method: "POST",
    headers: { Origin: NORCAL, "Content-Type": "application/x-www-form-urlencoded", "CF-Connecting-IP": "198.51.100." + ++n },
    body: new URLSearchParams({ session: sid, name: "Phone Buyer", email: "phone" + n + "@example.test", returnOrigin: NORCAL, returnPath: "/classes/checkout", source: "norcal", ...fields }) }), env);
  const r = await post({});
  assert.equal(r.status, 303);
  assert.match(r.headers.get("Location"), /^https:\/\/checkout\.stripe\.test\//);
  const full = await post({});
  assert.equal(full.status, 303);
  const loc = new URL(full.headers.get("Location"));
  assert.equal(loc.origin + loc.pathname, NORCAL + "/classes/checkout");
  assert.equal(loc.searchParams.get("error"), "This class is full.");
});
