// Operator-provisioned secret JSON keyed by session ID. The allowance is in
// requests, not dollars. A failed or uncertain request consumes its slot.
function sponsorFor(env, sessionId) {
  if (!env.OPERATE_SPONSORED_LABS) return null;
  const labs = JSON.parse(env.OPERATE_SPONSORED_LABS);
  if (!Object.hasOwn(labs, sessionId)) return null;
  const lab = labs[sessionId];
  requireValue(lab && ["openai","claude","grok"].includes(lab.provider) &&
    typeof lab.key === "string" && lab.key && typeof lab.model === "string" &&
    typeof lab.payer === "string" && lab.payer && Number.isSafeInteger(lab.maxRuns) &&
    lab.maxRuns > 0 && lab.maxRuns <= 10000, "Sponsored lab configuration unavailable.",503);
  return lab;
}
async function reserveSponsored(env, sessionId, cap) {
  const key = "operate/allowance/v1/" + encodeURIComponent(sessionId);
  for(let attempt=0; attempt<5; attempt++) {
    const row = await env.BUCKET.get(key);
    const used = row ? (await row.json()).used : 0;
    requireValue(used < cap,"The course sponsor’s run allowance has been reached.",429);
    const saved = await env.BUCKET.put(key, JSON.stringify({used:used+1}), {
      onlyIf:row ? {etagMatches:row.etag} : {etagDoesNotMatch:"*"}
    });
    if(saved) return;
  }
  requireValue(false,"The course allowance is busy. Reload before trying again.",409);
}
async function executeSponsored(lab, brief) {
  const endpoints = {openai:"https://api.openai.com/v1/chat/completions",
    claude:"https://api.anthropic.com/v1/messages",grok:"https://api.x.ai/v1/chat/completions"};
  const headers = {"Content-Type":"application/json"};
  const body = {model:lab.model, messages:[{role:"user",content:brief}]};
  if(lab.provider === "claude") {
    headers["x-api-key"] = lab.key;
    headers["anthropic-version"] = "2023-06-01";
    body.max_tokens = 2048;
  } else {
    headers.Authorization = "Bearer " + lab.key;
    body.max_completion_tokens = 2048;
  }
  const res = await fetch(endpoints[lab.provider],{method:"POST",redirect:"error",headers,
    signal:AbortSignal.timeout(90000),body:JSON.stringify(body)});
  requireValue(res.ok,"The provider did not confirm success. Check usage before another run.",502);
  const data = await res.json();
  const result = lab.provider === "claude" ? data.content.filter(p=>p.type==="text").map(p=>p.text).join("\n") : data.choices[0].message.content;
  requireValue(typeof result === "string" && result.length>0,"Provider returned no text.",502);
  return {provider:lab.provider,model:data.model || lab.model,result,brief,created:now(),
    source:"Sponsored by " + lab.payer,usage:data.usage || {}};
}
