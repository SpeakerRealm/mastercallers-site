// --- Paid registration ----------------------------------------------------
// Stripe Checkout against the office's version-checked R2 ledger. The ledger
// is the only seat inventory. A seat is held server-side before Checkout is
// created, and becomes an enrollment only from a signature-verified webhook
// whose amount matches the server quote. Redirects never confirm payment.
const HOLD_GRACE_MS = 5 * 60000; // Stripe expiry + grace before local release
const CHECKOUT_MINUTES = 30; // Stripe's minimum Checkout lifetime
const MAX_HOLDS_PER_CLIENT = 3;
const EVENT_MEMORY = 5000;

const cents = (n) => Math.round(Number(n) * 100);
const verifiedPrice = (p) => typeof p === "string" && /^price_[A-Za-z0-9]+$/.test(p);

function ensureLedger(s) {
  s.holds ||= [];
  s.stripeEvents ||= [];
  s.reviews ||= [];
  return s;
}
const liveHold = (h, t = Date.now()) =>
  ["pending", "processing"].includes(h.status) && Date.parse(h.expires) > t;

// Capacity is counted in the session's purchase unit (person, business,
// agent, founder). Attendees (teammates) are tracked separately.
function unitsUsed(s, session, t = Date.now()) {
  ensureLedger(s);
  const enrolled = s.enrollments
    .filter((e) => e.session === session.id && e.status === "enrolled")
    .reduce((n, e) => n + (e.units || 1), 0);
  const held = s.holds
    .filter((h) => h.session === session.id && liveHold(h, t))
    .reduce((n, h) => n + h.units, 0);
  return enrolled + held;
}
function attendeesUsed(s, session, t = Date.now()) {
  const enrolled = s.enrollments
    .filter((e) => e.session === session.id && e.status === "enrolled")
    .reduce((n, e) => n + (e.attendees || 1), 0);
  const held = (s.holds || [])
    .filter((h) => h.session === session.id && liveHold(h, t))
    .reduce((n, h) => n + h.attendees, 0);
  return enrolled + held;
}
const remaining = (s, session) => Math.max(0, session.capacity - unitsUsed(s, session));

// --- In-person capacity -----------------------------------------------------
// Terrence's ruling (Jan 1, 2027): 20 in person for every class, and every
// class is also offered online at the same price with online carrying the
// overflow. checkout.inPersonCapacity is the room cap, counted in ATTENDEES
// (people physically present) and enforced separately from the combined
// purchase-unit capacity above. null/absent = no separate room cap, and the
// session behaves exactly as it did before this field existed.
const FORMATS = ["in-person", "online"];
function offeredFormats(session) {
  const f = String(session.checkout?.format || "in-person").toLowerCase();
  const out = FORMATS.filter((x) => f.includes(x));
  return out.length ? out : ["in-person"];
}
// Attendees a ledger row (hold or enrollment) places in the room. New rows
// record inPersonAttendees explicitly: a Studio party can split, with the
// option's included attendees in the room and add-on teammates online.
// Legacy rows carry no split: everything counts in the room unless the row
// is marked online.
const rowInPerson = (row) =>
  Number.isInteger(row.inPersonAttendees)
    ? row.inPersonAttendees
    : row.format === "online" ? 0 : (row.attendees || 1);
function inPersonUsed(s, session, t = Date.now()) {
  ensureLedger(s);
  const enrolled = s.enrollments
    .filter((e) => e.session === session.id && e.status === "enrolled")
    .reduce((n, e) => n + rowInPerson(e), 0);
  const held = s.holds
    .filter((h) => h.session === session.id && liveHold(h, t))
    .reduce((n, h) => n + rowInPerson(h), 0);
  return enrolled + held;
}
const inPersonRemaining = (s, session) => {
  const cap = session.checkout?.inPersonCapacity;
  return cap == null ? null : Math.max(0, cap - inPersonUsed(s, session));
};
const IN_PERSON_FULL =
  "In-person seats are full for this class. Online seats are still available.";

