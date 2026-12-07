## User outcome

What changes and why? Link the issue or describe what a person can observe.

## Evidence

- CI run for the current commit, including the verification summary and file diff
- For UI changes, before and after images and a slow replay of the affected device flow
- For boundary changes, the architecture diff and which interfaces stay compatible
- For changed behaviour, link acceptance criteria to checks and identify any uncovered risks. Include a representative failure where it helps explain what the checks protect.
- Active time, elapsed time, model or harness, tokens and spend when available

## Merge decision

Describe scope, blast radius, verification, rollback and how a production failure would be noticed. Identify any manual-review trigger in `AGENTS.md`.
