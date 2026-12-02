"use strict";

/* =====================================================================
   MasterCallers — Websites diagnostic.
   Eight questions, one per screen, then contact capture, then a report
   generated from the visitor's own answers. The lead, the answers, and
   the exact report shown here are POSTed to the endpoint below.
   ===================================================================== */

// --- Endpoint ---------------------------------------------------------
// Lead-capture endpoint: Cloudflare Worker "mastercallers-diagnostics".
// It stores the lead + report in KV and queues the report email and two
// follow-ups (sending activates once the MasterCallers sending domain
// is verified). If this URL changes, change it here only.
const ENDPOINT_URL = "https://mastercallers-diagnostics.realmops.workers.dev/submit";

const CALENDLY_URL = "https://calendly.com/mastercallers--speakerrealm/consultation";
const DIAGNOSTIC_ID = "websites";

// --- Questions --------------------------------------------------------

const QUESTIONS = [
  {
    id: "has_site",
    title: "Do you have a website today?",
    options: [
      { value: "yes", label: "Yes, we have a live website" },
      { value: "building", label: "One is being built now" },
      { value: "no", label: "No, not yet" },
    ],
  },
  {
    id: "platform",
    title: "What is it built on, and who keeps it up to date?",
    options: [
      { value: "wordpress_us", label: "WordPress — we maintain it ourselves" },
      { value: "wordpress_help", label: "WordPress — someone we hire maintains it" },
      { value: "builder", label: "Wix, Squarespace, or a similar builder" },
      { value: "custom", label: "Custom-built by a developer or agency" },
      { value: "nobody", label: "No one maintains it" },
      { value: "not_sure", label: "Not sure" },
      { value: "na", label: "Not applicable — no site yet" },
    ],
  },
  {
    id: "mobile",
    title: "Does it work well on phones?",
    options: [
      { value: "well", label: "Yes, it works well on phones" },
      { value: "rough", label: "Usable, but rough in places" },
      { value: "poor", label: "Poor — hard to read or use on a phone" },
      { value: "not_sure", label: "Not sure" },
      { value: "na", label: "Not applicable — no site yet" },
    ],
  },
  {
    id: "capture",
    title: "Does the site capture leads today?",
    hint: "Forms, online booking, or calls you can trace back to the site.",
    options: [
      { value: "tracked", label: "Yes — forms, booking, or tracked calls" },
      { value: "form_only", label: "A contact form, but nothing is tracked" },
      { value: "contact_only", label: "Just a phone number and an email address" },
      { value: "none", label: "No, it does not capture leads" },
      { value: "not_sure", label: "Not sure" },
    ],
  },
  {
    id: "currency",
    title: "How current is the content?",
    options: [
      { value: "month", label: "Updated in the last month" },
      { value: "six_months", label: "Updated in the last six months" },
      { value: "year_plus", label: "Some of it is over a year old" },
      { value: "launch", label: "It has not changed since it launched" },
      { value: "not_sure", label: "Not sure" },
      { value: "na", label: "Not applicable — no site yet" },
    ],
  },
  {
    id: "search",
    title: "Do people find you through search?",
    options: [
      { value: "regularly", label: "Yes, regularly" },
      { value: "occasionally", label: "Occasionally" },
      { value: "rarely", label: "Rarely or never" },
      { value: "not_sure", label: "Not sure" },
    ],
  },
  {
    id: "purpose",
    title: "What must the site do for the business?",
    options: [
      { value: "credibility", label: "Credibility — look established and trustworthy" },
      { value: "leads", label: "Leads — turn visitors into inquiries" },
      { value: "sales", label: "Sales — sell or book directly" },
      { value: "recruiting", label: "Recruiting — attract the right people" },
      { value: "all", label: "All of these" },
    ],
  },
  {
    id: "frustration",
    title: "What is the biggest frustration with it today?",
    options: [
      { value: "outdated", label: "It looks and reads outdated" },
      { value: "no_business", label: "It does not bring in business" },
      { value: "hard_update", label: "It is hard to update" },
      { value: "broken", label: "It is slow, or broken in places" },
      { value: "none_yet", label: "We do not have one — that is the frustration" },
      { value: "other", label: "Something else" },
    ],
    text: { placeholder: "Tell us in your own words (optional)" },
  },
];

