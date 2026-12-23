## Summary

<!-- What changed and why, in a few sentences. Note any decisions you made on Shawn's behalf. -->

<!-- Fixing a GitHub issue? Add "Fixes #<issue>" (one line per issue). -->

## Evidence

<!-- Screenshots (before/after for UI changes) and videos for motion, from scripts/evidence.sh. Never commit them. -->

## Accessibility

<!-- UI changes: what you checked with the accessibility skill (VoiceOver tree, largest text size, light and dark, Increase Contrast, Reduce Motion), on which screens, and what you fixed. What you couldn't check, and why. "No UI change" otherwise. -->

## Testing

<!-- What you exercised in the simulator, and the checks you ran. Anything that touches the library or preferences: how an existing library gets through it (AGENTS.md → Stored data). -->

- [ ] `pnpm run lint`
- [ ] `pnpm run typecheck`
- [ ] `pnpm run test`
- [ ] `pnpm run react-doctor --base origin/main` (app changes)

## Release notes

- Stored data: <!-- untouched / migrated: the migration, what it changes in an existing library, and its test (AGENTS.md → Stored data) -->
- Native change: <!-- no / yes. Every change ships in a store build either way (docs/releasing.md); CI labels native changes "📱 Native Change" and checks this line. -->
