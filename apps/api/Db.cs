using Npgsql;

public sealed class Db(string connectionString)
{
    public async Task<NpgsqlConnection> Open()
    {
        var connection = new NpgsqlConnection(connectionString);
        try
        {
            await connection.OpenAsync();
            return connection;
        }
        catch
        {
            await connection.DisposeAsync();
            throw;
        }
    }

    public async Task<List<Dictionary<string, object?>>> Query(string sql, params (string, object)[] values)
    {
        await using var connection = await Open();
        return await QueryOn(connection, null, sql, values);
    }

    public async Task<int> Exec(string sql, params (string, object)[] values)
    {
        await using var connection = await Open();
        return await ExecOn(connection, null, sql, values);
    }

    public async Task<int> ExecOn(NpgsqlConnection connection, NpgsqlTransaction? transaction, string sql, params (string, object)[] values)
    {
        await using var command = Command(connection, transaction, sql, values);
        return await command.ExecuteNonQueryAsync();
    }

    public async Task<List<Dictionary<string, object?>>> QueryOn(NpgsqlConnection connection, NpgsqlTransaction? transaction,
        string sql, params (string, object)[] values)
    {
        await using var command = Command(connection, transaction, sql, values);
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new List<Dictionary<string, object?>>();
        while (await reader.ReadAsync())
        {
            var row = new Dictionary<string, object?>();
            for (var index = 0; index < reader.FieldCount; index++)
            {
                var name = reader.GetName(index);
                var parts = name.Split('_');
                var key = parts[0] + string.Concat(parts.Skip(1).Select(part => char.ToUpperInvariant(part[0]) + part[1..]));
                var value = await reader.IsDBNullAsync(index) ? null : reader.GetValue(index);
                row[key] = value is DateTime timestamp ? DateTime.SpecifyKind(timestamp, DateTimeKind.Utc) : value;
            }
            rows.Add(row);
        }
        return rows;
    }

    static NpgsqlCommand Command(NpgsqlConnection connection, NpgsqlTransaction? transaction, string sql, (string, object)[] values)
    {
        var command = new NpgsqlCommand(sql, connection, transaction);
        foreach (var (name, value) in values) command.Parameters.AddWithValue(name, value);
        return command;
    }
}
