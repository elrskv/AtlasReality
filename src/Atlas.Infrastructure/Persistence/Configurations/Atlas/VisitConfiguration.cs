using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>Visit</c> to <c>atlas.visit</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class VisitConfiguration : IEntityTypeConfiguration<Visit>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.visit</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<Visit> builder)
    {
        builder.ToTable("visit", "atlas", t => t.HasComment("The author's trail: where they went, when and from where. The sky shows " +
            "only this"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.VisitedAt).HasDefaultValueSql("now()");
        // One visit per knowledge: the first entry only (spec B001, clarification 24; migration UniqueVisit)
        builder.HasIndex(x => x.KnowledgeId).IsUnique();
        builder.HasIndex(x => x.VisitedAt);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne(x => x.FromKnowledge).WithMany().HasForeignKey(x => x.FromKnowledgeId);
        builder.HasOne(x => x.ViaLink).WithMany().HasForeignKey(x => x.ViaLinkId);
        builder.HasOne(x => x.Question).WithMany().HasForeignKey(x => x.QuestionId);
    }
}