// --- State ------------------------------------------------------------

const answers = {}; // questionId -> { value, label, text? }
let currentQuestion = -1; // -1 intro, 0..7 questions, 8 contact, 9 report

const $ = (id) => document.getElementById(id);
const screens = {
  intro: $("screen-intro"),
  question: $("screen-question"),
  contact: $("screen-contact"),
  report: $("screen-report"),
};

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function show(name) {
  Object.entries(screens).forEach(([key, el]) => {
    el.classList.toggle("active", key === name);
  });
  window.scrollTo({ top: 0 });
}

// --- Question flow ----------------------------------------------------

function renderQuestion(i) {
  const q = QUESTIONS[i];
  currentQuestion = i;
  $("progress-label").textContent = `Question ${i + 1} of ${QUESTIONS.length}`;
  $("progress-bar").style.width = `${((i + 1) / QUESTIONS.length) * 100}%`;
  $("q-title").textContent = q.title;

  const hint = $("q-hint");
  if (q.hint) {
    hint.textContent = q.hint;
    hint.hidden = false;
  } else {
    hint.hidden = true;
  }

  const box = $("q-options");
  box.innerHTML = "";
  const saved = answers[q.id];
  q.options.forEach((opt) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dx-option" + (saved && saved.value === opt.value ? " selected" : "");
    btn.textContent = opt.label;
    btn.addEventListener("click", () => {
      answers[q.id] = { value: opt.value, label: opt.label, text: answers[q.id]?.text || "" };
      box.querySelectorAll(".dx-option").forEach((b) => b.classList.remove("selected"));
      btn.classList.add("selected");
      $("btn-q-next").disabled = false;
    });
    box.appendChild(btn);
  });

  const text = $("q-text");
  if (q.text) {
    text.hidden = false;
    text.placeholder = q.text.placeholder;
    text.value = saved?.text || "";
  } else {
    text.hidden = true;
    text.value = "";
  }

  $("btn-q-next").disabled = !saved;
  $("btn-q-next").textContent = i === QUESTIONS.length - 1 ? "Continue" : "Continue";
  show("question");
}

$("btn-start").addEventListener("click", () => renderQuestion(0));

$("btn-q-back").addEventListener("click", () => {
  if (currentQuestion <= 0) {
    currentQuestion = -1;
    show("intro");
  } else {
    renderQuestion(currentQuestion - 1);
  }
});

$("btn-q-next").addEventListener("click", () => {
  const q = QUESTIONS[currentQuestion];
  if (!answers[q.id]) return;
  if (q.text) {
    answers[q.id].text = $("q-text").value.trim();
  }
  if (currentQuestion < QUESTIONS.length - 1) {
    renderQuestion(currentQuestion + 1);
  } else {
    currentQuestion = QUESTIONS.length;
    show("contact");
  }
});

$("btn-c-back").addEventListener("click", () => renderQuestion(QUESTIONS.length - 1));

// --- Report generation --------------------------------------------------

const PURPOSE = {
  credibility: {
    line: "credibility — to look established and trustworthy",
    body: "That job starts with a site that reads like the organization as it is today: current, specific, and easy to verify. Credibility is the floor every other job the site does stands on.",
  },
  leads: {
    line: "leads — to turn visitors into inquiries",
    body: "That means every page ends at a next useful action, and every inquiry lands in a record someone owns. A site built for leads is measured by what it captures, not what it says.",
  },
  sales: {
    line: "sales — to sell or book directly",
    body: "That means the path from landing to booked or bought has no dead ends: the offer, the proof, and the transaction on one line, with nothing important left to a follow-up email.",
  },
  recruiting: {
    line: "recruiting — to attract the right people",
    body: "That means the site has to speak to a prospective hire as directly as it speaks to a customer: what the work is, who it is for, and how to raise a hand.",
  },
  all: {
    line: "all of it — credibility, leads, sales, and recruiting",
    body: "That is a real brief, and it is the normal one. It means the site cannot be a brochure with four audiences pasted in; each audience needs its own path to its own next action.",
  },
};

