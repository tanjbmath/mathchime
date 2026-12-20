# Tide Chime project instructions

**Google AI Studio (Gemini) and all other coding agents must preserve the existing game, UI, UX, and application architecture unless the user explicitly requests a specific change.** This applies to the entire repository.

## Keep changes within scope

- Read the relevant implementation before editing. Make the smallest change that fulfills the request.
- Permission to change one feature, screen, or game mode applies only to that scope. Preserve unrelated behavior and user edits.
- Do not regenerate the app, replace the component structure, switch frameworks, or redesign screens as part of a bug fix, feature addition, or cleanup.
- If the request would require a broader architectural or design change, explain why and ask for approval before making that change.

## Preserve existing behavior by default

- Keep Beat Tap, Cross Link, and Pulse Count intact, including their rules, timing, scoring, controls, audio, and visual effects.
- Preserve the home preview, looping mode carousel, leaderboard, Start button, mobile Settings drawer, desktop settings panel, and in-game HUD.
- Keep the React and TypeScript components, canvas rendering, game logic, and state management in their current roles. Maintain offline play and compatibility with saved preferences, personal bests, and leaderboard scores.

For example, a request to improve Pulse Count tap effects authorizes changes to those effects. Leave scoring, timing, other modes, and the home screen unchanged.

Before finishing, review the diff for unrelated changes and verify the affected behavior. For shared UI changes, check both mobile and desktop layouts.
