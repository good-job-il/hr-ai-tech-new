# Job board email intake (HR-66)

An open job exposes one copyable email address per job board to members with the `jobs.manage` capability. An address represents only a receiving destination. The recruiter creates and removes ads in the relevant board account.

The Resend receiving webhook authenticates the event and resolves the job and board from the signed address. An unchanged applicant sender email is normalized and matched inside the job's organization. An existing organization candidate keeps its data and visibility. The placement keeps its stage and lists each source once. An email redelivery is idempotent. A supported CV attachment is stored privately. The lookup does not link applicant accounts or candidates across organizations.

## Validation and enablement

- Apply `097_job_board_mail.sql` to the target environment and register `/api/job-board-mail/receive` for Resend `email.received` events.
- Configure an inbound domain, a stable 32-byte hex address key, the webhook signing secret and a server-side key with receiving access. The Resend-provided domain is suitable for synthetic mail checks without changing the existing site's MX record. Treat the generated addresses and the address key as stable for the lifetime of existing listings.
- Use an authorized test organization's open job. Send two emails from the same fictional applicant to two addresses and verify one placement, both source labels, and that any attached CV opens. Replay delivery and check that the displayed sources are unchanged. Verify that another organization cannot obtain the addresses.
- The receiver currently handles mail with the applicant as the sender. Do not enable a board that substitutes a relay sender until its actual delivery format has been verified and applicant identity can be recognized. Ambiguous or unsupported attachments are left for review in the receiving service. No real listing is needed for acceptance testing.
