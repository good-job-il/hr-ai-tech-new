# Job board email intake (HR-66)

An open job exposes one copyable email address per job board to members with the `jobs.manage` capability. An address represents only a receiving destination. The recruiter creates and removes ads in the relevant board account.

The Resend receiving webhook authenticates the event and resolves the job and board from the signed address. An unchanged applicant sender email is normalized and matched inside the job's organization. An existing organization candidate keeps its data and visibility. The placement keeps its stage and lists each source once. An email redelivery is idempotent. A supported CV attachment is stored privately. The lookup does not link applicant accounts or candidates across organizations.

## Validation and enablement

- Apply `125_job_board_mail.sql` and `126_whatsapp_application_source.sql` to the target environment and register `/api/job-board-mail/receive` for Resend `email.received` events.
- Configure an inbound domain, a stable 32-byte hex address key, the webhook signing secret and a server-side key with receiving access. The Resend-provided domain is suitable for synthetic mail checks without changing the existing site's MX record. Treat the generated addresses and the address key as stable for the lifetime of existing listings.
- Use an authorized test organization's open job. Send two emails from the same fictional applicant to two addresses and verify one placement, both source labels, and that any attached CV opens. Replay delivery and check that the displayed sources are unchanged. Verify that another organization cannot obtain the addresses.
- The receiver currently handles mail with the applicant as the sender. Do not enable a board that substitutes a relay sender until its actual delivery format has been verified and applicant identity can be recognized. Ambiguous or unsupported attachments are left for review in the receiving service. No real listing is needed for acceptance testing.

## JOBSAI and WhatsApp

The stable codes are `jobsai` and `whatsapp`. A job UUID remains separate from the source code. The JOBSAI address is copied into the board's update-email field only after acceptance, with the board's existing job code kept separately. The job's tracked WhatsApp share link adds `channel=whatsapp`; it opens the existing HR‑AI application and keeps its guest CV, receipt and profile-claim flow. Existing untagged links and external vacancies keep their prior behavior.

For a recruiter who can read both records, the pipeline collapses a WhatsApp application and a JOBSAI placement on the same organization job into one placement row when the normalized email matches and the account email is confirmed or both submissions have the same CV bytes. The card shows localized source names, the applicant's guest PDF where available, and the organization's existing private candidate documents. The original website application and its receipt remain available on the candidate side. The combined recruiter row uses the placement workflow and preserves its current stage. A confirmed account email is required for signed-in applications to match by account email. A guest email alone does not trigger a merge: a different or missing CV stays as a separate submission for the recruiter to review. Source tags never grant access to an account or an organization's files.

Keep `JOB_BOARD_JOBSAI_DIRECT_SENDER_VERIFIED` off until a real controlled JOBSAI message demonstrates that `From` is the applicant address. Until then, authenticated JOBSAI deliveries are left for review in Resend. If JOBSAI uses a relay, verify its structured applicant field before enabling live intake. The pilot test sends a signed simulated JOBSAI delivery and submits the PDF through the WhatsApp application RPC with synthetic data. It does not change active jobs or verify the real provider's envelope.

## Production rollout

Apply the database migrations before enabling the application routes and tracked links. Deploy both routes to the project that serves the live site. An address request without server configuration returns 503; with configuration and no session it returns 401. A framework 404 means the request did not reach this handler. Do not verify the JOBSAI sender flag with a simulated message. Keep the existing root-domain mail routing in place and use the authorized synthetic vacancy for the actual JOBSAI and WhatsApp checks.
