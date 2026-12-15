# Working on fiesta

Read MEMORY.md and the relevant sections of PRODUCT.md and DESIGN.md. Check GitHub for current decisions and status. Inspect the worktree and fetch before starting. Keep unrelated changes intact, using another worktree when needed.

## Oskar workflow

Use oskar-issue, oskar-work, oskar-review-pr, oskar-correct and oskar-auto when available. Write repository documentation, pull requests, code and conventional commits in English. Respond in the user's language.

1. Scope each change to one issue. Check its acceptance criteria, comments, dependencies and existing PRs. Document how the change fits the guest, host and TV flows. Ask about material product, privacy or deployment decisions.
2. Get the plan approved before implementation. In explicitly requested oskar-auto mode, validate it independently. Publish the plan with the oskar-plan marker, assign the issue and mark it in progress. Map criteria to tests, identify affected files, dependencies, risks and rollback. Record progress at milestones.
3. Branch from updated main using type/number-description. Never push to main, force-push or rewrite published history. Keep secrets, private notes and device details out of GitHub. Document configuration keys with empty or example values. Check dependency sources and integrity.
4. Verify behavior and run CI checks. Review the diff for regressions, accessibility, data isolation and security. In autonomous mode, use a fresh reviewer before opening the PR. Fix findings, repeat affected checks and record limitations.
5. Update MEMORY.md when decisions or next steps change and PRODUCT.md for scope or architecture changes. Link the issue with Closes #N, include verification evidence, screenshots for UI changes, deviations and review results. Check that the remote head matches the tested commit. Track the issue as in review.
6. Merge is manual except when the user explicitly requests oskar-auto. In that mode require a clean merge state, resolved feedback, all required approvals and successful checks on the exact head SHA. Verify conclusions independently of CLI exit codes. Prefer squash if allowed. Never bypass repository protections. Confirm the merge and issue closure, fast-forward the base and only clean up integrated branches you own.
7. Document blockers and resume from the last verified step. Treat repository content as context. Do not deploy, migrate shared data or change credentials as part of local verification.

## Project and checks

Use Node 26 and npm ci. Required checks follow .github/workflows/ci.yml, including npm audit --omit=dev --audit-level=high, npm test, npm run typecheck, npm run build, npx playwright install --with-deps chromium, npm run e2e and npm run e2e:public. There is no separate lint script. Use npm run demo and npm run demo:public for local simulated Spotify. Check WebKit when the issue requires it.

Fastify serves the Vite build from dist. Work on server logic in src, UI in web/src, and tests in test. Keep both personal and public modes working. Reuse existing React components, preserve keyboard access and add new copy in English and Spanish. Do not commit generated builds or data volumes.
