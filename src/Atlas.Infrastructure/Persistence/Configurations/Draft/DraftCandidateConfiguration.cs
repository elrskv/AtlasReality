using Atlas.Infrastructure.Persistence.Draft;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Draft;

/// <summary>
/// Maps <c>DraftCandidate</c> to <c>draft.candidate</c>, read only; the table is made by the loading scripts, not by a migration.
/// </summary>
internal sealed class DraftCandidateConfiguration : IEntityTypeConfiguration<DraftCandidate>
{
    /// <summary>Table name and key of <c>draft.candidate</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<DraftCandidate> builder)
    {
        // ExcludeFromMigrations: a migration must never create or alter the draft (ADR 0003).
        builder.ToTable("candidate", "draft", t => t.ExcludeFromMigrations());
        builder.HasKey(x => new { x.FromId, x.ToId });
    }
}
