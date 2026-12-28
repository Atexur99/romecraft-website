# RomeCraft — Cloudflare Discord Whitelisted bot deployment

## What this implementation does

The Cloudflare Worker `minecraft-data-api` contains a **Discord OAuth2 + HTTPS REST bot integration**. It does **not** run a 24/7 Discord Gateway bot process. Cloudflare Workers are suited to secure request/response REST actions: identify the applicant, receive a staff approval, and assign the exact existing Discord role.

- Discord guild ID: `922340724370997278`
- Existing `Whitelisted` role ID: `1173026294775152701`
- Existing Appy application bot: **unchanged**.
- Reused Discord application/bot: **Mercurius** (Client/Application ID: `1493469152797524018`). No new Discord app is needed.
- Existing DiscordSRV verification and role-gated admission: **unchanged**.
- Role assignment endpoint: `PUT /api/v10/guilds/922340724370997278/members/{verifiedUserId}/roles/1173026294775152701`.
- Only **approved whitelist applications with verified Discord identities** qualify for an automatic role grant.
- Approval, Discord grant success/failure, and manual retry are tracked separately; a failed Discord operation does **not** falsely claim game access.
- Discord user identity is obtained with OAuth2 `identify` scope; never ask for Microsoft or Discord passwords.
- Revocation/unbanning is not automated. Appy approvals continue functioning independently.

**Status:** The integration code is committed to GitHub. D1 migration, Mercurius credentials in Cloudflare, bot role permissions, and live role testing must be completed by the server owner. The integration is disabled until explicitly configured.

## Step 1: Configure your existing Mercurius Discord application

1. Visit https://discord.com/developers/applications and open your existing **Mercurius** application, Client ID `1493469152797524018`. **Do not create a new bot.**
2. Under **OAuth2**, ensure this redirect URI is registered exactly:
   `https://api.romecraft2.com/api/public/discord/callback`
3. Use Mercurius's **existing** OAuth2 Client Secret and Bot Token. Retrieve or reset credentials in the Developer Portal only as necessary; resetting the bot token may break other existing Mercurius functionality until its running service is updated. **Never send these secrets through chat or commit them to GitHub.**
4. Ensure Mercurius is installed in Discord guild `922340724370997278`. If it is not, invite it using the `bot` scope and **Manage Roles** permission; no Administrator permission is required.
5. Confirm Mercurius's bot role is **above Whitelisted** (`1173026294775152701`) in the server's role hierarchy and has **Manage Roles**.
6. Do not change Appy or DiscordSRV's existing setup. Mercurius can be used solely for HTTPS role assignments and OAuth2 identity here, with no new Gateway client or message-reading intents.

The Cloudflare Worker uses Mercurius via Discord's REST API. If Mercurius is already hosted elsewhere for another purpose, it can still be reused provided its bot token is managed consistently and its permissions are appropriate.

Discord documentation:
- https://docs.discord.com/developers/topics/oauth2
- https://docs.discord.com/developers/resources/guild#add-guild-member-role

## Step 2: Apply the D1 database migration

Cloudflare → Storage & Databases → D1 → `minecraft-player-data` → Console.

Run any **not-yet-applied earlier migrations first**:
- `worker/migrations/0002_staff_requests.sql` for the staff request inbox
- `worker/migrations/0003_staff_accounts.sql` for staff accounts

Then run:
- **`worker/migrations/0004_discord_integration.sql`**

Migration 0004 creates `discord_oauth_states`, `discord_applicant_sessions`, and adds Discord identity + role-result fields to `staff_requests`. This preserves existing player and application records.

Unlike `CREATE TABLE IF NOT EXISTS`, SQLite `ALTER TABLE ADD COLUMN` cannot be blindly rerun. Apply migration 0004 **once** and check tables/columns after running. Back up the production D1 database first.

## Step 3: Add Cloudflare Worker variables and secrets

