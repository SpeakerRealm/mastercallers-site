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
function configureJanuary(s, u, b) {
  const item = find(JANUARY, b.session);
  let row = s.sessions.find(r => r.id === item.id);
  let checkout = "";
  if (b.checkout) {
    requireValue(/^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_-]+$/.test(b.checkout), "Use a MasterCallers Stripe payment link.");
    checkout = b.checkout;
  }
  if (!row) {
    if (item.course === "ai-for-everyday-life" && !s.courses.some(c => c.id === item.course))
      s.courses.push({ id:item.course, title:item.title, price:item.fee, category:"foundations",
        duration:"4 hours", unit:"person", level:"Basic", outcome:item.outcome, published:true });
    const meetings = item.days.map(d => "2027-01-" + d + (item.days.length === 1 ? "T09:00" : "T18:00") + ":00-08:00");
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
    find(JANUARY, b.session);
    await change(env, u, "register", {session:b.session, name:b.name});
  }
  const {state} = await load(env);
  return json({classes:state.sessions.filter(row => row.january).flatMap(row => {
    const status = januaryStatus(state, row, env);
    const e = state.enrollments.find(e => e.session === row.id && learner(u,e,state) && e.status !== "cancelled");
    if (!status.memberOpen && !e) return [];
    const item = find(JANUARY, row.id);
    return [{id:row.id, title:row.title, meetings:row.meetings, remaining:status.remaining,
      location:e?.status === "enrolled" ? row.location : "Vacaville", lessons:item.lessons, bring:item.bring,
      status:e ? (e.channel === "iconic" ? e.status : "community") : "open"}];
  })});
}
