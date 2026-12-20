# Changesets

Every pull request that changes the published package adds a changeset:

```sh
pnpm changeset
```

It asks for the bump (patch, minor, major) and a one-line summary for the changelog, and
writes a Markdown file here. Commit it with the change.

On `main`, the Release workflow collects pending changesets into a "Version Packages" pull
request that bumps the version and updates CHANGELOG.md. Merging that pull request stages
the release on npm and creates the GitHub release. The new version goes live on npm once a
maintainer approves it with 2FA (`npm stage list`, `npm stage approve <stage-id>`, or on
npmjs.com).
