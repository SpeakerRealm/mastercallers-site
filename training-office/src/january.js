// January sessions share one R2 roster. Only the trusted member bridge sets iconic.
function januaryStatus(s, row, env) {
  if (!row.january) return {};
  const used = s.enrollments.filter(e => e.session === row.id && ["enrolled", "held"].includes(e.status)).length;
  const open = Date.parse(row.meetings[0]) > Date.now() && find(s.courses, row.course).published;
  return {
    memberOpen: open && !!row.members && env.ICONIC_BRIDGE_KEY?.length >= 32 || false,
    paidOpen: open && !!row.checkout,
    fee: row.fee,
    remaining: Math.max(0, row.capacity - used)
  };
}
const studioCohort = {
  id: "applied-ai-studio-cohort-1", course: "applied-ai-studio",
  title: "Applied AI Studio", fee: 699,
  outcome: "Build, test and hand over an inquiry assistant in OPERATE.",
  lessons: ["Define intake rules", "Check sources", "Reconcile requests", "Hand off a case", "Review outgoing messages", "Demonstrate and recover"],
  bring: "Bring a laptop and a recurring inquiry you can model with fictional data."
};
function rosterClass(id) {
  return id === studioCohort.id ? studioCohort : find(JANUARY, id);
}
function configureJanuary(s, u, b) {
  const item = rosterClass(b.session);
  let row = s.sessions.find(r => r.id === item.id);
  let checkout = "";
  if (b.checkout) {
    requireValue(/^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_-]+$/.test(b.checkout), "Use a MasterCallers Stripe payment link.");
    checkout = b.checkout;
  }
  if (!row) {
    if ((item === studioCohort || item.course === "ai-for-everyday-life") && !s.courses.some(c => c.id === item.course))
      s.courses.push({ id:item.course, title:item.title, price:item.fee, category:"foundations",
        duration:item === studioCohort ? "6 weeks" : "4 hours", unit:"person", level:"Basic", outcome:item.outcome, published:true });
    const meetings = item === studioCohort ? required(b.meetings, "cohort meeting dates", 1800).split(",").map(t => date(t.trim())).sort() : item.days.map(d => "2027-01-" + d + (item.days.length === 1 ? "T09:00" : "T18:00") + ":00-08:00");
    if (item === studioCohort) requireValue(new Set(meetings).size >= 6, "Enter the meeting dates for all six weeks.");
    requireValue(Date.parse(meetings[0]) > Date.now(), "This class already started.");
    mutate(s, u, "session", {...b, title:item.title, course:item.course, meetings:meetings.join(","), cost:0});
    row = s.sessions.at(-1);
    Object.assign(row, {id:item.id, january:true, fee:item.fee});
  }
  requireValue(row.january, "Conflicting session.");
  row.members = b.members === "yes";
  row.checkout = checkout;
}
async function iconicBridge(req, env) {
  const secret = env.ICONIC_BRIDGE_KEY;
  requireValue(req.method === "POST" && secret?.length >= 32 &&
    req.headers.get("Authorization") === "Bearer " + secret, "Access denied.", 403);
  const b = await req.json();
  const u = {email:validEmail(b.email), role:"student", iconic:true};
  if (b.session) {
    rosterClass(b.session);
    await change(env, u, "register", {session:b.session, name:b.name});
  }
  const {state} = await load(env);
  return json({classes:state.sessions.filter(row => row.january).flatMap(row => {
    const status = januaryStatus(state, row, env);
    const e = state.enrollments.find(e => e.session === row.id && learner(u,e,state) && e.status !== "cancelled");
    if (!status.memberOpen && !e) return [];
    const item = rosterClass(row.id);
    return [{id:row.id, title:row.title, meetings:row.meetings, remaining:status.remaining,
      location:e?.status === "enrolled" ? row.location : "Vacaville", lessons:item.lessons, bring:item.bring,
      status:e ? (e.channel === "iconic" ? e.status : "community") : "open"}];
  })});
}
