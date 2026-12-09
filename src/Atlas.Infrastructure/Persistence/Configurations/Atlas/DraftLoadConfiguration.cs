using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>DraftLoad</c> to <c>atlas.draft_load</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class DraftLoadConfiguration : IEntityTypeConfiguration<DraftLoad>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.draft_load</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<DraftLoad> builder)
    {
        builder.ToTable("draft_load", "atlas", t => t.HasComment("Log of draft reloads: what arrived and what changed in the knowledge " +
            "registry"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.LoadedAt).HasDefaultValueSql("now()");
    }
}