function stripeReady(env) {
  return !!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
}
// Fail closed: a session sells only when it is explicitly opened, every price
// it would charge is a verified Stripe price ID, Stripe is configured, and a
// future meeting exists.
function paidOpen(env, session) {
  const c = session.checkout;
  return !!(
    c &&
    c.open === true &&
    stripeReady(env) &&
    c.options?.length &&
    c.options.every((o) => verifiedPrice(o.priceId) && Number.isInteger(o.amount)) &&
    (!c.addOn || (verifiedPrice(c.addOn.priceId) && Number.isInteger(c.addOn.amount))) &&
    session.meetings.some((m) => Date.parse(m) > Date.now())
  );
}
function publicSession(env, s, session) {
  const c = session.checkout || {};
  return {
    id: session.id,
    course: session.course,
    title: session.title,
    meetings: session.meetings,
    location: session.location,
    format: c.format || "in-person",
    timezone: c.timezone || "America/Los_Angeles",
    schedule: c.schedule || "",
    unit: c.unit || "person",
    capacity: session.capacity,
    paidOpen: paidOpen(env, session),
    remaining: remaining(s, session),
    fee: c.options?.[0] ? c.options[0].amount / 100 : session.fee,
    options: (c.options || []).map(({ id, label, amount, units, attendees }) => ({
      id, label, amount: amount / 100, units, attendees,
    })),
    addOn: c.addOn
      ? { id: c.addOn.id, label: c.addOn.label, amount: c.addOn.amount / 100, max: c.addOn.max }
      : null,
    attendeeCap: c.attendeeCap || null,
    attendeesRemaining: c.attendeeCap
      ? Math.max(0, c.attendeeCap - attendeesUsed(s, session))
      : null,
    inPersonCapacity: c.inPersonCapacity ?? null,
    inPersonRemaining: inPersonRemaining(s, session),
    formats: offeredFormats(session),
    complimentary: !!c.complimentary,
  };
}

// Server-side quote. Never trusts a client amount.
function quote(session, b) {
  const c = session.checkout;
  const option = c.options.find((o) => o.id === (b.option || c.options[0].id));
  requireValue(option, "Choose a registration option.");
  let extra = 0;
  if (c.addOn) {
    extra = Number(b.addOn || 0);
    // addOn.max null means NO per-business limit (Terrence, Jan 1 2027:
    // "There is no limit on add ons"). A numeric max caps the quantity.
    requireValue(
      Number.isInteger(extra) && extra >= 0 && (c.addOn.max == null || extra <= c.addOn.max),
      "Choose a valid number of additional teammates.",
    );
  } else requireValue(!b.addOn, "This class has no add-on seats.");
  const lines = [{ price: option.priceId, quantity: 1 }];
  if (extra) lines.push({ price: c.addOn.priceId, quantity: extra });
  return {
    option: option.id,
    addOn: extra,
    units: option.units || 1,
    attendees: (option.attendees || 1) + extra,
    baseAttendees: option.attendees || 1,
    amount: option.amount + extra * (c.addOn?.amount || 0),
    lines,
  };
}

