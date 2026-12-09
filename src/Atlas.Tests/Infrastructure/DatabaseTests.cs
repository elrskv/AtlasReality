using Npgsql;

namespace Atlas.Tests.Infrastructure;

/// <summary>The test database itself: the guard and the clean-up (spec B001, criteria 2 and 3).</summary>
public sealed class DatabaseTests(TestDatabase database)
{
    [Fact]
    public void Any_database_but_the_test_copy_is_refused()
    {
        Assert.Contains(
            "atlas_test", Assert.Throws<InvalidOperationException>(() => WorkingDatabaseGuard.Check("atlas_renamed")).Message,
            StringComparison.Ordinal);
    }

    [Fact]
    public void The_working_database_is_refused_before_connecting()
    {
        InvalidOperationException error = Assert.Throws<InvalidOperationException>(() => WorkingDatabaseGuard.Check("atlas_probe"));

        Assert.Contains("atlas_probe", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_run_is_not_on_the_working_database() =>
        Assert.NotEqual(WorkingDatabaseGuard.WorkingDatabase, database.Name, StringComparer.OrdinalIgnoreCase);

    [Fact]
    public async Task Rows_added_by_a_test_are_removed_afterwards()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;
        await using NpgsqlConnection connection = await database.OpenAsync(ct);
        long before = await CountAsync(connection, ct);
        RowWatermark mark = await RowWatermark.TakeAsync(connection, ct);

        await using (var insert = new NpgsqlCommand(
            "insert into atlas.draft_load (dump_name, articles, names, candidates, knowledge_new, knowledge_back, knowledge_gone, " +
                "renamed) " +
            "values ('test', 0, 0, 0, 0, 0, 0, 0)", connection))
        {
            await insert.ExecuteNonQueryAsync(ct);
        }

        Assert.Equal(before + 1, await CountAsync(connection, ct));

        await mark.RestoreAsync(connection, ct);

        Assert.Equal(before, await CountAsync(connection, ct));
    }

    private static async Task<long> CountAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("select count(*) from atlas.draft_load", connection);
        return (long)(await command.ExecuteScalarAsync(ct))!;
    }
}
