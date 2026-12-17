import test from "node:test";
import assert from "node:assert/strict";
import worker from "../dist/server/index.js";

// --- Supabase Auth test doubles ------------------------------------------
// A real RS256 key pair signs test JWTs; a stubbed fetch serves the JWKS
// document and the Auth token/signup endpoints, so the Worker's JWKS
// verification runs for real against test keys.
const SUPABASE_URL = "https://auth.example.test";
const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
const keyPair = await crypto.subtle.generateKey(
  {
    name: "RSASSA-PKCS1-v1_5",
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: "SHA-256",
  },
  true,
  ["sign", "verify"],
);
const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
publicJwk.kid = "test-key-1";
publicJwk.alg = "RS256";
publicJwk.use = "sig";
async function mintToken(sub, address, { expiresIn = 3600, key = keyPair.privateKey } = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  const unsigned =
    enc({ alg: "RS256", typ: "JWT", kid: "test-key-1" }) +
    "." +
    enc({
      sub,
      email: address,
      aud: "authenticated",
      iss: SUPABASE_URL + "/auth/v1",
      iat: nowSec,
      exp: nowSec + expiresIn,
    });
  const sig = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  return unsigned + "." + Buffer.from(sig).toString("base64url");
}
const accounts = new Map(); // email -> { password, sub }
const addAccount = (address, password) =>
  accounts.set(address, { password, sub: "sub-" + address });
addAccount("owner@example.test", "owner-pass");
addAccount("learner@example.test", "learner-pass");
const sessionFor = async (address) => {
  const { sub } = accounts.get(address);
  return {
    access_token: await mintToken(sub, address),
    refresh_token: "refresh-" + sub,
    expires_in: 3600,
    token_type: "bearer",
  };
};
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.origin !== SUPABASE_URL) return realFetch(url, init);
  if (u.pathname === "/auth/v1/.well-known/jwks.json")
    return Response.json({ keys: [publicJwk] });
  if (u.pathname === "/rest/v1/profiles") return Response.json([]);
  const body = init.body ? JSON.parse(init.body) : {};
  if (u.pathname === "/auth/v1/token") {
    if (u.searchParams.get("grant_type") === "refresh_token") {
      const entry = [...accounts.entries()].find(
        ([, a]) => "refresh-" + a.sub === body.refresh_token,
      );
      if (!entry)
        return Response.json({ error: "Invalid refresh token" }, { status: 400 });
      return Response.json(await sessionFor(entry[0]));
    }
    const acct = accounts.get(body.email);
    if (!acct || acct.password !== body.password)
      return Response.json({ error: "Invalid login credentials" }, { status: 400 });
    return Response.json(await sessionFor(body.email));
  }
  if (u.pathname === "/auth/v1/signup") {
    if (accounts.has(body.email))
      return Response.json({ error: "User already registered" }, { status: 422 });
    addAccount(body.email, body.password);
    return Response.json(await sessionFor(body.email));
  }
  return Response.json({ error: "Not stubbed" }, { status: 404 });
};

// --- Shared fixtures -------------------------------------------------------
const data = new Map();
let rev = 0;
const env = {
  OWNER_EMAIL: "owner@example.test",
  SUPABASE_URL,
  SUPABASE_ANON_KEY: "test-anon-key",
  BUCKET: {
    async get(k) {
      const row = data.get(k);
      return (
        row && {
          etag: row.etag,
          json: async () => JSON.parse(row.value),
          body: row.value,
        }
      );
    },
    async put(k, v, opt) {
      const old = data.get(k);
      if (
        (opt?.onlyIf?.etagMatches && old?.etag !== opt.onlyIf.etagMatches) ||
        (opt?.onlyIf?.etagDoesNotMatch && old)
      )
        return null;
      const row = { etag: String(++rev), value: v };
      data.set(k, row);
      return row;
    },
  },
};
const origin = "https://training.example.test";
const tokens = {};
for (const name of ["owner", "teacher", "a", "b", "outsider", "other", "learner"])
  tokens[name] = await mintToken("sub-" + name + "@example.test", name + "@example.test");
