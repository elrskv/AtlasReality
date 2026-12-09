using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

/// <summary>Maps <c>DraftName</c> to <c>draft.name</c>, read only; the table is made by the loading scripts, not by a migration.</summary>
internal sealed class DraftNameConfiguration : IEntityTypeConfiguration<DraftName>
{
    /// <summary>Table name and key of <c>draft.name</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<DraftName> builder)
    {
        // ExcludeFromMigrations: a migration must never create or alter the draft (ADR 0003).
        builder.ToTable("name", "draft", t => t.ExcludeFromMigrations());
        builder.HasNoKey();
    }
}
