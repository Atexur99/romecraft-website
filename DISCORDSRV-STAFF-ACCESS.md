# RomeCraft — DiscordSRV whitelist and staff authorization design

## Confirmed Discord integration details (provided by the RomeCraft owner)

- Existing application-management bot: **Appy**. Appy currently grants the role on its own approvals.
- Existing Discord app/bot to reuse for the website integration: **Mercurius**; Client ID `1493469152797524018`.
- Guild ID: `922340724370997278`
- Required `Whitelisted` role ID: `1173026294775152701`
- DiscordSRV is **already configured and enforcing** the Whitelisted role before gameplay; do not alter or reinitialize its linking configuration.
- A publicly documented external Appy approval API has **not been verified**. Don't assume the Cloudflare website can trigger Appy's proprietary approval workflow.
- Recommended approach: keep Appy working for existing Discord-side applications; reuse **Mercurius** for Discord OAuth identity verification and explicit website-approved role grants, provided it has Manage Roles and its role is higher than Whitelisted.
- Discord Application/Client ID is confirmed: `1493469152797524018`. Mercurius's Client Secret and bot token are **not configured in Cloudflare yet** and must be entered directly as Worker secrets, never committed or posted in chat.
- The Cloudflare website must bind applications to verified Discord user IDs before granting the role; typed usernames are not sufficient.
- Prevent double-handling of applicants approved in Appy and the website by distinguishing submission source and checking existing role membership.
- Current stage: website OAuth and role-assignment code is committed but **not activated**; migration 0004, Cloudflare secrets, and a controlled test remain outstanding.

## Goals
- An approved whitelist application becomes a Discord permission **only after the applicant's Discord identity has been verified**.
- DiscordSRV's **link-to-join** checks the player's Minecraft UUID ↔ Discord user link, Discord guild membership, and approved role.
- Only approved, linked players can enter the Paper server. Staff can revoke the Discord role to suspend future access without needing a command bridge.
- The owner creates each staff account in the Staff Portal. Nobody can self-register, give themselves Owner, or create staff accounts except the owner.

## Staff account release

Added a third additive database migration: [worker/migrations/0003_staff_accounts.sql](worker/migrations/0003_staff_accounts.sql). Apply it **after** 0002. It creates `staff_accounts`, `staff_sessions`, and `staff_account_audit`.

When migration 0003 has been run and the updated Worker has deployed:

1. Sign in at `https://panel.romecraft2.com` with the current Owner `ADMIN_PASSWORD`, leaving the **staff username blank**.
2. Open **Manage Staff**, create a new staff username and strong password (14+ characters), and assign a role.
3. Send the initial password through a private trusted channel, not Discord public chat or the website.
4. The staff member signs in with **both their new username and password**.
5. You can change roles, reset passwords, disable accounts; existing staff sessions are revoked when these are changed.

### Website permission matrix

| Level | Staff accounts | Whitelist/appeals/reports | Support requests | Player directory | Player field editing |
| --- | --- | --- | --- | --- | --- |
| Owner (existing ADMIN_PASSWORD) | Create / update | All | All | View | Edit |
| Administrator | No | Review, approve, deny | Full | View | Edit |
| Moderator | No | Review, approve, deny | Full | View only | No |
| Helper | No | No | View / mark in review / close | No | No |

Reviews record the staff username (Owner uses `Owner`). The system currently uses passwords; **MFA/Cloudflare Access should be added before onboarding a large staff team.** Existing Owner sessions remain supported.

## Planned DiscordSRV account-linking and whitelist automation (NOT YET ACTIVE)

DiscordSRV provides a `plugins/DiscordSRV/linking.yml` module (`Enabled: true`) that can require a user to link their Discord and Minecraft accounts at connection time. It shows a code in the disconnect message; player DMs the DiscordSRV bot the code to complete the link. It can also require an approved role.

See:
- https://docs.discordsrv.com/installation/link-to-join-setup/
- https://docs.discordsrv.com/linking/

### The intended verified approval sequence

1. Applicant authenticates with **Discord OAuth2** on the website before submitting. Save their verified numeric Discord user ID, not a manually typed handle.
2. They provide their Minecraft Java Edition username. This is **not** proof that they own that game account. Minecraft verification occurs later when the player joins with their authenticated Java profile and completes DiscordSRV linking.
3. Owner/Moderator approves the application. Staff Portal audit records who approved it, when and why.
4. A secure server-side bot integration, holding a **Discord bot token in Cloudflare secrets**, adds the **Approved / Whitelisted** Discord role to the **verified Discord user ID**. It must check the user is in the intended guild and the role is an approved exact ID. Failed role assignments remain pending for staff to retry; no success is shown until Discord confirms.
5. Applicant connects to Minecraft. DiscordSRV's Link-to-Join gives a verification code on kick; applicant DMs the code to the DiscordSRV bot. After linking, the plugin checks the required Discord role and allows entry.
6. Staff can revoke access by removing the approved role and/or banning a player in their regular server moderation process. A website decision must never automatically unban a player.

### Safety and operational constraints

- **Do not enable DiscordSRV Link-to-Join before testing it** with an owner or test account: incorrect role/guild IDs can lock legitimate players out.
- Do not combine a vanilla whitelist that blocks the initial code-issuing login with DiscordSRV Link-to-Join without testing the login event behavior. Decide whether DiscordSRV's role gate is the primary access gate or whether the vanilla whitelist must be synchronized separately.
- Do not sync the approved access role from default Minecraft/LuckPerms groups without checking direction: otherwise an unrelated game group could grant access inadvertently.
- The Discord bot's highest role must be above the approved role in Discord's hierarchy. Restrict permissions to the minimum needed to assign roles; never expose bot tokens in GitHub or browser code.
- Require a Discord OAuth login to bind a verified applicant Discord ID; an arbitrary name or Minecraft username alone is not enough.
- Use Java Edition's authenticated in-game UUID for ownership verification. The player's Microsoft password or OAuth token is neither needed nor requested.
- No one-time link code should be stored in public logs, website pages, or analytics.
- Future integrations must store role-assignment status/error separately from application approval so staff can distinguish **approved** from **actually granted access**.
- The staff account system and 0003 migration do **not** enable the Discord integration automatically.

### Missing configuration before Discord automation can be wired

- Confirm DiscordSRV is installed on HeavyNode and its plugin version.
- Identify Discord **server/guild ID** and exact **Approved** role ID (nonsecret numeric identifiers).
- Confirm DiscordSRV has already been connected to a Discord bot and that the bot has sufficient scoped role-management permission. **Do not share bot tokens in chat.**
- Choose how Discord OAuth will be registered for `romecraft2.com` and `api.romecraft2.com`.
- Complete an end-to-end owner/test-account linking rehearsal without shutting out current players.

## D1 migration order

- `0001_initial.sql`: existing player tables
- `0002_staff_requests.sql`: request inbox
- `0003_staff_accounts.sql`: individual staff logins

All migrations use `CREATE TABLE IF NOT EXISTS`, but back up your production D1 before altering it.

## Validation checklist

- [ ] Run 0002 and 0003 in production D1.
- [ ] Existing Owner login still works.
- [ ] Owner can create a Helper account; Helper sees only support requests.
- [ ] Owner can create a Moderator account; Moderator can review whitelist applications but cannot edit player fields.
- [ ] Owner can disable an account and existing sessions are revoked.
- [ ] Log and confirm review history contains the correct staff username.
- [ ] Confirm DiscordSRV is installed and version verified.
- [ ] Configure and test Link-to-Join and the required role.
- [ ] Add verified Discord OAuth and role-assignment bot integration before enabling automatic role grants.

