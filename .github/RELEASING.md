# Releasing

Feature and fix PRs wait on `main` until the next release. Merging a release PR publishes its version as a new `vX.Y.Z` tag and GitHub release, which the community catalog picks up.

## Versions

- Feature and fix PRs leave `version` in `orca-plugin.json` alone.
- Choose the next version at release time, from the PRs merged since the last tag:
  - Minor (0.1.x to 0.2.0) only when one of them adds a major feature.
  - Patch (0.2.0 to 0.2.1) for fixes and minor features.
- An urgent fix can ship on its own as a patch release.

## Steps

1. List the changes since the last tag:

   ```sh
   git log --oneline "$(git describe --tags --abbrev=0)..main"
   ```

2. Open a PR titled `chore(release): X.Y.Z` that bumps `version` in `orca-plugin.json` and adds the release notes as `.github/release-notes/X.Y.Z.md`.
3. Merge once CI passes. It runs `orca plugin test .` and `orca plugin check .` on the latest Orca, and fails when a new version has no release notes.
4. The Release workflow then tags the merge commit `vX.Y.Z` and publishes the notes as the GitHub release.

## Release notes

- Start with `## Power Sessions X.Y.Z` and one short sentence on what the release means for users.
- Add one short bullet per user-visible change, starting with a verb such as Added, Removed, Replaced or Fixed.
- Say what changed, not how it works: that belongs in `README.md` and `docs/features.md`. Give a reason only for a removal, in one sentence.
- Follow [0.3.0](release-notes/0.3.0.md) as the model.
- When a release adds a plugin capability, end by naming each one. Say nothing about capabilities otherwise.

The catalog pins each tag. Never move or reuse a tag: the workflow skips a version that already has one, so a mistake ships as the next patch release.
