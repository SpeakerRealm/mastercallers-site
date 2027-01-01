// Builds the reviewable January–April 2027 session seed from the verified public
// schedule in vacaville.html. It writes files only; it never touches storage.
// Fields that are not verified are null and listed in `flags`; importSession
// rejects null capacity and every session imports closed (checkout.open=false).
import { writeFile, readFile } from "node:fs/promises";
const CATALOG = JSON.parse(await readFile("../catalog.json", "utf8"));

// Pacific wall time -> UTC ISO. All dates here fall in PST (UTC-8).
const pt = (day, hour, minute = 0) =>
  new Date(Date.UTC(2027, day[0] - 1, day[1], hour + 8, minute)).toISOString();
const meetings = (days, hour, minute) => days.map((d) => pt(d, hour, minute));
const LOCATION = "479 Mason St Suite 128, Vacaville, CA 95688 + online";
const INSTRUCTOR = "teem.higgs@gmail.com"; // confirmed by Terrence, Jan 1, 2027
const TZ = "America/Los_Angeles";

const price = (id, label, amount, units = 1, attendees = 1, link) => ({
  id, label, amount: amount * 100, units, attendees, priceId: null, publicLink: link,
});

const sessions = [
  {
    id: "vacaville-2027-01-13", course: "ai-for-everyday-life", title: "AI for Everyday Life",
    meetings: meetings([[1, 13], [1, 14]], 18), schedule: "Wed + Thu · 6–8 PM PT",
    capacity: 1000, inPersonCapacity: 20, unit: "person", complimentary: true,
    options: [price("standard", "Per person", 49, 1, 1, "https://buy.stripe.com/dRm6oGdpB0sm3wc5rR5ZC12")],
  },
  {
    id: "vacaville-2027-01-20", course: "design-your-personal-ai-assistant", title: "Build Your Personal AI Assistant",
    meetings: meetings([[1, 20], [1, 21]], 18), schedule: "Wed + Thu · 6–8 PM PT",
    capacity: 1000, inPersonCapacity: 20, unit: "person", complimentary: true,
    options: [price("standard", "Per person", 79, 1, 1, "https://buy.stripe.com/dRmdR899lejc7Ms7zZ5ZC18")],
  },
  {
    id: "vacaville-2027-01-23", course: "build-your-first-business-website", title: "Build Your First Website in a Day",
    meetings: [pt([1, 23], 9)], schedule: "Sat · 9 AM–3 PM PT",
    capacity: 1000, inPersonCapacity: 20, unit: "person", complimentary: true,
    options: [price("standard", "Per person", 199, 1, 1, "https://buy.stripe.com/5kQ4gy0CPfng3wc5rR5ZC15")],
  },
  {
    id: "vacaville-2027-01-27", course: "muse-101", title: "Muse 101",
    meetings: meetings([[1, 27], [1, 28]], 18), schedule: "Wed + Thu · 6–8 PM PT",
    capacity: 1000, inPersonCapacity: 20, unit: "person", complimentary: true,
    options: [price("standard", "Per person", 99, 1, 1, "https://buy.stripe.com/7sYeVc1GTfngd6M5rR5ZC17")],
  },
  {
    id: "vacaville-2027-01-30", course: "build-an-application-with-muse", title: "Build Your First App Launchathon",
    meetings: [pt([1, 30], 9)], schedule: "Sat · 9 AM–3 PM PT",
    capacity: 1000, inPersonCapacity: 20, unit: "person", complimentary: true,
    options: [price("standard", "Per person", 249, 1, 1, "https://buy.stripe.com/7sY8wO5X9grk0k08E35ZC16")],
  },
  {
    id: "vacaville-2027-02-03", course: "ai-operations-studio", title: "AI Operations Studio for Small Business Owners",
    meetings: meetings([[2, 3], [2, 4], [2, 10], [2, 11], [2, 17], [2, 18], [2, 24], [2, 25]], 18),
    schedule: "Feb 3–25 · Wed + Thu · 6–8 PM PT", capacity: 10, inPersonCapacity: 20, unit: "business", complimentary: false,
    options: [price("business", "Per business, includes you and one teammate", 599, 1, 2, "https://buy.stripe.com/7sYbJ0adpgrk2s86vV5ZC19")],
    addOn: { id: "teammate", label: "Each additional teammate", amount: 9900, priceId: null, max: null,
      publicLink: "https://buy.stripe.com/7sY3cubhtdf86IobQf5ZC1f" },
    attendeeCap: null,
  },
  {
    id: "vacaville-2027-03-02", course: "speed-to-lead", title: "Speed to Lead: AI for Real Estate and Insurance Professionals",
    meetings: [...meetings([[3, 2], [3, 9], [3, 16]], 18), pt([3, 13], 9)].sort(),
    schedule: "Mar 2–16 · Tue 6–8 PM PT + Sat lab Mar 13", capacity: 12, inPersonCapacity: 20, unit: "agent", complimentary: false,
    options: [
      price("agent", "Per agent", 499, 1, 1, "https://buy.stripe.com/eVq7sK5X93EyeaQ4nN5ZC1b"),
      price("office-pair", "Office pair, two agents", 899, 2, 2, "https://buy.stripe.com/7sY7sKclx7UO2s87zZ5ZC1c"),
    ],
  },
  {
    id: "vacaville-2027-04-03", course: "business-launch-studio", title: "Business Launch Studio",
    meetings: meetings([[4, 3], [4, 10], [4, 17], [4, 24]], 9),
    schedule: "Apr 3–24 · Sat 9 AM–3 PM PT", capacity: 12, inPersonCapacity: 20, unit: "founder", complimentary: false,
    options: [
      price("founder", "Per founder", 449, 1, 1, "https://buy.stripe.com/7sY6oG1GT8YS9UAcUj5ZC1d"),
      price("co-founders", "Co-founders, two founders", 649, 2, 2, "https://buy.stripe.com/bJe14mdpB1wq6Io5rR5ZC1e"),
    ],
  },
];

