# Patreon membership verification

This PR extends the merged Patreon OAuth foundation (PR 46). It does not implement partner discount claims (PR 54), public benefactor inscriptions, Discord role grants or cosmetic fulfillment.

## Cloudflare setup

In Patreon developer portal, create or use a V2 client owned by the RomeCraft II creator. Register the exact redirect URI:
https://api.romecraft2.com/api/public/patreon/callback

Configure minecraft-data-api runtime variables:
- PATREON_CLIENT_ID (text)
- PATREON_CLIENT_SECRET (encrypted secret)
- PATREON_CAMPAIGN_ID (text; actual campaign ID, not vanity or collection ID)
- PATREON_CREATOR_ACCESS_TOKEN (encrypted secret; creator token with campaigns.members access)
- PATREON_VERIFICATION_ENABLED (text; leave false until testing)

Do not commit or paste secrets into issue threads, source code or logs. Creator tokens can expire or be revoked; replace expired tokens securely via the dashboard. Automatic creator token rotation is not included. A production service should implement secure refresh-token handling or an operational rotation procedure before relying on it long term.

Back up minecraft-player-data and apply 0011 (if not already applied), then 0013. Migration 0012 is reserved for the unrelated partner-benefits draft. Deploy API and website, enable the feature, test a real paid account and a free account. Disable if validation fails. Existing OAuth identity links are preserved but their old snapshots are treated as stale until synced.

## Verification and privacy
OAuth requests only identity. The backend looks up the verified Patreon user ID in the creator's campaign membership list and reads actual entitled tier IDs and titles, not guessed tiers based on payment amounts. Membership records include campaign lifetime support cents and the most recent pledge relationship start, privately; these do not establish lifetime reward eligibility and are not shown publicly. Free, trial, gifted, declined, former or unconfirmed membership does not grant paid benefits under the conservative initial policy. Hidden/unavailable Patreon identity cannot be matched automatically. No other campaign memberships, patron emails or patron access/refresh tokens are stored.

The Worker already runs every 15 minutes. It refreshes linked accounts from the campaign, following pagination and refusing incomplete results. If a call fails, it retains the last successful snapshot; after one hour the public account endpoint stops affirming paid entitlement until a new check succeeds. Cancellation and payment changes are not instantaneous; sensitive benefit claims will need their own freshness policy. A user can reverify manually. No Patreon token values or member responses are logged by the new code.

## Required checks before enabling
- Run Astro build and Worker dry run.
- Verify OAuth state expiry/replay and duplicate links.
- Verify creator campaign scope, pagination, hidden user data, actual paid/free/trial/gifted/declined/former membership response shapes and tier IDs. Check explicit false/null fields from real Patreon responses; adjust conservative eligibility rules only after testing.
- Simulate membership change and stale snapshot; confirm existing login and Discord verification are unaffected.
- Confirm missing or expired creator token does not grant access.
- Check 0013 against a migrated copy of the real schema; verify 0012 can be applied independently later.
- Review private historical data retention and implement deletion/disconnect and reward policy before extending the register.

Official API reference: https://docs.patreon.com/
