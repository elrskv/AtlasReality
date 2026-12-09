using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

/// <summary>
/// Maps <c>DraftAreaTie</c> to <c>draft.area_tie</c>, read only; the table is made by the loading scripts, not by a migration.
/// </summary>
internal sealed class DraftAreaTieConfiguration : IEntityTypeConfiguration<DraftAreaTie>
{
    /// <summary>Table name and key of <c>draft.area_tie</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<DraftAreaTie> builder)
    {
        // ExcludeFromMigrations: a migration must never create or alter the draft (ADR 0003).
        builder.ToTable("area_tie", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => new { x.KnowledgeId, x.NodeId });
    }
}
