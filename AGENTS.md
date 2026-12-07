# Immerse

- Treat the reference deployment, Jellyfin, Dispatcharr, the Guide service and the existing player as upstream dependencies. Keep them outside the edit scope. Reference source files or a pinned artifact when you need to establish a contract.
- Use Effect UI for the frontend. Keep state transitions checkable and side effects at the application boundary. Keep the library version pinned and verify browser and target-device compatibility before upgrading.
- Keep behaviour requirements, design choices and project skill selections here. Use behaviour and device requirements as design inputs. Create original explorations before proposing a shared theme.
- Define acceptance criteria and invariants before implementation. Every added test should trace to an observable outcome, public contract, or meaningful engineering constraint. Cover distinct failure modes at the least expensive layer that can observe them. Review tests for weak assertions, redundant coverage, and implementation coupling. Use a representative negative control when it adds evidence.
- Use synthetic fixtures for local and GitHub CI evidence. Report browser and physical-device results separately. Treat install, release, authentication, integrations, playback contracts and changes to verification or merge policy as human-review changes.
- Keep task-run telemetry opt-in and redacted. Distinguish observed time, tokens and spend from estimates and missing data.
