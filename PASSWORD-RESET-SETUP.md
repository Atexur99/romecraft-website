# RomeCraft II password recovery

## Enable in Cloudflare (no local CLI required)

1. In Resend, verify a dedicated sending subdomain such as mail.romecraft2.com. Copy its generated DNS records into Cloudflare DNS. Disable open and click tracking for reset mail so the link is not rewritten. Create a sending-only API key restricted to that domain.
2. In D1 minecraft-player-data, apply worker/migrations/0009_password_resets.sql after the earlier account migrations. Back up first. This is additive and does not modify existing accounts.
3. Deploy the updated minecraft-data-api Worker and website. In Cloudflare Worker Settings → Variables and Secrets, add RESEND_API_KEY as a Secret, PASSWORD_RESET_FROM as a variable (RomeCraft II <accounts@mail.romecraft2.com>), and PASSWORD_RESET_ENABLED as a variable set to true only after DNS verification and migration. Never commit the key.
4. Test using a disposable ordinary player account and an inbox you control. Do not use the owner or other real players. The reserved Atexur website identity remains under its separate authenticated owner recovery procedure.

## Security and limitations

The existing /account page supports mode=forgot and mode=reset. Reset requests return a generic response; mail is sent via the Worker execution context after response, with per-IP and per-email atomic limits. Only token hashes are stored, one per account; 30-minute expiry; the token travels in the URL fragment and is removed from the address bar by the page script. Password reset is POST-only and conditional on the current credential salt. Atomic D1 batch updates the password, revokes sessions, and removes the token. Changing the password through normal settings invalidates older tokens through the salt check. No automatic login. Existing Discord links, application data and account IDs are unchanged.

Existing emails were not previously ownership-verified. Email recovery treats control of the recorded mailbox as proof; an incorrectly recorded or reassigned mailbox is a risk. Review linked-account email ownership and consider authenticated email verification before broad activation. Users with no email, the reserved owner, or inaccessible mail must use the existing authorized support path; do not let staff request passwords or reset links. No automatic staff recovery or email verification is introduced. Resend receives recipient address and reset link for delivery; disable tracking and restrict access to provider logs. No secrets or raw tokens are logged by the Worker. Mail failures are logged only as sanitized event/status and users receive the generic response. The flag disables new issuance; previously issued valid links remain redeemable until expiry.

## Test matrix

Build Astro, typecheck Worker, test email delivery and nonexisting-address indistinguishability, expiry, one-time use, concurrent redemption, replacement link invalidation, wrong passwords, request/redeem throttles, provider failure, existing sessions invalidated, no change to Discord/application links, reserved owner excluded, direct link while logged in, missing token, disabled feature, and support fallback. Run on isolated data before broad activation. No production email has been sent by this change.
