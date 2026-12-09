using Atlas.Domain;
using Atlas.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Infrastructure.Persistence.Configurations.Atlas;

/// <summary>
/// Maps <c>KnowledgeName</c> to <c>atlas.name</c> exactly as the baseline migration made it (spec B001, T15; database standard).
/// </summary>
internal sealed class KnowledgeNameConfiguration : IEntityTypeConfiguration<KnowledgeName>
{
    /// <summary>Table, keys, defaults, codes, indexes and foreign keys of <c>atlas.name</c>.</summary>
    /// <param name="builder">The builder of the entity.</param>
    public void Configure(EntityTypeBuilder<KnowledgeName> builder)
    {
        builder.ToTable("name", "atlas", t => t.HasComment("Names that Wikipedia does not have: names of knowledge outside the " +
            "registry, variants from the AI and the author. Wikipedia names live in draft.name"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Norm).HasComment("atlas.norm(name)");
        builder.Property(x => x.Source).HasConversion<SnakeCaseEnumConverter<NameSource>>();
        builder.ToTable(t => t.HasCheckConstraint("ck_name_source", CheckSql.In<NameSource>("source")));
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        // A unique constraint (alternate key): the same normalised name is stored once per knowledge; reconciliation relies on it.
        builder.HasAlternateKey(x => new { x.KnowledgeId, x.Norm });
        builder.HasIndex(x => x.Norm);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
    }
}
