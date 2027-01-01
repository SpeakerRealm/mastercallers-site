// Material entitlement tests: student materials require status "enrolled"
// AND a settled entitlement (paid, sponsored, or verified complimentary).
// An enrolled-but-unpaid user must be denied in the material list
// (GET /api/office -> visible()) and at download (GET /file/<id>).
// Mocked Supabase auth + in-memory R2, same harness style as checkout.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, createSign } from "node:crypto";
import worker from "../dist/server/index.js";

const SUPABASE_URL = "https://auth.example.test";
const OFFICE = "https://office.example.test";
const enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const sb = (email) => {
  const t = Math.floor(Date.now() / 1000);
  const u = enc({ alg: "RS256", typ: "JWT", kid: "k1" }) + "." +
    enc({ sub: "sub-" + email, email, aud: "authenticated", iss: SUPABASE_URL + "/auth/v1", iat: t, exp: t + 3600 });
  return "mc_access=" + u + "." + createSign("RSA-SHA256").update(u).sign(privateKey).toString("base64url");
};
globalThis.fetch = async (url) => {
  const u = new URL(url);
  if (u.origin === SUPABASE_URL) {
    if (u.pathname.endsWith("jwks.json")) return Response.json({ keys: [jwk] });
    if (u.pathname === "/rest/v1/profiles") return Response.json([]);
  }
  return Response.json({ error: "not stubbed" }, { status: 404 });
};

const data = new Map();
let rev = 0;
const BUCKET = {
  async get(k) {
    const r = data.get(k);
    return r && { etag: r.etag, body: r.value, json: async () => JSON.parse(r.value) };
  },
  async put(k, v) {
    if (v && typeof v !== "string" && typeof v.getReader === "function")
      v = await new Response(v).text();
    const row = { etag: String(++rev), value: v }; data.set(k, row); return row;
  },
  async delete(k) { data.delete(k); },
};
const env = { OWNER_EMAIL: "owner@example.test", SUPABASE_URL, SUPABASE_ANON_KEY: "anon", BUCKET };