Cloudflare → Workers & Pages → `minecraft-data-api` → Settings → Variables and Secrets.

| Type | Name | Value |
| --- | --- | --- |
| Text | `DISCORD_CLIENT_ID` | `1493469152797524018` (Mercurius) |
| Secret | `DISCORD_CLIENT_SECRET` | Discord OAuth2 Client Secret |
| Secret | `DISCORD_BOT_TOKEN` | Discord bot token |
| Text | `DISCORD_ROLE_ASSIGNMENT_ENABLED` | `false` for initial setup, later `true` |
| Text | `PUBLIC_REQUESTS_ENABLED` | `false` for initial setup, later `true` |

**Do not alter** `ADMIN_PASSWORD` or `GAME_SERVER_TOKEN`. Do **not** add bot or OAuth credentials to `wrangler.jsonc`, a GitHub commit, or an online issue.

The code uses fixed guild and role IDs; it cannot grant arbitrary server roles by editing browser input.

## Step 4: Test safely

1. Confirm the updated `minecraft-data-api` deployment is live and migrations 0002–0004 are installed.
2. Keep `PUBLIC_REQUESTS_ENABLED=false` and `DISCORD_ROLE_ASSIGNMENT_ENABLED=false` initially.
3. Visit `https://romecraft2.com/whitelist`. Use **Connect with Discord** and authorize Mercurius, then verify the page displays the correct Discord handle and numeric user ID. This works even while applications are disabled.
4. With **a test account that is already in your Discord server**, switch `PUBLIC_REQUESTS_ENABLED=true`. Submit a test whitelist application via the website.
5. In `https://panel.romecraft2.com`, find the test request. Confirm its verified Discord user ID is correct.
6. Still with role grants disabled, approve the application. The dashboard should show a **disabled** role-grant state instead of incorrectly claiming Discord access.
7. Set `DISCORD_ROLE_ASSIGNMENT_ENABLED=true` **only when ready to test**. In the approved test request, choose **Retry Whitelisted role assignment**. Confirm `granted` and inspect the actual `Whitelisted` role in Discord.
8. Test a separate account through DiscordSRV linking/role gate using your **existing** setup.
9. Verify another application that is denied does not get a role. Confirm ban appeals never cause an unban.
10. If anything behaves unexpectedly, set `DISCORD_ROLE_ASSIGNMENT_ENABLED=false` immediately; Appy and DiscordSRV are unaffected.

## Failure and security handling

- **Missing Discord ID:** The application cannot be assigned a role; it needs verified OAuth identity. Existing older applications remain reviewable, but cannot receive a website bot grant without reapplying through OAuth.
- **Missing guild membership (404):** The applicant must join your Discord before granting the role. They can then retry via staff.
- **Forbidden (403):** Check `Manage Roles` and bot role ordering above `Whitelisted`.
- **Rate limiting (429):** The staff portal records failure; retry later.
- **Off switch:** Setting `DISCORD_ROLE_ASSIGNMENT_ENABLED=false` stops all automatic and retry role grants.
- **Safe legacy behavior:** Appy continues to grant Whitelisted for applications approved through Appy.
- **Approval is not a Microsoft login:** The player must still authenticate to Minecraft Java Edition and complete the existing DiscordSRV link-to-join code flow.

The OAuth state is single-use and checked against a short-lived cookie; authenticated Discord applicant sessions are server-side in D1 with HTTP-only secure cookies. OAuth access tokens are **not persisted**. Application data includes the verified Discord ID and username. Staff Portal remains the only place that can approve applications or retry role changes.

## Important follow-ups for production hardening

- Implement Cloudflare Turnstile on public forms and appropriate anti-abuse controls.
- Consider separate player-facing application status and an audit-friendly means of notifying accepted applicants.
- Evaluate race-safe assignment jobs/outbox if approval volume grows significantly.
- Provide access-revocation controls with explicit owner approval after reviewing any existing Appy workflows.