const records = [], review = [];
for (const s of sessions) {
  const flags = [];
  if (s.capacity === null) flags.push("capacity not published; owner must set seat count");
  for (const o of s.options) flags.push(`Stripe price ID for "${o.label}" ($${o.amount / 100}) not verified; confirm the Price behind ${o.publicLink} is active and matches`);
  if (s.addOn) {
    flags.push(`Stripe price ID for teammate add-on ($99) not verified; confirm ${s.addOn.publicLink}`);
    flags.push("additional teammates per business: NO LIMIT per Terrence's Jan 1, 2027 ruling (addOn.max null = unlimited)");
    flags.push("total attendee (teammate) cap not published");
  }
  const course = CATALOG.courses.find((c) => c.id === s.course);
  if (!course) flags.push("course record missing in Training Office catalog.json; add before import");
  else if (course.price !== s.options[0].amount / 100)
    flags.push(`stale catalog course price $${course.price}; session checkout price $${s.options[0].amount / 100} governs and the catalog card must be corrected`);
  if (s.meetings.length > 2 && s.course !== "ai-operations-studio") flags.push("lab/session times beyond the public line are assumed; confirm");
  if (s.course === "speed-to-lead") flags.push("Sat lab Mar 13 time not published; assumed 9 AM PT");
  flags.push("public page says in person; online delivery is advertised for spring studios but not verified, seeded as in-person only");
  if (s.complimentary) flags.push("church complimentary eligibility for this class assumed; confirm with Becoming Iconic and MinistryRealm integration");
  // street address + instructor email confirmed by Terrence (Jan 1, 2027); no flag.
  records.push({
    id: s.id, course: s.course, title: s.title, meetings: s.meetings, capacity: s.capacity,
    location: LOCATION, instructor: INSTRUCTOR,
    checkout: {
      open: false, unit: s.unit, format: "in-person + online", timezone: TZ, schedule: s.schedule,
      complimentary: s.complimentary,
      options: s.options.map(({ publicLink, ...o }) => o),
      addOn: s.addOn ? (({ publicLink, ...a }) => a)(s.addOn) : null,
      attendeeCap: s.attendeeCap ?? null,
      inPersonCapacity: s.inPersonCapacity ?? null,
    },
    flags,
  });
  review.push(`### ${s.title} (${s.id})\n- Schedule: ${s.schedule}; ${s.meetings.length} meetings (${s.meetings[0]} → ${s.meetings.at(-1)} UTC)\n- Capacity: ${s.capacity ?? "UNVERIFIED"} ${s.unit}${s.capacity === 1 ? "" : "s"}\n- Options: ${s.options.map((o) => `${o.label} $${o.amount / 100} (${o.units} unit, ${o.attendees} attendee)`).join("; ")}${s.addOn ? `\n- Add-on: ${s.addOn.label} $99` : ""}\n- Complimentary church seats: ${s.complimentary ? "proposed" : "no"}\n- Flags:\n${flags.map((f) => "  - " + f).join("\n")}\n`);
}
await writeFile("seed/january-2027-sessions.json", JSON.stringify(records, null, 2) + "\n");
await writeFile("seed/REVIEW.md", `# Session seed review (not imported)\n\nGenerated from the public schedule on vacaville.html and train.html (Dec 31 2026 state, commit e60ac02). Every session imports with checkout closed. Nothing here writes to production.\n\n${review.join("\n")}`);
console.log(records.length, "sessions,", records.reduce((n, r) => n + r.flags.length, 0), "flags");
