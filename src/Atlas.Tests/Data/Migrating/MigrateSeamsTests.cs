using Atlas.Infrastructure.Persistence.Migrating;
using Atlas.Tests.Infrastructure;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;

namespace Atlas.Tests.Data.Migrating;

/// <summary>
/// The services of the <c>migrate</c> command are composed by the host (TD-13): each can be replaced, and the command reaches
/// the database only through them. Every run here is a comparison (<c>--compare</c>) on the test database; nothing is changed.
/// </summary>
public sealed class MigrateSeamsTests(TestDatabase database, AtlasFactory factory) : IClassFixture<AtlasFactory>
{
    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    [Fact]
    public async Task The_host_composes_the_command_and_every_service_it_uses()
    {
        await using AsyncServiceScope scope = factory.Services.CreateAsyncScope();
        IServiceProvider services = scope.ServiceProvider;

        Assert.IsType<MigrateCommand>(services.GetRequiredService<IMigrateCommand>());
        Assert.IsType<RowCounts>(services.GetRequiredService<IRowCounts>());
        Assert.IsType<SchemaCatalog>(services.GetRequiredService<ISchemaCatalog>());
        Assert.IsType<ScratchDatabases>(services.GetRequiredService<IScratchDatabases>());
        Assert.IsType<ExpectedSchema>(services.GetRequiredService<IExpectedSchema>());
    }

    [Fact]
    public async Task The_command_counts_rows_through_the_service_of_the_host()
    {
        var counts = new CountingRowCounts();

        (int exit, string report) = await CompareAsync(services => services.AddSingleton<IRowCounts>(counts));

        Assert.True(exit == 0, report);
        Assert.Equal(1, counts.Reads);
    }

    [Fact]
    public async Task The_command_compares_through_the_catalog_of_the_host()
    {
        // The same empty catalog for the database and for what the migrations create: no differences, whatever the database holds.
        var catalog = new EmptyCatalog();

        (int exit, string report) = await CompareAsync(services => services.AddSingleton<ISchemaCatalog>(catalog));

        Assert.True(exit == 0, report);
        Assert.Contains("No differences.", report, StringComparison.Ordinal);
        Assert.Equal(2, catalog.Reads);
    }

    [Fact]
    public async Task A_failed_setup_leaves_no_scratch_database_behind()
    {
        // A target without draft.name: the scratch database is created, then reading the shape of draft.name fails.
        string server = new NpgsqlConnectionStringBuilder(database.ConnectionString) { Database = "postgres" }.ConnectionString;
        string bare = "atlas_bare_target_" + Guid.NewGuid().ToString("N")[..12];
        await ServerAsync(server, $"CREATE DATABASE {bare} TEMPLATE template0");
        try
        {
            string target = new NpgsqlConnectionStringBuilder(server) { Database = bare }.ConnectionString;
            string[] before = await ScratchNamesAsync(server);

            await Assert.ThrowsAsync<PostgresException>(
                () => factory.Services.GetRequiredService<IScratchDatabases>().CreateAsync(target, Ct));

            Assert.Equal(before, await ScratchNamesAsync(server));
        }
        finally
        {
            NpgsqlConnection.ClearAllPools();
            await ServerAsync(server, $"DROP DATABASE IF EXISTS {bare} WITH (FORCE)");
        }
    }

    private static async Task ServerAsync(string server, string sql)
    {
        await using var connection = new NpgsqlConnection(server);
        await connection.OpenAsync(CancellationToken.None);
        await using var command = new NpgsqlCommand(sql, connection);
        await command.ExecuteNonQueryAsync(CancellationToken.None);
    }

    private static async Task<string[]> ScratchNamesAsync(string server)
    {
        await using var connection = new NpgsqlConnection(server);
        await connection.OpenAsync(CancellationToken.None);
        await using var command = new NpgsqlCommand(
            "SELECT datname FROM pg_database WHERE datname LIKE 'atlas\\_migrate\\_scratch\\_%' ORDER BY 1", connection);
        await using NpgsqlDataReader reader = await command.ExecuteReaderAsync(CancellationToken.None);
        var names = new List<string>();
        while (await reader.ReadAsync(CancellationToken.None))
        {
            names.Add(reader.GetString(0));
        }

        return [.. names];
    }

    private async Task<(int Exit, string Report)> CompareAsync(Action<IServiceCollection> replace)
    {
        // The test host with some services replaced (the last registration of a type wins); disposed with the test.
        using WebApplicationFactory<Program> replaced = factory.WithWebHostBuilder(
            builder => builder.ConfigureTestServices(replace));
        using var output = new StringWriter();
        await using AsyncServiceScope scope = replaced.Services.CreateAsyncScope();

        int exit = await scope.ServiceProvider.GetRequiredService<IMigrateCommand>().RunAsync(
            new MigrateArguments(database.Name, Compare: true), output, Ct);

        return (exit, output.ToString());
    }

    private sealed class CountingRowCounts : IRowCounts
    {
        public int Reads { get; private set; }

        public Task<IReadOnlyDictionary<string, long>> ReadAsync(NpgsqlConnection connection, CancellationToken ct)
        {
            Reads++;
            return Task.FromResult<IReadOnlyDictionary<string, long>>(new Dictionary<string, long>());
        }
    }

    private sealed class EmptyCatalog : ISchemaCatalog
    {
        public int Reads { get; private set; }

        public Task<IReadOnlyList<CatalogItem>> ReadAsync(NpgsqlConnection connection, NpgsqlTransaction? transaction, CancellationToken ct)
        {
            Reads++;
            return Task.FromResult<IReadOnlyList<CatalogItem>>([]);
        }
    }
}
