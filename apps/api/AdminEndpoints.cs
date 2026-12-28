using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Npgsql;
using static Accounts;

internal static class AdminEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        admin.MapGet("/users", async (Db db) =>
        {
            var users = await db.Query("SELECT id,full_name,email,is_active FROM users ORDER BY full_name,id");
            var assignments = (await db.Query("SELECT ur.user_id,r.name FROM user_roles ur JOIN roles r ON r.id=ur.role_id"))
                .ToLookup(row => row["userId"], row => row["name"]);
            foreach (var user in users) user["roles"] = assignments[user["id"]].ToArray();
            return users;
        });
        admin.MapPost("/users", async (Credentials input, Db db) =>
        {
            if (!ValidAccount(input) || !ValidPassword(input.Password)) return InvalidAccount();
            return Results.Ok(new { id = await CreateUser(db, input, "Author") });
        });
        admin.MapPut("/users/{id:long}", UpdateUser);
        admin.MapPut("/users/{id:long}/roles", AssignRoles);

        admin.MapGet("/roles", async (Db db) =>
        {
            var roles = await db.Query("SELECT id,name,description FROM roles ORDER BY name");
            var grants = (await db.Query("SELECT rp.role_id,p.name FROM role_permissions rp JOIN permissions p ON p.id=rp.permission_id"))
                .ToLookup(row => row["roleId"], row => row["name"]);
            foreach (var role in roles) role["permissions"] = grants[role["id"]].ToArray();
            return roles;
        });
        admin.MapPost("/roles", (RoleDefinition input, Db db) => SaveRole(null, input, db));
        admin.MapPut("/roles/{id:long}", (long id, RoleDefinition input, Db db) => SaveRole(id, input, db));
        admin.MapDelete("/roles/{id:long}", async (long id, Db db) => Changed(await db.Exec("""
            DELETE FROM roles WHERE id=@id AND name NOT IN ('Admin','Author')
            AND NOT EXISTS(SELECT 1 FROM user_roles WHERE role_id=@id)
            
        """, ("id", id))));
        admin.MapGet("/permissions", (Db db) => db.Query("SELECT id,name,description,is_built_in FROM permissions ORDER BY name"));
        admin.MapPost("/permissions", async (PermissionInput input, Db db) =>
            !ValidPermission(input) ? Invalid("Enter a permission code such as content.review.") :
                Results.Ok((await db.Query("INSERT INTO permissions(name,description) VALUES(@name,@description) RETURNING id",
                    ("name", input.Name!), ("description", input.Description ?? "")))[0]));
        admin.MapPut("/permissions/{id:long}", async (long id, PermissionInput input, Db db) =>
            !ValidPermission(input) ? Invalid("Enter a permission code such as content.review.") :
                Changed(await db.Exec("UPDATE permissions SET name=@name,description=@description WHERE id=@id AND is_built_in=false",
                    ("id", id), ("name", input.Name!), ("description", input.Description ?? ""))));
        admin.MapDelete("/permissions/{id:long}", async (long id, Db db) =>
            Changed(await db.Exec("DELETE FROM permissions WHERE id=@id AND is_built_in=false", ("id", id))));

        admin.MapPost("/categories", async (CategoryInput input, Db db) =>
        {
            if (!ValidCategory(input)) return Invalid("Name and URL slug are required.");
            return Results.Ok((await db.Query("INSERT INTO categories(name,slug,description) VALUES(@name,@slug,@description) RETURNING id", CategoryValues(input)))[0]);
        });
        admin.MapPut("/categories/{id:long}", async (long id, CategoryInput input, Db db) =>
            ValidCategory(input) ? Changed(await db.Exec("UPDATE categories SET name=@name,slug=@slug,description=@description WHERE id=@id",
                [.. CategoryValues(input), ("id", id)])) : Invalid("Name and URL slug are required."));
        admin.MapDelete("/categories/{id:long}", async (long id, Db db) => Changed(await db.Exec("DELETE FROM categories WHERE id=@id", ("id", id))));
        admin.MapPost("/tags", async (TagInput input, Db db) =>
            ValidName(input.Name, 100) ? Results.Ok((await db.Query("INSERT INTO tags(name) VALUES(@name) RETURNING id", ("name", input.Name!.Trim())))[0])
                : Invalid("Enter a tag name."));
        admin.MapPut("/tags/{id:long}", async (long id, TagInput input, Db db) =>
            ValidName(input.Name, 100) ? Changed(await db.Exec("UPDATE tags SET name=@name WHERE id=@id", ("name", input.Name!.Trim()), ("id", id)))
                : Invalid("Enter a tag name."));
        admin.MapDelete("/tags/{id:long}", async (long id, Db db) => Changed(await db.Exec("DELETE FROM tags WHERE id=@id", ("id", id))));
    }

    public static async Task<string[]> RolesFor(Db db, long id) =>
        (await db.Query("SELECT r.name FROM roles r JOIN user_roles ur ON ur.role_id=r.id WHERE ur.user_id=@id ORDER BY r.name", ("id", id)))
        .Select(row => (string)row["name"]!).ToArray();

    static async Task<IResult> UpdateUser(long id, UserUpdate input, HttpContext c, Db db)
    {
        if (!ValidName(input.FullName,150) || !ValidEmail(input.Email)) return InvalidAccount();
        if (!input.IsActive && id == CurrentId(c)) return Invalid("You cannot deactivate your own account.");
        await using var conn = await db.Open();
        await using var tx = (NpgsqlTransaction)await conn.BeginTransactionAsync();
        await LockUserManagement(db, conn, tx);
        var administrator = await IsActiveAdmin(db, conn, tx, CurrentId(c));
        if (input.Roles is not null && !administrator) return Results.Forbid();
        var target = await db.QueryOn(conn, tx, "SELECT email FROM users WHERE id=@id FOR UPDATE", ("id", id));
        if (target.Count == 0) return Results.NotFound();
        if (!administrator)
        {
            var privilegedRoles = await db.QueryOn(conn, tx, """
                SELECT r.id FROM user_roles ur JOIN roles r ON r.id=ur.role_id
                WHERE ur.user_id=@id AND r.name<>'Author'
                
        """, ("id", id));
            if (privilegedRoles.Count != 0 || NormalizeEmail(input.Email!) != (string)target[0]["email"]!)
                return Results.Forbid();
        }
        if (input.Roles is not null)
        {
            var problem = await ReplaceRoles(db, conn, tx, id, CurrentId(c), input.Roles);
            if (problem is not null) return problem;
        }
        await db.ExecOn(conn, tx, "UPDATE users SET full_name=@name,email=@email,is_active=@active WHERE id=@id",
            ("id", id), ("name", input.FullName!.Trim()), ("email", NormalizeEmail(input.Email!)), ("active", input.IsActive));
        await tx.CommitAsync();
        return Results.NoContent();
    }

    static async Task<IResult> AssignRoles(long id, RoleInput input, HttpContext c, Db db)
    {
        await using var conn = await db.Open();
        await using var tx = (NpgsqlTransaction)await conn.BeginTransactionAsync();
        await LockUserManagement(db, conn, tx);
        if (!await IsActiveAdmin(db, conn, tx, CurrentId(c))) return Results.Forbid();
        if ((await db.QueryOn(conn, tx, "SELECT id FROM users WHERE id=@id FOR UPDATE", ("id", id))).Count == 0)
            return Results.NotFound();
        var problem = await ReplaceRoles(db, conn, tx, id, CurrentId(c), input.Roles);
        if (problem is not null) return problem;
        await tx.CommitAsync();
        return Results.NoContent();
    }

    static Task<int> LockUserManagement(Db db, NpgsqlConnection conn, NpgsqlTransaction tx) => db.ExecOn(conn, tx, """
        SELECT pg_advisory_xact_lock(6571053682201);
        """);

    static async Task<bool> IsActiveAdmin(Db db, NpgsqlConnection conn, NpgsqlTransaction tx, long id) =>
        (await db.QueryOn(conn, tx, """
            SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id
            JOIN roles r ON r.id=ur.role_id WHERE u.id=@id AND u.is_active=true AND r.name='Admin'
            
        """, ("id", id))).Count != 0;

    static async Task<IResult?> ReplaceRoles(Db db, NpgsqlConnection conn, NpgsqlTransaction tx, long id, long currentId, string[]? roles)
    {
        if (roles is null || roles.Length == 0 || roles.Any(role => !ValidName(role, 50))) return Invalid("Choose at least one role.");
        var names = roles.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        if (id == currentId && !names.Contains("Admin", StringComparer.OrdinalIgnoreCase))
            return Invalid("You cannot remove your own administrator role.");
        await db.ExecOn(conn, tx, "DELETE FROM user_roles WHERE user_id=@id", ("id", id));
        foreach (var role in names)
            if (await db.ExecOn(conn, tx, "INSERT INTO user_roles(user_id,role_id) SELECT @id,id FROM roles WHERE name=@role",
                ("id", id), ("role", role)) == 0) return Invalid("One or more roles no longer exist.");
        return null;
    }

    static async Task<IResult> SaveRole(long? id, RoleDefinition input, Db db)
    {
        if (!ValidName(input.Name, 50) || input.Description?.Length > 255 || input.Permissions is null ||
            input.Permissions.Any(permission => !ValidName(permission, 100))) return Invalid("Enter a role name and valid permissions.");
        await using var conn = await db.Open();
        await using var tx = (NpgsqlTransaction)await conn.BeginTransactionAsync();
        var name = input.Name!.Trim();
        if (id is null)
        {
            var rows = await db.QueryOn(conn, tx, "INSERT INTO roles(name,description) VALUES(@name,@description) RETURNING id",
                ("name", name), ("description", input.Description ?? ""));
            id = Convert.ToInt64(rows[0]["id"]);
        }
        else
        {
            var rows = await db.QueryOn(conn, tx, "SELECT name FROM roles WHERE id=@id FOR UPDATE", ("id", id.Value));
            if (rows.Count == 0) return Results.NotFound();
            var current = (string)rows[0]["name"]!;
            if (current == "Admin") return Invalid("The built-in Admin role is protected.");
            if (current == "Author" && name != current) return Invalid("The built-in Author role cannot be renamed.");
            await db.ExecOn(conn, tx, "UPDATE roles SET name=@name,description=@description WHERE id=@id",
                ("id", id.Value), ("name", name), ("description", input.Description ?? ""));
        }
        await db.ExecOn(conn, tx, "DELETE FROM role_permissions WHERE role_id=@id", ("id", id.Value));
        foreach (var permission in input.Permissions.Distinct(StringComparer.OrdinalIgnoreCase))
            if (await db.ExecOn(conn, tx, "INSERT INTO role_permissions(role_id,permission_id) SELECT @id,id FROM permissions WHERE name=@name",
                ("id", id.Value), ("name", permission)) == 0) return Invalid("One or more permissions no longer exist.");
        await tx.CommitAsync();
        return Results.Ok(new { id });
    }

    static long CurrentId(HttpContext context) => long.Parse(context.User.FindFirstValue(ClaimTypes.NameIdentifier)!);
    static IResult Changed(int count) => count == 0 ? Results.NotFound() : Results.NoContent();
    static IResult Invalid(string error) => Results.BadRequest(new { error });
    static bool ValidName(string? name, int limit) => !string.IsNullOrWhiteSpace(name) && name.Length <= limit;
    static bool ValidPermission(PermissionInput input) => input.Name is { Length: <= 100 } &&
        System.Text.RegularExpressions.Regex.IsMatch(input.Name, @"\A[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+\z") &&
        (input.Description?.Length ?? 0) <= 255;
    static bool ValidCategory(CategoryInput input) => ValidName(input.Name, 100) && ValidSlug(input.Slug);
    static (string, object)[] CategoryValues(CategoryInput input) =>
        [("name", input.Name!.Trim()), ("slug", input.Slug!), ("description", input.Description ?? "")];
}

internal record UserUpdate(string? FullName, string? Email, bool IsActive, string[]? Roles);
internal record RoleInput(string[]? Roles);
internal record RoleDefinition(string? Name, string? Description, string[]? Permissions);
internal record PermissionInput(string? Name, string? Description);
internal record CategoryInput(string? Name, string? Slug, string? Description);
internal record TagInput(string? Name);
