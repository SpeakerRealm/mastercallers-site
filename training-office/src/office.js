const el = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const money = (v) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    v,
  );
const when = (s) =>
  new Date(s).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " PT";
let db,
  section,
  available = [],
  timer = null;
const obj = (list, id) => db[list].find((i) => i.id === id) || {};
const options = (items, val = "") =>
  items
    .map((item) => {
      const [key, label] = Array.isArray(item) ? item : [item, item];
      return (
        '<option value="' +
        esc(key) +
        '" ' +
        (key === val ? "selected" : "") +
        ">" +
        esc(label) +
        "</option>"
      );
    })
    .join("");
const courseOptions = () => db.courses.map((c) => [c.id, c.title]);
const sessionOptions = () =>
  db.sessions.map((s) => [s.id, s.title + (s.paidOpen ? " · " + money(s.fee) : "") + " · " + when(s.meetings[0])]);
function field(
  name,
  label,
  type = "text",
  value = "",
  choices = null,
  required = true,
) {
  const attr = ' name="' + esc(name) + '" ' + (required ? "required" : "");
  let input = choices
    ? "<select" + attr + ">" + options(choices, value) + "</select>"
    : type === "textarea"
      ? "<textarea" + attr + ">" + esc(value) + "</textarea>"
      : "<input" +
        attr +
        ' type="' +
        type +
        '" value="' +
        esc(value) +
        '" ' +
        (type === "number" ? 'min="0" step="any"' : "") +
        ">";
  return "<label>" + esc(label) + input + "</label>";
}
const hidden = (name, v) =>
  '<input type="hidden" name="' + name + '" value="' + esc(v) + '">';
const form = (action, body, label) =>
  '<form data-action="' +
  action +
  '"><div class="fields">' +
  body +
  "</div><button>" +
  esc(label) +
  "</button></form>";
const details = (label, content, open = false) =>
  "<details " +
  (open ? "open" : "") +
  "><summary>" +
  esc(label) +
  "</summary>" +
  content +
  "</details>";
const list = (rows, fn, empty) =>
  rows.length ? rows.map(fn).join("") : "<p>" + esc(empty) + "</p>";
const stats = (rows) =>
  '<div class="stats">' +
  rows
    .map(
      ([n, label]) =>
        "<div><strong>" + esc(n) + "</strong>" + esc(label) + "</div>",
    )
    .join("") +
  "</div>";
