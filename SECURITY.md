# Security policy

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub:
**Security > Report a vulnerability** on this repository
(<https://github.com/13axis/openapi-react/security/advisories/new>).
Don't open a public issue.

You can expect a first answer within 7 days. Once a fix is released, the advisory is
published with credit to you, unless you'd rather stay anonymous.

## Supported versions

Only the latest release gets security fixes.

## Verifying a release

Every version is published from this repository's release workflow with npm provenance,
which records the commit and workflow that built it. The package has no runtime
dependencies. Check its signature and provenance with:

```sh
npm audit signatures
```