const cookieFor = (user) => "mc_access=" + tokens[user];
async function api(route, user = "", body, cookie) {
  const headers = { Origin: origin, "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;
  else if (user) headers.Cookie = cookieFor(user);
  const r = await worker.fetch(
    new Request(origin + "/api/" + route, {
      method: body ? "POST" : "GET",
      headers,
      body: body && JSON.stringify(body),
    }),
    env,
  );
  return [r.status, await r.json()];
}
async function ok(...args) {
  const [code, result] = await api(...args);
  assert.equal(code, 200, JSON.stringify(result));
  return result;
}
const setCookies = (res) =>
  typeof res.headers.getSetCookie === "function"
    ? res.headers.getSetCookie()
    : [res.headers.get("Set-Cookie")].filter(Boolean);
const cookieValue = (res, name) => {
  const found = setCookies(res).find((c) => c.startsWith(name + "="));
  return found ? found.slice(name.length + 1).split(";")[0] : null;
};

test("portal entries redirect to the office sign-in; admin gate holds", async () => {
  const login = (path, user) =>
    worker.fetch(
      new Request(origin + "/login/" + path, {
        headers: user ? { Cookie: cookieFor(user) } : {},
      }),
      env,
    );
  for (const portal of ["admin", "student"]) {
    const guest = await login(portal);
    assert.equal(guest.status, 303);
    assert.equal(
      guest.headers.get("Location"),
      "/login?return_to=%2Flogin%2F" + portal,
    );
  }
  assert.equal(
    (await login("admin", "owner")).headers.get("Location"),
    "/#Today",
  );
  assert.equal((await login("admin", "learner")).status, 403);
  assert.equal(
    (await login("student", "learner")).headers.get("Location"),
    "/#My%20learning",
  );
  // The sign-in page is the office's own and carries no ChatGPT surface.
  const page = await worker.fetch(new Request(origin + "/login"), env);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('action="/login"'));
  assert.ok(!html.toLowerCase().includes("chatgpt"));
});

test("sign-in, sign-up, refresh and sign-out run on Supabase sessions", async () => {
  const formPost = (path, fields) =>
    worker.fetch(
      new Request(origin + path, {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams(fields).toString(),
      }),
      env,
    );
  // Wrong password: no session cookies are issued.
  const bad = await formPost("/login", {
    email: "learner@example.test",
    password: "wrong",
  });
  assert.equal(bad.status, 401);
  assert.equal(cookieValue(bad, "mc_access"), null);
  // Correct credentials: httpOnly session cookies and a redirect onward.
  const good = await formPost("/login", {
    email: "learner@example.test",
    password: "learner-pass",
    return_to: "/login/student",
  });
  assert.equal(good.status, 303);
  assert.equal(good.headers.get("Location"), "/login/student");
  const access = cookieValue(good, "mc_access");
  assert.ok(access);
  assert.ok(setCookies(good).every((c) => c.includes("HttpOnly")));
  assert.ok(cookieValue(good, "mc_refresh"));
  const [code, view] = await api("office", "", null, "mc_access=" + access);
  assert.equal(code, 200);
  assert.equal(view.user.email, "learner@example.test");
  assert.equal(view.user.role, "student");
  // Sign-up creates a student account with a live session.
  const joined = await formPost("/signup", {
    email: "new@example.test",
    password: "new-pass",
  });
  assert.equal(joined.status, 303);
  const joinedAccess = cookieValue(joined, "mc_access");
  assert.ok(joinedAccess);
  const [jcode, jview] = await api("office", "", null, "mc_access=" + joinedAccess);
  assert.equal(jcode, 200);
  assert.equal(jview.user.email, "new@example.test");
  // An expired access token is refreshed once from the refresh cookie.
  const expired = await mintToken("sub-learner@example.test", "learner@example.test", {
    expiresIn: -60,
  });
  const refreshed = await worker.fetch(
    new Request(origin + "/api/office", {
      headers: {
        Cookie:
          "mc_access=" + expired + "; mc_refresh=refresh-sub-learner@example.test",
      },
    }),
    env,
  );
  assert.equal(refreshed.status, 200);
  const renewed = cookieValue(refreshed, "mc_access");
  assert.ok(renewed && renewed !== expired);
  // A token signed by another key is rejected, refresh cookie or not.
  const stranger = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const forged = await mintToken("sub-learner@example.test", "learner@example.test", {
    key: stranger.privateKey,
  });
  assert.equal((await api("office", "", null, "mc_access=" + forged))[0], 401);
  // Sign-out clears both cookies.
  const out = await worker.fetch(
    new Request(origin + "/logout", { headers: { Cookie: "mc_access=" + access } }),
    env,
  );
  assert.equal(out.status, 303);
  assert.ok(
    setCookies(out).some(
      (c) => c.startsWith("mc_access=;") && c.includes("Max-Age=0"),
    ),
  );
  assert.ok(
    setCookies(out).some(
      (c) => c.startsWith("mc_refresh=;") && c.includes("Max-Age=0"),
    ),
  );
});

