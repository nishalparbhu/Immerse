# First pilot

## Preserve the existing deployment boundary

The reference plugin reaches the Guide service through a host-side Unix socket. Give Immerse its own Jellyfin Web entry and preserve the existing player's launch and return contracts.

```mermaid
flowchart LR
  Lab[New Search and Details] --> Handoff[Playback handoff]
  Lab --> Plugin[Jellyfin Web plugin entry and Guide API]
  Handoff --> Player[Existing player and captions]
  Plugin --> Guide[Existing Guide service]
  Player --> Jellyfin[Existing Jellyfin playback]
  Guide --> Dispatcharr[Configured Dispatcharr feeds]
```

The diagram shows the target boundary. Pin the known-good upstream build and exercise the entry point, API and player in a separate Jellyfin instance. The frontend handoff owns viewer intent. The existing player owns media and tuner resources.

Before public release, demonstrate a clean install, check redistribution rights, and publish supported Jellyfin versions and client profiles. Verify remote navigation, tuner release and subtitles on at least one target TV. Assess native apps separately.

## Pilot decisions

- Explore six unthemed Search → Details directions from behaviour and device requirements. Keep initial and reviewed previews. Turn the chosen direction into shared components and executable design constraints.
- Compare usual development and verification-led development on matched tasks. Hold the version, model, harness, requirements and starting commit constant. Score against the same independent acceptance suite and blind UI comparisons where possible. Track setup separately from task time, tokens, review rounds and escaped defects.
- Start with manual merges and use merge-risk for review. Any later auto-merge allowlist requires checks on the commit being merged. Review deployment separately.
