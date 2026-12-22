# Fieldnotes CMS

A small university CMS with a public reading site, an author workspace, and administrator tools. Next.js and shadcn/ui provide the interface, ASP.NET Core 10 serves the API, and Npgsql connects it to PostgreSQL. Numbered SQL migrations define the schema.

## Run locally

Install Node.js 22 or later, npm, .NET 10, and Docker with Compose. From the repository root:

```sh
cp .env.example .env
# Set CMS_DB_PASSWORD in .env to a local password before starting.
docker compose up -d --wait postgres

# Run once against a fresh database, then record the applied migration versions.
for migration in database/migrations/*.sql; do
  docker compose exec -T postgres psql -X -v ON_ERROR_STOP=1 -U cms -d cms_db < "$migration" || break
done
```

In the API terminal, set the connection string for the database you just started. Omit the example placeholder when supplying your actual password.

```sh
export ConnectionStrings__Cms='Host=127.0.0.1;Port=5432;Database=cms_db;Username=cms;Password=YOUR_LOCAL_PASSWORD'
export ASPNETCORE_ENVIRONMENT=Development
export CMS_ADMIN_EMAIL='admin@example.test'
# Read the administrator password from the terminal without echoing it.
printf 'Administrator password: '
stty -echo
IFS= read -r CMS_ADMIN_PASSWORD
stty echo
printf '\n'
export CMS_ADMIN_PASSWORD
dotnet run --project apps/api -- create-admin
unset CMS_ADMIN_PASSWORD
dotnet run --project apps/api
```

Run the web app in another terminal:

```sh
cd apps/web
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Next.js forwards same-origin API requests to the local API on port 5080. Set `API_URL` before starting or building the web app if the API address changes. Use HTTPS when running outside local development.

## Demo and checks

Register an author, create a draft, then sign in as the administrator to publish it. Search for it as a visitor. Unpublish it and verify that search and direct links no longer show it. Admin tools also manage categories and assign existing roles.

```sh
dotnet build apps/api
(cd apps/web && npm run lint && npm run typecheck && npm run build)
```

Run [database assertions](database/tests/validation.sql) on a disposable database. The [HTTP smoke test](scripts/smoke.py) exercises the same-origin proxy, CSRF, role and ownership boundaries, publication, search, and logout. It creates test accounts and content, so run it against a disposable database with an administrator already provisioned. Supply `CMS_TEST_ADMIN_EMAIL` and `CMS_TEST_ADMIN_PASSWORD` in the environment, then run `python3 scripts/smoke.py`. Set `CMS_TEST_URL` to override the default web URL.

The [database guide](database/README.md) covers schema, migrations, and Persian search limitations. Historical SQL Server scripts are in [the archive](database/archive/sql-server/README.md).