function buildReport(contact, a) {
  const org = contact.organization;
  const findings = [];
  const strengths = [];

  // Where the site stands.
  if (a.has_site.value === "no") {
    findings.push({
      title: "No website yet",
      body: `${org} does not have a website today — you told us so directly. Every introduction, referral, and search ends at a dead end. The first job is the front door itself: a public site tied to the work behind it, built once and connected to how the business actually runs.`,
    });
  } else if (a.has_site.value === "building") {
    findings.push({
      title: "A site is on the way",
      body: `A website for ${org} is being built now. The question worth settling before it launches is what a visitor does next. A site that ends at a form is a brochure; the build should land connected — to a record, a booking, a handoff.`,
    });
  } else {
    findings.push({
      title: "A live site to build on",
      body: `${org} has a live website. That is the right starting point. Everything below is about what the site does with a visitor, not whether it exists.`,
    });
  }

  // Who keeps it up.
  if (a.platform.value === "nobody") {
    findings.push({
      title: "No one maintains it",
      body: "You told us no one maintains the site. An unmaintained site drifts: content ages, forms break quietly, and the first person to notice is a customer. Whoever builds the next version, maintenance has to be a named job, not an afterthought.",
    });
  } else if (a.platform.value === "not_sure") {
    findings.push({
      title: "You do not know what it is built on",
      body: "You are not sure what the site is built on, or who keeps it current. That is common, and it is fixable — but it has to be named before anything else can be planned, because every change depends on it.",
    });
  }

  // Phones.
  if (a.mobile.value === "poor") {
    findings.push({
      title: "It fails on phones",
      body: "You told us the site is hard to read or use on a phone. For most organizations the phone is where a visitor meets you first. A site that fails there makes the introduction for you, and not in your favor.",
    });
  } else if (a.mobile.value === "rough") {
    findings.push({
      title: "Rough on phones",
      body: "The site is usable on a phone, but rough in places. The rough places are usually exactly where the visitor was about to act — the form, the menu, the number to call.",
    });
  } else if (a.mobile.value === "well") {
    strengths.push("It works well on phones.");
  }

  // Lead capture.
  if (a.capture.value === "none") {
    findings.push({
      title: "The site does not capture leads",
      body: "You told us the site captures nothing. A visitor can read and leave, and you never know they came. A public site should send a visitor to the next useful action: a record, a booking, a member view, a handoff. Not a brochure that stops at the form.",
    });
  } else if (a.capture.value === "contact_only") {
    findings.push({
      title: "Reachable, but nothing is captured",
      body: "The site lists a phone number and an email address, and that is where it ends. Nothing is recorded, so nothing can be followed up, counted, or improved.",
    });
  } else if (a.capture.value === "form_only") {
    findings.push({
      title: "A form, but nothing is tracked",
      body: "There is a contact form, but nothing is tracked behind it. You cannot tell what the site produces, which pages work, or where an inquiry came from — so the site cannot get better on purpose.",
    });
  } else if (a.capture.value === "tracked") {
    strengths.push("It already captures leads — forms, booking, or tracked calls.");
  }

  // Content currency.
  if (a.currency.value === "year_plus") {
    findings.push({
      title: "The content has gone stale",
      body: "Some of the content is over a year old. Visitors read old content as a statement about the organization today — fair or not, that is the introduction the site is making.",
    });
  } else if (a.currency.value === "launch") {
    findings.push({
      title: "Unchanged since launch",
      body: "The site has not changed since it launched. Whatever has changed in the business since — the offer, the people, the direction — the site does not say it.",
    });
  } else if (a.currency.value === "month") {
    strengths.push("The content is current — updated in the last month.");
  }

  // Search.
  if (a.search.value === "rarely") {
    findings.push({
      title: "People are not finding you through search",
      body: "You told us people rarely or never find you through search. The site exists, but it is not being introduced to the people already looking for what you do.",
    });
  } else if (a.search.value === "occasionally") {
    findings.push({
      title: "Search is not yet a channel",
      body: "People find you through search occasionally. It happens, but it is not yet a channel you can count on. That is usually a content and structure problem, not an advertising problem.",
    });
  } else if (a.search.value === "regularly") {
    strengths.push("People find you through search regularly.");
  }

  // The frustration, in their words.
  if (a.frustration) {
    const f = {
      title: "The frustration, stated plainly",
      body: `Asked for the biggest frustration, you chose: ${a.frustration.label.charAt(0).toLowerCase() + a.frustration.label.slice(1)}. That is the first thing a rebuild should answer.`,
    };
    if (a.frustration.text) f.quote = a.frustration.text;
    findings.push(f);
  }

  // Headline, tied to the answers.
  let headline;
  if (a.has_site.value === "no") {
    headline = `${org} has no front door yet.`;
  } else if (a.has_site.value === "building") {
    headline = `The new site for ${org} has to land connected.`;
  } else if (a.capture.value === "tracked" && a.currency.value === "month" && a.mobile.value === "well") {
    headline = `Your site is doing its job, ${org}. Here is where it goes further.`;
  } else if (a.capture.value === "none" || a.capture.value === "contact_only") {
    headline = "The site is live. It stops at the brochure.";
  } else {
    headline = "Your website, read plainly.";
  }

  const purpose = PURPOSE[a.purpose.value] || PURPOSE.all;

  const whatWeDo = {
    lead: "Websites — the front door, connected to the work behind it.",
    body: "MasterCallers builds a public site that sends a visitor to the next useful action: a record, a booking, a member view, a handoff. Not a brochure that stops at the form.",
    steps: "The work runs in three steps: 01 Discover — the work the site has to do. 02 Build — the site, connected to the systems behind it. 03 Hand off — your team runs it, and we train them to. Most engagements pair the build with training.",
    work: "Sites and systems we run today: SpeakerRealm, an agentic AI platform for speakers. Global360, a custom web application. CA Law Review, a training application. Abtmed.com, healthcare. Oak Hill Cathedral of Glory, a nonprofit. MinistryRealm OS, an operating system.",
  };

  const report = {
    headline,
    findings,
    strengths,
    purpose: { title: "What the site must do", line: purpose.line, body: purpose.body },
    whatWeDo,
    ctaUrl: CALENDLY_URL,
  };
  report.text = reportToText(report, contact);
  return report;
}

