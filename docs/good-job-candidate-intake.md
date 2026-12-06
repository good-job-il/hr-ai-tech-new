# Good Job candidate intake (HR-72)

The Good Job job-search page can collect a general request for help finding work. This creates a shared card in the private **תעסוקה טובה** workspace without creating an account or associating a vacancy or an application. Form cards can be discovered by authorized staff in that workspace and are excluded from general candidate search. Submitting the form grants no general-search consent.

## Server API

Send `POST /api/integrations/good-job/candidates` from the Good Job WordPress server over HTTPS. Use `multipart/form-data`, `Authorization: Bearer <integration token>` and `Idempotency-Key: <UUIDv4>`. Retrying the same submission requires the same identifier and form contents.

| Part name | Required | Destination |
|---|---|---|
| `full_name` | Yes | `candidates.full_name` |
| `email` | Yes | `candidates.email` |
| `desired_work_field` | Yes | `candidates.desired_work_field` |
| `desired_work_region` | Yes | `candidates.desired_work_region` |
| `cv` | No | Private organization CV attachment. PDF, DOCX or UTF-8 TXT up to 3 MiB. |

The two preference fields display under «פרופיל מקצועי» in the candidate card. Residential area is independent. Keep the integration credential server-side. Responses contain a status code only. `201 accepted` means a new card. `200 accepted` covers retry or an existing email to avoid email enumeration. Existing cards and CVs remain untouched on duplicate email. `409` indicates a reused request identifier with different content. `400`, `413` and `415` are input or file errors. `401` indicates missing or invalid authentication. `503` is retryable with the original identifier and form contents.

## Activation and acceptance

1. Apply migration `094_good_job_candidate_intake.sql` to the existing HR-AI database and deploy the HR-AI release with its existing `SUPABASE_SECRET_KEY` server configuration.
2. Install and activate the `integrations/good-job-wordpress` plugin in the Good Job WordPress admin. It generates a random key in the WordPress database and shows only its SHA-256 fingerprint under Settings → קליטת מועמדים ל-HR AI. The WordPress database and its backups must retain admin-only access. Store the fingerprint in `public.good_job_intake_config` with `integration='good-job.co.il'` and `intake_actor` set to the authorized active agency administrator assigned to inbound cards. No Vercel configuration change is required. Disable intake by removing this config row.
3. Insert `[good_job_candidate_intake]` using a Shortcode widget in a draft or restricted page. The widget uses the current site theme. If deployment caches public pages, ensure the job-search page cache expires before WordPress nonces do. Verify under normal public (signed-out) browsing after publication.
4. Submit two synthetic requests using unique test addresses under `example.invalid`, one without a file and one with a synthetic PDF. In the agency workspace, open both cards, verify the two preference fields and open the attachment on the card that received it. Verify that there is no application or placement and no visibility from another account. After successful acceptance, show the shortcode on the job-search page.

An attachment uploaded just before an ambiguous database transport failure can remain unlinked. It is private and is never delivered by the document viewer. If needed, reconcile only `intake-` storage objects older than the retries that have no matching `candidate_documents.object_path`, using the authorized Storage API.

## Organization self-service (HR-73)

Migration 095 preserves the active Good Job connection and enables one website connection per organization. In **ניהול הארגון → חיבורים**, an organization administrator downloads the WordPress plugin, activates it on the organization's site and submits the displayed fingerprint with the site's domain. Install the shortcode in a draft, submit a synthetic request and confirm it in **מועמדים → פניות מהאתר**. The matching fingerprint identifies the organization on the server. It cannot point to another organization's pool or authorize reading candidate data. A duplicate fingerprint cannot be registered to a second organization. Disconnecting or suspending the administrator assigned to the connection blocks new submissions and preserves existing cards.

The generic API endpoint is `POST /api/integrations/website/candidates`. The original Good Job WordPress plugin keeps using its original URL. The installable package is `public/downloads/hr-ai-candidate-intake.zip`, built from the PHP and JavaScript files under `integrations/good-job-wordpress`. Regenerate it if either source file changes.
