using Microsoft.EntityFrameworkCore;

namespace Atlas.Infrastructure.Persistence.Migrating;

/// <summary>Makes <see cref="AtlasDbContext"/>s on scratch databases (TD-13).</summary>
internal sealed class ScratchContexts : IScratchContexts
{
    /// <inheritdoc />
    public AtlasDbContext Create(string connectionString)
    {
        var options = new DbContextOptionsBuilder<AtlasDbContext>();
        options.UseAtlas(connectionString);
        return new AtlasDbContext(options.Options);
    }
}
