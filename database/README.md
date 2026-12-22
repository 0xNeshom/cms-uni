# PostgreSQL CMS database

PostgreSQL 15+ is the active SQL-first database. Earlier SQL Server artifacts are preserved under `archive/sql-server`. The API uses parameterized Npgsql commands. Apply migrations with a deployment account, and configure application access separately. Future schema changes require new numbered SQL migrations.

## Setup

Start the repository's PostgreSQL service, set PGHOST, PGPORT, PGUSER and PGPASSWORD for your instance, then inspect the existing databases before creating one.

```sh
psql -d postgres -c "SELECT datname FROM pg_database WHERE datname='cms_db'"
# Only if absent
createdb cms_db
psql -v ON_ERROR_STOP=1 -d cms_db -f database/migrations/001_initial_schema.sql
psql -v ON_ERROR_STOP=1 -d cms_db -f database/migrations/002_seed_roles_permissions.sql
```

`schema.sql` and `seed.sql` are convenience copies of the initial migrations. Execute either route once. The initial schema expects an empty database. The reference seed is repeatable. Existing databases must be inspected and migrated without overwriting data. No administrator credentials are seeded. Use the API's admin setup command to create the initial administrator with runtime credentials.

## Model and constraints

The Mermaid ER diagram in `erd.mmd` shows ten tables. Users author contents, while roles and permissions use junction tables. Categories and tags use junction tables to classify contents. Identity keys are BIGINT, junction keys are composite, and junction foreign keys cascade. Deleting an author who owns content is restricted.

Email uniqueness is case-insensitive through an index on lower(email). Passwords are stored as application-generated hashes. Content types and status values use CHECK constraints. Titles must be nonblank. Published content requires a nonblank body and publication timestamp. A trigger updates updated_at. UTC instants use TIMESTAMPTZ. The public view and API public queries filter for published status. API authorization must enforce role and ownership rules on every request.

GIN indexes the generated weighted search_vector for title and body using PostgreSQL's simple configuration. This supports token matching without Persian stemming or advanced linguistic processing. Persian character variants and normalization require separate validation. Public search always adds a published-status predicate. Additional indexes cover author listings, published listings and reverse junction lookups.

## Validation

Run negative tests on an isolated database with the same migrations. Fixtures roll back, although identity sequences may advance.

```sh
psql -d cms_test -v ON_ERROR_STOP=1 -f database/tests/validation.sql
psql -d cms_db -c 'SELECT version()'
psql -d cms_db -c "SELECT tablename FROM pg_tables WHERE schemaname='public'"
psql -d cms_db -c "SELECT indexname FROM pg_indexes WHERE schemaname='public'"
```

The assertions cover table count, case-insensitive email uniqueness, foreign keys, blank titles, publication body/timestamp, author deletion restriction, public visibility, search, timestamp trigger and role grants. Seed replay was also validated. PostgreSQL execution passed in a temporary local instance during implementation. Full browser/API verification is reported at repository level.