// Ledger mutations. Each runs inside change()'s compare-and-swap loop, so two
// buyers racing for the final seat cannot both hold it.
function checkoutMutate(s, u, action, b) {
  ensureLedger(s);
  const t = Date.now();
  if (action === "hold") {
    const session = find(s.sessions, b.session);
    requireValue(b.env_open, "Registration is not open for this class.", 409);
    const q = quote(session, b);
    // The buyer chooses how they attend. An unchosen format defaults to
    // in-person when the class offers it (the pre-choice behaviour);
    // a format the class does not offer is refused.
    const offered = offeredFormats(session);
    const format = b.format == null || b.format === ""
      ? (offered.includes("in-person") ? "in-person" : offered[0])
      : choice(b.format, FORMATS);
    requireValue(offered.includes(format), "This class is not offered in that format.", 409);
    const address = validEmail(b.email);
    const mine = s.holds.find(
      (h) => h.session === session.id && h.email === address && liveHold(h, t),
    );
    requireValue(!mine, "A checkout for this email is already in progress. Finish it or wait 35 minutes.", 409);
    requireValue(
      !s.enrollments.some((e) =>
        e.session === session.id && e.status === "enrolled" &&
        s.people.some((p) => p.id === e.person && p.email === address)),
      "This email is already enrolled in this class.", 409,
    );
    requireValue(
      s.holds.filter((h) => h.client === b.client && liveHold(h, t)).length < MAX_HOLDS_PER_CLIENT,
      "Too many checkouts in progress. Try again later.", 429,
    );
    requireValue(unitsUsed(s, session, t) + q.units <= session.capacity, "This class is full.", 409);
    const cap = session.checkout.attendeeCap;
    if (cap) requireValue(attendeesUsed(s, session, t) + q.attendees <= cap, "Not enough teammate seats remain.", 409);
    // Room cap, enforced apart from the combined capacity: an online hold
    // is never refused for room reasons. For an in-person hold the party's
    // included attendees (the registration option itself) must fit in the
    // room; add-on teammates beyond the room spill to online seats rather
    // than refusing the enrollment (the Studio rule).
    let inPersonAttendees = 0;
    if (format === "in-person") {
      const roomCap = session.checkout.inPersonCapacity;
      if (roomCap == null) inPersonAttendees = q.attendees;
      else {
        const free = roomCap - inPersonUsed(s, session, t);
        requireValue(q.baseAttendees <= free, IN_PERSON_FULL, 409);
        inPersonAttendees = Math.min(q.attendees, Math.max(0, free));
      }
    }
    s.holds.push({
      id: b.holdId,
      session: session.id,
      email: address,
      name: required(b.name, "name", 120),
      organization: optional(b.organization, 160),
      teammates: (b.teammates || []).slice(0, 20).map((n) => optional(n, 120)).filter(Boolean),
      source: choice(b.source, ["norcal", "mastercallers", "office"]),
      client: b.client,
      ...q,
      format,
      inPersonAttendees,
      status: "pending",
      created: new Date(t).toISOString(),
      expires: new Date(t + CHECKOUT_MINUTES * 60000 + HOLD_GRACE_MS).toISOString(),
    });
    return;
  }
  if (action === "holdAttach") {
    const h = find(s.holds, b.hold);
    h.checkoutSession = b.checkoutSession;
    return;
  }
  if (action === "holdRelease") {
    const h = find(s.holds, b.hold);
    if (["pending", "processing"].includes(h.status)) {
      h.status = b.status || "released";
      h.released = now();
    }
    return;
  }
  if (action === "stripeEvent") return stripeEvent(s, b);
  if (action === "complimentary") return complimentary(s, u, b);
  requireValue(false, "Unknown operation.");
}

function review(s, kind, detail) {
  s.reviews.push({ id: id(), kind, ...detail, created: now(), resolved: false });
}

function fulfill(s, h, cs) {
  const session = find(s.sessions, h.session);
  if (s.enrollments.some((e) => e.checkoutSession === cs.id)) return; // idempotent
  // The paid amount and currency must match the server quote exactly.
  if (cs.amount_total !== h.amount || cs.currency !== "usd") {
    h.status = "mismatch";
    review(s, "amount-mismatch", { hold: h.id, checkoutSession: cs.id, expected: h.amount, received: cs.amount_total });
    return;
  }
  const wasLive = liveHold(h);
  h.status = "fulfilled";
  // Out-of-order or late completion after a local release: seat only if room
  // remains; otherwise record the payment for a staff refund decision. The
  // room check mirrors the unit check: a late payment whose in-person seats
  // were taken while its hold was released goes to staff review too.
  const roomCap = session.checkout?.inPersonCapacity;
  const overRoom = roomCap != null && (h.inPersonAttendees || 0) > 0 &&
    inPersonUsed(s, session) + h.inPersonAttendees > roomCap;
  if (!wasLive && (unitsUsed(s, session) + h.units > session.capacity || overRoom)) {
    h.status = "paid-over-capacity";
    review(s, "paid-over-capacity", { hold: h.id, checkoutSession: cs.id, email: h.email, amount: h.amount });
    return;
  }
  const p = person(s, { email: h.email, name: h.name, organization: h.organization });
  s.enrollments.push({
    id: id(), person: p.id, session: session.id, status: "enrolled",
    attendance: {}, readiness: "pending", outcome: "pending", feedback: "",
    payment: "paid", paid: h.amount / 100, fee: h.amount / 100, created: now(), payer: h.email,
    units: h.units, attendees: h.attendees, option: h.option, addOn: h.addOn,
    teammates: h.teammates, source: h.source,
    format: h.format || session.checkout.format || "in-person",
    inPersonAttendees: h.inPersonAttendees || 0,
    checkoutSession: cs.id, paymentIntent: cs.payment_intent || "", hold: h.id,
  });
  notify(s, p.email, "Seat confirmed", session.title);
}