async function call(path, { method = "GET", body, cookie } = {}) {
  const r = await worker.fetch(new Request(OFFICE + path, {
    method, body: body && JSON.stringify(body),
    headers: { Origin: OFFICE, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
  }), env);
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return [r.status, json, text];
}
const admin = (action, body) => call("/api/" + action, { method: "POST", body, cookie: sb("owner@example.test") });
const as = (email) => ({ cookie: sb(email) });
const state = () => JSON.parse(data.get("office/v1/records.json").value);
const materialsFor = async (email) => (await call("/api/office", as(email)))[1].materials.map((m) => m.title);
const download = (id, email) => call("/file/" + id, email ? as(email) : {});

let studentMat, instructorMat, sessionId;
test("setup: course, session, student + instructor materials assigned", async () => {
  const [s1, r1] = await admin("importSession", {
    id: "t-entitle-1", course: "ai-for-everyday-life",
    courseRecord: { id: "ai-for-everyday-life", title: "AI for Everyday Life", price: 49, unit: "person" },
    title: "AI for Everyday Life", meetings: ["2027-06-13T01:00:00.000Z"],
    capacity: 10, location: "Suite 128, Vacaville", instructor: "teacher@example.test",
    checkout: { unit: "person", format: "in-person", timezone: "America/Los_Angeles",
      options: [{ id: "standard", label: "Per person", amount: 4900, units: 1, attendees: 1, priceId: "price_everyday49" }], addOn: null },
  });
  assert.equal(s1, 200, JSON.stringify(r1));
  assert.equal((await admin("role", { email: "teacher@example.test", role: "instructor" }))[0], 200);
  // Legacy (non-checkout) session: the register path enrolls with payment "unpaid".
  const [s2, r2] = await admin("session", {
    course: "ai-for-everyday-life", title: "Entitlement Class", location: "Suite 128, Vacaville",
    instructor: "teacher@example.test", meetings: "2027-06-20", capacity: 10, cost: 0,
  });
  assert.equal(s2, 200, JSON.stringify(r2));
  sessionId = state().sessions.find((s) => s.title === "Entitlement Class").id;
  for (const [title, visibility, content] of [
    ["Student Workbook", "student", "STUDENT-FILE"],
    ["Instructor Guide", "instructor", "INSTRUCTOR-FILE"],
  ]) {
    const form = new FormData();
    form.set("course", "ai-for-everyday-life"); form.set("title", title);
    form.set("visibility", visibility); form.set("published", "yes");
    form.set("file", new Blob([content]), title.replaceAll(" ", "-") + ".pdf");
    const r = await worker.fetch(new Request(OFFICE + "/api/upload", {
      method: "POST", body: form,
      headers: { Origin: OFFICE, Cookie: sb("owner@example.test") },
    }), env);
    assert.equal(r.status, 200, await r.text());
  }
  studentMat = state().materials.find((m) => m.title === "Student Workbook");
  instructorMat = state().materials.find((m) => m.title === "Instructor Guide");
  for (const m of [studentMat, instructorMat])
    assert.equal((await admin("assignMaterials", { session: sessionId, material: m.id }))[0], 200);
});

async function register(email) {
  const [st, r] = await call("/api/register", { method: "POST", body: { session: sessionId, name: email }, ...as(email) });
  assert.equal(st, 200, JSON.stringify(r));
  return state().enrollments.find((e) => e.session === sessionId &&
    state().people.find((p) => p.id === e.person)?.email === email);
}

test("unpaid enrolled user is DENIED student materials (list + download)", async () => {
  const e = await register("unpaid@example.test");
  assert.equal(e.status, "enrolled");
  assert.equal(e.payment, "unpaid");
  assert.deepEqual(await materialsFor("unpaid@example.test"), []);
  assert.equal((await download(studentMat.id, "unpaid@example.test"))[0], 403);
});

test("paid enrolled user is ALLOWED student materials, denied instructor materials", async () => {
  const e = await register("paid@example.test");
  await admin("payment", { enrollment: e.id, payment: "paid", paid: 49 });
  assert.deepEqual(await materialsFor("paid@example.test"), ["Student Workbook"]);
  const [st, , body] = await download(studentMat.id, "paid@example.test");
  assert.equal(st, 200); assert.equal(body, "STUDENT-FILE");
  assert.equal((await download(instructorMat.id, "paid@example.test"))[0], 403);
});

test("verified complimentary enrolled user is ALLOWED student materials", async () => {
  const e = await register("comp@example.test");
  await admin("payment", { enrollment: e.id, payment: "complimentary", paid: 0 });
  const after = state().enrollments.find((x) => x.id === e.id);
  assert.equal(after.payment, "complimentary");
  assert.ok((await materialsFor("comp@example.test")).includes("Student Workbook"));
  assert.equal((await download(studentMat.id, "comp@example.test"))[0], 200);
  assert.equal((await download(instructorMat.id, "comp@example.test"))[0], 403);
});

test("waitlisted and signed-out users are DENIED", async () => {
  const [s3, r3] = await admin("session", {
    course: "ai-for-everyday-life", title: "Waitlist Class", location: "Suite 128, Vacaville",
    instructor: "teacher@example.test", meetings: "2027-06-21", capacity: 1, cost: 0,
  });
  assert.equal(s3, 200, JSON.stringify(r3));
  const wsid = state().sessions.find((s) => s.title === "Waitlist Class").id;
  for (const m of [studentMat, instructorMat])
    await admin("assignMaterials", { session: wsid, material: m.id });
  const regW = async (email) => {
    const [st, r] = await call("/api/register", { method: "POST", body: { session: wsid, name: email }, ...as(email) });
    assert.equal(st, 200, JSON.stringify(r));
  };
  await regW("filler@example.test");
  await regW("wait@example.test");
  const w = state().enrollments.find((e) => e.session === wsid &&
    state().people.find((p) => p.id === e.person)?.email === "wait@example.test");
  assert.equal(w.status, "waitlisted");
  assert.deepEqual(await materialsFor("wait@example.test"), []);
  assert.equal((await download(studentMat.id, "wait@example.test"))[0], 403);
  assert.equal((await call("/api/office"))[0], 401, "signed-out office view rejected");
  assert.equal((await download(studentMat.id, null))[0], 403, "signed-out download denied");
  assert.deepEqual(await materialsFor("stranger@example.test"), [], "never-enrolled user sees no materials");
  assert.equal((await download(studentMat.id, "stranger@example.test"))[0], 403);
});

test("instructor of the session can read instructor + student materials", async () => {
  const titles = await materialsFor("teacher@example.test");
  assert.ok(titles.includes("Student Workbook") && titles.includes("Instructor Guide"), titles.join());
  assert.equal((await download(studentMat.id, "teacher@example.test"))[0], 200);
  const [st, , body] = await download(instructorMat.id, "teacher@example.test");
  assert.equal(st, 200); assert.equal(body, "INSTRUCTOR-FILE");
});

test("sponsored enrolled user is ALLOWED student materials", async () => {
  const e = state().enrollments.find((x) => x.session === sessionId &&
    state().people.find((p) => p.id === x.person)?.email === "unpaid@example.test");
  await admin("payment", { enrollment: e.id, payment: "sponsored", paid: 0 });
  assert.ok((await materialsFor("unpaid@example.test")).includes("Student Workbook"));
});
