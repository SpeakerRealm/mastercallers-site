# Session capacities — APPROVED (Terrence's ruling, January 1, 2027)

Status: **APPROVED and built.** Terrence ruled on January 1, 2027:
**"20 in person for every class"**, with every class also offered online
at the same public price and online carrying the overflow. When the
single combined `capacity` field proved unable to express that, Terrence
chose the code change over a combined cap or an operational workaround:
the real in-person capacity is now built into the Training Office before
launch. This file replaces the earlier proposal table in full; the
proposed combined numbers (24 / 24 / 12 / 20 / 12) are superseded and
were never written into the seed as approved values.

## As built (training-office/src/checkout.js)

- `checkout.inPersonCapacity` is a per-session room cap counted in
  **attendees** (people physically present), enforced by the seat-hold
  logic separately from the combined purchase-unit `capacity`.
  `null`/absent means no separate room cap (legacy behaviour, unchanged).
- Buyers choose **in-person** or **online** at checkout
  (`format` on the hold; a radio choice on the enroll page when the class
  offers both, a hidden field when it offers one). An unchosen format
  defaults to in-person, as before the choice existed. The enrollment
  records the chosen format plus `inPersonAttendees`, the number of its
  attendees placed in the room.
- The room count is enrollments + live holds that chose in-person.
  Holds count from the moment they are placed and stop counting on
  cancel, expiry, or release; a full refund cancels the enrollment and
  frees its room seats. An online hold or enrollment is never refused
  for room reasons. A late webhook completion whose hold was already
  released goes to staff review (`paid-over-capacity`) if its in-person
  seats were taken in the meantime, exactly like the unit check.
- An in-person hold whose own party (the registration option's included
  attendees) does not fit in the room is refused with "In-person seats
  are full for this class. Online seats are still available." — the same
  409 / branded-error-redirect path as a full class.
- **Studio rule:** the AI Operations Studio purchase unit is the
  business, but the room cap counts attendees. The option's 2 included
  attendees take room seats first; add-on teammates ($99) beyond the
  room spill to online seats instead of refusing the enrollment. The
  enrollment records the split in `inPersonAttendees`.
- A complimentary (church-member) seat is a seat in the room: it counts
  against the cap and is refused when the room is full.
- The public catalog exposes `inPersonCapacity`, `inPersonRemaining`,
  and `formats` per session; the checkout status response reports the
  buyer's chosen format and room split.
- `importSession` validates `inPersonCapacity` as an integer 0–1000 or
  null (0 = online-only room). Every session still imports closed.

## Approved numbers (written into january-2027-sessions.json)

| Session | Class | Combined capacity (purchase units) | In-person cap (attendees) |
|---|---|---|---|
| vacaville-2027-01-13 | AI for Everyday Life ($49) | 1000 (ledger ceiling) | 20 |
| vacaville-2027-01-20 | Build Your Personal AI Assistant ($79) | 1000 (ledger ceiling) | 20 |
| vacaville-2027-01-23 | Website in a Day ($199) | 1000 (ledger ceiling) | 20 |
| vacaville-2027-01-27 | Muse 101 ($99) | 1000 (ledger ceiling) | 20 |
| vacaville-2027-01-30 | App Launchathon ($249) | 1000 (ledger ceiling) | 20 |
| vacaville-2027-02-03 | AI Operations Studio ($599/business) | 10 businesses (unchanged) | 20 |
| vacaville-2027-03-02 | Speed to Lead ($499/$899) | 12 agents (unchanged) | 20 |
| vacaville-2027-04-03 | Business Launch Studio ($449/$649) | 12 founders (unchanged) | 20 |

Combined-capacity choice, documented per the ruling: the January
sessions previously carried `capacity: null`, which `importSession`
rejects. Their combined capacity is set to **1000, the import maximum**,
as a ledger ceiling only, so the combined cap never binds before the
room cap and online attendance is not capped by the ledger; the
operative limit for January is the in-person cap of 20. The spring
sessions keep the combined capacities already seeded from their
published pages (10 / 12 / 12); the room cap of 20 applies on top.

Studio add-on teammates — RESOLVED by Terrence's ruling (Jan 1, 2027,
10:17 AM PT): "There is no limit on add ons." There is NO per-business
maximum on $99 add-on teammates. The seed's add-on `max` stays `null`,
and `null` now means unlimited: the quote (`src/checkout.js`) and the
enroll page accept any non-negative add-on quantity when `max` is null
(a numeric `max` would still cap). Add-on attendees beyond the
20-person room attend online under the room-spill rule, never a refused
enrollment. Proven by the checkout test "Studio: add-on teammates are
unlimited when max is null; extra attendees spill online" (25 add-ons
on one business: 27 attendees, 20 in the room, 7 online).

Deliberately left unset:

- Studio combined `attendeeCap` stays `null`: the proposed total of 40
  is superseded by the room cap, and a combined attendee cap would cut
  off online attendance, which the ruling says carries the overflow.

Nothing in this file opens a session: `checkout.open` stays `false` on
all eight sessions.