function stripeEvent(s, evt) {
  if (s.stripeEvents.includes(evt.id)) return; // duplicate delivery
  s.stripeEvents.push(evt.id);
  if (s.stripeEvents.length > EVENT_MEMORY) s.stripeEvents.splice(0, s.stripeEvents.length - EVENT_MEMORY);
  const o = evt.data?.object || {};
  if (evt.type.startsWith("checkout.session.")) {
    const h = s.holds.find((h) => h.checkoutSession === o.id || h.id === o.metadata?.hold);
    if (!h) return review(s, "unknown-checkout", { event: evt.id, checkoutSession: o.id });
    h.checkoutSession ||= o.id;
    if (evt.type === "checkout.session.completed") {
      if (o.payment_status === "paid") return fulfill(s, h, o);
      // Delayed payment method: keep the seat until Stripe settles it.
      if (liveHold(h) || h.status === "pending") {
        h.status = "processing";
        h.expires = new Date(Date.now() + 7 * 86400000).toISOString();
      }
      return;
    }
    if (evt.type === "checkout.session.async_payment_succeeded") return fulfill(s, h, o);
    if (["checkout.session.async_payment_failed", "checkout.session.expired"].includes(evt.type)) {
      if (["pending", "processing"].includes(h.status)) {
        h.status = evt.type.endsWith("failed") ? "failed" : "expired";
        h.released = now();
      }
      return; // an expiry arriving after fulfillment changes nothing
    }
    return;
  }
  if (evt.type === "charge.refunded") {
    const e = s.enrollments.find((e) => e.paymentIntent && e.paymentIntent === o.payment_intent);
    if (!e) return review(s, "unknown-refund", { event: evt.id, paymentIntent: o.payment_intent });
    const refunded = (o.amount_refunded || 0) / 100;
    if (o.refunded || refunded >= e.paid) {
      e.payment = "refunded";
      e.status = "cancelled";
      e.refunded = refunded;
    } else {
      e.refunded = refunded;
      review(s, "partial-refund", { enrollment: e.id, refunded });
    }
  }
}

// Church-member complimentary seat. Eligibility comes only from a MinistryRealm
// membership assertion signed with a key the office holds; the assertion's
// email must equal the Supabase-verified sign-in. Self-declared membership or a
// bare email match never qualifies.
function complimentary(s, u, b) {
  requireValue(u, "Sign in required.", 401);
  const session = find(s.sessions, b.session);
  const c = session.checkout || {};
  requireValue(c.complimentary === true, "Church-member registration is not offered for this class.", 409);
  requireValue(session.meetings.some((m) => Date.parse(m) > Date.now()), "Class registration is closed.", 409);
  const m = b.membership; // verified before entering the mutation
  requireValue(m && m.email === u.email, "Membership verification required.", 403);
  requireValue(
    !s.enrollments.some((e) => e.session === session.id && e.memberId === m.memberId && e.status === "enrolled"),
    "A complimentary seat is already registered for this member.", 409,
  );
  requireValue(unitsUsed(s, session) + 1 <= session.capacity, "This class is full.", 409);
  // A complimentary seat is a seat in the room: it counts against the
  // in-person cap and is refused when the room is full.
  if (c.inPersonCapacity != null)
    requireValue(inPersonUsed(s, session) + 1 <= c.inPersonCapacity, "In-person seats are full for this class.", 409);
  const p = person(s, { email: u.email, name: b.name || m.name || u.email });
  s.enrollments.push({
    id: id(), person: p.id, session: session.id, status: "enrolled",
    attendance: {}, readiness: "pending", outcome: "pending", feedback: "",
    payment: "complimentary", paid: 0, fee: 0, created: now(), payer: "",
    units: 1, attendees: 1, source: "becoming-iconic", memberId: m.memberId,
    format: "in-person", inPersonAttendees: 1,
  });
  notify(s, p.email, "Seat confirmed", session.title);
}

