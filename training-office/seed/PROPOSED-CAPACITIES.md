# PROPOSED session capacities — NOT APPROVED

Status: prepared January 1, 2027 for Terrence's approval. These numbers are
**proposals only**. The `capacity`, `attendeeCap`, and add-on `max` fields in
`january-2027-sessions.json` remain `null` (January) or at their previously
seeded values (spring) until Terrence approves numbers, because
`importSession` treats whatever is in the JSON as the real cap.

How capacity works in this seed (per `training-office/src/checkout.js`):
capacity counts purchase units (persons, businesses, agents, founders)
across in-person + online combined. Attendees are counted separately
against `attendeeCap`. In-person seats at 479 Mason St Suite 128 are a
subset of the total and are managed operationally; online attendance
carries the overflow at the same public price.

Grounding for the proposals: the spring sessions already carry published
scale anchors (Studio 10 businesses, Speed to Lead 12, Business Launch
Studio 12). Two-evening lecture/discussion classes are proposed higher
because online attendance carries the overflow; full-day Saturday
workshops are hands-on with a high instructor-attention load and are
proposed at the spring full-day scale. Capacities can be raised in the
Training Office after import; starting here keeps the room workable and
makes the last-seat hold logic meaningful.

## January 2027 (currently null in the seed)

| Session | Class | Format | Proposed capacity |
|---|---|---|---|
| vacaville-2027-01-13 | AI for Everyday Life ($49) | Wed+Thu 6–8 PM | 24 persons |
| vacaville-2027-01-20 | Build Your Personal AI Assistant ($79) | Wed+Thu 6–8 PM | 24 persons |
| vacaville-2027-01-23 | Website in a Day ($199) | Sat 9 AM–3 PM, hands-on | 12 persons |
| vacaville-2027-01-27 | Muse 101 ($99) | Wed+Thu 6–8 PM | 20 persons |
| vacaville-2027-01-30 | App Launchathon ($249) | Sat 9 AM–3 PM, hands-on build | 12 persons |

## Spring 2027 (already seeded from public pages — confirmation requested)

| Session | Class | Seeded | Proposal |
|---|---|---|---|
| vacaville-2027-02-03 | AI Operations Studio ($599/business) | 10 businesses | Confirm 10 |
| vacaville-2027-02-03 | Teammate add-on max ($99) | null | 2 additional teammates per business |
| vacaville-2027-02-03 | Total attendee cap | null | 40 attendees (10 × 2 included + 2 add-on) |
| vacaville-2027-03-02 | Speed to Lead ($499/$899) | 12 agents | Confirm 12 |
| vacaville-2027-04-03 | Business Launch Studio ($449/$649) | 12 founders | Confirm 12 |

On Terrence's approval, the approved numbers are written into
`january-2027-sessions.json` in a follow-up commit before import.
Nothing in this file opens a session: `checkout.open` stays `false` on
all eight sessions.