test("enrollment, data boundaries, capacity, materials, readiness and classroom outcomes", async () => {
  const login = (path, user) =>
    worker.fetch(
      new Request(origin + "/login/" + path, {
        headers: user ? { Cookie: cookieFor(user) } : {},
      }),
      env,
    );
  assert.equal(
    (await login("admin", "owner")).headers.get("Location"),
    "/#Today",
  );
  assert.equal((await ok("catalog")).courses.length, 23);
  assert.equal((await api("office"))[0], 401);
  assert.equal(
    (await api("course", "outsider", { title: "unapproved" }))[0],
    403,
  );
  await ok("role", "owner", {
    email: "teacher@example.test",
    role: "instructor",
  });
  await ok("session", "owner", {
    course: "muse-101",
    title: "Muse practice",
    location: "Studio",
    capacity: 1,
    instructor: "teacher@example.test",
    meetings: "2031-01-10T09:00:00-08:00",
    cost: 10,
  });
  const sess = (await ok("office", "owner")).sessions[0];
  assert.ok(Array.isArray(sess.materials));
  await ok("interest", "", {
    consent: "yes",
    name: "A",
    email: "a@example.test",
    course: "muse-101",
  });
  await ok("register", "a", { session: sess.id, name: "A" });
  await ok("register", "a", { session: sess.id, name: "A" });
  await ok("register", "b", { session: sess.id, name: "B" });
  const a = await ok("office", "a"),
    b = await ok("office", "b");
  assert.equal(a.enrollments.length, 1);
  assert.ok(a.materials.every((m) => m.visibility === "student"));
  assert.equal(a.enrollments[0].status, "enrolled");
  assert.equal(b.enrollments[0].status, "waitlisted");
  assert.equal(a.people.length, 1);
  assert.equal(
    (
      await api("submission", "b", {
        enrollment: a.enrollments[0].id,
        project: "x",
      })
    )[0],
    403,
  );
  const workspace = "/classroom/" + a.enrollments[0].id;
  const project = (who, fields, suffix = "") => worker.fetch(new Request(origin+workspace+suffix, {
    method:fields ? "POST" : "GET",
    headers:{Origin:origin,Cookie:cookieFor(who)},
    body:fields ? new URLSearchParams(fields) : undefined
  }),env);
  const version = async () => (await (await project("a")).text()).match(/name="version" value="([^"]*)"/)[1];
  assert.equal((await project("b")).status,403);
  assert.equal((await project("teacher")).status,404);
  assert.equal((await project("a",{version:"",action:"save",brief:"Compare calls",evidence:"Two tests"})).status,303);
  assert.equal((await project("a",{version:"",action:"save",brief:"Stale"})).status,409);
  const job = await (await project("a",null,"?download=job")).json();
  assert.equal(job.brief,"Compare calls");
  assert.equal((await project("a",{version:await version(),action:"import",receipt:JSON.stringify({
    ...job, model:"test-model",provider:"claude",result:"First example",usage:{input_tokens:2}
  })})).status,303);
  assert.equal((await project("a",{version:await version(),action:"share"})).status,303);
  assert.match(await (await project("teacher")).text(),/First example/);
  assert.equal((await project("teacher",{version:await version(),action:"manual"})).status,403);
  assert.equal((await project("a",{version:await version(),action:"save",brief:"Private revision"})).status,303);
  assert.doesNotMatch(await (await project("teacher")).text(),/Private revision/);
  assert.equal((await project("a",{version:await version(),action:"unshare"})).status,303);
  assert.equal((await project("teacher")).status,404);
  const pair = async () => (await project("a",{version:await version(),action:"connect"})).json();
  const sendResult = job => {
    const body = JSON.stringify({...job,provider:"grok",model:"local-test",result:"Local result"});
    return worker.fetch(new Request(origin+"/api/operate-runner-result",{method:"POST",
      headers:{Authorization:"Bearer "+job.token,"Content-Type":"application/json","Content-Length":String(body.length)},body}),env);
  };
  const disconnected = await pair();
  assert.equal((await project("a",{version:await version(),action:"disconnect"})).status,303);
  assert.equal((await sendResult(disconnected)).status,401);
  const paired = await pair();
  assert.equal((await sendResult(paired)).status,200);
  assert.equal((await sendResult(paired)).status,401);
  const originalFetch = globalThis.fetch;
  let paidCalls = 0;
  env.OPERATE_SPONSORED_LABS = JSON.stringify({[sess.id]:{
    key:"fixture-only",provider:"openai",model:"fixture-model",payer:"Test team",maxRuns:1
  }});
  globalThis.fetch = (url, options) => {
    if (url === "https://api.openai.com/v1/chat/completions") {
      paidCalls++;
      return Promise.resolve(Response.json({choices:[{message:{content:"Sponsored result"}}]}));
    }
    return originalFetch(url, options);
  };
  try {
    const v = await version();
    assert.equal((await project("a",{version:v,action:"sponsored"})).status,303);
    assert.equal((await project("a",{version:v,action:"sponsored"})).status,409);
    assert.equal((await project("a",{version:await version(),action:"sponsored"})).status,429);
    assert.equal(paidCalls,1);
    assert.match(await (await project("a",null,"?download=export")).text(),/Sponsored result/);
  } finally {
    delete env.OPERATE_SPONSORED_LABS;
    globalThis.fetch = originalFetch;
  }
  await ok("readiness", "a", {
    enrollment: a.enrollments[0].id,
    readiness: "needs help",
  });
  await ok("submission", "a", {
    enrollment: a.enrollments[0].id,
    project: "project evidence",
  });
  await ok("classroom", "teacher", {
    enrollment: a.enrollments[0].id,
    meeting: sess.meetings[0],
    attendance: "present",
    outcome: "demonstrated",
    feedback: "Verified",
  });
  assert.equal(
    (await ok("office", "teacher")).enrollments[0].payment,
    undefined,
  );
  assert.equal((await ok("office", "a")).enrollments[0].feedback, "Verified");
  await ok("cancel", "owner", { enrollment: a.enrollments[0].id });
  assert.equal((await ok("office", "b")).enrollments[0].status, "enrolled");
  assert.equal((await ok("office", "other")).sessions.length, 0);
});