function reportToText(report, contact) {
  const lines = [];
  lines.push("MASTERCALLERS — WEBSITES DIAGNOSTIC REPORT");
  lines.push(`Prepared for ${contact.firstName} ${contact.lastName}, ${contact.organization}`);
  lines.push("");
  lines.push(report.headline);
  lines.push("");
  lines.push("WHAT WE SEE");
  report.findings.forEach((f) => {
    lines.push("");
    lines.push(f.title);
    lines.push(f.body);
    if (f.quote) lines.push(`In your words: "${f.quote}"`);
  });
  if (report.strengths.length) {
    lines.push("");
    lines.push("WHAT IS ALREADY WORKING");
    report.strengths.forEach((s) => lines.push(`- ${s}`));
  }
  lines.push("");
  lines.push(report.purpose.title.toUpperCase());
  lines.push(`You told us the site must deliver ${report.purpose.line}.`);
  lines.push(report.purpose.body);
  lines.push("");
  lines.push("WHAT MASTERCALLERS DOES FOR EXACTLY THIS");
  lines.push(report.whatWeDo.lead);
  lines.push(report.whatWeDo.body);
  lines.push(report.whatWeDo.steps);
  lines.push(report.whatWeDo.work);
  lines.push("");
  lines.push(`Book a consultation: ${report.ctaUrl}`);
  lines.push("Or write to support@mastercallers.ai.");
  return lines.join("\n");
}

// --- Report rendering ---------------------------------------------------

