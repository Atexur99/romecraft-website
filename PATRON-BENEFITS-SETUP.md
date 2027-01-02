# Patron benefits setup

The page /patron-benefits is accessible through Account Settings → Patreon verification → View Patron Benefits. The catalog is public; code retrieval is authenticated and server-side. No additional public navigation item is added.

## Activation (after partner approval)
1. Confirm the 20% offer, product restrictions, expiration, permitted usage, and whether individually issued codes are single-use. Obtain partner permission for promotional assets before adding them. This draft uses text branding, not their official logo.
2. Confirm Patreon verification works in production and migration 0011 has been applied.
3. Back up D1 and apply migration 0012 on minecraft-player-data.
4. Obtain valid individual codes from the partner storefront; import them privately via D1, never via GitHub, static assets or a public endpoint. Each row has offer_id = 'rome-is-the-light-20', a partner-issued code and no account_id or claimed_at. Do not invent codes. No real codes are included here.
5. Deploy website and API, test membership and claim flows, then set PATRON_PARTNER_BENEFITS_ENABLED=true in minecraft-data-api. Absent or false keeps redemption disabled.
6. Set/confirm final public offer terms before enabling. Store redemption and revocation remain controlled by the partner.

## Rules
- Only the authenticated account with a successful paid Patreon verification from the preceding 10 minutes may retrieve or claim a code. Verification is a recent snapshot, not live subscription synchronization; reverify when stale.
- One allocation per website account for this offer; repeat claims return its assigned code. Allocated codes are not recycled. No proof of store redemption is tracked.
- The backend checks the feature flag, same-origin POST, membership freshness, and unique assignment. No codes are included in page HTML or GET responses.
- The partner should enforce single-use and expiry at checkout if required. Turning the site flag off does not revoke already revealed codes. If a website account is deleted or merged, staff must reconcile its code with the partner before allowing a replacement. No automated storefront API or code generation is implemented.
- Do not store or transmit customer emails to the partner. No new data is publicly disclosed.

## Review checklist
- Logged-out visitor can view offer but cannot claim; logged-in free/unlinked/stale patron cannot claim.
- Feature disabled, missing schema, exhausted inventory, and partner-disabled code fail closed.
- A recently verified paid member gets a single assigned code; repeated/concurrent requests do not allocate duplicates; second account cannot see the first account's code.
- Confirm the actual partner code at its checkout and verify final terms.
- Confirm page renders on mobile and desktop and existing settings still work.
