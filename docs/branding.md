# Atlas naming and compatibility

Atlas is the name of this backend learning project. JavaScript workspaces use `@atlas/*`,
the root package is `atlas`, and the Python project is `atlas-chat`. The workspace
packages remain private to prevent accidental npm publication; GitHub visibility
is configured independently. API documentation, email subjects and container-image
examples use Atlas. Reserved `*.example` hosts do not represent a live service.

The source directory name on a developer's machine and the GitHub repository slug
are independent of package metadata. Neither is changed by a source-code rename;
choose `atlas` when creating or renaming the remote repository.

## Stable identifiers

Branding does not rewrite stored data or rotate credentials. Some existing names
remain intentional compatibility boundaries:

- Applied migration identifiers and SQL history.
- Encryption contexts, authenticated-data prefixes, hashes and business idempotency keys.
- Durable queue names, Redis namespaces and protocol-version identifiers.
- Browser session cookie names and CSRF key-derivation purposes.
- Existing PostgreSQL database/role, Compose project/volume names and cloud resource IDs.

For example, local Compose still uses the existing `software` database/role and
project name. A new public label is not a reason to create an empty replacement
volume. Likewise, existing Terraform environment inputs and remote-state buckets
must retain their real identifiers; public examples are templates, not migrations.

See [chat compatibility](chat.md#compatibility-identifiers) and
[browser sessions](browser-sessions.md) for the corresponding persisted protocols.
No deployed-resource rename or database migration is needed for the Atlas branding.

## Public repository contents

Keep examples and source in Git, with provider/model credentials supplied privately.
Local environment files, Terraform values/state/plans, credential directories,
generated builds and database dumps do not belong in the public source tree.
Provider locks, dependency locks and sanitized configuration examples do belong.

Infrastructure documentation uses generic project/resource examples. It describes
provisioning workflows rather than asserting that someone else's resources exist
or that a live demo has been deployed. Review repository history as well as the
current files before publishing an existing private repository.

Dependency licenses and third-party notices remain with their respective sources.
