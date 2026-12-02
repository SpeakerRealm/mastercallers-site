# MasterCallers Training Office
Run npm run build, npm run validate and npm test with Node 22+. The Worker uses the Sites authentication gateway, a private R2 binding named BUCKET, and an OWNER_EMAIL environment setting for the first administrator. Identity headers are trusted only behind the Sites gateway. Do not serve this Worker directly on a public origin that accepts visitor-supplied identity headers.

The public catalog seeds the initial course listing. Published online changes persist in the office. Versioned uploads are stored outside Git in private object storage. The office links to the existing instructor presentations. Upload course-specific student files in Materials and assign their versions to a class.

Records are atomically saved in a version-checked R2 object. Conflicting writes retry against fresh records. Designed for the initial training operation; migrate structured records to a transactional database before substantial growth. Payments are a reconciliation ledger. Portal notifications appear in the recipient inbox.

A configured Resend sender enables optional staff-triggered email delivery and provider-status refresh. Set RESEND_API_KEY and MAIL_FROM as hosting secrets. Otherwise all messages stay in the portal. Card collection is outside the payment ledger. Staff can reconcile actual receipts, sponsorships and refunds here.

The private deployment build can supply private-materials/index.json and course files. Never commit these assets or generated Worker bundles to the public GitHub repository. Ordinary GitHub builds work without the optional pack. Administrators can also upload versioned materials through the application.
