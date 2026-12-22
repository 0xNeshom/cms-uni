# Fieldnotes CMS

A university CMS with an administration and author dashboard at `/` and a
public reading site at `/site`. Next.js provides the interface, ASP.NET Core 10
serves the API, and the database uses Microsoft SQL Server with SQL-first
migrations.

## Run locally

Install Node.js 22 or later, npm, .NET 10, and Docker Compose. Copy
`.env.example` to `.env`, set a strong SQL Server administrator password, and
start the database from the repository root.

```sh
docker compose up -d --wait sqlserver
docker compose exec -T sqlserver sh -c '
  export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"
  exec /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -b -Q "CREATE DATABASE cms_db"
'
for migration in database/migrations/*.sql; do
  docker compose exec -T sqlserver sh -c '
    export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"
    exec /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -b -d cms_db
  ' < "$migration" || exit 1
done
```

Create a dedicated login and database user for the API, with read and write
rights on the CMS tables. In the API terminal set `ConnectionStrings__Cms`
using that login. The connection below uses trust of the local SQL Server
development certificate. Configure a validated server certificate for
deployment.

```sh
export ConnectionStrings__Cms='Server=127.0.0.1,1433;Database=cms_db;User ID=cms_app;Password=YOUR_APP_PASSWORD;Encrypt=True;TrustServerCertificate=True'
export ASPNETCORE_ENVIRONMENT=Development
export CMS_ADMIN_EMAIL='admin@example.test'
read -rsp 'Administrator password: ' CMS_ADMIN_PASSWORD
printf '\n'
export CMS_ADMIN_PASSWORD
dotnet run --project apps/api -- create-admin
unset CMS_ADMIN_PASSWORD
dotnet run --project apps/api
```

Run the frontend in another terminal.

```sh
cd apps/web
npm ci
npm run dev
```

Open the dashboard at [localhost:3000](http://localhost:3000). Next.js proxies
same-origin API requests to port 5080. Set `API_URL` at build and runtime when
using a different API address. Use HTTPS for deployed environments.

## Checks

```sh
dotnet build apps/api
(cd apps/web && npm run lint && npm run typecheck && npm run build)
```

Run [database assertions](database/tests/validation.sql) on a disposable SQL
Server database. To run the [HTTP smoke test](scripts/smoke.py), provision an
administrator, set `CMS_TEST_ADMIN_EMAIL` and `CMS_TEST_ADMIN_PASSWORD`, and
run `python3 scripts/smoke.py` against a disposable database. Set `CMS_TEST_URL`
to override the default web URL. See the [database guide](database/README.md)
for schema, permissions, and search behavior.
