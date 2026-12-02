// MasterCallers Diagnostics — lead capture endpoint.
//
// Deployed as the Cloudflare Worker "mastercallers-diagnostics"
// (workers.dev). The static site on mastercallers.ai POSTs each
// completed diagnostic here:
//
//   POST /submit
//   { "diagnostic": "websites",
//     "contact":   { firstName, lastName, email, organization, website },
//     "answers":   { ... },
//     "report":    { ... } }        // exactly what the visitor was shown
//
// Storage (KV binding LEADS, namespace "mastercallers-diagnostics-leads"):
//   lead:<diagnostic>:<timestamp>:<email>   — the full submission,
//                                             including the report.
//   queue:<diagnostic>:<timestamp>:<email>  — a follow-up queue record:
//                                             the report email plus two
//                                             follow-up emails, each with
//                                             status
//                                             "pending_domain_verification".
//
// No email is sent from this Worker. Sending activates once the
// MasterCallers sending domain is verified in Resend; until then the
// queue records above are the hand-off.

const ALLOWED_ORIGINS = [
  "https://mastercallers.ai",
  "https://www.mastercallers.ai",
];

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const headers = { Vary: "Origin" };
  if (ALLOWED_ORIGINS.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Max-Age"] = "86400";
  }
  return headers;
}

function json(request, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(request) },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (url.pathname === "/" && request.method === "GET") {
      return json(request, 200, { ok: true, service: "mastercallers-diagnostics" });
    }

    if (url.pathname !== "/submit" || request.method !== "POST") {
      return json(request, 404, { ok: false, error: "not_found" });
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return json(request, 400, { ok: false, error: "invalid_json" });
    }

    const { diagnostic, contact, answers, report } = payload || {};
    const email =
      contact && typeof contact.email === "string" ? contact.email.trim() : "";
    if (!diagnostic || typeof diagnostic !== "string" || !email || !email.includes("@")) {
      return json(request, 400, { ok: false, error: "missing_fields" });
    }

    const receivedAt = new Date().toISOString();
    const stamp = receivedAt.replace(/[:.]/g, "-");
    const slug = email.toLowerCase().replace(/[^a-z0-9@._-]/g, "_");
    const keyBase = `${diagnostic}:${stamp}:${slug}`;

    const lead = {
      receivedAt,
      diagnostic,
      contact,
      answers: answers ?? null,
      report: report ?? null,
      source: "mastercallers.ai/diagnostics",
    };
    await env.LEADS.put(`lead:${keyBase}`, JSON.stringify(lead));

    const queue = {
      type: "followup_queue",
      status: "pending_domain_verification",
      createdAt: receivedAt,
      diagnostic,
      email,
      contact,
      // The stored report is the exact report the visitor was shown, so
      // the report email sends what they saw.
      report: report ?? null,
      steps: [
        { kind: "report_email", status: "pending_domain_verification" },
        { kind: "followup_email_1", status: "pending_domain_verification" },
        { kind: "followup_email_2", status: "pending_domain_verification" },
      ],
    };
    await env.LEADS.put(`queue:${keyBase}`, JSON.stringify(queue));

    return json(request, 200, { ok: true });
  },
};
