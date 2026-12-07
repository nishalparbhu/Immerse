# First pilot

## Preserve the existing deployment boundary

The reference release runs Jellyfin in Docker and uses internal Dispatcharr feeds. Its server plugin mounts a Jellyfin Web entry and makes Guide API requests through a host-side Unix socket. The existing player and caption handling also include browser and Jellyfin integration. Immerse should have its own Jellyfin label and pilot entry. Its first playback integration should launch the existing player and preserve its arguments and return path.

```mermaid
flowchart LR
  Lab[New Search and Details] --> Handoff[Playback handoff]
  Lab --> Plugin[Jellyfin Web plugin entry and Guide API]
  Handoff --> Player[Existing player and captions]
  Plugin --> Guide[Existing Guide service]
  Player --> Jellyfin[Existing Jellyfin playback]
  Guide --> Dispatcharr[Configured Dispatcharr feeds]
```

The diagram is the target boundary. This branch adds the handoff module and its verifier. The entry point, API and player connections still need an isolated integration run. Pin a known-good reference build and the source required to reproduce it. Use an independently configured Jellyfin test instance and fixture media. Keep the original host outside this installation.

Public release requires a clean installer and an explicit compatibility matrix for Jellyfin server builds and clients that load the Web UI. Check browsers, remote navigation and at least one actual target TV separately. Native TV apps need their own compatibility determination. Publish a minimum set of redistributable files, with ownership and license checked, and configurable upstream connections.

## First formal check

- Let A and B be two fresh Watch attempts. Back clears the active attempt. A request may complete successfully, fail, repeat a callback, or arrive late. Current success and failure commit only while the owning request is opening.
- A superseded request cannot replace newer state. An arrival after Back cannot reopen playback. A repeated completion cannot change a terminal state. Retrying the same selection creates a distinct attempt.
- `npm run verify` explores the abstract state graph, checks behaviours of the actual handoff module, and replays all legal histories of up to six actions under the two-attempt model. It also injects a stale callback defect to demonstrate that the check fails on that behaviour.
- This covers browser-side intent only. It cannot establish whether the existing tuner released its resources, the stream started, real captions rendered, or a TV key event reached the browser. Check those in the signed test Jellyfin and on the chosen TV. A future lease model should be driven by observed integration events and explicit resource assumptions.

## Verification-led development

Write down what a user, a caller or an operator should be able to observe before implementation. Give the agent a fast local feedback loop. Use model checking for event ordering, contract tests for backend boundaries, browser journeys for composed behaviour and physical devices for platform-specific input and playback. Add a check when it protects a distinct failure mode or design constraint. In review, spot-check that the assertions fail on a plausible defect and still pass after a behaviour-preserving refactor. Grow the suite from feature risks and regressions rather than a target test count.

## What the pilot should measure

1. Freeze the same Effect UI version, model, harness, requirements and starting commit for the comparison. Run matched tasks with the usual workflow and with the spec and evidence workflow. Evaluate both with the same independently written acceptance suite. For UI work, compare the versions blind where possible.
2. Track elapsed and active time, token usage where the harness exposes it, review rounds, failed checks, and bugs found before and after review. Record verifier and tooling setup costs separately from per-task costs. A subscription makes the incremental billed cost a separate question from token usage.
3. Use six small visual directions on the same Search → Details task, picked from behaviour and device requirements. Turn the selected direction into a component gallery and executable shared conventions before implementing the screens. Preserve the first drafts, reviewed results and approved design decisions.
4. Start with manual merges. Use merge-risk as a review checklist. Introduce automatic merges only for an explicit, small allowlist with required checks on the commit to be merged. An agent's risk summary can escalate a change to review. Changes to the gates themselves require human review. Merge and deployment approval are separate.
5. Use local execution for isolated Jellyfin and real-device review, and GitHub CI for repeatable synthetic checks. Consider a gateway when cross-harness tool setup is actually slowing work. Give each pilot runner only the connections it needs.
