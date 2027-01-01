# Releasing

GitHub Actions is currently unavailable on this account, so a release is built on the maintainer's machine from a clean clone of `origin/main`.

## Who may release

The maintainer, or an agent working for the maintainer.

## When, and which number

Every finished change is released right after it is merged, without asking first (maintainer's decision, 1 January 2027):

- very large change: `1.0.0`, the first number goes up
- large change, such as a new function or another way of working: `0.1.0`, the second number goes up
- small change or fix: `0.0.1`, the third number goes up

## Steps

1. Update the status lines that say there is no release yet: the line under the hero and *Get started* and *Status and privacy* in `README.md`, and *Supported versions* in `SECURITY.md`.
2. Set the same version in `manifest.json` and `package.json`, add it to `versions.json` with its `minAppVersion`, and move the `[Unreleased]` notes in `CHANGELOG.md` under the new version and date.
3. Run `./scripts/check.sh` and merge the change through a pull request with a green `ci/local` status (see `CONTRIBUTING.md`).
4. Release:

```bash
./scripts/release-local.sh 0.1.0 --dry-run   # everything except tagging and publishing
./scripts/release-local.sh 0.1.0
```

It clones `origin/main` into `~/.cache/obsidian-money-snapshots/release/`, checks that `manifest.json` has that version and `CHANGELOG.md` a section for it, runs `scripts/check.sh`, writes `SHA256SUMS.txt`, tags and pushes the tag (exactly the manifest version, without a `v`), creates the release with `main.js`, `manifest.json` and `styles.css`, and reads it back with `scripts/check.sh --release`. Nothing from your working tree is published.

Once a release exists it stays as it is; a fix gets a new version.

## Community plugins

The plugin is in the community catalog as [Money Snapshots](https://community.obsidian.md/plugins/money-snapshots), listed since 14 December 2026; the maintainer's first submission is done. A later release needs no submission: Obsidian picks up a new release when the root `manifest.json` changes.
