using Atlas.Service.Domain;
using Atlas.Service.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class KnowledgeNameConfiguration : IEntityTypeConfiguration<KnowledgeName>
{
    public void Configure(EntityTypeBuilder<KnowledgeName> builder)
    {
        builder.ToTable("name", "atlas", t => t.HasComment("Names that Wikipedia does not have: names of knowledge outside the registry, variants from the AI and the author. Wikipedia names live in draft.name"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Norm).HasComment("atlas.norm(name)");
        builder.Property(x => x.Source).HasConversion<SnakeCaseEnumConverter<NameSource>>();
        builder.ToTable(t => t.HasCheckConstraint("ck_name_source", CheckSql.In<NameSource>("source")));
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasAlternateKey(x => new { x.KnowledgeId, x.Norm });
        builder.HasIndex(x => x.Norm);
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
    }
}
