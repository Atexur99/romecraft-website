# RomeCraft Staff Portal — Setup and operational checklist

## What was added

- The public website footer has a **Staff Login** link pointing to `https://panel.romecraft2.com/`.
- The Staff Portal has tabs for **Applications & requests**, **Player directory** (role-dependent), and **Manage Staff** (Owner only).
- Staff can search, filter, view and review incoming whitelist applications, ban appeals, reports and support requests.
- Review status options are **pending**, **in review**, **approved**, **denied**, and **closed**.
- Staff-only notes and review history are stored in D1. There are no automatic public status checks or messages yet.
- The player directory still supports LuckPerms group filters, alphabetical sorting, and date sorting.

## Required one-time D1 migration

**Do not replace or rerun the old initial database setup**. Keep all existing player data. After migration 0002, also execute [worker/migrations/0003_staff_accounts.sql](worker/migrations/0003_staff_accounts.sql) to enable individual staff accounts, sessions and owner management.

1. Open Cloudflare dashboard → Storage & Databases → D1 → `minecraft-player-data` → Console.
2. Open [worker/migrations/0002_staff_requests.sql](worker/migrations/0002_staff_requests.sql) in GitHub.
3. Copy its contents into the D1 Console, execute once, and verify these additional tables exist:
   - `staff_requests`
   - `staff_request_history`
   - `public_request_limits`
4. Confirm the existing player tables remain intact.
5. Open `https://panel.romecraft2.com/` → **Staff Login**. Leave the staff username **blank** and use the existing `ADMIN_PASSWORD` for Owner login.
6. In the portal, choose **Applications & requests** and check that the default Pending inbox loads without an error.

The API can deploy before the migration, but the request inbox will return an error until 0002 has been run, and individual staff login / owner staff management will be unavailable until 0003 has been run.

## Enabling public website submissions

Public submission is **disabled by default** to avoid accidentally opening unreviewed forms. When the database migration and staff review workflow are confirmed:

1. Open Cloudflare → Workers & Pages → `minecraft-data-api` → Settings → Variables and Secrets.
2. Add a **runtime text variable**, not a build variable:
   - Name: `PUBLIC_REQUESTS_ENABLED`
   - Value: `true`
3. Save/deploy as prompted. Do not change your existing `ADMIN_PASSWORD` or `GAME_SERVER_TOKEN`.
4. Visit `https://romecraft2.com/whitelist` or `https://romecraft2.com/requests`. The submit controls should become enabled.
5. Submit a **test** application from the website, then verify the inbox at `https://panel.romecraft2.com/`.
6. Record and verify a review status and internal note.

To stop accepting new public requests at any time, set `PUBLIC_REQUESTS_ENABLED` to `false` or remove the variable. Existing requests remain saved.

## Important boundaries

- **Approve/Deny only records a moderation decision**. It does **not** add players to the Minecraft whitelist, remove bans, or grant LuckPerms ranks. Staff must verify the account and carry out those changes through their established Minecraft server moderation process.
- Staff login still uses **one shared administrator password**. Do **not** distribute that password to multiple volunteer moderators. A future release should add individual staff accounts, role-based authorization, individual audit identity, and ideally 2FA/Cloudflare Access before wider delegation.
- The public request forms only collect Minecraft username and the text a player voluntarily enters. They discourage personal information. All moderation decisions and private notes remain restricted to the authenticated portal.
- Public submissions require the allowed `romecraft2.com` browser origin and have a limit of three submissions per connection per day. These controls help with casual abuse but are **not a substitute** for a real bot challenge / Turnstile, content moderation, or incident procedures.
- Players are **not** automatically notified when staff decide a request, and the forms do not offer a public tracking link yet.
- API and portal are one Worker deployment; public website is a separate Astro deployment. No changes are needed to the installed Minecraft Paper plugin for these staff inbox features.

## Test checklist

- [ ] New D1 tables exist.
- [ ] Staff Login opens the authenticated portal.
- [ ] Previous player directory and filters still work.
- [ ] Public request status says submissions are disabled until explicitly enabled.
- [ ] Turning the flag on enables forms on the public website.
- [ ] Submitted whitelist application appears in Pending.
- [ ] Filtering by whitelist / ban appeal works.
- [ ] Reviewing a request updates status and preserves an audit history entry.
- [ ] Staff notes are visible only in the authenticated portal.
- [ ] Owner can create, disable and change roles of staff accounts after migration 0003.
- [ ] Helper is restricted to support requests and Moderator cannot edit player fields.
- [ ] Approving a request does not claim to automatically change Minecraft access.
