# Immerse

A fresh Jellyfin Web frontend built with Effect UI, and a pilot for verification-led development with AI. Start with an unthemed Search → Details → Watch → Back flow. Jellyfin, Dispatcharr, the existing Guide service, and the existing player provide the capabilities behind that flow. The new Jellyfin entry will be labelled **Immerse**.

The first milestone uses synthetic media and a separate Jellyfin test instance. A public installable release follows a clean install on supported Jellyfin versions and a provenance review. The current installation remains the reference deployment.

With Node 24, run `npm ci --ignore-scripts` then `npm run verify`. Review the results in `evidence/`. See the [pilot brief](docs/pilot.md) for the integration boundary and release criteria.
