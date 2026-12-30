# CI efficiency policy — RomeCraft II

## Audit snapshot (2026-12-30)

Across the four accessible repositories, the website monorepo accounted for 340 recorded workflow runs. The most recent 50 contained eight same-workflow/same-head-SHA groups with both push and pull_request events (eight redundant runs, 16% of the sample). This is a sampled count, not a projected invoice. The repository is public; standard hosted runner compute is normally free, so fewer runs may reduce queueing and resource usage without reducing metered charges. Cloudflare builds are separate.

The repository's 54 unexpired artifacts totaled about 1.1 MB at audit time. Preserve JAR downloads and existing retention; no artifact deletion. Mercurius's manually confirmed, serialized production Tabularium migration is not a CI duplicate. Knowledge and Typewriter had no workflows on main. The open Atlas PR contains its own build workflow and is handled separately.

## Validation policy

- For website, API and Paper plugin CI, run automatically on relevant pull-request changes and pushes to main. Do not run the same checks automatically on ordinary feature-branch pushes. Release-tag push and manual dispatch support are retained.
- Keep the existing per-component path filters, validation steps and artifact names. Explicit manual dispatch can still validate a branch before a PR exists.
- Cancel obsolete in-progress/queued validation for the same pull request and workflow. Do not cancel main, tag or manually dispatched builds merely because another run starts; their concurrency groups are unique to the run.
- Use explicit maximum durations (15 minutes for website/API, 20 for Paper), to bound accidental runaway CI. Increase only if legitimate builds time out.
- The Worker has a committed package-lock.json. Use npm ci and cache npm downloads keyed to that lockfile; dependency updates must include the updated lockfile in the same PR. Keep TypeScript and Wrangler dry-run validation.
- The lockfile generator is now a manual main-only recovery tool, not an automatic post-merge job. It retains its explicit direct-main commit behavior, so use it only for intentional repair; prefer committing a matching lockfile in a dependency-update PR. After a repair, manually run API validation if necessary (a GITHUB_TOKEN push may not trigger other workflows).
- Preserve production deployments, migration safety gates, schedules and artifact retention. Do not apply automatic cancellation to production migrations.
- Existing feature branches can retain old workflow definitions until they incorporate this change.

## Verification

Review Actions syntax, then confirm one CI run per relevant PR update, one per relevant main push, and manual dispatch and artifact delivery where needed. GitHub-hosted runner availability and current billing restrictions may delay validation. Compare actual Actions usage next month rather than attributing all billing to these jobs.
