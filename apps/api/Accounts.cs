using Microsoft.AspNetCore.Identity;
using Npgsql;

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
        await using var tx = (NpgsqlTransaction)await conn.BeginTransactionAsync();
        var rows = await db.QueryOn(conn, tx, "INSERT INTO users(full_name,email,password_hash) VALUES(@name,@email,@hash) RETURNING id",
            ("name", input.FullName!.Trim()), ("email", email), ("hash", hash));
        var id = Convert.ToInt64(rows[0]["id"]);
        if (await db.ExecOn(conn, tx, "INSERT INTO user_roles(user_id,role_id) SELECT @id,id FROM roles WHERE name=@role", ("id", id), ("role", role)) != 1)
            throw new InvalidOperationException("Apply the role seed before creating users.");
        await tx.CommitAsync();
        return id;
    }
    internal static async Task<HashSet<string>> Access(Db db, long id)
    {
        var rows = await db.Query("""
            SELECT DISTINCT p.name FROM users u JOIN user_roles ur ON ur.user_id=u.id
            JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id
            WHERE u.id=@id AND u.is_active=true
            
        """, ("id", id));
        return rows.Select(r => (string)r["name"]!).ToHashSet(StringComparer.OrdinalIgnoreCase);
    }
}
