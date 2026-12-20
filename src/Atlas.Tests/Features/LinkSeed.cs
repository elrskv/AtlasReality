using Npgsql;

namespace Atlas.Tests.Features;

/// <summary>Rows the reading tests of proposed links put on the test copy; the row watermark of the test removes them afterwards.</summary>
internal static class LinkSeed
{
    /// <summary>A knowledge of the given origin with a title nobody else has.</summary>
    public static async Task<int> KnowledgeAsync(NpgsqlConnection connection, string origin, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand(
            "INSERT INTO atlas.knowledge (title, origin) VALUES ($1, $2) RETURNING id", connection)
        {
            Parameters = { new() { Value = $"Цель {origin} {Guid.NewGuid():N}" }, new() { Value = origin } },
        };
        return (int)(await command.ExecuteScalarAsync(ct))!;
    }

    /// <summary>One generation of the given purpose and live links of the first kind from a star to each target.</summary>
    public static async Task<List<int>> LinksAsync(
        NpgsqlConnection connection, int star, string purpose, int[] targets, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand($"""
            WITH g AS (INSERT INTO atlas.generation (purpose, model) VALUES ($1, 'test') RETURNING id),
            t AS (SELECT x.to_id, x.n FROM unnest($2::int[]) WITH ORDINALITY AS x(to_id, n))
            INSERT INTO atlas.link (from_id, to_id, kind_id, origin, generation_id)
            SELECT {star}, t.to_id, (SELECT min(id) FROM atlas.link_kind), 'ai', g.id FROM t, g ORDER BY t.n RETURNING id
            """, connection)
        {
            Parameters = { new() { Value = purpose }, new() { Value = targets } },
        };
        List<int> ids = [];
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(ct);
        while (await reader.ReadAsync(ct))
        {
            ids.Add(reader.GetInt32(0));
        }

        return ids;
    }
}
