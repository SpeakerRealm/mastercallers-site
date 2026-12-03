import test from "node:test";
import assert from "node:assert/strict";
import worker from "../dist/server/index.js";
test("enrollment, data boundaries, capacity, materials, readiness and classroom outcomes", async () => {
  const data = new Map();
  let rev = 0;
  const env = {
    OWNER_EMAIL: "owner@example.test",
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
  async function api(route, user = "", body) {
    const headers = { Origin: origin, "Content-Type": "application/json" };
    if (user) {
      headers["oai-authenticated-user-id"] = "id-" + user;
      headers["oai-authenticated-user-email"] = user + "@example.test";
    }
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
  const login = (path, email) => worker.fetch(new Request(origin + "/login/" + path, {
    headers: email ? {"oai-authenticated-user-id": "test-id", "oai-authenticated-user-email": email} : {}
  }), env);
  for (const portal of ["admin", "student"]) {
    const guest = await login(portal);
    assert.equal(guest.status, 303);
    assert.equal(guest.headers.get("Location"), "/signin-with-chatgpt?return_to=%2Flogin%2F" + portal);
  }
  assert.equal((await login("admin", "owner@example.test")).headers.get("Location"), "/#Today");
  assert.equal((await login("admin", "learner@example.test")).status, 403);
  assert.equal((await login("student", "learner@example.test")).headers.get("Location"), "/#My%20learning");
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