// --- Crypto helpers ------------------------------------------------------
const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function verifyStripe(env, raw, header) {
  const parts = Object.fromEntries(
    String(header || "").split(",").map((p) => p.split("=")).filter((p) => p.length === 2 && p[0] === "t"),
  );
  const sigs = String(header || "").split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  const ts = Number(parts.t);
  requireValue(Number.isFinite(ts) && Math.abs(Date.now() / 1000 - ts) <= 300, "Invalid signature.", 400);
  const expected = await hmac(env.STRIPE_WEBHOOK_SECRET, ts + "." + raw);
  requireValue(sigs.some((v) => safeEqual(v, expected)), "Invalid signature.", 400);
}
async function verifyMembership(env, token) {
  // HS256 JWT issued by MinistryRealm: {sub, email, org:"the-iconic-church", status:"active", exp}
  requireValue(
    env.MINISTRYREALM_ASSERTION_SECRET && env.MINISTRYREALM_ORG_ID,
    "Church-member registration is not available yet.", 503,
  );
  const [h, p, sig] = String(token || "").split(".");
  requireValue(h && p && sig, "Membership verification required.", 403);
  const header = b64urlJson(h);
  requireValue(header.alg === "HS256", "Membership verification required.", 403);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.MINISTRYREALM_ASSERTION_SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("HMAC", key, b64urlBytes(sig), new TextEncoder().encode(h + "." + p));
  requireValue(ok, "Membership verification required.", 403);
  const c = b64urlJson(p);
  requireValue(
    c.iss === "ministryrealm" && c.aud === "mastercallers-training-office" &&
      c.org === env.MINISTRYREALM_ORG_ID && c.status === "active" &&
      typeof c.sub === "string" && c.sub && c.exp * 1000 > Date.now() && c.exp * 1000 - Date.now() < 3600000,
    "An active church membership could not be verified.", 403,
  );
  return { memberId: c.sub, email: email(c.email), name: optional(c.name, 120) };
}

// --- Stripe API ----------------------------------------------------------
function form(obj, prefix = "", out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? prefix + "[" + k + "]" : k;
    if (v && typeof v === "object") form(v, key, out);
    else if (v !== undefined) out.append(key, String(v));
  }
  return out;
}
async function stripe(env, path, body, idem) {
  const res = await fetch("https://api.stripe.com/v1" + path, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.STRIPE_SECRET_KEY,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idem ? { "Idempotency-Key": idem } : {}),
    },
    body: body ? form(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}
async function stripeGet(env, path) {
  const res = await fetch("https://api.stripe.com/v1" + path, {
    headers: { Authorization: "Bearer " + env.STRIPE_SECRET_KEY },
  });
  return { ok: res.ok, data: await res.json().catch(() => ({})) };
}

