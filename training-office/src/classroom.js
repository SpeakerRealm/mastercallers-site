// Classroom projects stay outside the office roster and its downloadable views.
const classroomEscape = (value) => String(value ?? "").replace(/[&<>"']/g,
  c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const classroomProviders = ["openai", "claude", "grok", "muse", "other"];
function classroomDownload(value, filename) {
  return new Response(value, { headers: { ...headers, "Content-Type": "application/octet-stream",
    "Content-Disposition": 'attachment; filename="' + filename + '"' } });
}
function classroomPage(title, content) {
  return htmlPage('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/office.css"><title>OPERATE classroom</title><main><a href="/">Training Office</a><h1>' +
    classroomEscape(title) + '</h1>' + content + '</main></html>');
}
function classroomResults(project) {
  return project.results.map(r => '<article><h3>' + classroomEscape(r.provider + " · " + r.model) +
    '</h3><p>' + classroomEscape(r.source) + '</p><details><summary>Brief used</summary><pre>' +
    classroomEscape(r.brief) + '</pre></details><p>' + classroomEscape(r.result).replaceAll('\n','<br>') + '</p></article>').join("");
}
async function classroom(req, env, state, user, url) {
  if (!user && req.method === "GET") return redirect303("/login?return_to=" + encodeURIComponent(url.pathname));
  requireValue(user, "Sign in required.", 401);
  const eid = url.pathname.split("/")[2];
  const e = find(state.enrollments, eid);
  const own = learner(user, e, state);
  const session = find(state.sessions, e.session);
  requireValue(!session.january || e.status === "enrolled", "Confirmed seat required.", 403);
  requireValue(own || teach(user, session), "Access denied.", 403);
  const owner = find(state.people, e.person);
  const key = "operate/classroom/v1/" + encodeURIComponent(e.id) + "/" + encodeURIComponent(owner.id);
  const obj = await env.BUCKET.get(key);
  const data = obj ? await obj.json() : {brief:"", evidence:"", results:[], submission:null};
  if (own && data.ownerUid) requireValue(data.ownerUid === user.uid, "Access denied.", 403);
  const lab = own ? sponsorFor(env, session.id) : null;
  const writable = own && e.status === "enrolled";
  if (req.method === "GET") {
    if (!own) {
      requireValue(data.submission, "Student has not shared this project.", 404);
      return classroomPage("Submitted OPERATE project", '<p>' + classroomEscape(data.submission.brief) +
        '</p><p>' + classroomEscape(data.submission.evidence) + '</p>' + classroomResults(data.submission));
    }
    const format = url.searchParams.get("download");
    if (format === "runner") return classroomDownload(CLASSROOM_RUNNER,"operate-runner.py");
    if (format === "export") return classroomDownload(JSON.stringify(data,null,2),"operate-project.json");
    if (format === "job") {
      requireValue(data.brief, "Save your brief first.");
      return classroomDownload(JSON.stringify({project:e.id,brief:data.brief}),"operate-job.json");
    }
    const form = '<form method="post"><input type="hidden" name="version" value="' + classroomEscape(obj?.etag) + '">';
    let view = '<p>' + classroomEscape(session.title) + '</p><a href="?download=export">Export my project</a>';
    const starters = {
      "build-an-application-with-muse": "Build an intake tracker. Save each inquiry, assign an owner and next action, and prevent duplicate submissions. Test on a phone and after refresh.",
      "one-brief-three-models": "Use the sample source below to answer the question. Cite supporting details, flag uncertainty, and list any missing information.\nQuestion: \nSample source: "
    };
    if (writable && session.january) {
      const item = find(JANUARY,session.id);
      starters[session.course] = item.outcome + " " + item.lessons.join(" ");
      view += '<p><a href="https://operatemagazine.com/classes/#' + item.id + '">Read the OPERATE assignment</a> · <a href="https://operateworkspace.com/?lab=' + item.id + '#workspace">Start in Workspace</a></p><p>Return here to save your evidence and share a snapshot with your instructor.</p>';
    }
    if (writable && !data.brief && starters[session.course]) view += '<p>Course starter · edit the brief before saving.</p>';
    if (writable) view += form + '<label>Build brief<textarea name="brief" maxlength="8000" required>' + classroomEscape(data.brief || starters[session.course]) +
      '</textarea></label><label>Preview, repository and test evidence<textarea name="evidence" maxlength="8000">' + classroomEscape(data.evidence) +
      '</textarea></label><button name="action" value="save">Save project</button></form>';
    else view += '<p>' + classroomEscape(data.brief) + '</p><p>' + classroomEscape(data.evidence) + '</p>';
    if (writable && data.brief) view += '<h2>Run with your account</h2><p>Open <a href="https://chatgpt.com" target="_blank" rel="noreferrer">ChatGPT</a>, <a href="https://claude.ai" target="_blank" rel="noreferrer">Claude</a>, or <a href="https://grok.com" target="_blank" rel="noreferrer">Grok</a> and copy your saved brief, or download the Python runner and job. The runner shows the destination and asks before using your API billing. Keys stay on your device.</p><a href="?download=runner">Download runner</a> · <a href="?download=job">Download brief</a><pre>python3 operate-runner.py operate-job.json claude MODEL_ID result.json</pre><p>Choose openai, claude, or grok and an enabled model ID. Paste the generated JSON below to save a locally reported result.</p>' +
      form + '<label>Runner result JSON<textarea name="receipt" required maxlength="50000"></textarea></label><button name="action" value="import">Save runner result</button></form>' +
      form + '<label>Provider<select name="provider">' + classroomProviders.map(p=>'<option>'+p+'</option>').join('') +
      '</select></label><label>Model or tool name<input name="model" required maxlength="100"></label><label>Result<textarea name="result" required maxlength="18000"></textarea></label><button name="action" value="manual">Add manual result</button></form>';
    if (writable && data.brief) view += '<h2>My connections</h2><p>Personal API account · key stays on your computer. To manage saved keys, use the runner’s connect, connections and disconnect commands. A paired job may return one result for 15 minutes.</p>' +
      form + '<button name="action" value="connect">Download paired job</button></form>' +
      (data.runnerTicket?.expires > Date.now() ? form + '<button name="action" value="disconnect">Disconnect runner</button></form>' : '');
    if (writable && data.brief && lab) view += form + '<h2>Company-funded lab</h2><p>Send the saved brief above to ' +
      classroomEscape(lab.provider + " / " + lab.model) + '. Billing: ' + classroomEscape(lab.payer) +
      '. One request from the course allowance, up to 2048 output tokens.</p><button name="action" value="sponsored">Confirm sponsored run</button></form>';
    view += classroomResults(data);
    if (writable && data.brief) view += form + '<button name="action" value="share">Share current snapshot with course staff</button></form>';
    if (data.submission) view += form + '<p>A snapshot is shared with your assigned instructor and office administrators.</p><button name="action" value="unshare">Withdraw shared snapshot</button></form>';
    return classroomPage("My OPERATE project", view);
  }
  requireValue(own && req.method === "POST" && req.headers.get("Origin") === url.origin, "Access denied.",403);
  requireValue(req.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"), "Expected form.",415);
  requireValue(Number(req.headers.get("content-length")) <= 200000, "Input too large.",413);
  const raw = await req.text();
  requireValue(raw.length <= 200000, "Input too large.",413);
  const f = new URLSearchParams(raw);
  requireValue(f.get("version") === (obj?.etag || ""), "Project changed. Reload before editing.",409);
  data.ownerUid = user.uid;
  const action = f.get("action");
  requireValue(writable || action === "unshare", "Active enrollment required.",403);
  if (action === "save") {
    delete data.runnerTicket;
    data.brief = required(f.get("brief"),"brief",8000);
    data.evidence = optional(f.get("evidence"),8000);
  } else if (action === "manual" || action === "import") {
    requireValue(data.brief && data.results.length < 100,"Save a brief first; maximum 100 results.");
    const r = action === "import" ? JSON.parse(f.get("receipt")) : Object.fromEntries(f);
    requireValue(r && (action === "manual" || (r.project === eid && r.brief === data.brief)), "Result belongs to a different project or brief.");
    data.results.push(localResult(r,data.brief,action === "manual" ? "Added by student" : "Local runner · student supplied"));
  } else if (action === "connect") {
    requireValue(data.brief,"Save a brief first.");
    const token = id() + id();
    data.runnerTicket = {digest:await ticketDigest(token),expires:Date.now()+15*60000};
    const stored = await env.BUCKET.put(key,JSON.stringify(data),{onlyIf:{etagMatches:obj.etag}});
    requireValue(stored,"Project changed. Reload before pairing.",409);
    return classroomDownload(JSON.stringify({project:eid,brief:data.brief,token,endpoint:url.origin+"/api/operate-runner-result"}),"operate-job.json");
  } else if (action === "disconnect") {
    delete data.runnerTicket;
  } else if (action === "sponsored") {
    requireValue(lab && data.brief && data.results.length < 100, "Sponsored lab unavailable.");
    // Claim this form revision before spending. Deduplicate replayed POSTs.
    const claim = await env.BUCKET.put(key, JSON.stringify({...data,lastSponsoredAttempt:id()}),
      {onlyIf:{etagMatches:obj.etag}});
    requireValue(claim,"Another action already claimed this revision.",409);
    await reserveSponsored(env,session.id,lab.maxRuns);
    const result = await executeSponsored(lab,data.brief);
    // Store the result independently before merging to preserve concurrent edits.
    const resultKey = key + "/runs/" + claim.etag;
    await env.BUCKET.put(resultKey, JSON.stringify(result));
    for(let attempt=0; attempt<6; attempt++) {
      const current = await env.BUCKET.get(key);
      const project = await current.json();
      project.results.push(result);
      if(await env.BUCKET.put(key,JSON.stringify(project),{onlyIf:{etagMatches:current.etag}}))
        return redirect303(url.pathname);
    }
    requireValue(false,"Result archived; ask support to recover it before retrying.",409);
  } else if (action === "share") {
    requireValue(data.brief,"Save a brief first.");
    data.submission = {brief:data.brief,evidence:data.evidence,results:data.results,created:now()};
  } else if (action === "unshare") data.submission = null;
  else requireValue(false,"Unknown action.");
  const stored = await env.BUCKET.put(key,JSON.stringify(data),{onlyIf:obj ? {etagMatches:obj.etag} : {etagDoesNotMatch:"*"}});
  requireValue(stored,"Project changed. Reload before editing.",409);
  return redirect303(url.pathname);
}
