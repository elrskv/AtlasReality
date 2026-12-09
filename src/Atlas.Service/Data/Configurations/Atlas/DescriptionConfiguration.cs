using Atlas.Service.Domain;
using Atlas.Service.Domain.Codes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Atlas.Service.Data.Configurations.Atlas;

internal sealed class DescriptionConfiguration : IEntityTypeConfiguration<Description>
{
    public void Configure(EntityTypeBuilder<Description> builder)
    {
        builder.ToTable("description", "atlas", t => t.HasComment("Description of a knowledge written by the AI. Old versions are kept: one is current, the rest stay"));
        builder.HasKey(x => x.Id);
        builder.Property(x => x.Id).UseIdentityAlwaysColumn();
        builder.Property(x => x.Verification).HasConversion<SnakeCaseEnumConverter<Verification>>().HasDefaultValue(Verification.AiCreated).HasComment("Verification step: created by AI, re-checked by AI, has a source, verified by a human");
        builder.ToTable(t => t.HasCheckConstraint("ck_description_verification", CheckSql.In<Verification>("verification")));
        builder.Property(x => x.IsCurrent).HasDefaultValue(true);
        builder.Property(x => x.CreatedAt).HasDefaultValueSql("now()");
        builder.HasIndex(x => x.KnowledgeId).IsUnique().HasFilter("is_current");
        builder.HasOne(x => x.Knowledge).WithMany().HasForeignKey(x => x.KnowledgeId);
        builder.HasOne(x => x.Generation).WithMany().HasForeignKey(x => x.GenerationId);
    }
}
