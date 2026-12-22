using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;

internal static class Accounts
{
    internal static bool ValidEmail(string? email) => !string.IsNullOrWhiteSpace(email) && email.Length <= 255 &&
        System.Net.Mail.MailAddress.TryCreate(email.Trim(), out var parsed) && parsed.Address == email.Trim() && parsed.Host.Contains('.');
    internal static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();
    internal static bool ValidAccount(Credentials input) => !string.IsNullOrWhiteSpace(input.FullName) && input.FullName.Length <= 150 && ValidEmail(input.Email);
    internal static bool ValidPassword(string? password) => password?.Length is >= 10 and <= 128;
    internal static IResult InvalidAccount() => Results.BadRequest(new { error = "Enter a name, a valid email, and a password of 10–128 characters when required." });
    internal static bool ValidSlug(string? slug) => slug?.Length is > 0 and <= 150 && System.Text.RegularExpressions.Regex.IsMatch(slug, @"\A[a-z0-9]+(?:-[a-z0-9]+)*\z");
    internal static async Task<long> CreateUser(Db db, Credentials input, string role)
    {
        var email = NormalizeEmail(input.Email!);
        var hash = new PasswordHasher<string>().HashPassword(email, input.Password!);
        await using var conn = await db.Open();
        await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
        var rows = await db.QueryOn(conn, tx, "INSERT dbo.Users(FullName,Email,PasswordHash) OUTPUT inserted.Id VALUES(@name,@email,@hash)",
            ("name", input.FullName!.Trim()), ("email", email), ("hash", hash));
        var id = Convert.ToInt64(rows[0]["id"]);
        if (await db.ExecOn(conn, tx, "INSERT dbo.UserRoles(UserId,RoleId) SELECT @id,Id FROM dbo.Roles WHERE Name=@role", ("id", id), ("role", role)) != 1)
            throw new InvalidOperationException("Apply the role seed before creating users.");
        await tx.CommitAsync();
        return id;
    }
    internal static async Task<HashSet<string>> Access(Db db, long id)
    {
        var rows = await db.Query("""
            SELECT DISTINCT p.Name FROM dbo.Users u JOIN dbo.UserRoles ur ON ur.UserId=u.Id
            JOIN dbo.RolePermissions rp ON rp.RoleId=ur.RoleId JOIN dbo.Permissions p ON p.Id=rp.PermissionId
            WHERE u.Id=@id AND u.IsActive=1
            """, ("id", id));
        return rows.Select(r => (string)r["name"]!).ToHashSet(StringComparer.OrdinalIgnoreCase);
    }
}
