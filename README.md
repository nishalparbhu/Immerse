# Immerse

A fresh Jellyfin Web frontend built with Effect UI, and a pilot for verification-led development with AI. Start with an unthemed Search → Details → Watch → Back flow. Jellyfin, Dispatcharr, the existing Guide service, and the existing player provide the capabilities behind that flow. The new Jellyfin entry will be labelled **Immerse**.

The first milestone uses synthetic media and a separate Jellyfin test instance. A public installable release follows a clean install on supported Jellyfin versions and a provenance review. The current installation remains the reference deployment.

## Development

Use Node 24 and Git. Run `npm ci --ignore-scripts`, `npx playwright install chromium` and `npm run build`. Use one worktree per task. In Codex, select the Immerse environment and start from `codex/immerse-development` while its PR is open. The terminal equivalent is `npm run task -- short-name` from that clean branch.

| Point | Command or trigger | Result |
| --- | --- | --- |
| Edits | Trusted Codex hooks or `npm run verify` | Fast feedback |
| Handoff | Stop hook or `npm run verify:handoff` before committing | Changed behaviour checks and evidence |
| Local history | `npm run lab` | [Workflow Lab](http://127.0.0.1:43266/tasks) |
| Publication | `npm run publish:task` on a clean, reviewed task branch | Verify against the development base and push the task branch |
| Review | Open a draft PR against the same base | GitHub Actions runs `npm run verify:ci` and attaches a report for that commit |

After integration use `npm run publish:task -- main`. Review hooks for each new trusted checkout. Local results cannot approve a merge. Live services and physical devices require independent checks.
