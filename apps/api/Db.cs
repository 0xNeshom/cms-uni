using Microsoft.Data.SqlClient;

public sealed class Db(string connectionString)
{
    public async Task<SqlConnection> Open()
    {
        var connection = new SqlConnection(connectionString);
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

    public async Task<int> ExecOn(SqlConnection connection, SqlTransaction? transaction, string sql, params (string, object)[] values)
    {
        await using var command = Command(connection, transaction, sql, values);
        return await command.ExecuteNonQueryAsync();
    }

    public async Task<List<Dictionary<string, object?>>> QueryOn(SqlConnection connection, SqlTransaction? transaction,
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
                var key = char.ToLowerInvariant(name[0]) + name[1..];
                var value = await reader.IsDBNullAsync(index) ? null : reader.GetValue(index);
                row[key] = value is DateTime timestamp ? DateTime.SpecifyKind(timestamp, DateTimeKind.Utc) : value;
            }
            rows.Add(row);
        }
        return rows;
    }

    static SqlCommand Command(SqlConnection connection, SqlTransaction? transaction, string sql, (string, object)[] values)
    {
        var command = new SqlCommand(sql, connection, transaction);
        foreach (var (name, value) in values) command.Parameters.AddWithValue(name, value);
        return command;
    }
}
