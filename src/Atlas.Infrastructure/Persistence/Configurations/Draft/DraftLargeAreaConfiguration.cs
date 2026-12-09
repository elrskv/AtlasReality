using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

/// <summary>
/// Maps <c>DraftLargeArea</c> to <c>draft.large_area</c>, read only; the table is made by the loading scripts, not by a migration.
/// </summary>
internal sealed class DraftLargeAreaConfiguration : IEntityTypeConfiguration<DraftLargeArea>
{
    /// <summary>Table name and key of <c>draft.large_area</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<DraftLargeArea> builder)
    {
        // ExcludeFromMigrations: a migration must never create or alter the draft (ADR 0003).
        builder.ToTable("large_area", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => x.Code);
    }
}
