# Lumina Dental Studio — roadmap completion update

This release continues the existing fictional Cloudflare Workers + D1 project.
It fixes the combined dentist editor and adds appointment notification previews,
test email delivery, notification history and reminders. It uses your existing
Worker, D1 binding and staff token.

## 1. Install into your existing project

Keep a backup of your working folder. Extract this ZIP to a new folder, or merge
its files into your existing Lumina Dental project. Retain the existing D1 ID
in wrangler.jsonc, your local .dev.vars and your deployed ADMIN_TOKEN.
Never commit .dev.vars or API keys. Use fictional appointment details.

From the project root:

    npm.cmd ci
    npx.cmd wrangler whoami
    npx.cmd wrangler d1 execute lumina-dental-db --remote --command "PRAGMA table_info(dentists);"

If management_version is absent, apply dentist-management.sql once. If that
column already exists, do not run that migration again. Verify the existing
dentist_edit_guard table is present.

    npx.cmd wrangler d1 execute lumina-dental-db --remote --command "SELECT name FROM sqlite_master WHERE type='table' AND name='dentist_edit_guard';"

Use the existing database with appointments, dentists, dentist_services,
dentist_schedules and dentist_unavailable_dates already installed. For a
separate local database, initialize it using your original base migrations;
this update does not recreate a blank database or overwrite live records.

## 2. Back up and migrate D1

Create a backup of your demo database before applying changes:

    npx.cmd wrangler d1 export lumina-dental-db --remote --output=lumina-backup.sql

Keep that backup privately with your other local files.

Apply the new repeatable notification migration:

    npx.cmd wrangler d1 execute lumina-dental-db --remote --file=./notifications.sql

For local development, apply the migration to the initialized local database
with --local instead of --remote.

## 3. Build and deploy the preview

The default NOTIFICATION_MODE is preview. Notification processing records
previewed messages and never calls the email provider in this mode.

    npm.cmd run build
    npx.cmd wrangler deploy

The existing deployment should serve /, /appointment, /staff/, /calendar
and the other clinic pages. Open /api/health to confirm D1 connectivity.
Sign into /staff/ with the existing admin token.

## 4. Test the workflow

1. Add a fictional dentist with a service and availability through Dental team.
2. Edit their profile, shifts and blocked dates. Save and refresh.
3. Submit an appointment using Demo Patient and demo@example.com (or a
   supported numbered fictional variation). Leave the phone field blank.
4. Approve, reschedule or cancel the request via Appointments.
5. Check Daily schedule and the existing interactive calendar.
6. Open Notifications. The queue should contain request and status changes.
7. Click Process due messages, then expand Message preview. State becomes
   previewed. Approved appointments within 24 hours queue a reminder once.
   Clinic times use Asia/Manila. Cron runs every 15 minutes.

## 5. Optional Resend test integration

Create a separate Resend sending API key at https://resend.com/api-keys.
Configure these Worker secrets using your existing Worker:

    npx.cmd wrangler secret put RESEND_API_KEY
    npx.cmd wrangler secret put NOTIFICATION_FROM
    npx.cmd wrangler secret put NOTIFICATION_TEST_TO

Use a sender allowed by your Resend account (for example its onboarding
sender for restricted development tests) and your verified/authorized
test inbox, or a Resend test address supported by your account. Every
message is directed exclusively to that destination, irrespective of
the fictional appointment email.

When ready for a controlled test, change NOTIFICATION_MODE in wrangler.jsonc
from preview to test and deploy. Make a new fictional appointment and
process due notifications. Verify the provider record and test inbox.
Accepted means Resend accepted the request; inbox delivery is a separate
event. The processor retries transient failures up to three attempts,
using a stable idempotency key. Permanent failures are shown in the staff
history for review. After your demonstration, use preview mode for the
public portfolio to avoid consuming real email quota.

For a paid clinic launch, verified sender/domain and recipient consent,
appropriate patient-data protection, individualized staff authentication and
authorization, abuse prevention, and clinical booking policies must be
configured and separately verified. The fictional demo gate remains intact.

## Verification

    node test-notifications.mjs
    node test-dentist-route.mjs
    npm.cmd run build

Both included tests run against in-memory SQLite fixtures and a stub email
provider; they do not modify your D1 instance or send email. The build passed
in the development workspace. Live deployment and provider delivery require
testing in your connected Cloudflare and Resend accounts.
