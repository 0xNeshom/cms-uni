using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using static Accounts;

internal static class AdminEndpoints
{
    public static void Map(RouteGroupBuilder admin)
    {
        admin.MapPut("/users/{id:long}/roles", AssignRoles);

        admin.MapGet("/roles", async (Db db) =>
        {
            var roles = await db.Query("SELECT Id,Name,Description FROM dbo.Roles ORDER BY Name");
            var grants = (await db.Query("SELECT rp.RoleId,p.Name FROM dbo.RolePermissions rp JOIN dbo.Permissions p ON p.Id=rp.PermissionId"))
                .ToLookup(row => row["roleId"], row => row["name"]);
            foreach (var role in roles) role["permissions"] = grants[role["id"]].ToArray();
            return roles;
        });
        admin.MapPost("/roles", (RoleDefinition input, Db db) => SaveRole(null, input, db));
        admin.MapPut("/roles/{id:long}", (long id, RoleDefinition input, Db db) => SaveRole(id, input, db));
        admin.MapDelete("/roles/{id:long}", async (long id, Db db) => Changed(await db.Exec("""
            DELETE FROM dbo.Roles WHERE Id=@id AND Name NOT IN ('Admin','Author')
            AND NOT EXISTS(SELECT 1 FROM dbo.UserRoles WHERE RoleId=@id)
            """, ("id", id))));
        admin.MapGet("/permissions", (Db db) => db.Query("SELECT Id,Name,Description,IsBuiltIn FROM dbo.Permissions ORDER BY Name"));
        admin.MapPost("/permissions", async (PermissionInput input, Db db) =>
            !ValidPermission(input) ? Invalid("Enter a permission code such as content.review.") :
                Results.Ok((await db.Query("INSERT dbo.Permissions(Name,Description) OUTPUT inserted.Id VALUES(@name,@description)",
                    ("name", input.Name!), ("description", input.Description ?? "")))[0]));
        admin.MapPut("/permissions/{id:long}", async (long id, PermissionInput input, Db db) =>
            !ValidPermission(input) ? Invalid("Enter a permission code such as content.review.") :
                Changed(await db.Exec("UPDATE dbo.Permissions SET Name=@name,Description=@description WHERE Id=@id AND IsBuiltIn=0",
                    ("id", id), ("name", input.Name!), ("description", input.Description ?? ""))));
        admin.MapDelete("/permissions/{id:long}", async (long id, Db db) =>
            Changed(await db.Exec("DELETE FROM dbo.Permissions WHERE Id=@id AND IsBuiltIn=0", ("id", id))));

    }

    public static async Task<string[]> RolesFor(Db db, long id) =>
        (await db.Query("SELECT r.Name FROM dbo.Roles r JOIN dbo.UserRoles ur ON ur.RoleId=r.Id WHERE ur.UserId=@id ORDER BY r.Name", ("id", id)))
        .Select(row => (string)row["name"]!).ToArray();

    static async Task<IResult> AssignRoles(long id, RoleInput input, HttpContext c, Db db)
    {
        await using var conn = await db.Open();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        await LockUserManagement(db, conn, tx);
        if (!await IsActiveAdmin(db, conn, tx, CurrentId(c))) return Results.Forbid();
        if ((await db.QueryOn(conn, tx, "SELECT Id FROM dbo.Users WITH (UPDLOCK,HOLDLOCK) WHERE Id=@id", ("id", id))).Count == 0)
            return Results.NotFound();
        var problem = await ReplaceRoles(db, conn, tx, id, CurrentId(c), input.Roles);
        if (problem is not null) return problem;
        await tx.CommitAsync();
        return Results.NoContent();
    }

    static Task<int> LockUserManagement(Db db, SqlConnection conn, SqlTransaction tx) => db.ExecOn(conn, tx, """
        DECLARE @result int;
        EXEC @result = sys.sp_getapplock @Resource='cms.user-management', @LockMode='Exclusive',
            @LockOwner='Transaction', @LockTimeout=5000;
        IF @result < 0 THROW 50010, 'Could not lock user management.', 1;
        """);

    static async Task<bool> IsActiveAdmin(Db db, SqlConnection conn, SqlTransaction tx, long id) =>
        (await db.QueryOn(conn, tx, """
            SELECT u.Id FROM dbo.Users u JOIN dbo.UserRoles ur ON ur.UserId=u.Id
            JOIN dbo.Roles r ON r.Id=ur.RoleId WHERE u.Id=@id AND u.IsActive=1 AND r.Name='Admin'
            """, ("id", id))).Count != 0;

    static async Task<IResult?> ReplaceRoles(Db db, SqlConnection conn, SqlTransaction tx, long id, long currentId, string[]? roles)
    {
        if (roles is null || roles.Length == 0 || roles.Any(role => !ValidName(role, 50))) return Invalid("Choose at least one role.");
        var names = roles.Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
        if (id == currentId && !names.Contains("Admin", StringComparer.OrdinalIgnoreCase))
            return Invalid("You cannot remove your own administrator role.");
        await db.ExecOn(conn, tx, "DELETE FROM dbo.UserRoles WHERE UserId=@id", ("id", id));
        foreach (var role in names)
            if (await db.ExecOn(conn, tx, "INSERT dbo.UserRoles(UserId,RoleId) SELECT @id,Id FROM dbo.Roles WHERE Name=@role",
                ("id", id), ("role", role)) == 0) return Invalid("One or more roles no longer exist.");
        return null;
    }

    static async Task<IResult> SaveRole(long? id, RoleDefinition input, Db db)
    {
        if (!ValidName(input.Name, 50) || input.Description?.Length > 255 || input.Permissions is null ||
            input.Permissions.Any(permission => !ValidName(permission, 100))) return Invalid("Enter a role name and valid permissions.");
        await using var conn = await db.Open();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var name = input.Name!.Trim();
        if (id is null)
        {
            var rows = await db.QueryOn(conn, tx, "INSERT dbo.Roles(Name,Description) OUTPUT inserted.Id VALUES(@name,@description)",
                ("name", name), ("description", input.Description ?? ""));
            id = Convert.ToInt64(rows[0]["id"]);
        }
        else
        {
            var rows = await db.QueryOn(conn, tx, "SELECT Name FROM dbo.Roles WITH (UPDLOCK,HOLDLOCK) WHERE Id=@id", ("id", id.Value));
            if (rows.Count == 0) return Results.NotFound();
            var current = (string)rows[0]["name"]!;
            if (current == "Admin") return Invalid("The built-in Admin role is protected.");
            if (current == "Author" && name != current) return Invalid("The built-in Author role cannot be renamed.");
            await db.ExecOn(conn, tx, "UPDATE dbo.Roles SET Name=@name,Description=@description WHERE Id=@id",
                ("id", id.Value), ("name", name), ("description", input.Description ?? ""));
        }
        await db.ExecOn(conn, tx, "DELETE FROM dbo.RolePermissions WHERE RoleId=@id", ("id", id.Value));
        foreach (var permission in input.Permissions.Distinct(StringComparer.OrdinalIgnoreCase))
            if (await db.ExecOn(conn, tx, "INSERT dbo.RolePermissions(RoleId,PermissionId) SELECT @id,Id FROM dbo.Permissions WHERE Name=@name",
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
