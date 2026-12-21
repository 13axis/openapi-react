# Changesets

Every pull request that changes the published package adds a changeset:

```sh
pnpm changeset
```

It asks for the bump (patch, minor, major) and a one-line summary for the changelog, and
writes a Markdown file here. Commit it with the change.

## Releasing

Versioning is done by hand: no workflow in this repository can push branches or open pull
requests. When `main` has the changesets you want to release:

```sh
git switch main && git pull
git switch -c release
GITHUB_TOKEN="$(gh auth token)" pnpm changeset version   # bumps package.json, writes CHANGELOG.md
git commit -am "chore: version packages"
git push -u origin release
gh pr create --title "chore: version packages" --fill
```

(The token lets the changelog link each entry to its pull request and author; it is only
used to read from GitHub.)

Merging that pull request leaves `main` with no pending changesets and a version npm doesn't
have yet. The Release workflow then tests it, stages it on npm and creates the GitHub
release. The new version goes live on npm once a maintainer approves it with 2FA
(`npm stage list`, `npm stage approve <stage-id>`, or on npmjs.com).

## A version on npm without a GitHub release

The workflow skips a version npm already has, so if its GitHub release job didn't run (as
for 0.1.0), create the release by hand. The tag goes on the exact commit npm's provenance
says the version was built from:

```sh
V=0.1.0
SHA=$(curl -fsS "https://registry.npmjs.org/-/npm/v1/attestations/@axisma%2fopenapi-react@$V" |
  node -e 'const a = JSON.parse(require("fs").readFileSync(0)).attestations.find((a) => a.predicateType.includes("slsa"));
    console.log(JSON.parse(Buffer.from(a.bundle.dsseEnvelope.payload, "base64")).predicate.buildDefinition.resolvedDependencies[0].digest.gitCommit)')
gh release create "v$V" --repo 13axis/openapi-react --target "$SHA" --title "v$V" --generate-notes
```

Use `--notes-file` with the version's CHANGELOG.md section instead of `--generate-notes` when
it has one.
