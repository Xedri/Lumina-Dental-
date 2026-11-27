# Lumina Dental Studio staff workspace

This update installs into the existing React/Vite + Cloudflare Worker project with its multi-dentist D1 tables. The staff workspace is available at `/staff/` and from the public footer. Use fictional appointments in this demo.

## File actions

| Action | Project path | Purpose |
| --- | --- | --- |
| Replace whole file | worker.js | Adds dentist writes behind the existing demo flag, origin check and administrator authentication. |
| Replace whole file | src/main.jsx | Adds Staff workspace to the footer. |
| Add | dentist-management.js | Validates and saves profiles, services, weekly shifts and dates off. |
| Add | dentist-management.sql | One-time migration for edit conflict detection. |
| Add | public/staff/index.html | Staff dashboard entry page. |
| Add | public/staff/workspace.css | Responsive staff styles. |
| Add | public/staff/workspace.js | Directory, appointment review and daily schedule. |

**Append-only files:** none. Copy the listed source files into the matching folders of your current project. Keep your booking-rules.js, public-worker.js, public assets, AppointmentForm.jsx, stylesheet, package files, and Wrangler configuration alongside them.

## Try locally first

1. Use a copy of the current project. Its local D1 database must already contain the multi-dentist schema. If you have only configured remote D1, initialize a local demo database from your original migrations first.
2. From the project root, apply the new migration **once per database**:
   ```sh
   npx wrangler d1 execute lumina-dental-db --local --file=./dentist-management.sql
   ```
3. Use your existing local ADMIN_TOKEN secret in .dev.vars (64 lowercase hex characters). For a fresh development token, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and save it locally as `ADMIN_TOKEN=your_generated_value`. The supplied Worker expects DEMO_BOOKING to be set to the string "true".
4. With the project's dependencies installed, run:
   ```sh
   npm run build
   npx wrangler dev
   ```
5. Open the address printed by Wrangler and visit `/staff/`. Sign in with the local token. The token stays in page memory and a reload signs you out.

## Verify your own database

Create a fictional dentist with one service and a weekly shift. Open the public appointment form and choose that service, dentist and a future matching weekday. Send a fictional request and approve it from **Appointments**. Open **Daily schedule** for that date. Try blocking that date on the dentist profile. The save should be rejected while the upcoming request is active. Reassign or resolve the request before changing availability. Review your original 12 booking checks here as well.

Staff may deactivate and reactivate dentists. Existing appointments retain their dentist references. The directory hides the protected legacy placeholder. Daily schedule includes unassigned and historical records. Appointment statistics cover all records while the list uses the existing API limit of 500. Clinic dates and appointment times use Asia/Manila.

## Existing Cloudflare deployment

After local verification and a backup of your current demo database, apply the same migration once to the intended remote D1 database using `--remote` in place of `--local`. Build and deploy the Worker and its assets together using your existing deployment workflow and secret. Plain static hosting does not run the booking or staff APIs.

## Validation scope

The update was exercised against a local SQLite fixture modeled on the uploaded Worker queries. Sixteen Worker and database assertions passed, covering authorization, same-origin writes, creation, version conflicts, invalid shifts, booking conflict rollback, daily schedule, approval, completion and deactivation. Chrome fixture tests covered sign-in, editing controls, layout overflow, schedule and appointment navigation, and sign-out. The live Cloudflare database and the project's original 12 tests were unavailable for this run.

