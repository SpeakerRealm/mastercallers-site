const stateKey = "office/v1/records.json";
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const email = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();
const requireValue = (ok, msg, code = 400) => {
  if (!ok) throw Object.assign(new Error(msg), { status: code });
};
const required = (value, label, max = 500) => {
  const s = String(value ?? "").trim();
  requireValue(s.length && s.length <= max, "Enter a valid " + label + ".");
  return s;
};
const optional = (value, max = 1000) =>
  String(value || "")
    .trim()
    .slice(0, max);
const validEmail = (value) => {
  const s = email(value);
  requireValue(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length < 255,
    "Enter a valid email.",
  );
  return s;
};
const choice = (value, list) => {
  requireValue(list.includes(value), "Invalid selection.");
  return value;
};
const amount = (v) => {
  const n = Number(v);
  requireValue(
    Number.isFinite(n) && n >= 0 && n <= 1000000,
    "Enter a valid amount.",
  );
  return Math.round(n * 100) / 100;
};
const date = (v) => {
  const s = required(v, "date");
  requireValue(
    /^\d{4}-\d{2}-\d{2}/.test(s) && Number.isFinite(Date.parse(s)),
    "Invalid date.",
  );
  return new Date(s).toISOString();
};
const find = (array, k) => {
  const row = array.find((r) => r.id === k);
  requireValue(row, "Record unavailable.", 404);
  return row;
};
function seedMaterials() {
  return PACK.map((m, i) => ({
    id: "kit-" + (m.filename || m.title),
    title: m.title,
    course: m.course,
    visibility: m.visibility,
    published: true,
    version: 1,
    url: m.url || "",
    filename: m.filename,
    fileKey: m.filename ? "kit/" + m.filename : undefined,
  }));
}
function initial() {
  const courses = CATALOG.courses.map((c) => ({ ...c, published: true }));
  const materials = seedMaterials();
  return {
    courses,
    materials,
    people: [],
    roles: [],
    sessions: [],
    leads: [],
    enrollments: [],
    messages: [],
  };
}
function identity(req, env, state) {
  const uid = req.headers.get("oai-authenticated-user-id"),
    address = email(req.headers.get("oai-authenticated-user-email"));
  if (!uid || !address) return null;
  const role =
    address === email(env.OWNER_EMAIL)
      ? "admin"
      : state.roles.find((r) => r.email === address)?.role || "student";
  return { uid, email: address, role };
}
function teach(u, s) {
  return (
    u?.role === "admin" ||
    (u?.role === "instructor" && s.instructor === u.email)
  );
}
function learner(u, e, state) {
  return state.people.some((p) => p.id === e.person && p.email === u?.email);
}
function allowedMaterial(u, m, state) {
  if (u?.role === "admin") return true;
  return state.sessions.some(
    (s) =>
      s.materials.includes(m.id) &&
      (teach(u, s) ||
        (m.visibility === "student" &&
          state.enrollments.some(
            (e) =>
              e.session === s.id &&
              e.status === "enrolled" &&
              learner(u, e, state),
          ))),
  );
}
function visible(u, state) {
  if (u.role === "admin") return { ...state, user: u };
  const mine = state.enrollments.filter((e) => learner(u, e, state));
  const sessions = state.sessions.filter(
    (s) => teach(u, s) || mine.some((e) => e.session === s.id),
  );
  const enrollments = state.enrollments
    .filter(
      (e) =>
        mine.includes(e) ||
        sessions.some((s) => s.id === e.session && teach(u, s)),
    )
    .map((e) => {
      const { payer, paid, payment, fee, ...rest } = e;
      return learner(u, e, state) ? { ...rest, payment, fee, paid } : rest;
    });
  return {
    user: u,
    courses: state.courses.filter(
      (c) => c.published || sessions.some((s) => s.course === c.id),
    ),
    sessions: sessions.map(({ cost, fee, capacity, instructor, ...rest }) =>
      u.role === "instructor" ? { ...rest, capacity, instructor } : rest,
    ),
    enrollments,
    people: state.people
      .filter((p) => enrollments.some((e) => e.person === p.id))
      .map(({ id, name, email }) => ({ id, name, email })),
    materials: state.materials.filter((m) => allowedMaterial(u, m, state)),
    messages: state.messages.filter((m) => m.to === u.email),
    roles: [],
    leads: [],
  };
}
function person(s, b) {
  const address = validEmail(b.email);
  let p = s.people.find((p) => p.email === address);
  if (!p) {
    p = {
      id: id(),
      email: address,
      name: required(b.name, "name"),
      organization: optional(b.organization),
      created: now(),
    };
    s.people.push(p);
  }
  return p;
}
function notify(s, to, subject, body) {
  s.messages.push({
    id: id(),
    to,
    subject,
    body,
    created: now(),
    channel: "portal",
  });
}
function rebalance(s, session) {
  const queue = s.enrollments.filter((e) => e.session === session.id);
  let open =
    session.capacity - queue.filter((e) => e.status === "enrolled").length;
  for (const e of queue.filter((e) => e.status === "waitlisted")) {
    if (open-- <= 0) break;
    e.status = "enrolled";
    notify(s, find(s.people, e.person).email, "Seat confirmed", session.title);
  }
}
function awaitMatch(s, e, p, session) {
  const l = s.leads.find(
    (l) =>
      l.course === session.course &&
      l.email === p.email &&
      l.stage !== "enrolled",
  );
  if (l) {
    e.lead = l.id;
    l.stage = "enrolled";
  }
}
function mutate(s, u, action, b) {
  if (action === "interest") {
    requireValue(b.consent === "yes", "Confirm permission to contact you.");
    const c = find(s.courses, b.course);
    requireValue(c.published, "Course unavailable.");
    const address = validEmail(b.email);
    requireValue(
      s.leads.filter(
        (l) =>
          l.email === address && Date.now() - Date.parse(l.created) < 3600000,
      ).length < 8,
      "Too many recent inquiries.",
      429,
    );
    if (
      s.leads.some(
        (l) => l.email === address && l.course === c.id && l.stage === "new",
      )
    )
      return;
    s.leads.push({
      id: id(),
      email: address,
      name: required(b.name, "name"),
      organization: optional(b.organization),
      course: c.id,
      goal: optional(b.goal),
      source: optional(b.source || "catalog", 80),
      stage: "new",
      owner: "",
      due: "",
      consent: now(),
      created: now(),
    });
    return;
  }
  requireValue(u, "Sign in to continue.", 401);
  if (action === "register") {
    const session = find(s.sessions, b.session);
    requireValue(
      find(s.courses, session.course).published &&
        session.meetings.some((m) => Date.parse(m) > Date.now()),
      "Class registration is closed.",
    );
    const existing = s.people.find((p) => p.email === u.email);
    const p = person(s, {
      email: u.email,
      name: existing?.name || b.name,
      organization: b.organization,
    });
    let e = s.enrollments.find(
      (e) => e.person === p.id && e.session === session.id,
    );
    if (e && e.status !== "cancelled") return;
    if (!e) {
      e = {
        id: id(),
        person: p.id,
        session: session.id,
        attendance: {},
        readiness: "pending",
        outcome: "pending",
        feedback: "",
        payment: "unpaid",
        paid: 0,
        fee: session.fee,
        created: now(),
        payer: p.email,
      };
      s.enrollments.push(e);
    }
    e.status = "waitlisted";
    awaitMatch(s, e, p, session);
    rebalance(s, session);
    if (e.status === "waitlisted")
      notify(s, p.email, "Waitlist confirmation", session.title);
    return;
  }
  if (action === "followup") {
    const e = find(s.enrollments, b.enrollment);
    requireValue(
      learner(u, e, s) && e.status === "enrolled",
      "Enrollment required.",
      403,
    );
    e.used = choice(b.used, ["yes", "no"]);
    e.followup = optional(b.followup);
    e.responded = now();
    return;
  }
  if (action === "submission" || action === "readiness") {
    const e = find(s.enrollments, b.enrollment);
    requireValue(
      learner(u, e, s) && e.status === "enrolled",
      "Enrollment required.",
      403,
    );
    if (action === "readiness")
      e.readiness = choice(b.readiness, ["ready", "needs help", "pending"]);
    else {
      e.project = required(b.project, "project evidence", 2000);
      e.outcome = "submitted";
      e.submitted = now();
    }
    return;
  }
  if (action === "classroom") {
    const e = find(s.enrollments, b.enrollment),
      session = find(s.sessions, e.session);
    requireValue(teach(u, session), "Assigned instructor required.", 403);
    requireValue(e.status === "enrolled", "Active enrollment required.");
    const meeting = choice(b.meeting, session.meetings);
    e.attendance[meeting] = choice(b.attendance, [
      "present",
      "absent",
      "pending",
    ]);
    e.outcome = choice(b.outcome, ["pending", "submitted", "demonstrated"]);
    e.feedback = optional(b.feedback);
    return;
  }
  requireValue(u.role === "admin", "Administrator required.", 403);
  switch (action) {
    case "role": {
      const address = validEmail(b.email),
        role = choice(b.role, ["instructor", "student", "admin"]);
      s.roles = s.roles.filter((r) => r.email !== address);
      s.roles.push({ email: address, role });
      break;
    }
    case "person": {
      const p = person(s, b);
      p.name = required(b.name, "name");
      p.organization = optional(b.organization);
      break;
    }
    case "course": {
      const c = b.id
        ? find(s.courses, b.id)
        : { id: id(), unit: "person", category: "lab", level: "Basic" };
      Object.assign(c, {
        title: required(b.title, "course title"),
        category: choice(
          b.category,
          CATALOG.categories.map((c) => c.id),
        ),
        level: required(b.level, "level"),
        price: amount(b.price),
        duration: required(b.duration, "duration"),
        outcome: required(b.outcome, "outcome", 2000),
        published: b.published === "yes",
      });
      if (!b.id) s.courses.push(c);
      break;
    }
    case "material": {
      const course = b.course === "all" ? "all" : find(s.courses, b.course).id;
      const title = required(b.title, "title"),
        visibility = choice(b.visibility, ["instructor", "student"]);
      let url = "";
      if (!b.fileKey) {
        url = required(b.url, "HTTPS material link", 2000);
        requireValue(new URL(url).protocol === "https:", "Use an HTTPS link.");
      }
      const version =
        1 +
        Math.max(
          0,
          ...s.materials
            .filter(
              (m) =>
                m.title === title &&
                m.course === course &&
                m.visibility === visibility,
            )
            .map((m) => m.version),
        );
      s.materials.push({
        id: id(),
        title,
        course,
        visibility,
        url,
        fileKey: b.fileKey,
        filename: b.filename,
        version,
        published: b.published === "yes",
      });
      break;
    }
    case "session": {
      const c = find(s.courses, b.course),
        meetings = [
          ...new Set(
            required(b.meetings, "meeting dates", 1800)
              .split(",")
              .map((t) => date(t.trim())),
          ),
        ].sort();
      const capacity = Number(b.capacity);
      requireValue(
        Number.isInteger(capacity) && capacity > 0 && capacity <= 1000,
        "Capacity must be 1–1000.",
      );
      const latest = new Map();
      for (const m of s.materials.filter(
        (m) => m.published && [c.id, "all"].includes(m.course),
      ))
        latest.set(m.course + m.visibility + m.title, m.id);
      s.sessions.push({
        id: id(),
        course: c.id,
        title: required(b.title, "class name"),
        location: required(b.location, "location"),
        instructor: validEmail(b.instructor),
        meetings,
        capacity,
        fee: c.price,
        cost: amount(b.cost),
        materials: [...latest.values()],
      });
      break;
    }
    case "lead": {
      const l = find(s.leads, b.id);
      l.stage = choice(b.stage, ["new", "contacted", "closed"]);
      l.owner = optional(b.owner);
      l.due = b.due ? date(b.due) : "";
      break;
    }
    case "enroll": {
      const session = find(s.sessions, b.session),
        l = b.lead ? find(s.leads, b.lead) : null;
      if (l)
        requireValue(
          l.course === session.course,
          "Select a class for the requested course.",
        );
      const p = person(s, l || b);
      let e = s.enrollments.find(
        (e) => e.session === session.id && e.person === p.id,
      );
      if (e && e.status !== "cancelled") {
        if (l) {
          l.stage = "enrolled";
          e.lead = l.id;
        }
        break;
      }
      if (!e) {
        e = {
          id: id(),
          session: session.id,
          person: p.id,
          attendance: {},
          outcome: "pending",
          readiness: "pending",
          feedback: "",
          payment: "unpaid",
          paid: 0,
          fee: session.fee,
          created: now(),
        };
        s.enrollments.push(e);
      }
      e.status = "waitlisted";
      e.payer = optional(b.payer) || p.email;
      e.lead = l?.id || "";
      if (l) l.stage = "enrolled";
      rebalance(s, session);
      if (e.status === "waitlisted")
        notify(s, p.email, "Waitlist confirmation", session.title);
      break;
    }
    case "transfer": {
      const e = find(s.enrollments, b.enrollment),
        target = find(s.sessions, b.session),
        old = find(s.sessions, e.session);
      requireValue(
        target.course === old.course && target.id !== old.id,
        "Choose another class for this course.",
      );
      requireValue(
        e.status !== "cancelled" &&
          !s.enrollments.some(
            (x) =>
              x.id !== e.id && x.session === target.id && x.person === e.person,
          ),
        "Transfer unavailable.",
      );
      e.session = target.id;
      e.status = "waitlisted";
      e.attendance = {};
      rebalance(s, old);
      rebalance(s, target);
      break;
    }
    case "assignMaterials": {
      const session = find(s.sessions, b.session);
      const m = find(s.materials, b.material);
      requireValue(
        m.published && [session.course, "all"].includes(m.course),
        "Select a published material for this course.",
      );
      session.materials = session.materials.filter((k) => {
        const old = find(s.materials, k);
        return (
          old.title !== m.title ||
          old.visibility !== m.visibility ||
          old.course !== m.course
        );
      });
      session.materials.push(m.id);
      break;
    }
    case "cancel": {
      const e = find(s.enrollments, b.enrollment);
      e.status = "cancelled";
      rebalance(s, find(s.sessions, e.session));
      break;
    }
    case "payment": {
      const e = find(s.enrollments, b.enrollment);
      e.payment = choice(b.payment, [
        "unpaid",
        "invoiced",
        "paid",
        "sponsored",
        "complimentary",
        "refunded",
      ]);
      e.paid = amount(b.paid);
      break;
    }
    case "mailStatus": {
      const m = find(s.messages, b.id);
      m.delivery = b.delivery;
      m.providerId = b.providerId || m.providerId;
      m.attempted = b.attempted || m.attempted;
      break;
    }
    case "message":
      notify(
        s,
        validEmail(b.to),
        required(b.subject, "subject"),
        required(b.body, "message", 3000),
      );
      break;
    default:
      requireValue(false, "Unknown operation.");
  }
}
async function load(env) {
  const obj = await env.BUCKET.get(stateKey);
  if (!obj) return { state: initial() };
  const state = await obj.json();
  const ids = new Set(state.materials.map((m) => m.id));
  for (const m of seedMaterials()) if (!ids.has(m.id)) state.materials.push(m);
  return { state, etag: obj.etag };
}
async function change(env, req, action, b) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { state, etag } = await load(env);
    mutate(state, identity(req, env, state), action, b);
    const stored = await env.BUCKET.put(stateKey, JSON.stringify(state), {
      onlyIf: etag ? { etagMatches: etag } : { etagDoesNotMatch: "*" },
    });
    if (stored) return;
  }
  requireValue(false, "Another update is in progress. Retry shortly.", 409);
}
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};
const json = (data, status = 200) => Response.json(data, { status, headers });
function publicCatalog(value) {
  return Response.json(value, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    },
  });
}
export default {
  async fetch(req, env) {
    try {
      const url = new URL(req.url),
        path = url.pathname;
      if (path === "/health")
        return json({
          service: "MasterCallers Training Office",
          storage: !!env.BUCKET,
        });
      if (path === "/" && req.method === "GET")
        return new Response(HTML, {
          headers: {
            ...headers,
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy":
              "default-src 'self'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'self'",
          },
        });
      if (path === "/office.css")
        return new Response(CSS, { headers: { "Content-Type": "text/css" } });
      if (path === "/office.js")
        return new Response(JS, {
          headers: { "Content-Type": "application/javascript" },
        });
      const { state } = await load(env),
        u = identity(req, env, state);
      if (req.method === "GET" && ["/login/admin", "/login/student"].includes(path)) {
        const admin = path === "/login/admin";
        const redirect = (destination) => new Response(null, {
          status: 303, headers: { ...headers, Location: destination }
        });
        if (!u) return redirect("/signin-with-chatgpt?return_to=" + encodeURIComponent(path));
        if (admin && u.role !== "admin") {
          return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Administrator access · MasterCallers</title><link rel="stylesheet" href="/office.css"><main><h1>Administrator access required</h1><p>Your signed-in account does not have administrator access. Open this link in a private browser window and sign in with your authorized administrator account.</p><a class="btn" href="/">Open my training workspace</a></main></html>`, {
            status: 403, headers: { ...headers, "Content-Type": "text/html; charset=utf-8" }
          });
        }
        return redirect(admin ? "/#Today" : u.role === "student" ? "/#My%20learning" : "/");
      }
      if (path === "/api/catalog" && req.method === "GET")
        return publicCatalog({
          courses: state.courses.filter((c) => c.published),
          sessions: state.sessions
            .filter(
              (s) =>
                s.meetings.some((m) => Date.parse(m) > Date.now()) &&
                state.courses.some((c) => c.id === s.course && c.published),
            )
            .map(({ id, course, title, meetings }) => ({
              id,
              course,
              title,
              meetings,
            })),
        });
      if (path === "/api/office" && req.method === "GET") {
        requireValue(u, "Sign in required.", 401);
        const view = visible(u, state);
        if (u.role === "admin")
          view.mailEnabled = !!(env.RESEND_API_KEY && env.MAIL_FROM);
        if (u.role === "student") {
          for (const e of view.enrollments.filter(
            (e) => e.status === "enrolled",
          )) {
            const s = find(state.sessions, e.session),
              next = s.meetings.find(
                (m) =>
                  Date.parse(m) > Date.now() &&
                  Date.parse(m) - Date.now() < 86400000,
              );
            if (next)
              view.messages.push({
                created: next,
                to: u.email,
                subject: "Upcoming class",
                body: s.title + " · " + s.location,
                channel: "portal",
              });
            const due = Date.parse(s.meetings.at(-1)) + 14 * 86400000;
            if (!e.responded && due <= Date.now())
              view.messages.push({
                created: new Date(due).toISOString(),
                to: u.email,
                subject: "How is your project working?",
                body: "Share your result in My learning for " + s.title + ".",
                channel: "portal",
              });
          }
        }
        return json(view);
      }
      if (path.startsWith("/file/") && req.method === "GET") {
        const m = find(state.materials, path.slice(6));
        requireValue(u && allowedMaterial(u, m, state), "Access denied.", 403);
        requireValue(
          m.fileKey,
          "Open the external resource link instead.",
          404,
        );
        let f;
        if (m.fileKey.startsWith("kit/")) {
          const item = PACK.find((x) => x.filename === m.filename);
          requireValue(item?.data, "Resource unavailable.", 404);
          f = {
            body: Uint8Array.from(atob(item.data), (c) => c.charCodeAt(0)),
          };
        } else f = await env.BUCKET.get(m.fileKey);
        requireValue(f, "File unavailable.", 404);
        return new Response(f.body, {
          headers: {
            ...headers,
            "Content-Type": "application/octet-stream",
            "Content-Disposition":
              "attachment; filename*=UTF-8''" + encodeURIComponent(m.filename),
          },
        });
      }
      requireValue(
        req.method === "POST" && path.startsWith("/api/"),
        "Page unavailable.",
        404,
      );
      requireValue(
        req.headers.get("Origin") === url.origin,
        "Submit from this application.",
        403,
      );
      const action = path.slice(5);
      requireValue(action !== "mailStatus", "Unknown operation.", 404);
      if (action === "mail") {
        requireValue(u?.role === "admin", "Administrator required.", 403);
        requireValue(
          env.RESEND_API_KEY && env.MAIL_FROM,
          "Connect a verified email sender in hosting settings first.",
          503,
        );
        const b = await req.json(),
          m = find(state.messages, b.id);
        const auth = {
          Authorization: "Bearer " + env.RESEND_API_KEY,
          "Content-Type": "application/json",
        };
        if (m.providerId) {
          const res = await fetch(
            "https://api.resend.com/emails/" + encodeURIComponent(m.providerId),
            { headers: auth },
          );
          requireValue(res.ok, "Unable to refresh delivery status.", 502);
          const v = await res.json();
          await change(env, req, "mailStatus", {
            id: m.id,
            delivery: optional(v.last_event) || "accepted",
            providerId: m.providerId,
          });
        } else {
          requireValue(
            !m.attempted || Date.now() - Date.parse(m.attempted) < 23 * 3600000,
            "Old unconfirmed send. Reconcile with the provider before retrying.",
            409,
          );
          await change(env, req, "mailStatus", {
            id: m.id,
            delivery: "sending",
            attempted: m.attempted || now(),
          });
          const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { ...auth, "Idempotency-Key": m.id },
            body: JSON.stringify({
              from: env.MAIL_FROM,
              to: m.to,
              subject: m.subject,
              text: m.body,
            }),
          });
          if (!res.ok) {
            await change(env, req, "mailStatus", {
              id: m.id,
              delivery: "send failed",
            });
            requireValue(
              false,
              "Email provider did not accept the message.",
              502,
            );
          }
          const result = await res.json();
          await change(env, req, "mailStatus", {
            id: m.id,
            delivery: "accepted",
            providerId: result.id,
          });
        }
        return json({ saved: true });
      }
      if (action === "upload") {
        requireValue(u?.role === "admin", "Administrator required.", 403);
        requireValue(
          Number(req.headers.get("content-length")) <= 22 * 1024 * 1024,
          "Maximum file size is 20 MB.",
        );
        const form = await req.formData(),
          file = form.get("file");
        requireValue(
          file && file.size > 0 && file.size <= 20 * 1024 * 1024,
          "Choose a file up to 20 MB.",
        );
        const b = Object.fromEntries(form);
        delete b.file;
        b.filename = optional(file.name, 160);
        b.fileKey = "materials/" + id();
        await env.BUCKET.put(b.fileKey, file.stream());
        try {
          await change(env, req, "material", b);
        } catch (e) {
          await env.BUCKET.delete(b.fileKey);
          throw e;
        }
      } else {
        requireValue(
          req.headers.get("Content-Type")?.includes("application/json"),
          "Expected JSON.",
          415,
        );
        const raw = await req.text();
        requireValue(raw.length <= 16000, "Input too large.", 413);
        const b = JSON.parse(raw);
        delete b.fileKey;
        delete b.filename;
        await change(env, req, action, b);
      }
      return json({ saved: true });
    } catch (e) {
      return json(
        {
          error: e.status
            ? e.message
            : e instanceof SyntaxError
              ? "Invalid input."
              : "The office could not complete this request.",
        },
        e.status || (e instanceof SyntaxError ? 400 : 500),
      );
    }
  },
};
