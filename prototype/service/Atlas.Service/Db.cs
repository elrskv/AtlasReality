using Npgsql;

namespace Atlas.Service;

/// <summary>Thin helpers over Npgsql. PoC: raw SQL, positional parameters, JSON built by PostgreSQL.</summary>
public sealed class Db(NpgsqlDataSource source)
{
    public ValueTask<NpgsqlConnection> Open(CancellationToken ct = default) => source.OpenConnectionAsync(ct);

    public static NpgsqlDataSource Connect(IConfiguration cfg, string contentRoot)
    {
        var s = cfg.GetSection("Atlas:Db");
        var file = Path.GetFullPath(Path.Combine(contentRoot, s["PasswordFile"] ?? ""));
        var b = new NpgsqlConnectionStringBuilder
        {
            Host = s["Host"], Port = int.Parse(s["Port"] ?? "5433"), Database = s["Database"], Username = s["User"],
            Password = File.ReadAllText(file).Trim(), MaxPoolSize = 20, Timeout = 5, CommandTimeout = 60,
        };
        return NpgsqlDataSource.Create(b.ConnectionString);
    }
}

public static class DbExtensions
{
    public static NpgsqlCommand Cmd(this NpgsqlConnection c, string sql, params object?[] args)
    {
        var cmd = new NpgsqlCommand(sql, c);
        foreach (var a in args) cmd.Parameters.Add(new NpgsqlParameter { Value = a ?? DBNull.Value });
        return cmd;
    }

    /// <summary>First column of the first row; default when there is no row or the value is null.</summary>
    public static async Task<T?> One<T>(this NpgsqlConnection c, string sql, params object?[] args)
    {
        await using var cmd = c.Cmd(sql, args);
        var v = await cmd.ExecuteScalarAsync();
        return v is null or DBNull ? default : (T)v;
    }

    public static async Task<int> Exec(this NpgsqlConnection c, string sql, params object?[] args)
    {
        await using var cmd = c.Cmd(sql, args);
        return await cmd.ExecuteNonQueryAsync();
    }

    public static async Task<List<T>> Rows<T>(this NpgsqlConnection c, Func<NpgsqlDataReader, T> map, string sql, params object?[] args)
    {
        await using var cmd = c.Cmd(sql, args);
        await using var r = await cmd.ExecuteReaderAsync();
        var list = new List<T>();
        while (await r.ReadAsync()) list.Add(map(r));
        return list;
    }
}
