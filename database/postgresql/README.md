# PostgreSQL database

Apply `migrations/001_initial_schema.sql` to an empty PostgreSQL database using
`psql -X -v ON_ERROR_STOP=1`. The transaction refuses an existing schema.

For SQL Server migration, import all ten tables before running
`migrations/002_seed_roles_permissions.sql`. Preserve original IDs with
`OVERRIDING SYSTEM VALUE`, password hashes and UTC timestamps, and reset each
identity sequence to its table's maximum ID afterwards. Import parent tables
before junction tables. Never seed the destination before importing source IDs.
The generated `search_vector` is computed by PostgreSQL and is excluded from imports.

`002_seed_roles_permissions.sql` initializes roles, permissions and grants only
when their corresponding table is empty, preserving imported assignments. It is
also safe to replay. `seed.sql` optionally initializes empty categories, tags,
contents and relationships. Content requires an existing active user and starts
as a draft. Accounts are created through API registration or the explicit
`create-admin` command with runtime credentials.

Run `tests/validation.sql` only against a disposable migrated database. Its
fixtures roll back, although identity sequences advance. The script checks
publication rules, relationships, uniqueness, trigger updates and baseline
Admin/Author permissions.

Keep SQL Server backups and its original files until a restored backup and the
PostgreSQL application have been verified and permanent removal is approved.