for (const [session, fee] of [["vacaville-2027-01-13",49], ["applied-ai-studio-cohort-1",699]])
test("Shared roster and payment isolation for " + session, async (t) => {
  const clock = Date.now();
  t.mock.method(Date, "now", () => Math.min(clock, Date.parse("2026-12-15T12:00Z")));
  const meetings = ["01","08","15","22"].map(d => "2027-02-"+d+"T18:00:00-08:00").concat(["2027-03-01T18:00:00-08:00","2027-03-08T18:00:00-08:00"]).join(",");
  const setup = {session, meetings, capacity:1, location:"Studio", instructor:"teacher@example.test",
    members:"yes", checkout:"https://buy.stripe.com/test_example"};
  assert.equal((await api("january","a",setup))[0],403);
  await ok("january","owner",setup);
  await ok("january","owner",setup);
  const catalog = async () => (await ok("catalog")).sessions.filter(x=>x.id===session);
  assert.equal((await catalog()).length,1);
  assert.equal((await catalog())[0].memberOpen,false);
  assert.equal((await api("iconic","a",{session}))[0],403);
  env.ICONIC_BRIDGE_KEY = "x".repeat(36);
  const member = async () => {
    const res = await worker.fetch(new Request(origin+"/api/iconic", {method:"POST",
      headers:{Authorization:"Bearer "+env.ICONIC_BRIDGE_KEY},
      body:JSON.stringify({name:"Test", email:"member@example.test",session})}), env);
    assert.equal(res.status,200);
    return (await res.json()).classes.find(c=>c.id===session);
  };
  const seat = async user => (await ok("office",user)).enrollments.find(e=>e.session===session);
  assert.equal((await catalog())[0].memberOpen,true);
  await Promise.all([member(),member()]);
  assert.equal((await member()).status,"enrolled");
  const first = await seat("owner");
  assert.equal(first.fee,0);
  assert.equal(first.payment,"complimentary");
  assert.equal((await api("payment","owner",{enrollment:first.id,payment:"paid",paid:fee}))[0],400);
  await ok("register","outsider",{session,name:"Visitor",iconic:true,fee:0});
  assert.equal((await seat("outsider")).status,"waitlisted");
  assert.equal((await seat("outsider")).checkout,undefined);
  await ok("cancel","owner",{enrollment:first.id});
  const held = await seat("outsider");
  assert.equal(held.status,"held");
  assert.equal(held.fee,fee);
  assert.equal(held.checkout,setup.checkout);
  assert.equal((await catalog())[0].remaining,0);
  assert.ok(!JSON.stringify(await catalog()).includes("stripe"));
  const payment = {enrollment:held.id,payment:"paid",paid:fee};
  assert.equal((await api("payment","outsider",payment))[0],403);
  assert.equal((await api("payment","owner",{...payment,paid:1}))[0],400);
  await ok("payment","owner",payment);
  assert.equal((await seat("outsider")).status,"enrolled");
  assert.equal((await seat("outsider")).checkout,undefined);
  delete env.ICONIC_BRIDGE_KEY;
});