const pick = (n, label, arr, v) => field(n, label, "", v, arr);
const tabs = {
  admin: [
    "Today",
    "Courses",
    "Materials",
    "Classes",
    "People",
    "Leads",
    "Payments",
    "Messages",
    "Analytics",
    "Staff",
  ],
  instructor: ["Today", "Classes", "Materials", "Messages"],
  guest: ["Catalog", "Find a class"],
  student: ["My learning", "Catalog", "Materials", "Messages", "Find a class"],
};
let catalogObserver;
function show() {
  catalogObserver?.disconnect();
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  const role = db.user?.role || "guest";
  section =
    decodeURIComponent(location.hash.slice(1).split("/")[0]) || ((role === "guest" || role === "student") && new URLSearchParams(location.search).has("course") ? "Find a class" : tabs[role][0]);
  if (!tabs[role].includes(section)) section = tabs[role][0];
  el("nav").innerHTML = tabs[role]
    .map(
      (s) =>
        '<a class="' +
        (section === s ? "active" : "") +
        '" href="#' +
        encodeURIComponent(s) +
        '">' +
        esc(s) +
        "</a>",
    )
    .join("");
  if (db.user) el("identity").innerHTML = esc(db.user.email) + "  /  " + esc(role) + ' &nbsp;<a class="btn" href="/logout">Sign out</a>';
  else el("identity").innerHTML = '<div class="actions"><a class="btn" target="_top" href="/login/student">Student login</a><a class="btn" target="_top" href="/login/admin">Admin login</a></div>';
  el("title").textContent = section;
  const views = {
    Catalog: catalog,
    Today: today,
    Courses: courses,
    Classes: classes,
    People: people,
    Materials: materials,
    Leads: leads,
    Payments: payments,
    Messages: messages,
    Analytics: analytics,
    Staff: staff,
    "My learning": learning,
    "Find a class": interest,
  };
  const view = el("view");
  view.innerHTML = views[section]();
  const cards = [...view.querySelectorAll(".catalog-grid article")];
  if (cards.length) {
    const sizeCards = () => {
      for (const part of ["intro", "actions"]) {
        const heights = cards.map(card => card.querySelector(".course-" + part).getBoundingClientRect().height);
        view.style.setProperty("--course-" + part, Math.ceil(Math.max(...heights)) + "px");
      }
    };
    sizeCards();
    catalogObserver = new ResizeObserver(sizeCards);
    cards.forEach(card => Array.from(card.children).forEach(part => catalogObserver.observe(part)));
  }
}
function catalog() {
  const categories = {lab: "Build-with-AI Lab", voice: "Mastervoice operators", foundations: "Foundations", leadership: "Leadership", hours: "Office hours"};
  const courses = db.courses.filter(c => c.published);
  return Object.entries(categories).map(([key, title]) => {
    const group = courses.filter(c => c.category === key);
    if (!group.length) return "";
    return '<section><h2>' + title + '</h2><div class="catalog-grid">' + group.map(c =>
      '<article><div class="course-intro"><small>' + esc(c.level) + ' · ' + esc(c.duration) + '</small><h3>' +
      esc(c.title) + '</h3><p>' + esc(c.outcome) + '</p></div><div class="course-actions"><strong>' + money(c.price) +
      ' / ' + esc(c.unit) + '</strong>' +
      (c.does?.length ? details("View syllabus", '<ol>' + c.does.map(step => '<li>' + esc(step) + '</li>').join("") +
      '</ol><p><strong>You take home</strong> ' + esc(c.takeHome) + '</p>') : '') +
      '<a class="btn" href="#Find%20a%20class/' + encodeURIComponent(c.id) + '">Ask about this class</a></div></article>'
    ).join("") + '</div></section>';
  }).join("");
}
function today() {
  const day = new Date().toLocaleDateString("en-CA", {
    timeZone: "America/Los_Angeles",
  });
  const next = db.sessions
    .flatMap((s) => s.meetings.map((m) => [m, s]))
    .filter(
      ([m]) =>
        new Date(m).toLocaleDateString("en-CA", {
          timeZone: "America/Los_Angeles",
        }) >= day,
    )
    .sort(([a], [b]) => a.localeCompare(b));
  return (
    (db.user.role === "admin" ? '<article><h2>Training library</h2><p><a href="#Courses">' +
      db.courses.filter(c => c.published).length + ' published offerings</a> · <a href="#Materials">' +
      db.materials.length + ' teaching materials</a></p><a class="btn" href="#Classes/schedule/muse-101">Schedule Muse 101</a></article>' : '') +
    stats([
      [next.length, "Upcoming meetings"],
      [
        db.enrollments.filter((e) => e.status === "enrolled").length,
        "Enrolled seats",
      ],
      [
        db.enrollments.filter((e) => e.readiness === "needs help").length,
        "Need setup help",
      ],
      [
        db.user.role === "admin"
          ? db.leads.filter(
              (l) =>
                l.due &&
                Date.parse(l.due) <= Date.now() &&
                !["closed", "enrolled"].includes(l.stage),
            ).length
          : db.enrollments.filter((e) => e.outcome === "submitted").length,
        db.user.role === "admin" ? "Follow-ups due" : "Projects to review",
      ],
    ]) +
    "<h2>Teaching schedule</h2>" +
    list(
      next,
      ([m, s]) =>
        "<article><strong>" +
        esc(s.title) +
        "</strong><p>" +
        esc(when(m)) +
        " · " +
        esc(s.location) +
        '</p><a class="btn" href="#Classes/' +
        s.id +
        '">Open classroom</a></article>',
      "Your next scheduled meeting will appear here.",
    )
  );
}
function courses() {
  const edit = (c) =>
    form(
      "course",
      hidden("id", c.id || "") +
        field("title", "Course title", "text", c.title) +
        pick(
          "category",
          "Category",
          ["lab", "voice", "foundations", "leadership", "hours"],
          c.category,
        ) +
        field("level", "Level", "text", c.level) +
        field("duration", "Duration", "text", c.duration) +
        field("price", "Price in USD", "number", c.price) +
        field("outcome", "Outcome", "textarea", c.outcome) +
        pick(
          "published",
          "Catalog status",
          [
            ["yes", "Published"],
            ["no", "Draft"],
          ],
          c.published ? "yes" : "no",
        ),
      "Save course",
    );
  return (
    details("Add a course", edit({})) +
    db.courses
      .map((c) =>
        details(c.title + " · " + money(c.price) + " / " + c.unit, edit(c)),
      )
      .join("")
  );
}
function materials() {
  let add = "";
  if (db.user.role === "admin") {
    const common = () =>
      field("title", "Material title") +
      pick("course", "Course", [["all", "All courses"], ...courseOptions()]) +
      pick("visibility", "Audience", ["instructor", "student"]) +
      pick("published", "Status", [
        ["yes", "Published"],
        ["no", "Draft"],
      ]);
    add = details(
      "Add material or a new version",
      form(
        "upload",
        common() +
          field("file", "Upload slides, workbook or practice file", "file"),
        "Upload file",
      ) +
        form(
          "material",
          common() + field("url", "External HTTPS resource", "url"),
          "Save link",
        ) +
        "<p>Reuse the same course, title and audience for a new version. Scheduled classes keep the versions assigned to them. External resources retain their own sharing settings.</p>",
    );
  }
  return (
    add +
    list(
      db.materials,
      (m) =>
        "<article><strong>" +
        esc(m.title) +
        "</strong><p>Version " +
        m.version +
        " · " +
        esc(m.visibility) +
        " · " +
        (m.published ? "Published" : "Draft") +
        '</p><a target="_blank" rel="noopener" href="' +
        esc(m.fileKey ? "/file/" + m.id : m.url) +
        '">Open material</a></article>',
      "Your course materials will appear here.",
    )
  );
}
function januaryAdmin() {
  const studioMeetings = "2027-02-03T18:00:00-08:00,2027-02-04T18:00:00-08:00,2027-02-10T18:00:00-08:00,2027-02-11T18:00:00-08:00,2027-02-17T18:00:00-08:00,2027-02-18T18:00:00-08:00,2027-02-24T18:00:00-08:00,2027-02-25T18:00:00-08:00,2027-03-03T18:00:00-08:00,2027-03-04T18:00:00-08:00,2027-03-10T18:00:00-08:00,2027-03-11T18:00:00-08:00";
  const classLinks = {
    "vacaville-2027-01-13": "https://buy.stripe.com/dRm6oGdpB0sm3wc5rR5ZC12",
    "vacaville-2027-01-20": "https://buy.stripe.com/dRmdR899lejc7Ms7zZ5ZC18",
    "vacaville-2027-01-23": "https://buy.stripe.com/5kQ4gy0CPfng3wc5rR5ZC15",
    "vacaville-2027-01-27": "https://buy.stripe.com/7sYeVc1GTfngd6M5rR5ZC17",
    "vacaville-2027-01-30": "https://buy.stripe.com/7sY8wO5X9grk0k08E35ZC16",
    "applied-ai-studio-cohort-1": "https://buy.stripe.com/3cIdR8gBN2Au2s87zZ5ZC0G"
};
  const days = [13,20,23,27,30,null];
  return details("Workshop and cohort registration", days.map((day,i) => {
    const id = day ? "vacaville-2027-01-" + day : "applied-ai-studio-cohort-1";
    const row = db.sessions.find(s => s.id === id);
    const name = ["AI for Everyday Life","Personal AI Assistant","Website in a Day","Muse 101","App Launchathon"][i];
    return details(day ? "Jan " + day + " · " + name : "Applied AI Studio · first cohort · $699", form("january",
      hidden("session", id) +
      (!day && !row ? field("meetings","Meeting starts, comma-separated ISO timestamps with UTC offsets","text",studioMeetings) : "") +
      (row ? "<p>Capacity " + row.capacity + " · " + esc(row.location) + "</p>" :
      field("location","Room","text",day ? "" : "Vacaville, CA") + field("capacity","Seats","number",day ? "" : 12) + field("instructor","Instructor email","email")) +
      pick("members","Member registration", [["no","Closed"],["yes","Open"]],row?.members ? "yes":"no") +
      field("checkout","MasterCallers Stripe link (blank closes paid registration)","url",row ? row.checkout : classLinks[id],null,false),
      "Save registration settings"));
  }).join(""));
}
function classes() {
  const target = location.hash.split("/")[1];
  if (target && obj("sessions", target).id)
    return classroom(obj("sessions", target));
  const add =
    db.user.role === "admin"
      ? januaryAdmin() + details(
          "Schedule a class",
          form(
            "session",
            pick("course", "Course", courseOptions(), location.hash.split("/")[2]) +
              field("title", "Class name") +
              field("location", "Room or online location") +
              field(
                "meetings",
                "Meeting dates with time zone, separated by commas",
                "textarea",
              ) +
              field("instructor", "Instructor sign-in email", "email") +
              field("capacity", "Seats", "number", 12) +
              field("cost", "Direct delivery costs in USD", "number", 0),
            "Schedule class",
          ) +
            "<p>Example date: 2027-01-16T09:00:00-08:00. Include every meeting of a cohort.</p>",
          target === "schedule",
        )
      : "";
  return (
    add +
    list(
      db.sessions,
      (s) =>
        "<article><h3>" +
        esc(s.title) +
        "</h3>" +
        esc(when(s.meetings[0])) +
        " · " +
        esc(s.location) +
        '<br><a class="btn" href="#Classes/' +
        s.id +
        '">Open classroom</a></article>',
      "No classes scheduled.",
    )
  );
}
function classroom(s) {
  const roster = db.enrollments.filter((e) => e.session === s.id);
  return (
    '<a href="#Classes">All classes</a><h2>' +
    esc(s.title) +
    "</h2><p>" +
    esc(s.location) +
    " · " +
    esc(s.instructor) +
    "</p><p>" +
    s.meetings.map(when).map(esc).join("<br>") +
    "</p>" +
    stats([
      [s.capacity, "Capacity"],
      [roster.filter((e) => e.status === "enrolled").length, "Enrolled"],
      [roster.filter((e) => e.status === "waitlisted").length, "Waitlisted"],
    ]) +
    '<p><button type="button" id="class-clock">Start classroom timer</button> <output id="elapsed"></output></p><h2>Assigned materials</h2>' +
    list(
      db.materials.filter((m) => s.materials.includes(m.id)),
      (m) =>
        '<p><a href="' +
        esc(m.fileKey ? "/file/" + m.id : m.url) +
        '">' +
        esc(m.title) +
        "</a> · v" +
        m.version +
        "</p>",
      "No published materials assigned when the class was scheduled.",
    ) +
    (db.user.role === "admin"
      ? details(
          "Assign a material version",
          form(
            "assignMaterials",
            hidden("session", s.id) +
              pick(
                "material",
                "Published material",
                db.materials
                  .filter(
                    (m) => m.published && [s.course, "all"].includes(m.course),
                  )
                  .map((m) => [m.id, m.title + " v" + m.version]),
              ),
            "Assign version",
          ),
        )
      : "") +
    "<h2>Roster</h2>" +
    (db.user.role === "admin"
      ? details(
          "Enroll a learner",
          form(
            "enroll",
            hidden("session", s.id) +
              personFields() +
              field("payer", "Payer or sponsor", "text", "", null, false),
            "Enroll or waitlist",
          ),
        )
      : "") +
    list(
      roster,
      (e) =>
        details(
          (obj("people", e.person).name || "Learner") + " · " + e.status,
          rosterItem(e, s),
        ),
      "The roster is empty.",
    )
  );
}
function classroomLink(e, label) {
  if (obj("sessions",e.session).january && e.status !== "enrolled") return "";
  return '<a class="btn" href="/classroom/' + encodeURIComponent(e.id) + '">' + label + '</a>';
}
function rosterItem(e, s) {
  let out =
    "<p>" +
    esc(obj("people", e.person).email) +
    " · Setup: " +
    esc(e.readiness) +
    " · Outcome: " +
    esc(e.outcome) +
    "</p><p>Project: " +
    esc(e.project || "Awaiting submission") +
    "</p>";
  out += classroomLink(e, "Review shared OPERATE project");
  if (e.status === "enrolled")
    for (const m of s.meetings)
      out += details(
        when(m) + " · " + (e.attendance[m] || "pending"),
        form(
          "classroom",
          hidden("enrollment", e.id) +
            hidden("meeting", m) +
            pick(
              "attendance",
              "Attendance",
              ["pending", "present", "absent"],
              e.attendance[m],
            ) +
            pick(
              "outcome",
              "Course outcome",
              ["pending", "submitted", "demonstrated"],
              e.outcome,
            ) +
            field("feedback", "Feedback", "textarea", e.feedback, null, false),
          "Save classroom record",
        ),
      );
  if (db.user.role === "admin" && e.status !== "cancelled") {
    const targets = db.sessions.filter(
      (t) => t.course === s.course && t.id !== s.id,
    );
    if (targets.length)
      out += form(
        "transfer",
        hidden("enrollment", e.id) +
          pick(
            "session",
            "Transfer to",
            targets.map((t) => [t.id, t.title]),
          ),
        "Transfer enrollment",
      );
  }
  if (db.user.role === "admin" && e.status !== "cancelled")
    out += form(
      "cancel",
      hidden("enrollment", e.id),
      "Cancel seat and promote next learner",
    );
  return out;
}
function personFields() {
  return (
    field("name", "Full name") +
    field("email", "Email", "email") +
    field("organization", "Organization", "text", "", null, false)
  );
}
function people() {
  return (
    details(
      "Add or update a learner",
      form("person", personFields(), "Save learner"),
    ) +
    list(
      db.people,
      (p) =>
        details(
          p.name + " · " + p.email,
          "<p>" +
            esc(p.organization) +
            "</p>" +
            list(
              db.enrollments.filter((e) => e.person === p.id),
              (e) =>
                "<p>" +
                esc(obj("sessions", e.session).title) +
                " · " +
                esc(e.status) +
                " · " +
                esc(e.outcome) +
                "</p>",
              "No enrollments yet.",
            ),
        ),
      "Your learner directory is empty.",
    )
  );
}
function interest() {
  const selected = location.hash.split("/")[1] || new URLSearchParams(location.search).get("course");
  const active = available.filter((s) => s.paidOpen !== false && (!selected || selected === s.course) &&
    s.meetings.some((m) => Date.parse(m) > Date.now()),
  );
  const registered =
    db.user && active.length
      ? details(
          "Register for a scheduled class",
          form(
            "register",
            pick(
              "session",
              "Scheduled class",
              active.map((s) => [s.id, s.title + (s.paidOpen ? " · " + money(s.fee) : "") + " · " + when(s.meetings[0])]),
            ) +
              field("name", "Full name") +
              field("organization", "Organization", "text", "", null, false),
            "Request seat",
          ),
          true,
        )
      : "";
  return (
    registered +
    form(
      "interest",
      personFields() +
        pick(
          "course",
          "Course of interest",
          courseOptions(),
          location.hash.split("/")[1] || new URLSearchParams(location.search).get("course"),
        ) +
        field(
          "goal",
          "What do you want to build?",
          "textarea",
          "",
          null,
          false,
        ) +
        hidden(
          "source",
          new URLSearchParams(location.search).get("source") || "catalog",
        ) +
        '<label><input type="checkbox" required name="consent" value="yes">MasterCallers may contact me about this class.</label>',
      "Request class information",
    )
  );
}
function leads() {
  return (
    details("Capture a training inquiry", interest()) +
    list(
      [...db.leads].reverse(),
      (l) =>
        details(
          l.name + " · " + obj("courses", l.course).title + " · " + l.stage,
          "<p>" +
            esc(l.email) +
            " · " +
            esc(l.organization) +
            " · " +
            esc(l.source) +
            "</p><p>" +
            esc(l.goal) +
            "</p>" +
            (!["enrolled"].includes(l.stage)
              ? form(
                  "lead",
                  hidden("id", l.id) +
                    pick(
                      "stage",
                      "Stage",
                      ["new", "contacted", "closed"],
                      l.stage,
                    ) +
                    field(
                      "owner",
                      "Follow-up owner",
                      "text",
                      l.owner,
                      null,
                      false,
                    ) +
                    field(
                      "due",
                      "Follow-up date",
                      "date",
                      l.due?.slice(0, 10),
                      null,
                      false,
                    ),
                  "Save follow-up",
                ) +
                form(
                  "enroll",
                  hidden("lead", l.id) +
                    pick(
                      "session",
                      "Class",
                      sessionOptions().filter(
                        ([k]) => obj("sessions", k).course === l.course,
                      ),
                    ) +
                    field("payer", "Payer", "text", l.email),
                  "Convert to enrollment",
                )
              : ""),
        ),
      "No inquiries yet.",
    )
  );
}
function payments() {
  return list(
    db.enrollments,
    (e) =>
      details(
        obj("people", e.person).name +
          " · " +
          obj("sessions", e.session).title +
          " · " +
          e.payment,
        "<p>Fee " +
          money(e.fee) +
          " · Payer " +
          esc(e.payer) +
          "</p>" +
          form(
            "payment",
            hidden("enrollment", e.id) +
              pick(
                "payment",
                "Payment status",
                [
                  "unpaid",
                  "invoiced",
                  "paid",
                  "sponsored",
                  "complimentary",
                  "refunded",
                ],
                e.payment,
              ) +
              field("paid", "Net amount received in USD", "number", e.paid),
            "Update payment record",
          ),
      ),
    "No enrollment payments to reconcile.",
  );
}
function messages() {
  return (
    (db.user.role === "admin" && !db.mailEnabled
      ? "<p>Portal delivery is active. Connect a verified email sender to enable email delivery tracking.</p>"
      : "") +
    (db.user.role === "admin"
      ? details(
          "Send a portal message",
          form(
            "message",
            field("to", "Recipient sign-in email", "email") +
              field("subject", "Subject") +
              field("body", "Message", "textarea"),
            "Save to recipient inbox",
          ),
        )
      : "") +
    list(
      [...db.messages].reverse(),
      (m) =>
        "<article><strong>" +
        esc(m.subject) +
        "</strong><p>" +
        esc(m.body) +
        "</p><small>" +
        esc(m.to) +
        " · " +
        esc(when(m.created)) +
        " · Portal</small>" +
        (db.user.role === "admin" && db.mailEnabled
          ? form(
              "mail",
              hidden("id", m.id),
              m.providerId ? "Refresh delivery status" : "Send email copy",
            )
          : "") +
        (m.delivery ? "<p>Email: " + esc(m.delivery) + "</p>" : "") +
        "</article>",
      "No messages yet.",
    )
  );
}
function analytics() {
  const active = db.enrollments.filter((e) => e.status === "enrolled"),
    revenue = db.enrollments.reduce((t, e) => t + e.paid, 0);
  const closed = active.filter(
    (e) =>
      Date.parse(obj("sessions", e.session).meetings.at(-1)) + 14 * 86400000 <=
      Date.now(),
  );
  const basics = active.filter(
    (e) => obj("sessions", e.session).course === "muse-101",
  );
  const progressed = basics.filter((e) =>
    active.some(
      (a) =>
        a.person === e.person &&
        obj("sessions", a.session).course ===
          "build-an-application-with-muse" &&
        Date.parse(a.created) >= Date.parse(e.created) &&
        Date.parse(a.created) - Date.parse(e.created) <= 60 * 86400000,
    ),
  );
  return (
    stats([
      [
        progressed.length + " / " + basics.length,
        "Muse enrollments continuing within 60 days",
      ],
      [
        closed.filter((e) => e.responded).length + " / " + closed.length,
        "14-day follow-up responses / eligible",
      ],
      [
        closed.filter((e) => e.used === "yes").length +
          " / " +
          closed.filter((e) => e.responded).length,
        "Used project / respondents",
      ],
      [money(revenue), "Net receipts recorded"],
      [
        money(revenue - db.sessions.reduce((t, s) => t + s.cost, 0)),
        "After direct class costs",
      ],
      [db.leads.length, "Inquiries"],
      [
        active.filter((e) => e.outcome === "demonstrated").length +
          " / " +
          active.length,
        "Demonstrated / enrolled",
      ],
    ]) +
    "<h2>Class performance</h2>" +
    list(
      db.sessions,
      (s) => {
        const a = active.filter((e) => e.session === s.id),
          checks = a.flatMap((e) => Object.values(e.attendance));
        return (
          "<article><strong>" +
          esc(s.title) +
          "</strong><p>" +
          a.length +
          " / " +
          s.capacity +
          " seats · " +
          checks.filter((v) => v === "present").length +
          " present / " +
          checks.filter((v) => v !== "pending").length +
          ' attendance decisions</p><meter min="0" max="' +
          s.capacity +
          '" value="' +
          a.length +
          '"></meter></article>'
        );
      },
      "Schedule a class to see performance.",
    ) +
    "<h2>Lead sources</h2>" +
    list(
      [...new Set(db.leads.map((l) => l.source))],
      (source) => {
        const ls = db.leads.filter((l) => l.source === source);
        return (
          "<p>" +
          esc(source) +
          ": " +
          ls.filter((l) =>
            db.enrollments.some(
              (e) =>
                e.lead === l.id &&
                e.payment === "paid" &&
                e.status === "enrolled",
            ),
          ).length +
          " paid / " +
          ls.length +
          " inquiries</p>"
        );
      },
      "No lead sources recorded.",
    )
  );
}
function staff() {
  return (
    form(
      "role",
      field("email", "Staff sign-in email", "email") +
        pick("role", "Role", ["instructor", "student", "admin"]),
      "Save role",
    ) +
    list(
      db.roles,
      (r) => "<p>" + esc(r.email) + " · " + esc(r.role) + "</p>",
      "No additional staff roles.",
    )
  );
}
function learning() {
  return list(
    db.enrollments,
    (e) => {
      const s = obj("sessions", e.session);
      return details(
        s.title + " · " + e.status,
        (e.status === "held" ? (e.checkout ? '<p><a class="btn" href="' + esc(e.checkout) + '?client_reference_id=' + encodeURIComponent(e.id) + '">Pay ' + money(e.fee) + ' through MasterCallers</a> Staff will confirm your seat after verifying payment.</p>' : "<p>Contact MasterCallers to complete payment.</p>") : "") +
        classroomLink(e, "Open my OPERATE project") + "<p>" +
          s.meetings.map(when).map(esc).join("<br>") +
          "</p><p>Outcome: " +
          esc(e.outcome) +
          " · " +
          esc(e.feedback || "Awaiting feedback") +
          "</p>" +
          (e.status === "enrolled"
            ? form(
                "readiness",
                hidden("enrollment", e.id) +
                  pick(
                    "readiness",
                    "Setup status",
                    ["pending", "ready", "needs help"],
                    e.readiness,
                  ),
                "Save readiness",
              ) +
              form(
                "submission",
                hidden("enrollment", e.id) +
                  field(
                    "project",
                    "Project link or evidence",
                    "textarea",
                    e.project,
                  ),
                "Submit work",
              ) +
              form(
                "followup",
                hidden("enrollment", e.id) +
                  pick(
                    "used",
                    "Have you used your project outside class?",
                    ["yes", "no"],
                    e.used,
                  ) +
                  field(
                    "followup",
                    "What happened?",
                    "textarea",
                    e.followup,
                    null,
                    false,
                  ),
                "Save follow-up",
              )
            : ""),
        true,
      );
    },
    "Your upcoming classes and assignments will appear here once you enroll.",
  ) + (db.enrollments.length ? '<a class="btn" href="#Catalog">Browse more classes</a>' : catalog());
}
async function refresh() {
  const cat = await fetch("/api/catalog");
  if (!cat.ok) throw Error("Unable to load the catalog. Reload to retry.");
  const publicData = await cat.json();
  available = publicData.sessions;
  const r = await fetch("/api/office");
  if (r.status === 401) {
    db = { courses: publicData.courses };
    show();
    return;
  }
  if (!r.ok) throw Error("Unable to load records. Reload to retry.");
  db = await r.json();
  show();
}
document.addEventListener("submit", async (ev) => {
  const f = ev.target;
  if (!f.dataset.action) return;
  ev.preventDefault();
  const action = f.dataset.action;
  if (
    action === "cancel" &&
    !confirm("Cancel this seat and promote the next waitlisted learner?")
  )
    return;
  const data = new FormData(f);
  const btn = f.querySelector("button");
  btn.disabled = true;
  try {
    const upload = action === "upload";
    const r = await fetch("/api/" + action, {
      method: "POST",
      headers: upload ? {} : { "Content-Type": "application/json" },
      body: upload ? data : JSON.stringify(Object.fromEntries(data)),
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    if (action === "register" && db.user.role === "student") location.hash = "My%20learning";
    await refresh();
    el("notice").textContent =
      action === "interest" ? "Your training inquiry was saved." : "Saved.";
  } catch (e) {
    el("notice").textContent = e.message;
  } finally {
    btn.disabled = false;
    el("notice").scrollIntoView({ block: "nearest" });
  }
});
document.addEventListener("click", (ev) => {
  if (ev.target.id !== "class-clock") return;
  if (timer) {
    clearInterval(timer);
    timer = null;
    ev.target.textContent = "Restart classroom timer";
    return;
  }
  const start = Date.now();
  ev.target.textContent = "Stop timer";
  el("elapsed").textContent = "0:00";
  timer = setInterval(() => {
    const sec = Math.floor((Date.now() - start) / 1000);
    el("elapsed").textContent =
      Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }, 1000);
});
window.addEventListener("hashchange", () => {
  if (db) {
    el("notice").textContent = "";
    show();
    window.scrollTo(0, 0);
  }
});
function openRecovery() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (params.get("type") !== "recovery") return false;
  const token = params.get("access_token");
  history.replaceState(null, "", location.pathname);
  el("title").textContent = "Set a new password";
  const view = el("view");
  if (!token) {
    view.textContent = "This recovery link is incomplete. Request a fresh email.";
    return true;
  }
  view.innerHTML = '<form><label>New password <input name="password" type="password" autocomplete="new-password" required></label><label>Confirm new password <input name="confirmation" type="password" autocomplete="new-password" required></label><button type="submit">Save password</button><p role="status"></p></form>';
  const form = view.querySelector("form");
  const status = form.querySelector('[role="status"]');
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const {password, confirmation} = form.elements;
    if (password.value !== confirmation.value) {
      status.textContent = "Enter the same password in both fields.";
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      const response = await fetch("/api/recovery-password", {
        method: "POST", credentials: "omit", headers: {"Content-Type":"application/json", Authorization:"Bearer " + token},
        body: JSON.stringify({password:password.value})
      });
      if (!response.ok) {
        status.textContent = response.status === 422 ? "Choose a stronger, different password." : "The change could not be confirmed. Request a fresh recovery email.";
        return;
      }
      form.reset();
      view.innerHTML = '<p>Password updated.</p><a href="/login">Continue to sign in</a>';
    } catch {
      status.textContent = "Connection interrupted. Check your connection and try again.";
    } finally {
      button.disabled = false;
    }
  });
  return true;
}
if (!openRecovery()) refresh().catch((e) => (el("view").textContent = e.message));
