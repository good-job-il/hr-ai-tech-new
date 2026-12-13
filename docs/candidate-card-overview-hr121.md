# Candidate card overview (HR-121)

Opening an internal organization candidate card defaults to Overview. The explicit quick professional preview still opens the professional panel. The candidate navigator retains its pool filters and sort.

The overview loads the authorized CV directly with the existing private document viewer. The newest document explicitly labeled as a CV is preferred, with original or unbranded CVs ahead of branded copies. Other attachments remain in Documents. If a recent role is on file it is shown alongside the CV.

The most recent sent submission or explicitly recorded historical referral appears with its date and context. A pending approval or a native job assignment alone does not count as a referral. Historical records stay read-only. The next action is the earliest dated, nonempty follow-up on an active assignment, with undated actions behind dated actions. The task and the referral can be expanded in place. The recent timeline links to the full history.

The read-only `candidate_card_overview` function checks membership and access to the exact candidate in the selected organization, and uses existing placement permissions for live referrals and follow-ups. The function returns document ID and label only, and the private CV endpoint independently checks file access. Deploy migration `127_candidate_card_overview.sql` before deploying the web application.
