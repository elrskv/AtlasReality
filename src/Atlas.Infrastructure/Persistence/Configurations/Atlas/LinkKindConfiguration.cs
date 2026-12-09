using Atlas.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>LinkKind</c> to <c>atlas.link_kind</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class LinkKindConfiguration : IEntityTypeConfiguration<LinkKind>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.link_kind</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<LinkKind> builder)
    {
        builder.ToTable("link_kind", "atlas", t => t.HasComment("Link kind - the second layer. A growing dictionary: every new wording " +
            "from the AI is added here"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.ReverseLabel).HasComment("Label when the link is seen from its other end");
        builder.Property(x => x.SameAsId)
            .HasComment("This wording was folded into another one: links are not rewritten, the other label is shown");
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasAlternateKey(x => new { x.FamilyId, x.Label });
        builder.HasOne(x => x.Family).WithMany().HasForeignKey(x => x.FamilyId);
        builder.HasOne(x => x.SameAs).WithMany().HasForeignKey(x => x.SameAsId);
    }
}
