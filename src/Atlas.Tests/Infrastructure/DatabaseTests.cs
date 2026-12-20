using Atlas.Infrastructure.Settings;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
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

    [Theory]
    [InlineData("atlas_probe")]
    [InlineData("atlas_try")]
    [InlineData("atlas_proto")]
    [InlineData("ATLAS_TEST")]
    [InlineData("Atlas_Test")]
    [InlineData("atlas_test ")]
    [InlineData(" atlas_test")]
    [InlineData("ATLAS_PROBE")]
    [InlineData("")]
    public void Only_the_exact_name_atlas_test_passes(string name) =>
        Assert.Throws<InvalidOperationException>(() => WorkingDatabaseGuard.Check(name));

    [Fact]
    public void The_exact_name_atlas_test_passes() => WorkingDatabaseGuard.Check("atlas_test");

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("atlas_test")]
    [InlineData("COPY OF ATLAS_SEED MADE BY NEW-COPY.PS1")]
    [InlineData("copy of atlas_seed made by New-Copy.ps1 ")]
    [InlineData("copy of atlas_proto made by New-Copy.ps1")]
    public void A_database_without_the_mark_of_a_copy_is_refused(string? comment) =>
        Assert.Throws<InvalidOperationException>(() => WorkingDatabaseGuard.CheckMark(comment));

    [Fact]
    public void A_database_with_the_mark_of_a_copy_passes() => WorkingDatabaseGuard.CheckMark(WorkingDatabaseGuard.CopyMark);

    [Fact]
    public void The_service_under_test_builds_the_name_atlas_test()
    {
        using var factory = new AtlasFactory();

        Assert.Equal("atlas_test", factory.Services.GetRequiredService<IOptions<AtlasOptions>>().Value.Db.Database);
    }

    [Fact]
    public void A_service_pointed_at_another_database_is_refused_before_it_starts()
    {
        using var factory = new AnotherDatabaseFactory();

        Assert.Throws<InvalidOperationException>(() => factory.Services);
    }

    private sealed class AnotherDatabaseFactory : AtlasFactory
    {
        protected override IReadOnlyDictionary<string, string?> Extra =>
            new Dictionary<string, string?> { ["Atlas:Db:Database"] = "atlas_try" };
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

        try
        {
            await using var insert = new NpgsqlCommand(
                "insert into atlas.draft_load (dump_name, articles, names, candidates, knowledge_new, knowledge_back, knowledge_gone, " +
                    "renamed) " +
                "values ('test', 0, 0, 0, 0, 0, 0, 0)", connection);
            await insert.ExecuteNonQueryAsync(ct);

            Assert.Equal(before + 1, await CountAsync(connection, ct));
        }
        finally
        {
            // Whatever happened above, also a cancelled test: the row must not stay in the baseline of the tests after this one.
            await mark.RestoreAsync(connection, CancellationToken.None);
        }

        Assert.Equal(before, await CountAsync(connection, ct));
    }

    [Fact]
    public async Task The_migration_of_the_copy_waits_for_a_lock_five_seconds_at_most()
    {
        CancellationToken ct = TestContext.Current.CancellationToken;
        await using var connection = new NpgsqlConnection(TestDatabase.WithLockTimeout(database.ConnectionString));
        await connection.OpenAsync(ct);
        await using var command = new NpgsqlCommand("show lock_timeout", connection);

        Assert.Equal("5s", await command.ExecuteScalarAsync(ct));
    }

    private static async Task<long> CountAsync(NpgsqlConnection connection, CancellationToken ct)
    {
        await using var command = new NpgsqlCommand("select count(*) from atlas.draft_load", connection);
        return (long)(await command.ExecuteScalarAsync(ct))!;
    }
}
