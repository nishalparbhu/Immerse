# Immerse

- Treat Jellyfin, Dispatcharr, the Guide service and the existing player as read-only upstream dependencies. Use synthetic data in shared evidence. Keep telemetry opt-in and redacted.
- Define observable acceptance criteria before implementation. Run `npm run verify` and use pstack [no-comments](https://github.com/cursor/plugins/blob/ab87fbc2134ca71833bfb23e44ac4cb398960053/pstack/skills/no-comments/SKILL.md) on changed code before handoff. Use [no-prose](https://github.com/backnotprop/pstack/blob/bbbb41f4b3545c444bbe0ffb6d67b2129af06c76/skills/no-prose/SKILL.md) when instructions change and [correct](https://github.com/backnotprop/pstack/blob/bbbb41f4b3545c444bbe0ffb6d67b2129af06c76/skills/correct/SKILL.md) for repeated mistakes.
- Require human review for install, release, authentication, integration, playback contracts, Effect UI upgrades, and verification or merge policy changes. Report browser and physical-device evidence separately.
