// The runner ticket can deliver one result to this owner's private draft.
// No read, billing or instructor permissions travel with it.
async function ticketDigest(value) {
  const bytes = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
}
async function deviceResult(req,env,state) {
  requireValue(req.method === "POST","Method unavailable.",405);
  const bearer = req.headers.get("Authorization") || "";
  requireValue(/^Bearer [a-f0-9-]{72}$/.test(bearer),"Invalid runner ticket.",401);
  requireValue(Number(req.headers.get("content-length")) > 0 && Number(req.headers.get("content-length")) <= 150000,"Result too large.",413);
  const raw = await req.text();
  requireValue(raw.length <= 150000,"Result too large.",413);
  const r = JSON.parse(raw);
  const enrollment = find(state.enrollments,r.project);
  requireValue(enrollment.status === "enrolled","Enrollment inactive.",403);
  const key = "operate/classroom/v1/" + encodeURIComponent(enrollment.id) + "/" + encodeURIComponent(enrollment.person);
  const obj = await env.BUCKET.get(key);
  const p = obj && await obj.json();
  const ticket = p?.runnerTicket;
  requireValue(ticket && ticket.expires>Date.now() && ticket.digest===await ticketDigest(bearer.slice(7)),"Ticket expired or disconnected.",401);
  requireValue(p.brief === r.brief && p.results.length<100,"Project changed.",409);
  p.results.push(localResult(r,p.brief,"Paired local runner · student supplied"));
  delete p.runnerTicket;
  const stored = await env.BUCKET.put(key,JSON.stringify(p),{onlyIf:{etagMatches:obj.etag}});
  requireValue(stored,"Project changed; import your saved file if needed.",409);
  return json({saved:true});
}
function localResult(r,brief,source) {
  const entry = {provider:choice(r.provider,classroomProviders),model:required(r.model,"model",100),
    result:required(r.result,"result",18000),brief,created:now(),source};
  if(r.usage && typeof r.usage==="object") entry.usage = Object.fromEntries(Object.entries(r.usage)
    .filter(([k,v])=>/^[a-z_]{1,50}$/.test(k) && Number.isSafeInteger(v) && v>=0));
  return entry;
}