function renderReport(report, contact) {
  const findingsHtml = report.findings
    .map(
      (f) => `
      <div class="dx-finding">
        <h4>${esc(f.title)}</h4>
        <p>${esc(f.body)}</p>
        ${f.quote ? `<blockquote>${esc(f.quote)}</blockquote>` : ""}
      </div>`
    )
    .join("");

  const strengthsHtml = report.strengths.length
    ? `<h3>What is already working</h3>${report.strengths
        .map((s) => `<p class="dx-body">${esc(s)}</p>`)
        .join("")}`
    : "";

  $("report").innerHTML = `
    <p class="dx-kicker">Websites diagnostic · Your report</p>
    <h2>${esc(report.headline)}</h2>
    <p class="dx-report-for">Prepared for ${esc(contact.firstName)} ${esc(contact.lastName)}, ${esc(contact.organization)}, from the answers you just gave.</p>

    <h3>What we see</h3>
    ${findingsHtml}
    ${strengthsHtml}

    <h3>${esc(report.purpose.title)}</h3>
    <p class="dx-body">You told us the site must deliver <strong>${esc(report.purpose.line)}</strong>. ${esc(report.purpose.body)}</p>

    <h3>What MasterCallers does for exactly this</h3>
    <p class="dx-body"><strong>${esc(report.whatWeDo.lead)}</strong></p>
    <p class="dx-body">${esc(report.whatWeDo.body)}</p>
    <p class="dx-body">${esc(report.whatWeDo.steps)}</p>
    <p class="dx-body">${esc(report.whatWeDo.work)}</p>

    <div class="dx-report-cta">
      <p class="dx-body"><strong>The next step is a conversation.</strong> A 30-minute consultation — bring this report; it is the agenda.</p>
      <div class="dx-report-actions">
        <a class="dx-btn dx-btn-ink" href="${esc(report.ctaUrl)}" target="_blank" rel="noopener">Book a consultation</a>
        <button class="dx-print-link" type="button" id="btn-print">Print this report</button>
      </div>
      <p class="dx-report-note" id="report-note"></p>
      <p class="dx-report-note">Prefer email? <a href="mailto:support@mastercallers.ai">support@mastercallers.ai</a></p>
    </div>`;

  $("btn-print").addEventListener("click", () => window.print());
  currentQuestion = QUESTIONS.length + 1;
  show("report");
}

// --- Contact submit -----------------------------------------------------

$("contact-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const err = $("form-error");
  err.classList.remove("visible");

  const contact = {
    firstName: $("f-first").value.trim(),
    lastName: $("f-last").value.trim(),
    email: $("f-email").value.trim(),
    organization: $("f-org").value.trim(),
    website: $("f-site").value.trim(),
  };

  const fail = (msg) => {
    err.textContent = msg;
    err.classList.add("visible");
  };

  if (!contact.firstName || !contact.lastName) return fail("Please give us your name, so the report is addressed to you.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) return fail("That email address does not look complete. The report copy goes there.");
  if (!contact.organization) return fail("Please name your organization — the report is written for it.");
  if (!$("f-consent").checked) return fail("Please check the box so we can send the report and its follow-ups.");

  const submitBtn = $("btn-c-submit");
  submitBtn.disabled = true;
  submitBtn.textContent = "Building your report…";

  // The answers, in question order, with the labels the visitor saw.
  const answersOut = {};
  QUESTIONS.forEach((q) => {
    const a = answers[q.id];
    if (a) answersOut[q.id] = { value: a.value, label: a.label, ...(a.text ? { text: a.text } : {}) };
  });

  const report = buildReport(contact, answers);
  renderReport(report, contact);

  // Send the lead. The report is already on screen; a failed send never
  // traps the visitor — the note under the report says so plainly.
  const note = $("report-note");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(ENDPOINT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diagnostic: DIAGNOSTIC_ID,
        contact,
        answers: answersOut,
        report,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.ok) {
      note.textContent = `Saved. A copy of this report will be sent to ${contact.email}, with two short follow-ups after it.`;
    } else {
      throw new Error("endpoint_not_ok");
    }
  } catch {
    note.textContent =
      "One note: we could not confirm saving your answers just now. Your report is complete on this page, and the email copy will follow once that is confirmed.";
  }
});
