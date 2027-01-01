# Account consolidation

- Existing /account signs in and registers, then redirects to /settings (My account). No new account pages or email provider.
- Forgot password points to /support#account-recovery, which directs users to the existing Discord community for a private support ticket. Direct ticket channel URL and staff recovery mechanism are not confirmed. No password reset capability is implied; staff must verify ownership and use an authorized recovery procedure. Never request passwords or codes.
- My account uses the existing authenticated /api/public/whitelist/me endpoint. Application ownership remains unchanged. Explicitly applicant-facing feedback is stored as applicant.feedback in the existing staff_request_history table, separate from internal status.review notes. Never expose previous private notes. Empty published feedback clears the display. No schema migration.
- Staff portal includes separate feedback input. Review status, feedback and confirmed Discord role recording are saved in one D1 batch. Discord external role grant still precedes database writes, so external failure/reconciliation needs testing.
- Password changes now throttle failures and rotate sessions transactionally.
- Existing web request/appeal form retained for compatibility; no support inbox or records removed.

## Validation before deployment
Build website and typecheck Worker. Test with isolated accounts: register/login redirect, forgotten password path, no application, pending/in review/approved/denied/closed, retry on API failure, feedback saved/cleared, private notes never returned, other account cannot read feedback, sign-out, approved role status, password change and old session invalidation. Confirm actual Discord ticket route and authorized staff recovery process. Production preview currently not authorized to use production account API; do not broaden origins or use live account credentials for testing.
