using Npgsql;
public sealed class Db(NpgsqlDataSource source)
{
    public NpgsqlDataSource Source => source;
    public async Task<List<Dictionary<string, object?>>> Query(string sql, params (string, object)[] values) { await using var c = await source.OpenConnectionAsync(); return await QueryOn(c, null, sql, values); }
    public async Task<int> Exec(string sql, params (string, object)[] values) { await using var c = await source.OpenConnectionAsync(); return await ExecOn(c, null, sql, values); }
    public async Task<int> ExecOn(NpgsqlConnection c, NpgsqlTransaction? tx, string sql, params (string, object)[] values) { await using var cmd = Command(c, tx, sql, values); return await cmd.ExecuteNonQueryAsync(); }
    public async Task<List<Dictionary<string, object?>>> QueryOn(NpgsqlConnection c, NpgsqlTransaction? tx, string sql, params (string, object)[] values)
    {
        await using var cmd = Command(c, tx, sql, values); await using var reader = await cmd.ExecuteReaderAsync(); var rows = new List<Dictionary<string, object?>>();
        while (await reader.ReadAsync()) { var row = new Dictionary<string, object?>(); for (var i = 0; i < reader.FieldCount; i++) { var name = reader.GetName(i); var camel = System.Text.RegularExpressions.Regex.Replace(name, "_([a-z])", m => m.Groups[1].Value.ToUpperInvariant()); row[camel] = await reader.IsDBNullAsync(i) ? null : reader.GetValue(i); } rows.Add(row); }
        return rows;
    }
    static NpgsqlCommand Command(NpgsqlConnection c, NpgsqlTransaction? tx, string sql, (string, object)[] values) { var cmd = new NpgsqlCommand(sql, c, tx); foreach (var (name, value) in values) cmd.Parameters.AddWithValue(name, value); return cmd; }
}
