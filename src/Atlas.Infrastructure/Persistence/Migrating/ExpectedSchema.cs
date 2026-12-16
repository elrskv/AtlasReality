using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Runs the migrations on a scratch database and reads the catalog of what they created (TD-13).</summary>
public sealed class ExpectedSchema(IScratchDatabases scratchDatabases, ISchemaCatalog catalog) : IExpectedSchema
{
    /// <inheritdoc />
    public async Task<IReadOnlyList<CatalogItem>> ReadAsync(string targetConnectionString, string? migration, CancellationToken ct)
    {
        // The migrations run on an empty scratch database, and the catalog of that is what the real one is compared with.
        await using ScratchDatabase scratch = await scratchDatabases.CreateAsync(targetConnectionString, ct);
        var options = new DbContextOptionsBuilder<AtlasDbContext>();
        options.UseAtlas(scratch.ConnectionString);
        // A context of its own on the scratch database: the one the host gives the command points at the target.
        await using (var context = new AtlasDbContext(options.Options))
        {
            await context.GetService<IMigrator>().MigrateAsync(migration, ct);
        }

        await using var connection = new NpgsqlConnection(scratch.ConnectionString);
        await connection.OpenAsync(ct);
        return await catalog.ReadAsync(connection, null, ct);
    }
}