const returnOrigins = (env) =>
  String(env.CHECKOUT_RETURN_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
function corsFor(env, req) {
  const origin = req.headers.get("Origin") || "";
  return returnOrigins(env).includes(origin)
    ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" }
    : {};
}
async function clientKey(env, req) {
  const ip = req.headers.get("CF-Connecting-IP") || "unknown";
  return (await hmac(env.STRIPE_WEBHOOK_SECRET || "x", "client:" + ip)).slice(0, 24);
}

// Public checkout routes. Returns a Response, or null if the path is not ours.
async function checkoutRoute(req, env, url, u) {
  const path = url.pathname;
  const cors = corsFor(env, req);
  const reply = (data, status = 200) =>
    Response.json(data, { status, headers: { ...headers, ...cors } });
  if (req.method === "OPTIONS" && path.startsWith("/api/checkout/"))
    return new Response(null, {
      status: cors["Access-Control-Allow-Origin"] ? 204 : 403,
      headers: { ...cors, "Access-Control-Allow-Methods": "POST, GET", "Access-Control-Allow-Headers": "Content-Type" },
    });
  if (path === "/api/stripe/webhook" && req.method === "POST") {
    requireValue(stripeReady(env), "Payments are not configured.", 503);
    const raw = await req.text();
    await verifyStripe(env, raw, req.headers.get("Stripe-Signature"));
    const evt = JSON.parse(raw);
    requireValue(typeof evt.id === "string" && typeof evt.type === "string", "Invalid event.");
    await change(env, null, "stripeEvent", evt);
    return Response.json({ received: true });
  }
  if (path === "/api/checkout/start" && req.method === "POST") {
    const origin = req.headers.get("Origin") || "";
    const allowed = returnOrigins(env);
    const isForm = (req.headers.get("Content-Type") || "").includes("application/x-www-form-urlencoded");
    const raw = await req.text();
    requireValue(raw.length <= 8000, "Input too large.", 413);
    let b;
    if (isForm) {
      const f = new URLSearchParams(raw);
      b = Object.fromEntries(f);
      b.addOn = b.addOn ? Number(b.addOn) : 0;
      b.teammates = f.getAll("teammate");
    } else b = JSON.parse(raw);
    const base = allowed.includes(b.returnOrigin) ? b.returnOrigin : url.origin;
    const returnPath = String(b.returnPath || "/classes/checkout").replace(/[^A-Za-z0-9/_.-]/g, "") || "/";
    const back = (q) => base + returnPath + "?" + new URLSearchParams(q);
    // Plain form posts from NorCal/MasterCallers pages get a redirect, not JSON.
    const fail = (e) => {
      if (!isForm || !(allowed.includes(origin) || origin === url.origin)) throw e;
      return new Response(null, { status: 303, headers: { ...headers, Location: back({ session: b.session || "", error: e.message }) } });
    };
    try {
      requireValue(allowed.includes(origin) || origin === url.origin, "Start checkout from a MasterCallers or NorCal page.", 403);
      const { state } = await load(env);
      const session = find(state.sessions, b.session);
      requireValue(paidOpen(env, session), "Registration is not open for this class.", 409);
      const holdId = id();
      await change(env, u, "hold", {
        ...b, holdId, env_open: true, client: await clientKey(env, req),
        source: ["norcal", "mastercallers"].includes(b.source) ? b.source : "office",
      });
      const h = find((await load(env)).state.holds, holdId);
      const { ok, data } = await stripe(env, "/checkout/sessions", {
        mode: "payment",
        customer_email: h.email,
        client_reference_id: holdId,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
        line_items: Object.fromEntries(h.lines.map((l, i) => [i, l])),
        metadata: { hold: holdId, session: session.id, source: h.source, format: h.format || "" },
        payment_intent_data: { metadata: { hold: holdId, session: session.id } },
        success_url: base + returnPath + "?cs={CHECKOUT_SESSION_ID}",
        cancel_url: back({ session: session.id, checkout: "cancelled", hold: holdId }),
      }, "hold-" + holdId);
      if (!ok || !data.url) {
        await change(env, null, "holdRelease", { hold: holdId, status: "failed" });
        requireValue(false, "Secure checkout is unavailable. No payment was taken.", 502);
      }
      // A Stripe price that disagrees with the ledger quote must never be sold.
      if (data.amount_total !== h.amount) {
        await stripe(env, "/checkout/sessions/" + data.id + "/expire");
        await change(env, null, "holdRelease", { hold: holdId, status: "failed" });
        requireValue(false, "Price configuration needs review. No payment was taken.", 409);
      }
      await change(env, null, "holdAttach", { hold: holdId, checkoutSession: data.id });
      if (isForm) return new Response(null, { status: 303, headers: { ...headers, Location: data.url } });
      return reply({ url: data.url, hold: holdId, expires: h.expires });
    } catch (e) {
      return fail(e);
    }
  }
  if (path === "/api/checkout/cancel" && req.method === "POST") {
    const b = JSON.parse(await req.text());
    const { state } = await load(env);
    const h = ensureLedger(state).holds.find((h) => h.id === b.hold);
    if (!h || !["pending"].includes(h.status)) return reply({ released: false });
    if (h.checkoutSession) {
      const { ok, data } = await stripe(env, "/checkout/sessions/" + h.checkoutSession + "/expire");
      // Only release when Stripe confirms the session can no longer be paid.
      if (!ok && data?.error?.code !== "checkout_session_already_expired") {
        const cur = await stripeGet(env, "/checkout/sessions/" + h.checkoutSession);
        if (!cur.ok || cur.data.status !== "expired") return reply({ released: false });
      }
    }
    await change(env, null, "holdRelease", { hold: h.id, status: "cancelled" });
    return reply({ released: true });
  }
  if (path === "/api/checkout/status" && req.method === "GET") {
    const cs = url.searchParams.get("cs") || "";
    requireValue(/^cs_[A-Za-z0-9_]+$/.test(cs), "Unknown checkout.", 404);
    const { state } = await load(env);
    ensureLedger(state);
    const h = state.holds.find((h) => h.checkoutSession === cs);
    if (!h) return reply({ status: "unknown" });
    const session = find(state.sessions, h.session);
    const e = state.enrollments.find((e) => e.checkoutSession === cs);
    const status = e && e.status === "enrolled" && e.payment === "paid"
      ? "confirmed"
      : e && e.payment === "refunded" ? "refunded"
      : h.status === "paid-over-capacity" || h.status === "mismatch" ? "review"
      : liveHold(h) ? "pending" : "released";
    return reply({
      status, session: session.id, title: session.title, meetings: session.meetings,
      location: session.location, attendees: h.attendees, amount: h.amount / 100,
      format: h.format || null, inPersonAttendees: h.inPersonAttendees || 0,
      classroom: status === "confirmed" ? "Sign in to the Training Office with " + h.email.replace(/^(.).*(@.*)$/, "$1…$2") + " for your private classroom link." : "",
    });
  }
  if (path === "/api/complimentary" && req.method === "POST") {
    requireValue(req.headers.get("Origin") === url.origin, "Submit from this application.", 403);
    requireValue(u, "Sign in required.", 401);
    const b = JSON.parse(await req.text());
    const membership = await verifyMembership(env, b.assertion);
    await change(env, u, "complimentary", { session: b.session, name: b.name, membership });
    return json({ saved: true });
  }
  return null;
}

// Admin seed import: writes a reviewed session record with checkout config.
// Sessions import closed; an administrator opens each one after verification.
function importSession(s, b) {
  // A reviewed seed may carry a course record missing from the catalog.
  if (b.courseRecord && !s.courses.some((c) => c.id === b.course)) {
    const r = b.courseRecord;
    requireValue(r.id === b.course, "Course record does not match.");
    s.courses.push({ id: r.id, title: required(r.title, "course title"), price: amount(r.price),
      unit: optional(r.unit, 40) || "person", category: "workshop", published: true });
  }
  const c = find(s.courses, b.course);
  requireValue(!s.sessions.some((x) => x.id === b.id), "Session already exists.", 409);
  const capacity = Number(b.capacity);
  requireValue(Number.isInteger(capacity) && capacity > 0 && capacity <= 1000, "Capacity must be 1–1000.");
  // Optional room cap, counted in in-person attendees and enforced apart
  // from the combined capacity. Absent/null leaves the room uncapped.
  const inPersonCapacity = b.checkout?.inPersonCapacity;
  requireValue(
    inPersonCapacity == null ||
      (Number.isInteger(inPersonCapacity) && inPersonCapacity >= 0 && inPersonCapacity <= 1000),
    "In-person capacity must be 0–1000.",
  );
  s.sessions.push({
    id: required(b.id, "session id", 80), course: c.id, title: required(b.title, "class name"),
    location: required(b.location, "location"), instructor: validEmail(b.instructor),
    meetings: b.meetings.map(date).sort(), capacity, fee: b.checkout.options[0].amount / 100,
    cost: 0, materials: [],
    checkout: { ...b.checkout, open: false },
  });
}
