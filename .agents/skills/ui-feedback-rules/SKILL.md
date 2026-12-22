---
name: ui-feedback-rules
description: Turn visual feedback during Immerse UI work into local edits, tested shared rules, or scoped proposals. Use for feedback on layouts, components, motion, and interaction.
---

# UI feedback rules

Apply this workflow to Immerse UI feedback. If there is no edit request, explain the applicable choice and leave the code as it is.

Make the requested change and use the smallest scope supported by the feedback:

- **Local change.** Feedback about one placement, state, or screen belongs in that area. Preserve other occurrences. Use a focused regression test if the local behavior needs lasting protection.
- **Shared rule.** Apply a clearly stated shared requirement, or repair a gap in an existing rule, at the boundary that owns it. Check relevant screens, devices, input modes, and existing exceptions. Reuse the component, token, layout primitive, or test that already owns the behavior. Apply new app-wide or team-wide scope only when explicitly authorized.
- **Proposed rule.** Repeated feedback across comparable surfaces can suggest a shared requirement. If its scope or rationale is inferred, propose the narrowest useful rule with its reason, affected surfaces, and a possible check. Apply the requested local fix while leaving the candidate for review. Qualitative feedback can become a concrete before-and-after visual example or review criterion.

For a measurable rule, specify what must stay true and in which states. Pick the nearest useful enforcement point, such as a shared component or token, a lint rule, or a browser assertion. Show that the check catches the reproduced or deliberately reintroduced problem, then passes on the fix. Report the command, result, and how the project currently runs it. Treat geometry or behavior results and visual judgment as separate evidence.

Activate an approved rule only when its catalogue entry names an executable check, the scope, and an automatic phase. Run cheap source checks during edits and select rendered or behavioral checks for handoff and CI. Use the repository's rule plan to verify registration and record the actual result. Keep an unwired candidate explicitly proposed.

At handoff, give one short outcome per material decision: **Local change**, **Shared rule added or updated** with its scope and verification status, or **Proposed rule** with the scope to confirm. Preserve existing approval requirements for shared policy and CI changes.

Examples:

- “Bring Browse Catch-up nearer to this heading” is a local shelf change.
- “Comparable focused tiles finish at the same width across all shelves at each screen size” belongs to the shared card sizing contract and gets checked across different shelf layouts.
- “The guide looks crowded” leads to a guide revision and a rendered comparison. A shared density rule requires a defined scope and evidence.
